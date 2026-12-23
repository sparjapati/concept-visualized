import { describe, expect, it } from "vitest";
import {
  COMMON_POOL_SIZE,
  CORES,
  OS_THREAD_LIMIT,
  PLATFORM_STACK_MB,
  WORKLOADS,
  asyncTimeline,
  initialRun,
  runToEnd,
  snapshotRun,
  stepRun,
  type RunConfig,
} from "@/lib/sim/java-multithreading";

const cfg = (patch: Partial<RunConfig>): RunConfig => ({ mode: "pool", workload: "io", tasks: 400, poolSize: 20, ...patch });
const finish = (c: RunConfig) => {
  const s = runToEnd(initialRun(c));
  return { state: s, snap: snapshotRun(s) };
};

describe("the run model: setup", () => {
  it("thread per task starts one platform thread per task", () => {
    const snap = snapshotRun(initialRun(cfg({ mode: "thread", tasks: 400 })));
    expect(snap.platformThreads).toBe(400);
    expect(snap.queued).toBe(0);
    expect(snap.memoryMb).toBe(400 * PLATFORM_STACK_MB);
  });

  it("thread per task above the OS limit fails the rest with 'unable to create native thread'", () => {
    const snap = snapshotRun(initialRun(cfg({ mode: "thread", tasks: 2000 })));
    expect(snap.platformThreads).toBe(OS_THREAD_LIMIT);
    expect(snap.failed).toBe(2000 - OS_THREAD_LIMIT);
  });

  it("a fixed pool starts poolSize threads and queues the rest (unbounded queue)", () => {
    const snap = snapshotRun(initialRun(cfg({ mode: "pool", poolSize: 20 })));
    expect(snap.platformThreads).toBe(20);
    expect(snap.queued).toBe(380);
  });

  it("CompletableFuture's default executor is the common pool: cores - 1 threads", () => {
    expect(COMMON_POOL_SIZE).toBe(CORES - 1);
    const snap = snapshotRun(initialRun(cfg({ mode: "cf-common" })));
    expect(snap.platformThreads).toBe(COMMON_POOL_SIZE);
    expect(snap.queued).toBe(400 - COMMON_POOL_SIZE);
  });

  it("virtual threads: one per task, only CORES carrier OS threads, tiny memory", () => {
    const snap = snapshotRun(initialRun(cfg({ mode: "virtual", tasks: 2000 })));
    expect(snap.virtualThreads).toBe(2000);
    expect(snap.platformThreads).toBe(CORES);
    expect(snap.failed).toBe(0);
    expect(snap.memoryMb).toBeLessThan(20);
  });
});

describe("the run model: I/O-bound outcomes", () => {
  const io = WORKLOADS.io;
  it("virtual threads finish in about one I/O wait plus total CPU ÷ cores", () => {
    const { snap } = finish(cfg({ mode: "virtual" }));
    expect(snap.finishedAtMs).toBe(io.ioMs + (400 * io.cpuMs) / CORES);
    expect(snap.done).toBe(400);
  });

  it("a pool of 20 is limited by threads, not cores: far slower than virtual threads", () => {
    const pool = finish(cfg({ mode: "pool" })).snap.finishedAtMs!;
    const virt = finish(cfg({ mode: "virtual" })).snap.finishedAtMs!;
    expect(pool).toBeGreaterThan(3 * virt);
    // Each of the 20 threads runs 20 tasks back to back: at least 20 × (I/O + CPU), at most 20 lockstep
    // batches where all 20 threads share the 4 cores for their CPU part.
    expect(pool).toBeGreaterThanOrEqual(20 * (io.ioMs + io.cpuMs));
    expect(pool).toBeLessThanOrEqual(20 * (io.ioMs + (20 * io.cpuMs) / CORES));
  });

  it("a bigger pool helps I/O-bound work", () => {
    const p20 = finish(cfg({ poolSize: 20 })).snap.finishedAtMs!;
    const p100 = finish(cfg({ poolSize: 100 })).snap.finishedAtMs!;
    expect(p100).toBeLessThan(p20);
  });

  it("blocking I/O on the common pool starves it", () => {
    const common = finish(cfg({ mode: "cf-common" })).snap.finishedAtMs!;
    const own = finish(cfg({ mode: "cf-pool" })).snap.finishedAtMs!;
    expect(common).toBeGreaterThan(5 * own);
  });

  it("Future.get blocks the caller for the whole run; CompletableFuture leaves it free", () => {
    const fut = finish(cfg({ mode: "future" })).snap;
    const cf = finish(cfg({ mode: "cf-pool" })).snap;
    expect(fut.finishedAtMs).toBe(cf.finishedAtMs);
    expect(fut.callerBlockedMs).toBe(fut.finishedAtMs);
    expect(cf.callerBlockedMs).toBe(0);
  });

  it("thread per task above the limit still finishes the tasks it could start", () => {
    const { snap } = finish(cfg({ mode: "thread", tasks: 2000 }));
    expect(snap.done).toBe(OS_THREAD_LIMIT);
    expect(snap.failed).toBe(1000);
    expect(snap.finishedAtMs).not.toBeNull();
  });
});

describe("the run model: CPU-bound outcomes", () => {
  const total = (400 * WORKLOADS.cpu.cpuMs) / CORES;
  it("virtual threads give no speedup: CPU work is bound by the cores", () => {
    expect(finish(cfg({ mode: "virtual", workload: "cpu" })).snap.finishedAtMs).toBe(total);
    expect(finish(cfg({ mode: "pool", workload: "cpu", poolSize: 4 })).snap.finishedAtMs).toBe(total);
    expect(finish(cfg({ mode: "thread", workload: "cpu" })).snap.finishedAtMs).toBe(total);
  });

  it("time slicing 400 threads makes every task late; a pool of cores finishes them progressively", () => {
    const threads = finish(cfg({ mode: "thread", workload: "cpu" })).snap.meanLatencyMs!;
    const pool = finish(cfg({ mode: "pool", workload: "cpu", poolSize: 4 })).snap.meanLatencyMs!;
    expect(threads).toBeGreaterThan(1.5 * pool);
  });

  it("the common pool uses one core fewer", () => {
    const common = finish(cfg({ mode: "cf-common", workload: "cpu" })).snap.finishedAtMs!;
    expect(common).toBeGreaterThan(total);
  });
});

describe("the run model: stepping", () => {
  it("is deterministic and stepping in pieces equals one run", () => {
    let a = initialRun(cfg({ mode: "pool" }));
    for (let i = 0; i < 300; i++) a = stepRun(a, 10);
    const b = stepRun(initialRun(cfg({ mode: "pool" })), 3000);
    expect(snapshotRun(a)).toEqual(snapshotRun(b));
  });

  it("does not mutate the previous state", () => {
    const s0 = initialRun(cfg({ mode: "virtual" }));
    const before = JSON.stringify(s0);
    stepRun(s0, 50);
    expect(JSON.stringify(s0)).toBe(before);
  });

  it("never runs more than CORES tasks on CPU at once", () => {
    let s = initialRun(cfg({ mode: "thread", workload: "cpu" }));
    for (let i = 0; i < 20; i++) {
      s = stepRun(s, 7);
      expect(snapshotRun(s).running).toBeLessThanOrEqual(CORES);
    }
  });
});

describe("async timeline: Future.get vs CompletableFuture", () => {
  it("both finish at the same time; only Future blocks the caller", () => {
    const f = asyncTimeline("future");
    const c = asyncTimeline("completable");
    expect(f.finishMs).toBe(c.finishMs);
    expect(f.callerBlockedMs).toBe(f.finishMs);
    expect(c.callerBlockedMs).toBe(0);
  });

  it("events are in time order", () => {
    for (const k of ["future", "completable"] as const) {
      const ev = asyncTimeline(k).events;
      ev.forEach((e, i) => i > 0 && expect(e.atMs).toBeGreaterThanOrEqual(ev[i - 1].atMs));
    }
  });
});

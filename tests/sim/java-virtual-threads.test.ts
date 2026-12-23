import { describe, expect, it } from "vitest";
import {
  CARRIERS,
  DEFAULT_VT_CONFIG,
  SUBTASKS,
  TICK_MS,
  VT_PRESETS,
  advanceVt,
  initialVt,
  memoryEstimate,
  pinsDuringIo,
  runToEnd,
  scopeEvents,
  scopeTimeline,
  stepVt,
  vtCounts,
  type VtConfig,
  type VtSim,
} from "@/lib/sim/java-virtual-threads";

const cfg = (patch: Partial<VtConfig> = {}): VtConfig => ({ ...DEFAULT_VT_CONFIG, ...patch });
const finish = (patch: Partial<VtConfig>) => runToEnd(cfg(patch)).finishedAt!;

/** Asserts the bookkeeping invariants that must hold after every tick. */
function checkInvariants(sim: VtSim) {
  const { config, tasks } = sim;
  const mounted = tasks.filter((t) => t.slot !== null);
  // a carrier (or pool thread) holds at most one task, and every task on a slot is in a mounted state
  const slots = mounted.map((t) => t.slot);
  expect(new Set(slots).size).toBe(slots.length);
  for (const t of mounted) expect(["running", "pinnedIo", "blockedIo", "waitPermit"]).toContain(t.status);
  const limit = config.mode === "virtual" ? CARRIERS : config.poolSize;
  expect(mounted.length).toBeLessThanOrEqual(limit);
  if (config.permits > 0) {
    const holding = tasks.filter((t) => t.holdsPermit).length;
    expect(holding).toBeLessThanOrEqual(config.permits);
    expect(holding + sim.freePermits).toBe(config.permits);
  }
  if (config.mode === "virtual") {
    // a virtual thread waiting for a permit or for I/O is unmounted, unless it is pinned
    for (const t of tasks) if (t.status === "parkedIo" || t.status === "waitPermit" || t.status === "runnable") expect(t.slot).toBeNull();
  }
}

describe("virtual-thread scheduler", () => {
  it("starts every task as a runnable virtual thread and mounts one per carrier", () => {
    const sim = stepVt(initialVt(cfg({ tasks: 16 })));
    const c = vtCounts(sim);
    expect(c.mounted).toBe(CARRIERS);
    expect(c.runnable).toBe(16 - CARRIERS);
    expect(sim.mounts).toBe(CARRIERS);
  });

  it("unmounts a virtual thread when it blocks on I/O, and the carrier mounts the next runnable one", () => {
    let sim = initialVt(cfg({ tasks: 8 }));
    // the 20 ms CPU slice ends after two 10 ms ticks of running, which starts one tick after mounting
    for (let i = 0; i < 3; i++) sim = stepVt(sim);
    const c = vtCounts(sim);
    expect(c.parked).toBe(4);
    expect(c.mounted).toBe(4);
    expect(sim.unmounts).toBe(4);
    expect(sim.tasks.filter((t) => t.status === "parkedIo").map((t) => t.id)).toEqual([0, 1, 2, 3]);
    // FIFO: the next four in submission order took the carriers
    expect(sim.tasks.filter((t) => t.slot !== null).map((t) => t.id)).toEqual([4, 5, 6, 7]);
  });

  it("keeps every invariant on every tick, in every mode", () => {
    const configs: Partial<VtConfig>[] = [
      {},
      { pinning: "sync21" },
      { pinning: "native" },
      { permits: 2 },
      { permits: 4, pinning: "sync21" },
      { mode: "platform", poolSize: 8 },
      { mode: "platform", poolSize: 8, permits: 2 },
      { workload: "cpu" },
      { mode: "platform", poolSize: 32, workload: "cpu" },
    ];
    for (const patch of configs) {
      let sim = initialVt(cfg({ tasks: 16, ...patch }));
      while (sim.finishedAt === null && sim.now < 60 * 1000) {
        sim = stepVt(sim);
        checkInvariants(sim);
      }
      expect(sim.finishedAt).not.toBeNull();
      expect(vtCounts(sim).done).toBe(16);
    }
  });

  it("finishes 32 I/O-bound tasks far sooner than a 4-thread platform pool", () => {
    const virtual = finish({ mode: "virtual" });
    const pool4 = finish({ mode: "platform", poolSize: 4 });
    // 8 rounds of 340 ms each on 4 platform threads
    expect(pool4).toBe(8 * 340);
    expect(virtual).toBeLessThan(pool4 / 3);
  });

  it("matches a big platform pool on time but not on memory", () => {
    const virtual = runToEnd(cfg({ mode: "virtual" }));
    const pool32 = runToEnd(cfg({ mode: "platform", poolSize: 32 }));
    const pool4 = runToEnd(cfg({ mode: "platform", poolSize: 4 }));
    expect(pool32.finishedAt!).toBeLessThan(pool4.finishedAt! / 3);
    expect(pool32.finishedAt!).toBeLessThan(virtual.finishedAt! * 1.5);
    expect(memoryEstimate(cfg({ mode: "platform", poolSize: 32 }), 32).kb).toBeGreaterThan(memoryEstimate(cfg({ mode: "virtual" }), 32).kb * 4);
  });

  it("gains nothing on CPU-bound work: the cores are the limit either way", () => {
    // 32 tasks × 340 ms of CPU on 4 cores
    const expected = (32 * 340) / 4;
    expect(finish({ workload: "cpu" })).toBe(expected);
    expect(finish({ workload: "cpu", mode: "platform", poolSize: 4 })).toBe(expected);
    expect(finish({ workload: "cpu", mode: "platform", poolSize: 32 })).toBe(expected);
  });

  it("pins the carrier through the I/O for synchronized on JDK 21–23 and for a native frame, not on JDK 24+", () => {
    expect(pinsDuringIo("none")).toBe(false);
    expect(pinsDuringIo("sync24")).toBe(false);
    expect(pinsDuringIo("sync21")).toBe(true);
    expect(pinsDuringIo("native")).toBe(true);

    const none = finish({ pinning: "none" });
    expect(finish({ pinning: "sync24" })).toBe(none);
    // every task pinned: 4 carriers behave like a 4-thread pool
    expect(finish({ pinning: "sync21" })).toBe(8 * 340);
    expect(finish({ pinning: "native" })).toBe(8 * 340);

    let sim = initialVt(cfg({ pinning: "sync21" }));
    for (let i = 0; i < 5; i++) sim = stepVt(sim);
    const c = vtCounts(sim);
    expect(c.pinned).toBe(4);
    expect(c.parked).toBe(0);
    expect(sim.unmounts).toBe(0);
  });

  it("caps the I/O concurrency at the semaphore's permits, and parks the waiters off their carriers", () => {
    let sim = initialVt(cfg({ permits: 4 }));
    let maxInIo = 0;
    while (sim.finishedAt === null) {
      sim = stepVt(sim);
      maxInIo = Math.max(maxInIo, sim.tasks.filter((t) => t.status === "parkedIo").length);
    }
    expect(maxInIo).toBe(4);
    // 32 I/O calls of 300 ms, four at a time, plus the CPU slices before the first and after the last
    expect(sim.finishedAt!).toBeGreaterThanOrEqual((32 * 300) / 4);
    expect(sim.finishedAt!).toBeLessThan((32 * 300) / 4 + 200);

    let early = initialVt(cfg({ permits: 2 }));
    for (let i = 0; i < 6; i++) early = stepVt(early);
    const waiting = early.tasks.filter((t) => t.status === "waitPermit");
    expect(waiting.length).toBeGreaterThan(0);
    for (const t of waiting) expect(t.slot).toBeNull();
  });

  it("hands a released permit to the longest waiter", () => {
    let sim = initialVt(cfg({ permits: 1, tasks: 4 }));
    const order: number[] = [];
    while (sim.finishedAt === null) {
      sim = stepVt(sim);
      for (const t of sim.tasks) if (t.status === "parkedIo" && !order.includes(t.id)) order.push(t.id);
    }
    expect(order).toEqual([0, 1, 2, 3]);
  });

  it("holds a platform thread while a task waits for a permit", () => {
    let sim = initialVt(cfg({ mode: "platform", poolSize: 8, permits: 2 }));
    for (let i = 0; i < 6; i++) sim = stepVt(sim);
    const waiting = sim.tasks.filter((t) => t.status === "waitPermit");
    expect(waiting.length).toBe(6);
    for (const t of waiting) expect(t.slot).not.toBeNull();
  });

  it("is deterministic and advances in whole ticks", () => {
    const a = advanceVt(initialVt(cfg()), 255);
    const b = advanceVt(advanceVt(initialVt(cfg()), 100), 255);
    expect(a.now).toBe(250);
    expect(b.now).toBe(250);
    expect(a.tasks).toEqual(b.tasks);
    expect(TICK_MS).toBe(10);
  });

  it("records a throughput and a finish time", () => {
    const sim = runToEnd(cfg());
    expect(sim.finishedAt).toBe(sim.now);
    expect(vtCounts(sim).throughput).toBeCloseTo((32 * 1000) / sim.finishedAt!, 6);
  });

  it("has presets whose outcomes are what the page says", () => {
    const at = (k: keyof typeof VT_PRESETS) => runToEnd(cfg(VT_PRESETS[k])).finishedAt!;
    expect(at("platform4")).toBe(2720);
    expect(at("pinSync21")).toBe(2720);
    expect(at("pinNative")).toBe(2720);
    expect(at("pinSync24")).toBe(at("virtual"));
    expect(at("cpuVirtual")).toBe(at("cpuPlatform"));
    expect(at("virtual")).toBeLessThan(700);
  });
});

describe("memory estimate (illustrative)", () => {
  it("charges a reserved stack per platform thread and a small heap chunk per live virtual thread", () => {
    const p = memoryEstimate(cfg({ mode: "platform", poolSize: 16 }), 32);
    expect(p.kb).toBe(16 * 1024);
    const v = memoryEstimate(cfg({ mode: "virtual" }), 32);
    expect(v.kb).toBe(CARRIERS * 1024 + 32);
    expect(memoryEstimate(cfg({ mode: "virtual" }), 0).kb).toBe(CARRIERS * 1024);
  });
});

describe("structured concurrency vs CompletableFuture.allOf", () => {
  it("cancels the siblings as soon as one subtask fails, and the scope throws once they have stopped", () => {
    const t = scopeTimeline("structured", SUBTASKS);
    const failing = SUBTASKS.find((s) => s.failsAtMs !== undefined)!;
    const failAt = failing.failsAtMs!;
    expect(t.subtasks.find((s) => s.name === failing.name)).toMatchObject({ end: failAt, outcome: "failed" });
    for (const s of t.subtasks.filter((s) => s.name !== failing.name)) {
      expect(s.outcome).toBe("cancelled");
      expect(s.end).toBeGreaterThanOrEqual(failAt);
      expect(s.end).toBeLessThan(s.durationMs);
    }
    expect(t.ownerThrowsAt).toBe(Math.max(...t.subtasks.map((s) => s.end)));
  });

  it("lets the siblings run to completion under allOf, which completes only when all are done", () => {
    const t = scopeTimeline("allOf", SUBTASKS);
    const longest = Math.max(...SUBTASKS.map((s) => s.durationMs));
    for (const s of t.subtasks) if (s.outcome !== "failed") expect(s.outcome).toBe("success");
    expect(t.ownerThrowsAt).toBe(longest);
    expect(t.wastedMs).toBeGreaterThan(scopeTimeline("structured", SUBTASKS).wastedMs);
  });

  it("orders the step-through events by time and ends with the owner's exception", () => {
    for (const mode of ["structured", "allOf"] as const) {
      const ev = scopeEvents(mode, SUBTASKS);
      const times = ev.map((e) => e.atMs);
      expect([...times].sort((a, b) => a - b)).toEqual(times);
      expect(ev[0].kind).toBe("fork");
      expect(ev.at(-1)!.kind).toBe("throws");
    }
  });
});

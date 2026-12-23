import { describe, expect, it } from "vitest";
import {
  ALONE_PS_MS,
  DEFAULT_CONFIG,
  PRESETS,
  runScenario,
  type CfConfig,
  type Lane,
  type Scenario,
} from "@/lib/sim/java-completable-future";

const run = (patch: Partial<CfConfig>): Scenario => runScenario({ ...DEFAULT_CONFIG, ...patch });
const req0 = (s: Scenario) => s.requests[0];
const lane = (s: Scenario, label: string): Lane => {
  const l = s.lanes.find((x) => x.label === label);
  if (!l) throw new Error(`no lane ${label}: ${s.lanes.map((x) => x.label).join(", ")}`);
  return l;
};
const span = (s: Scenario, label: string, stage: string) => lane(s, label).spans.find((p) => p.stage === stage);

describe("one request, no fault", () => {
  it("sequential: every call in turn on the request thread, 770 ms, all blocked but the combine", () => {
    const s = run({ style: "sequential" });
    expect(req0(s)).toMatchObject({ status: "ok", doneAt: 770, callerBlockedMs: 750 });
    expect(s.lanes.map((l) => l.label)).toEqual(["request-1"]);
    expect(span(s, "request-1", "prices")).toMatchObject({ start: 500, end: 750 });
    expect(s.stats.threadsPeak).toBe(1);
  });

  it("Future + get(): orders and prices overlap, but the caller is blocked in get() for 550 ms", () => {
    const s = run({ style: "future" });
    expect(req0(s)).toMatchObject({ status: "ok", doneAt: 570, callerBlockedMs: 550, combineOn: "request-1" });
    // A fixed ThreadPoolExecutor starts a new thread per task below core, even with an idle one.
    expect(span(s, "pool-thread-1", "user")).toMatchObject({ start: 0, end: 300 });
    expect(span(s, "pool-thread-2", "orders")).toMatchObject({ start: 300, end: 500 });
    expect(span(s, "pool-thread-3", "prices")).toMatchObject({ start: 300, end: 550 });
    expect(s.stats.threadsPeak).toBe(3);
  });

  it("CompletableFuture on the common pool: same 570 ms, caller blocked 0, combine on the thread that finished last", () => {
    const s = run({ style: "cfCommon" });
    expect(req0(s)).toMatchObject({ status: "ok", doneAt: 570, callerBlockedMs: 0, combineOn: "common-2" });
    expect(span(s, "common-1", "user")).toMatchObject({ start: 0, end: 300 });
    expect(span(s, "common-1", "orders")).toMatchObject({ start: 300, end: 500 });
    expect(span(s, "common-2", "combine")).toMatchObject({ start: 550, end: 570 });
    expect(s.stats.threadsPeak).toBe(2);
  });

  it("CompletableFuture on a dedicated pool runs the same pipeline on io-N threads", () => {
    const s = run({ style: "cfIo" });
    expect(req0(s)).toMatchObject({ status: "ok", doneAt: 570, callerBlockedMs: 0, combineOn: "io-3" });
  });
});

describe("a failing service, no fallback", () => {
  it("Future: get(orders) throws ExecutionException at 400 ms and prices keeps running unread", () => {
    const s = run({ style: "future", fault: "fail", target: "orders" });
    expect(req0(s)).toMatchObject({ status: "failed", doneAt: 400 });
    expect(req0(s).error).toContain("ExecutionException");
    expect(req0(s).skipped).toContain("combine");
    expect(span(s, "pool-thread-3", "prices")).toMatchObject({ end: 550, state: "ignored" });
  });

  it("CompletableFuture: thenCombine waits for both inputs, so the failure surfaces at 550 ms, wrapped in CompletionException", () => {
    const s = run({ style: "cfCommon", fault: "fail", target: "orders" });
    expect(req0(s)).toMatchObject({ status: "failed", doneAt: 550, skipped: ["combine"] });
    expect(req0(s).error).toContain("CompletionException");
    expect(req0(s).error).toContain("IOException");
  });

  it("CompletableFuture: a failed first stage skips every dependent stage", () => {
    const s = run({ style: "cfIo", fault: "fail", target: "user" });
    expect(req0(s)).toMatchObject({ status: "failed", doneAt: 100 });
    expect(req0(s).skipped).toEqual(["orders", "prices", "combine"]);
    expect(s.lanes.flatMap((l) => l.spans).some((p) => p.stage === "orders")).toBe(false);
  });

  it("sequential: the IOException itself reaches the caller and the later calls never start", () => {
    const s = run({ style: "sequential", fault: "fail", target: "orders" });
    expect(req0(s)).toMatchObject({ status: "failed", doneAt: 400, error: "IOException", skipped: ["prices", "combine"] });
  });
});

describe("fallbacks and timeouts", () => {
  it("exceptionally replaces a failed call and the pipeline carries on", () => {
    const s = run({ style: "cfIo", fault: "fail", target: "orders", timeout: true });
    expect(req0(s)).toMatchObject({ status: "degraded", doneAt: 570, fallbacks: ["orders"] });
  });

  it("a hang with no timeout never completes and holds its thread", () => {
    const s = run({ style: "cfIo", fault: "hang", target: "prices" });
    expect(req0(s).status).toBe("hung");
    expect(req0(s).doneAt).toBe(Infinity);
    expect(s.stats.threadsStuck).toBe(1);
    expect(span(s, "io-3", "prices")?.end).toBe(Infinity);
  });

  it("orTimeout fires 1 s after the call was created; the fallback and the combine run on the timer thread", () => {
    const s = run({ style: "cfIo", fault: "hang", target: "prices", timeout: true });
    expect(req0(s)).toMatchObject({ status: "degraded", doneAt: 1320, fallbacks: ["prices"], combineOn: "timer" });
    // The timeout completes the future, not the task: the hung call still holds its thread.
    expect(s.stats.threadsStuck).toBe(1);
  });

  it("get(1 s) on a Future times out 1 s after get() was called, later than orTimeout", () => {
    const s = run({ style: "future", fault: "hang", target: "prices", timeout: true });
    expect(req0(s)).toMatchObject({ status: "degraded", doneAt: 1520, callerBlockedMs: 1500 });
    expect(s.stats.threadsStuck).toBe(1);
  });

  it("a client timeout in sequential code ends the call itself and frees the thread", () => {
    const s = run({ style: "sequential", fault: "hang", target: "prices", timeout: true });
    expect(req0(s)).toMatchObject({ status: "degraded", doneAt: 1520 });
    expect(s.stats.threadsStuck).toBe(0);
  });

  it("a timed-out first stage hands its fallback on from the timer thread", () => {
    const s = run({ style: "cfIo", fault: "hang", target: "user", timeout: true });
    expect(req0(s)).toMatchObject({ status: "degraded", doneAt: 1270 });
  });
});

describe("load: 8 concurrent requests", () => {
  it("a dedicated pool keeps every request at 570 ms and leaves the common pool free", () => {
    const s = run({ style: "cfIo", load: true });
    expect(s.requests).toHaveLength(8);
    expect(s.requests.every((r) => r.status === "ok" && r.doneAt - r.arrivedAt === 570)).toBe(true);
    expect(s.stats.psMs).toBe(ALONE_PS_MS);
    expect(s.stats.queueWaitMaxMs).toBe(0);
  });

  it("blocking I/O on the common pool queues requests and starves other common-pool work", () => {
    const io = run({ style: "cfIo", load: true });
    const common = run({ style: "cfCommon", load: true });
    expect(common.stats.latencyMaxMs).toBeGreaterThan(2 * io.stats.latencyMaxMs);
    expect(common.stats.queueWaitMaxMs).toBeGreaterThan(500);
    expect(common.stats.psMs!).toBeGreaterThan(ALONE_PS_MS * 3);
    expect(common.stats.threadsPeak).toBe(3);
  });

  it("Future + get() holds a request thread per request on top of the pool threads", () => {
    const s = run({ style: "future", load: true });
    expect(s.stats.threadsPeak).toBeGreaterThan(16);
  });

  it("hung calls on the common pool take every worker: without a timeout nothing finishes, not even the parallel stream", () => {
    const s = run({ style: "cfCommon", load: true, fault: "hang", target: "prices" });
    expect(s.requests.every((r) => r.status === "hung")).toBe(true);
    expect(s.stats.threadsStuck).toBe(3);
    expect(s.stats.psMs).toBe(Infinity);
  });

  it("with orTimeout the requests still answer with fallbacks, but the workers stay stuck", () => {
    const s = run({ style: "cfCommon", load: true, fault: "hang", target: "prices", timeout: true });
    expect(s.requests.every((r) => r.status === "degraded")).toBe(true);
    expect(s.stats.threadsStuck).toBe(3);
    expect(s.stats.psMs).toBe(Infinity);
  });
});

describe("determinism and presets", () => {
  it("gives the same result every run", () => {
    const c: CfConfig = { ...DEFAULT_CONFIG, style: "cfCommon", load: true, fault: "fail", target: "prices", timeout: true };
    expect(JSON.stringify(runScenario(c))).toBe(JSON.stringify(runScenario(c)));
  });

  it("every preset runs and tells a story", () => {
    for (const p of Object.values(PRESETS)) {
      const s = runScenario({ ...DEFAULT_CONFIG, ...p });
      expect(s.story.length).toBeGreaterThan(0);
      expect(Number.isFinite(s.axisMs)).toBe(true);
    }
  });

  it("story names the wrapped cause for a CompletableFuture failure", () => {
    const s = run({ style: "cfCommon", fault: "fail", target: "orders" });
    expect(s.story.join(" ")).toMatch(/waits for both/);
  });
});

describe("exception propagation steps", () => {
  it("a throwing supplier is stored wrapped; a manual completeExceptionally is not, until the next stage", async () => {
    const { exceptionSteps, CHAIN } = await import("@/lib/sim/java-completable-future");
    const thrown = exceptionSteps("throws");
    const manual = exceptionSteps("manual");
    expect(thrown[0].holds).toContain("CompletionException");
    expect(manual[0].holds).toBe("IOException");
    expect(manual[1].holds).toContain("CompletionException");
    for (const steps of [thrown, manual]) {
      expect(steps.at(-1)!.states).toEqual(["ran", "skipped", "skipped", "ran", "recovered", "ran", "ran"]);
      expect(steps.every((st) => st.states.length === CHAIN.length)).toBe(true);
    }
  });
});

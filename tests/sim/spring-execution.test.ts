import { describe, expect, it } from "vitest";
import {
  CONTEXTS,
  DEFAULT_INPUTS,
  POOL_THREAD,
  REQUEST_THREAD,
  SCHEDULER_THREAD,
  ambient,
  failsButSaved,
  isSilent,
  run,
  selfInvocationApplies,
  totalSteps,
  type ContextId,
  type Inputs,
} from "@/lib/sim/spring-execution";

const go = (context: ContextId, over: Partial<Inputs> = {}) => run({ ...DEFAULT_INPUTS, context, ...over });

describe("a failing inline call", () => {
  it("shares the caller's thread and transaction, so it rolls the order back and the caller sees it", () => {
    const o = go("request");
    expect(o.workThread).toBe(REQUEST_THREAD);
    expect(o.insideCallersTx).toBe(true);
    expect(o.orderSaved).toBe(false);
    expect(o.callerSees).toBe("throws");
    expect(o.sink).toBe("caller");
    expect(o.steps.at(-2)?.tx).toBe("rolled-back");
  });

  it("treats a synchronous @EventListener the same way", () => {
    const o = go("event-sync");
    expect(o).toMatchObject({ insideCallersTx: true, orderSaved: false, callerSees: "throws", sink: "caller" });
  });
});

describe("@Async", () => {
  it("runs a void method on a pool thread outside the transaction, logging the failure and saving the order", () => {
    const o = go("async-void");
    expect(o).toMatchObject({ workThread: POOL_THREAD, otherThread: true, insideCallersTx: false });
    expect(o).toMatchObject({ orderSaved: true, callerSees: "returns-normally", sink: "async-handler" });
    expect(isSilent(o)).toBe(true);
  });

  it("treats @EventListener + @Async like an @Async void method", () => {
    expect(go("async-event")).toMatchObject({ sink: "async-handler", orderSaved: true, callerSees: "returns-normally" });
  });

  it("loses a CompletableFuture failure the caller never reads", () => {
    const o = go("async-future", { observe: "ignore" });
    expect(o).toMatchObject({ sink: "future-lost", orderSaved: true, callerSees: "returns-normally" });
    expect(isSilent(o)).toBe(true);
  });

  it("lets .exceptionally() handle the failure without touching the order", () => {
    expect(go("async-future", { observe: "handle" })).toMatchObject({ sink: "future", orderSaved: true, callerSees: "returns-normally" });
  });

  it("rolls the order back when the caller blocks on future.get() inside the transaction", () => {
    const o = go("async-future", { observe: "get" });
    expect(o).toMatchObject({ sink: "future", orderSaved: false, callerSees: "throws", otherThread: true });
  });

  it("changes nothing when the work succeeds, whatever the observer does", () => {
    for (const observe of ["ignore", "handle", "get"] as const) {
      expect(go("async-future", { fails: false, observe })).toMatchObject({ sink: "none", orderSaved: true, callerSees: "returns-normally" });
    }
  });
});

describe("self-invocation", () => {
  it("only matters for the proxy-based @Async methods", () => {
    expect(CONTEXTS.filter(selfInvocationApplies)).toEqual(["async-void", "async-future"]);
  });

  it("makes @Async run inline, so a failure rolls back the caller", () => {
    for (const context of ["async-void", "async-future"] as const) {
      const o = go(context, { selfInvocation: true });
      expect(o.proxyBypassed).toBe(true);
      expect(o).toMatchObject({ effective: "request", workThread: REQUEST_THREAD, otherThread: false, orderSaved: false, callerSees: "throws" });
    }
  });

  it("is ignored for contexts that do not go through a bean proxy", () => {
    const o = go("scheduled", { selfInvocation: true });
    expect(o.proxyBypassed).toBe(false);
    expect(o.workThread).toBe(SCHEDULER_THREAD);
  });
});

describe("@Scheduled", () => {
  it("has no caller and no transaction, logs the failure and keeps the schedule", () => {
    const o = go("scheduled");
    expect(o).toMatchObject({ callerSees: "no-caller", orderSaved: null, insideCallersTx: false, sink: "scheduler-handler" });
    expect(o.steps.every((s) => s.tx === "none")).toBe(true);
    expect(o.steps.at(-1)?.text).toMatch(/next run still fires/);
  });
});

describe("after-commit hooks", () => {
  it("cannot roll back, but the exception still reaches the caller from commit()", () => {
    for (const context of ["event-after-commit", "sync-after-commit"] as const) {
      const o = go(context);
      expect(o).toMatchObject({ orderSaved: true, callerSees: "throws", sink: "caller-after-commit", insideCallersTx: false, workThread: REQUEST_THREAD });
      expect(failsButSaved(o)).toBe(true);
      expect(o.steps.every((s) => s.tx !== "rolled-back")).toBe(true);
    }
  });

  it("only logs a failure from afterCompletion()", () => {
    const o = go("sync-after-completion");
    expect(o).toMatchObject({ orderSaved: true, callerSees: "returns-normally", sink: "tx-log" });
    expect(failsButSaved(o)).toBe(false);
  });
});

describe("every context", () => {
  it("only ever rolls back when the failure reaches the transaction's own stack", () => {
    for (const context of CONTEXTS) {
      for (const observe of ["ignore", "handle", "get"] as const) {
        const o = go(context, { observe });
        if (o.orderSaved === false) expect(o.callerSees, `${context} ${observe}`).toBe("throws");
        if (o.insideCallersTx) expect(o.orderSaved).toBe(false);
      }
    }
  });

  it("commits and reports no sink when the work succeeds", () => {
    for (const context of CONTEXTS) {
      const o = go(context, { fails: false });
      expect(o.sink, context).toBe("none");
      expect(o.orderSaved === null || o.orderSaved, context).toBe(true);
      expect(o.callerSees, context).not.toBe("throws");
    }
  });

  it("describes the steps in order, ending on the reported transaction state", () => {
    for (const context of CONTEXTS) {
      const inputs = { ...DEFAULT_INPUTS, context };
      expect(totalSteps(inputs)).toBe(run(inputs).steps.length);
      expect(run(inputs).steps.length, context).toBeGreaterThan(1);
    }
  });
});

describe("ambient thread-bound context", () => {
  it("is fully available on the request thread", () => {
    expect(ambient("request", false)).toEqual({ request: "yes", security: "yes", mdc: "yes", tx: "yes" });
  });

  it("is missing on a pool thread until a TaskDecorator copies it, and a transaction is never copied", () => {
    expect(ambient("async-void", false)).toEqual({ request: "no", security: "no", mdc: "no", tx: "no" });
    expect(ambient("async-void", true)).toEqual({ request: "yes", security: "yes", mdc: "yes", tx: "no" });
  });

  it("is never there for a scheduled job, decorator or not", () => {
    expect(ambient("scheduled", true)).toEqual({ request: "no", security: "no", mdc: "no", tx: "no" });
  });

  it("leaves a finished transaction bound but stale in after-commit callbacks", () => {
    expect(ambient("event-after-commit", false).tx).toBe("stale");
  });
});

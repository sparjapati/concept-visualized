import { describe, expect, it } from "vitest";
import {
  compensationTarget,
  initialSagaSimState,
  orderStatus,
  sagaReducer,
  sagaStateLabel,
  type SagaSimAction,
  type SagaSimState,
} from "@/components/sims/saga/state";
import { ORCHESTRATOR } from "@/lib/sim/saga";
import { TIMEOUT_SCAN_SQL } from "@/app/concepts/saga-pattern/content";

function run(state: SagaSimState, ...actions: SagaSimAction[]): SagaSimState {
  return actions.reduce(sagaReducer, state);
}

describe("sagaReducer", () => {
  it("starts as a fresh orchestrated checkout with nothing failing", () => {
    const s = initialSagaSimState();
    expect(s.mode).toBe("orchestration");
    expect(s.failAt).toBeNull();
    expect(s.saga.log).toEqual([]);
    expect(sagaStateLabel(s.saga)).toBe("STARTED");
    expect(orderStatus(s.saga)).toBe("PENDING");
  });

  it("next advances one move and remembers where that move's messages start", () => {
    const s = run(initialSagaSimState(), { type: "next" }, { type: "next" }, { type: "next" });
    expect(s.saga.log).toHaveLength(3);
    expect(s.lastMoveFrom).toBe(2);
  });

  it("changing mode, fail-at or compensation fault restarts the run", () => {
    const moved = run(initialSagaSimState(), { type: "next" }, { type: "next" });
    for (const action of [
      { type: "setMode", mode: "choreography" },
      { type: "setFailAt", failAt: "payment" },
    ] as SagaSimAction[]) {
      const s = sagaReducer(moved, action);
      expect(s.saga.log).toEqual([]);
      expect(s.playing).toBe(false);
    }
    const withFault = run(moved, { type: "setFailAt", failAt: "payment" }, { type: "next" }, { type: "setCompFault", fault: "persistent" });
    expect(withFault.saga.log).toEqual([]);
    expect(withFault.saga.compensationFault).toEqual({ stepId: "inventory", persistent: true });
  });

  it("the compensation fault targets the latest undoable step before a permanent failure", () => {
    expect(compensationTarget("payment")).toBe("inventory");
    expect(compensationTarget("inventory")).toBe("order");
    expect(compensationTarget("order")).toBeNull();
    expect(compensationTarget("shipping")).toBeNull();
    expect(compensationTarget(null)).toBeNull();
    // A fault with no target is kept as the reader's choice but not applied.
    const s = run(initialSagaSimState(), { type: "setCompFault", fault: "persistent" }, { type: "setFailAt", failAt: "shipping" });
    expect(s.saga.compensationFault).toBeNull();
  });

  it("runToEnd finishes and stops playing; next on a finished saga changes nothing", () => {
    const done = run(initialSagaSimState(), { type: "setPlaying", on: true }, { type: "runToEnd" });
    expect(done.saga.phase).toBe("committed");
    expect(done.playing).toBe(false);
    expect(sagaReducer(done, { type: "next" })).toBe(done);
    expect(sagaStateLabel(done.saga)).toBe("COMPLETED");
    expect(orderStatus(done.saga)).toBe("CONFIRMED");
  });

  it("names the saga states the way a saga table would", () => {
    let s = run(initialSagaSimState(), { type: "setFailAt", failAt: "payment" });
    const seen: string[] = [];
    while (s.saga.phase !== "aborted") {
      s = sagaReducer(s, { type: "next" });
      seen.push(sagaStateLabel(s.saga));
    }
    expect(seen).toContain("STOCK_RESERVED");
    expect(seen).toContain("PAYMENT_PENDING");
    expect(seen).toContain("COMPENSATING");
    expect(seen.at(-1)).toBe("COMPENSATED");
    expect(orderStatus(s.saga)).toBe("CANCELLED");
    const stuck = run(initialSagaSimState(), { type: "setFailAt", failAt: "payment" }, { type: "setCompFault", fault: "persistent" }, { type: "runToEnd" });
    expect(sagaStateLabel(stuck.saga)).toBe("COMPENSATION_FAILED");
  });

  it("a first-step failure ends in FAILED, a terminal state the timeout scanner skips", () => {
    const s = run(initialSagaSimState(), { type: "setFailAt", failAt: "order" }, { type: "runToEnd" });
    expect(s.saga.phase).toBe("aborted");
    expect(sagaStateLabel(s.saga)).toBe("FAILED");
    expect(TIMEOUT_SCAN_SQL).toContain("'FAILED'");
  });

  it("crash stops the run until the orchestrator restarts, which re-sends the in-flight command", () => {
    const crashed = run(initialSagaSimState(), { type: "preset", preset: "crash" });
    expect(crashed.saga.crashed).toBe(true);
    expect(crashed.saga.inFlight?.stepId).toBe("payment");
    expect(sagaReducer(crashed, { type: "next" }).saga).toBe(crashed.saga);
    const restarted = sagaReducer(crashed, { type: "recover" });
    expect(restarted.saga.log.at(-1)).toMatchObject({ from: ORCHESTRATOR, label: "Charge card (re-sent)" });
    expect(restarted.lastMoveFrom).toBe(crashed.saga.log.length);
    expect(sagaReducer(restarted, { type: "runToEnd" }).saga.phase).toBe("committed");
  });

  it("crash does nothing in choreography", () => {
    const s = run(initialSagaSimState(), { type: "setMode", mode: "choreography" }, { type: "next" });
    expect(sagaReducer(s, { type: "crash" })).toBe(s);
  });

  it("presets set up the scenario the prose describes and play it from the start", () => {
    const declined = run(initialSagaSimState(), { type: "next" }, { type: "preset", preset: "declined" });
    expect(declined.failAt).toBe("payment");
    expect(declined.saga.log).toEqual([]);
    expect(declined.playing).toBe(true);
    expect(sagaReducer(declined, { type: "runToEnd" }).saga.phase).toBe("aborted");
    const end = (s: SagaSimState) => sagaReducer(s, { type: "runToEnd" }).saga;
    expect(end(run(initialSagaSimState(), { type: "preset", preset: "success" })).phase).toBe("committed");
    const retries = end(run(initialSagaSimState(), { type: "preset", preset: "shipping-retry" }));
    expect(retries.phase).toBe("committed");
    expect(retries.attempts.shipping).toBeGreaterThan(1);
    const healed = end(run(initialSagaSimState(), { type: "preset", preset: "compensation-retry" }));
    expect(healed.phase).toBe("aborted");
    expect(healed.compensationAttempts.inventory).toBeGreaterThan(1);
    expect(end(run(initialSagaSimState(), { type: "preset", preset: "compensation-stuck" })).phase).toBe("compensation-failed");
    const chor = run(initialSagaSimState(), { type: "preset", preset: "choreography-declined" });
    expect(chor.mode).toBe("choreography");
    expect(end(chor).phase).toBe("aborted");
    const crashed = run(initialSagaSimState(), { type: "preset", preset: "crash" });
    expect(crashed.playing).toBe(false);
  });

  it("reset restarts the run but keeps the reader's settings", () => {
    const s = run(initialSagaSimState(), { type: "setFailAt", failAt: "payment" }, { type: "runToEnd" }, { type: "reset" });
    expect(s.saga.log).toEqual([]);
    expect(s.failAt).toBe("payment");
  });
});

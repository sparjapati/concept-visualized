import { describe, expect, it } from "vitest";
import {
  FAULTY_PARTICIPANT,
  initialTwoPhaseSimState,
  twoPhaseReducer,
  type TwoPhaseSimAction,
  type TwoPhaseSimState,
} from "@/components/sims/two-phase-commit/state";
import { isBlocked, isDone, outcome } from "@/lib/sim/two-phase-commit";

function run(state: TwoPhaseSimState, ...actions: TwoPhaseSimAction[]): TwoPhaseSimState {
  return actions.reduce(twoPhaseReducer, state);
}

describe("twoPhaseReducer", () => {
  it("starts on a fresh, fault-free transaction, not playing", () => {
    const s = initialTwoPhaseSimState();
    expect(s.participantFault).toBe("none");
    expect(s.coordinatorFault).toBe("none");
    expect(s.playing).toBe(false);
    expect(s.txn.log).toEqual([]);
    expect(FAULTY_PARTICIPANT).toBe("Payment");
  });

  it("next makes one move and remembers where that move's messages start", () => {
    const s = run(initialTwoPhaseSimState(), { type: "next" }, { type: "next" });
    expect(s.txn.log).toHaveLength(4);
    expect(s.lastMoveFrom).toBe(2);
  });

  it("changing a fault starts a fresh transaction with it on Payment", () => {
    const s = run(initialTwoPhaseSimState(), { type: "next" }, { type: "setParticipantFault", fault: "vote-no" });
    expect(s.txn.log).toEqual([]);
    expect(s.txn.participants.find((p) => p.name === "Payment")?.fault).toBe("vote-no");
    const c = run(s, { type: "setCoordinatorFault", fault: "crash-before-log" });
    expect(c.participantFault).toBe("vote-no");
    expect(c.txn.coordinator.fault).toBe("crash-before-log");
  });

  it("runToEnd finishes the transaction and stops playing", () => {
    const s = run(initialTwoPhaseSimState(), { type: "setPlaying", on: true }, { type: "runToEnd" });
    expect(isDone(s.txn)).toBe(true);
    expect(outcome(s.txn)).toBe("commit");
    expect(s.playing).toBe(false);
  });

  it("playing stops by itself when the coordinator crashes and the participants block", () => {
    let s = run(initialTwoPhaseSimState(), { type: "setCoordinatorFault", fault: "crash-before-log" }, { type: "setPlaying", on: true });
    for (let i = 0; i < 10; i++) s = run(s, { type: "next" });
    expect(isBlocked(s.txn)).toBe(true);
    expect(s.playing).toBe(false);
    expect(run(s, { type: "setPlaying", on: true }).playing).toBe(false);
  });

  it("recoverCoordinator unblocks a blocked transaction", () => {
    const s = run(initialTwoPhaseSimState(), { type: "preset", preset: "coordinator-after-log" });
    expect(isBlocked(s.txn)).toBe(true);
    const r = run(s, { type: "recoverCoordinator" }, { type: "runToEnd" });
    expect(outcome(r.txn)).toBe("commit");
  });

  it("coordinator presets stop blocked; participant presets start playing from scratch", () => {
    const blocked = run(initialTwoPhaseSimState(), { type: "preset", preset: "coordinator-before-log" });
    expect(isBlocked(blocked.txn)).toBe(true);
    expect(blocked.playing).toBe(false);
    expect(blocked.coordinatorFault).toBe("crash-before-log");

    const no = run(blocked, { type: "preset", preset: "vote-no" });
    expect(no.participantFault).toBe("vote-no");
    expect(no.coordinatorFault).toBe("none");
    expect(no.txn.log).toEqual([]);
    expect(no.playing).toBe(true);
  });

  it("reset keeps the chosen faults", () => {
    const s = run(initialTwoPhaseSimState(), { type: "setParticipantFault", fault: "crash-after-vote" }, { type: "next" }, { type: "reset" });
    expect(s.txn.log).toEqual([]);
    expect(s.participantFault).toBe("crash-after-vote");
  });

  it("returns the same state when nothing changes", () => {
    const s = initialTwoPhaseSimState();
    expect(run(s, { type: "recoverCoordinator" })).toBe(s);
    expect(run(s, { type: "setPlaying", on: false })).toBe(s);
  });
});

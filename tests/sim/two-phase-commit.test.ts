import { describe, expect, it } from "vitest";
import {
  COORDINATOR,
  DEFAULT_PARTICIPANTS,
  combinedAvailability,
  createTransaction,
  describeMessage,
  isBlocked,
  isDone,
  locksHeld,
  next,
  outcome,
  phaseOf,
  recoverCoordinator,
  type CoordinatorFault,
  type ParticipantFault,
  type TwoPhaseState,
} from "@/lib/sim/two-phase-commit";

/** Steps until nothing changes any more (done, or blocked on the coordinator). */
function runToStop(s: TwoPhaseState, limit = 50): TwoPhaseState {
  for (let i = 0; i < limit; i++) {
    const moved = next(s);
    if (moved === s) return s;
    s = moved;
  }
  throw new Error("did not stop");
}

function steps(s: TwoPhaseState, n: number): TwoPhaseState {
  for (let i = 0; i < n; i++) s = next(s);
  return s;
}

const participant = (s: TwoPhaseState, name: string) => s.participants.find((p) => p.name === name)!;

describe("two-phase commit", () => {
  it("starts with three idle participants holding no locks", () => {
    const s = createTransaction();
    expect(DEFAULT_PARTICIPANTS).toEqual(["Order", "Inventory", "Payment"]);
    expect(s.participants.map((p) => p.name)).toEqual(["Order", "Inventory", "Payment"]);
    expect(s.participants.every((p) => p.status === "idle" && !p.locks && p.up)).toBe(true);
    expect(s.coordinator).toMatchObject({ up: true, decision: null, loggedDecision: null });
    expect(phaseOf(s)).toBe("prepare");
    expect(outcome(s)).toBeNull();
  });

  it("a participant that votes YES has written its prepare record and holds its locks", () => {
    const s = next(createTransaction());
    expect(participant(s, "Order")).toMatchObject({ status: "prepared", vote: "yes", prepareRecord: true, locks: true });
    expect(s.log.map((m) => m.kind)).toEqual(["prepare", "yes"]);
    expect(s.log[0]).toMatchObject({ from: COORDINATOR, to: "Order" });
    expect(locksHeld(s)).toBe(1);
  });

  it("all YES: logs COMMIT before telling anyone, then everyone commits and releases locks", () => {
    let s = steps(createTransaction(), 3);
    expect(locksHeld(s)).toBe(3);
    s = next(s);
    expect(s.coordinator.loggedDecision).toBe("commit");
    expect(s.participants.every((p) => p.status === "prepared")).toBe(true);
    expect(phaseOf(s)).toBe("decision");
    s = runToStop(s);
    expect(isDone(s)).toBe(true);
    expect(outcome(s)).toBe("commit");
    expect(s.participants.every((p) => p.status === "committed" && !p.locks && p.acked)).toBe(true);
    expect(s.log.at(-1)?.kind).toBe("forget");
  });

  it("any NO: aborts everyone and releases the locks of those who prepared", () => {
    let s = createTransaction({ faults: { Payment: "vote-no" } });
    s = steps(s, 3);
    expect(participant(s, "Payment")).toMatchObject({ status: "refused", vote: "no", locks: false });
    expect(locksHeld(s)).toBe(2);
    s = runToStop(s);
    expect(outcome(s)).toBe("abort");
    expect(s.coordinator.loggedDecision).toBeNull(); // presumed abort: aborts aren't logged
    expect(s.participants.every((p) => p.status === "aborted" && !p.locks && p.acked)).toBe(true);
  });

  it("a NO stops the prepare round early; participants never asked still get ABORT", () => {
    let s = createTransaction({ faults: { Order: "vote-no" } });
    s = runToStop(s);
    expect(s.log.filter((m) => m.kind === "prepare")).toHaveLength(1);
    expect(s.participants.every((p) => p.status === "aborted")).toBe(true);
  });

  it("a participant crashing before it votes: the coordinator times out and aborts", () => {
    let s = createTransaction({ faults: { Payment: "crash-before-vote" } });
    s = steps(s, 3);
    expect(participant(s, "Payment")).toMatchObject({ up: false, vote: null, prepareRecord: false, locks: false });
    s = next(s);
    expect(s.log.some((m) => m.kind === "timeout")).toBe(true);
    s = runToStop(s);
    expect(outcome(s)).toBe("abort");
    expect(participant(s, "Payment")).toMatchObject({ up: true, status: "aborted", acked: true });
    expect(locksHeld(s)).toBe(0);
  });

  it("a participant crashing after voting YES stays prepared (locks held) and commits on recovery", () => {
    let s = createTransaction({ faults: { Payment: "crash-after-vote" } });
    s = steps(s, 3);
    expect(participant(s, "Payment")).toMatchObject({ up: false, status: "prepared", prepareRecord: true, locks: true });
    // decision + announcing to the two live participants + the failed delivery to Payment
    s = steps(s, 4);
    expect(outcome(s)).toBeNull();
    expect(participant(s, "Order").status).toBe("committed");
    expect(participant(s, "Payment")).toMatchObject({ up: false, status: "prepared", locks: true, acked: false });
    expect(s.log.at(-1)?.kind).toBe("undelivered");
    s = next(s); // restarts, finds the prepare record, still in doubt, asks
    expect(participant(s, "Payment")).toMatchObject({ up: true, status: "prepared", locks: true });
    expect(s.log.at(-1)?.kind).toBe("ask");
    s = runToStop(s);
    expect(outcome(s)).toBe("commit");
    expect(participant(s, "Payment")).toMatchObject({ status: "committed", locks: false, acked: true });
  });

  it("a participant crashing after receiving COMMIT re-applies it idempotently on restart", () => {
    let s = createTransaction({ faults: { Payment: "crash-after-commit" } });
    s = runToStop(s);
    expect(outcome(s)).toBe("commit");
    const payment = participant(s, "Payment");
    expect(payment).toMatchObject({ status: "committed", up: true, acked: true });
    expect(payment.applied).toBe(1);
    expect(s.log.some((m) => m.kind === "reapply")).toBe(true);
  });

  it("coordinator crashing before logging the decision blocks the prepared participants", () => {
    let s = createTransaction({ coordinatorFault: "crash-before-log" });
    s = runToStop(s);
    expect(s.coordinator.up).toBe(false);
    expect(s.coordinator.loggedDecision).toBeNull();
    expect(isBlocked(s)).toBe(true);
    expect(phaseOf(s)).toBe("blocked");
    expect(locksHeld(s)).toBe(3);
    expect(next(s)).toBe(s);
    // recovery: nothing in the log, so presumed abort
    s = recoverCoordinator(s);
    expect(isBlocked(s)).toBe(false);
    expect(s.log.at(-1)?.kind).toBe("presumed-abort");
    s = runToStop(s);
    expect(outcome(s)).toBe("abort");
    expect(locksHeld(s)).toBe(0);
  });

  it("coordinator crashing after logging COMMIT blocks, then replays COMMIT on recovery", () => {
    let s = createTransaction({ coordinatorFault: "crash-after-log" });
    s = runToStop(s);
    expect(isBlocked(s)).toBe(true);
    expect(s.coordinator.loggedDecision).toBe("commit");
    expect(s.participants.every((p) => p.status === "prepared" && p.locks)).toBe(true);
    s = recoverCoordinator(s);
    expect(s.log.at(-1)?.kind).toBe("replay");
    s = runToStop(s);
    expect(outcome(s)).toBe("commit");
    expect(s.participants.every((p) => p.status === "committed")).toBe(true);
  });

  it("a coordinator crash after a NO also blocks those who voted YES, then presumes abort", () => {
    let s = createTransaction({ faults: { Payment: "vote-no" }, coordinatorFault: "crash-after-log" });
    s = runToStop(s);
    expect(isBlocked(s)).toBe(true);
    expect(locksHeld(s)).toBe(2);
    s = runToStop(recoverCoordinator(s));
    expect(outcome(s)).toBe("abort");
  });

  it("recovering a coordinator that is up, or stepping a finished transaction, changes nothing", () => {
    const fresh = createTransaction();
    expect(recoverCoordinator(fresh)).toBe(fresh);
    const done = runToStop(fresh);
    expect(next(done)).toBe(done);
  });

  it("never mutates the state it is given", () => {
    let s = createTransaction({ faults: { Payment: "crash-after-vote" }, coordinatorFault: "crash-after-log" });
    for (let i = 0; i < 20; i++) {
      const before = JSON.stringify(s);
      const moved = next(s);
      expect(JSON.stringify(s)).toBe(before);
      s = moved === s ? recoverCoordinator(s) : moved;
    }
  });

  it("takes custom participant names and rejects faults for unknown ones", () => {
    const s = createTransaction({ participants: ["A", "B"] });
    expect(s.participants.map((p) => p.name)).toEqual(["A", "B"]);
    expect(() => createTransaction({ participants: ["A"], faults: { B: "vote-no" } })).toThrow();
    expect(() => createTransaction({ participants: [] })).toThrow();
  });
});

describe("combinedAvailability", () => {
  it("multiplies availability down: five services at 99.9% give about 99.5%", () => {
    expect(combinedAvailability(0.999, 5)).toBeCloseTo(0.995, 3);
    expect(combinedAvailability(0.999, 1)).toBe(0.999);
  });
});

describe("message log lines", () => {
  const PARTICIPANT_FAULTS: ParticipantFault[] = ["none", "vote-no", "crash-before-vote", "crash-after-vote", "crash-after-commit"];
  const COORDINATOR_FAULTS: CoordinatorFault[] = ["none", "crash-before-log", "crash-after-log"];

  it("formats a message as 'from → to: label', or 'who label' for something a node does on its own", () => {
    expect(describeMessage({ from: "Coordinator", to: "Order", kind: "prepare", label: "PREPARE T" })).toBe("Coordinator → Order: PREPARE T");
    expect(describeMessage({ from: "Coordinator", to: "Coordinator", kind: "forget", label: "forgets T" })).toBe("Coordinator forgets T");
  });

  it("every line fits one row of the sim's log (48 characters) in every fault combination", () => {
    for (const pf of PARTICIPANT_FAULTS) {
      for (const cf of COORDINATOR_FAULTS) {
        for (const faulty of DEFAULT_PARTICIPANTS) {
          let s = createTransaction({ faults: { [faulty]: pf }, coordinatorFault: cf });
          for (let i = 0; i < 40 && !isDone(s); i++) {
            const moved = next(s);
            s = moved === s ? recoverCoordinator(s) : moved;
          }
          expect(isDone(s), `${faulty}/${pf}/${cf}`).toBe(true);
          for (const m of s.log) {
            const line = describeMessage(m);
            expect(line.length, `${faulty}/${pf}/${cf}: ${line}`).toBeLessThanOrEqual(48);
          }
        }
      }
    }
  });
});

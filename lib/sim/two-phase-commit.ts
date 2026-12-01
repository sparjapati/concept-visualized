/**
 * Two-Phase Commit: one coordinator and N participants agreeing to commit or abort transaction T.
 *
 * Phase 1 (prepare): the coordinator asks each participant in turn; a participant does its work,
 * takes its locks, durably writes a prepare record and votes YES, or votes NO. Phase 2 (decision):
 * all YES → the coordinator durably logs COMMIT (the moment T commits) and tells everyone; any NO
 * or a timeout → ABORT. Presumed abort: aborts are never logged, so a coordinator that restarts
 * with no decision in its log answers ABORT.
 *
 * Pure and immutable: `next(state)` makes one move and returns a new state, or the same object
 * when nothing can move (finished, or blocked on a crashed coordinator until `recoverCoordinator`).
 */

export type Decision = "commit" | "abort";

/** What one participant does wrong, if anything. */
export type ParticipantFault =
  | "none"
  | "vote-no"
  /** Gets PREPARE, starts its work, crashes before voting (its unprepared work rolls back). */
  | "crash-before-vote"
  /** Writes its prepare record, votes YES, then crashes before the decision arrives. */
  | "crash-after-vote"
  /** Receives COMMIT, applies it, crashes before acknowledging. */
  | "crash-after-commit";

/** When the coordinator crashes, if at all: once every vote is in (or a NO / timeout settles it). */
export type CoordinatorFault = "none" | "crash-before-log" | "crash-after-log";

export type ParticipantStatus =
  /** Not prepared: never asked, or crashed before voting. */
  | "idle"
  /** Voted YES: in doubt, holding its locks until it hears the decision. */
  | "prepared"
  /** Voted NO and rolled its own work back. */
  | "refused"
  | "committed"
  | "aborted";

export type Participant = {
  name: string;
  fault: ParticipantFault;
  status: ParticipantStatus;
  up: boolean;
  locks: boolean;
  /** Durable record that it voted YES, so it comes back still prepared after a crash. */
  prepareRecord: boolean;
  vote: "yes" | "no" | null;
  acked: boolean;
  /** Times the commit changed its data; re-applying from the log keeps this at 1. */
  applied: number;
  /** Its fault has already fired, so a restart doesn't crash it again. */
  faulted: boolean;
};

export type Coordinator = {
  up: boolean;
  /** The decision it is announcing; lost if it crashes (only the logged one survives). */
  decision: Decision | null;
  /** The decision in its durable log. Presumed abort: only COMMIT is ever written. */
  loggedDecision: Decision | null;
  fault: CoordinatorFault;
  faulted: boolean;
};

export type MessageKind =
  | "prepare"
  | "yes"
  | "no"
  | "crash"
  | "timeout"
  | "log-commit"
  | "decide-abort"
  | "commit"
  | "abort"
  | "ack"
  | "undelivered"
  | "restart"
  | "ask"
  | "reapply"
  | "presumed-abort"
  | "replay"
  | "forget";

/** `from === to` is something a node does on its own (a crash, a log write, a restart). */
export type TwoPhaseMessage = { from: string; to: string; kind: MessageKind; label: string };

type Stage =
  | { name: "prepare"; index: number }
  | { name: "timeout"; waitingOn: string }
  | { name: "decide" }
  /** The coordinator is down: nothing moves until it is recovered. */
  | { name: "down" }
  | { name: "announce"; index: number }
  /** Participants that never acknowledged come back and settle. */
  | { name: "recover" }
  | { name: "forget" }
  | { name: "done" };

export type TwoPhaseState = {
  participants: Participant[];
  coordinator: Coordinator;
  stage: Stage;
  log: TwoPhaseMessage[];
};

export const COORDINATOR = "Coordinator";
export const DEFAULT_PARTICIPANTS = ["Order", "Inventory", "Payment"] as const;

export type TransactionOptions = {
  participants?: readonly string[];
  faults?: Record<string, ParticipantFault>;
  coordinatorFault?: CoordinatorFault;
};

export function createTransaction(opts: TransactionOptions = {}): TwoPhaseState {
  const names = opts.participants ?? DEFAULT_PARTICIPANTS;
  if (names.length === 0) throw new Error("2PC needs at least one participant");
  const faults = opts.faults ?? {};
  for (const name of Object.keys(faults)) {
    if (!names.includes(name)) throw new Error(`fault for unknown participant: ${name}`);
  }
  return {
    participants: names.map((name) => ({
      name,
      fault: faults[name] ?? "none",
      status: "idle",
      up: true,
      locks: false,
      prepareRecord: false,
      vote: null,
      acked: false,
      applied: 0,
      faulted: false,
    })),
    coordinator: { up: true, decision: null, loggedDecision: null, fault: opts.coordinatorFault ?? "none", faulted: false },
    stage: { name: "prepare", index: 0 },
    log: [],
  };
}

const msg = (from: string, to: string, kind: MessageKind, label: string): TwoPhaseMessage => ({ from, to, kind, label });
const self = (who: string, kind: MessageKind, label: string) => msg(who, who, kind, label);

function withParticipant(s: TwoPhaseState, index: number, patch: Partial<Participant>): Participant[] {
  return s.participants.map((p, i) => (i === index ? { ...p, ...patch } : p));
}

/** Apply a decision a live participant has just heard. Committing twice changes the data once. */
function apply(p: Participant, decision: Decision): Partial<Participant> {
  return decision === "commit"
    ? { status: "committed", locks: false, applied: p.status === "committed" ? p.applied : p.applied + 1 }
    : { status: "aborted", locks: false };
}

function stepPrepare(s: TwoPhaseState, index: number): TwoPhaseState {
  const p = s.participants[index];
  const prepare = msg(COORDINATOR, p.name, "prepare", "PREPARE T");
  const after = (stage: Stage, patch: Partial<Participant>, ...more: TwoPhaseMessage[]): TwoPhaseState => ({
    ...s,
    participants: withParticipant(s, index, patch),
    stage,
    log: [...s.log, prepare, ...more],
  });
  const following: Stage = index + 1 < s.participants.length ? { name: "prepare", index: index + 1 } : { name: "decide" };

  switch (p.fault) {
    case "vote-no":
      return after({ name: "decide" }, { status: "refused", vote: "no", faulted: true }, msg(p.name, COORDINATOR, "no", "VOTE NO"));
    case "crash-before-vote":
      return after(
        { name: "timeout", waitingOn: p.name },
        { up: false, faulted: true },
        self(p.name, "crash", "crashes before voting: work rolls back"),
      );
    case "crash-after-vote":
      return after(
        following,
        { status: "prepared", vote: "yes", prepareRecord: true, locks: true, up: false, faulted: true },
        msg(p.name, COORDINATOR, "yes", "VOTE YES"),
        self(p.name, "crash", "crashes prepared: locks stay held"),
      );
    default:
      return after(following, { status: "prepared", vote: "yes", prepareRecord: true, locks: true }, msg(p.name, COORDINATOR, "yes", "VOTE YES"));
  }
}

function stepDecide(s: TwoPhaseState): TwoPhaseState {
  const decision: Decision = s.participants.every((p) => p.vote === "yes") ? "commit" : "abort";
  const c = s.coordinator;
  const crashes = c.fault !== "none" && !c.faulted;
  const crash = self(COORDINATOR, "crash", "crashes before sending the decision");

  if (crashes && c.fault === "crash-before-log") {
    return { ...s, coordinator: { ...c, up: false, decision: null, faulted: true }, stage: { name: "down" }, log: [...s.log, crash] };
  }
  const decided =
    decision === "commit"
      ? self(COORDINATOR, "log-commit", "logs COMMIT T (fsync): committed")
      : self(COORDINATOR, "decide-abort", "ABORT, not logged (presumed abort)");
  const coordinator: Coordinator = { ...c, decision, loggedDecision: decision === "commit" ? "commit" : c.loggedDecision };
  if (crashes) {
    return {
      ...s,
      coordinator: { ...coordinator, up: false, decision: null, faulted: true },
      stage: { name: "down" },
      log: [...s.log, decided, crash],
    };
  }
  return { ...s, coordinator, stage: { name: "announce", index: 0 }, log: [...s.log, decided] };
}

/** After announcing to `index`: the next participant, or settle the ones that never acknowledged. */
function afterAnnounce(participants: Participant[], index: number): Stage {
  if (index + 1 < participants.length) return { name: "announce", index: index + 1 };
  return participants.every((p) => p.acked) ? { name: "forget" } : { name: "recover" };
}

function stepAnnounce(s: TwoPhaseState, index: number): TwoPhaseState {
  const decision = s.coordinator.decision!;
  const p = s.participants[index];
  const word = decision === "commit" ? "COMMIT T" : "ABORT T";
  const moved = (patch: Partial<Participant>, ...more: TwoPhaseMessage[]): TwoPhaseState => {
    const participants = withParticipant(s, index, patch);
    return { ...s, participants, stage: afterAnnounce(participants, index), log: [...s.log, ...more] };
  };

  if (!p.up) return moved({}, msg(COORDINATOR, p.name, "undelivered", `${word}: no ACK, retry`));
  const sent = msg(COORDINATOR, p.name, decision, word);
  if (decision === "commit" && p.fault === "crash-after-commit" && !p.faulted) {
    return moved({ ...apply(p, decision), up: false, faulted: true }, sent, self(p.name, "crash", "commits, then crashes before its ACK"));
  }
  return moved({ ...apply(p, decision), acked: true }, sent, msg(p.name, COORDINATOR, "ack", "ACK"));
}

function stepRecover(s: TwoPhaseState): TwoPhaseState {
  const index = s.participants.findIndex((p) => !p.acked);
  if (index < 0) return { ...s, stage: { name: "forget" } };
  const p = s.participants[index];
  const decision = s.coordinator.decision!;
  const word = decision === "commit" ? "COMMIT T" : "ABORT T";
  const ack = msg(p.name, COORDINATOR, "ack", "ACK");

  if (!p.up && p.status === "prepared") {
    return {
      ...s,
      participants: withParticipant(s, index, { up: true }),
      log: [...s.log, msg(p.name, COORDINATOR, "ask", "in doubt: outcome of T?")],
    };
  }
  if (!p.up && p.status === "committed") {
    return {
      ...s,
      participants: withParticipant(s, index, { up: true, acked: true }),
      log: [...s.log, self(p.name, "reapply", "restarts, redoes COMMIT (idempotent)"), ack],
    };
  }
  if (!p.up) {
    // Never prepared: no prepare record, so its work was rolled back and the answer is abort.
    return {
      ...s,
      participants: withParticipant(s, index, { up: true, status: "aborted", locks: false, acked: true }),
      log: [...s.log, self(p.name, "restart", "restarts: no prepare record, aborted"), msg(COORDINATOR, p.name, "abort", word), ack],
    };
  }
  // Up again and asking: the coordinator answers with its decision.
  return {
    ...s,
    participants: withParticipant(s, index, { ...apply(p, decision), acked: true }),
    log: [...s.log, msg(COORDINATOR, p.name, decision, word), ack],
  };
}

/** One move of the protocol; the same state when finished or blocked on a crashed coordinator. */
export function next(s: TwoPhaseState): TwoPhaseState {
  switch (s.stage.name) {
    case "prepare":
      return stepPrepare(s, s.stage.index);
    case "timeout":
      return {
        ...s,
        stage: { name: "decide" },
        log: [...s.log, self(COORDINATOR, "timeout", `no vote from ${s.stage.waitingOn}: times out`)],
      };
    case "decide":
      return stepDecide(s);
    case "announce":
      return stepAnnounce(s, s.stage.index);
    case "recover":
      return stepRecover(s);
    case "forget":
      return { ...s, stage: { name: "done" }, log: [...s.log, self(COORDINATOR, "forget", "every ACK is in: forgets T")] };
    case "down":
    case "done":
      return s;
  }
}

/** The coordinator restarts and replays its log: a logged COMMIT is re-sent, otherwise ABORT (presumed abort). */
export function recoverCoordinator(s: TwoPhaseState): TwoPhaseState {
  if (s.coordinator.up) return s;
  const decision: Decision = s.coordinator.loggedDecision ?? "abort";
  const note =
    decision === "commit"
      ? self(COORDINATOR, "replay", "restarts: log has COMMIT T, re-sends")
      : self(COORDINATOR, "presumed-abort", "restarts: no log → presumed abort");
  return {
    ...s,
    coordinator: { ...s.coordinator, up: true, decision },
    stage: { name: "announce", index: 0 },
    log: [...s.log, note],
  };
}

export type TwoPhasePhase = "prepare" | "decision" | "blocked" | "done";

export function phaseOf(s: TwoPhaseState): TwoPhasePhase {
  switch (s.stage.name) {
    case "prepare":
    case "timeout":
      return "prepare";
    case "down":
      return "blocked";
    case "done":
      return "done";
    default:
      return "decision";
  }
}

/** Prepared participants waiting on a coordinator that is down: in doubt, holding their locks. */
export function isBlocked(s: TwoPhaseState): boolean {
  return !s.coordinator.up && s.participants.some((p) => p.status === "prepared");
}

export function isDone(s: TwoPhaseState): boolean {
  return s.stage.name === "done";
}

/** The transaction's final outcome once every participant has acknowledged; null until then. */
export function outcome(s: TwoPhaseState): Decision | null {
  return isDone(s) ? s.coordinator.decision : null;
}

export function locksHeld(s: TwoPhaseState): number {
  return s.participants.filter((p) => p.locks).length;
}

/** Every participant must be up for the transaction to commit, so availabilities multiply. */
export function combinedAvailability(perService: number, services: number): number {
  return perService ** services;
}

/** One log line: "from → to: label", or "who label" for something a node does on its own. */
export function describeMessage(m: TwoPhaseMessage): string {
  return m.from === m.to ? `${m.from} ${m.label}` : `${m.from} → ${m.to}: ${m.label}`;
}

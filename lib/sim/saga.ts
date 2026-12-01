export type SagaMode = "orchestration" | "choreography";

/**
 * What can happen to a step after it succeeds. Compensatable steps can be undone; the pivot is
 * the go/no-go point (once it succeeds the saga is committed to finishing); retriable steps come
 * after the pivot and are retried until they succeed, so they never need compensating.
 */
export type StepKind = "compensatable" | "pivot" | "retriable";

export type SagaStep = {
  id: string;
  service: string;
  action: string;
  /** The semantic undo. Required for compensatable steps; pivot and retriable steps never run one. */
  compensation?: string;
  /** Defaults to "compensatable". */
  kind?: StepKind;
  /** Why the step fails when it is the saga's `failAt`, e.g. CARD_DECLINED, or 503 for a transient error. */
  failure?: string;
};

export const BOOKING_STEPS: SagaStep[] = [
  { id: "flight", service: "Flight Service", action: "Reserve seat", compensation: "Release seat" },
  { id: "hotel", service: "Hotel Service", action: "Reserve room", compensation: "Cancel room" },
  { id: "car", service: "Car Service", action: "Reserve car", compensation: "Cancel car" },
  { id: "payment", service: "Payment Service", action: "Charge card", compensation: "Refund card" },
];

/** The checkout saga: cheap, undoable steps before the pivot, a retriable one after it. */
export const CHECKOUT_STEPS: SagaStep[] = [
  { id: "order", service: "Order Service", action: "Create order", compensation: "Cancel order", kind: "compensatable" },
  {
    id: "inventory",
    service: "Inventory Service",
    action: "Reserve stock",
    compensation: "Release stock",
    kind: "compensatable",
    failure: "OUT_OF_STOCK",
  },
  { id: "payment", service: "Payment Service", action: "Charge card", kind: "pivot", failure: "CARD_DECLINED" },
  { id: "shipping", service: "Shipping Service", action: "Create shipment", kind: "retriable", failure: "503" },
];

/** A failing retriable step (or a transiently failing compensation) fails this many times, then succeeds. */
export const TRANSIENT_FAILURES = 2;
/**
 * Sim mechanic for a persistent fault (one retrying can't fix, e.g. a refund that bounces): after this
 * many rejected attempts the saga is escalated to compensation-failed. Not a "give up after N" policy.
 */
export const ESCALATE_AFTER = 3;

export type StepStatus =
  | "pending"
  /** Orchestration: command sent, reply not yet in. */
  | "running"
  /** A transient failure; the step will be tried again. */
  | "retrying"
  | "done"
  | "failed"
  /** Its compensation failed and will be tried again. */
  | "compensating"
  | "compensated"
  /** Its compensation kept failing: escalated for manual review. */
  | "stuck";

/** `local` is a participant acting on its own (a retry, or a compensation in choreography): from === to. */
export type SagaMessage = { from: string; to: string; kind: "command" | "event" | "reply" | "local"; label: string };
export type SagaPhase = "forward" | "compensating" | "committed" | "aborted" | "compensation-failed";

/** A compensation that fails: for a while (then succeeds), or persistently (then escalates). */
export type CompensationFault = { stepId: string; persistent: boolean };

/** Orchestration only: the command the orchestrator has sent and is waiting on a reply for. */
export type InFlight = { stepId: string; direction: "forward" | "compensation"; resent: boolean };

export type SagaState = {
  mode: SagaMode;
  steps: SagaStep[];
  failAt: string | null;
  compensationFault: CompensationFault | null;
  status: Record<string, StepStatus>;
  phase: SagaPhase;
  log: SagaMessage[];
  /** Forward attempts per step. */
  attempts: Record<string, number>;
  compensationAttempts: Record<string, number>;
  inFlight: InFlight | null;
  /** Forward commands each participant has received, duplicates included. */
  deliveries: Record<string, number>;
  /** Times each participant actually applied its forward action; idempotency keeps this at most 1. */
  effects: Record<string, number>;
  /** Orchestration only: the orchestrator is down until `recover`. */
  crashed: boolean;
};

export const ORCHESTRATOR = "Saga Orchestrator";
/** Choreography endpoints that are not services: where the saga's outcome is announced. */
export const CUSTOMER = "Customer";

const TERMINAL: SagaPhase[] = ["committed", "aborted", "compensation-failed"];

export function isTerminal(s: SagaState): boolean {
  return TERMINAL.includes(s.phase);
}

export function kindOf(step: SagaStep): StepKind {
  return step.kind ?? "compensatable";
}

function validate(steps: SagaStep[], failAt: string | null, fault: CompensationFault | null) {
  const ids = steps.map((s) => s.id);
  if (failAt !== null && !ids.includes(failAt)) throw new Error(`unknown step to fail at: ${failAt}`);
  if (steps.filter((s) => kindOf(s) === "pivot").length > 1) throw new Error("a saga has at most one pivot step");
  const pivotIndex = steps.findIndex((s) => kindOf(s) === "pivot");
  if (pivotIndex >= 0 && steps.slice(pivotIndex + 1).some((s) => kindOf(s) !== "retriable")) {
    throw new Error("every step after the pivot must be retriable");
  }
  for (const s of steps) {
    if (kindOf(s) === "compensatable" && !s.compensation) throw new Error(`step ${s.id} needs a compensation`);
  }
  if (fault) {
    const step = steps.find((s) => s.id === fault.stepId);
    if (!step?.compensation || kindOf(step) !== "compensatable") {
      throw new Error(`step ${fault.stepId} has no compensation to fail`);
    }
  }
}

const zeros = (steps: SagaStep[]) => Object.fromEntries(steps.map((s) => [s.id, 0]));

export function createSaga(
  mode: SagaMode,
  steps: SagaStep[],
  failAt: string | null,
  opts: { compensationFault?: CompensationFault | null } = {},
): SagaState {
  const compensationFault = opts.compensationFault ?? null;
  validate(steps, failAt, compensationFault);
  return {
    mode,
    steps,
    failAt,
    compensationFault,
    status: Object.fromEntries(steps.map((s) => [s.id, "pending" as StepStatus])),
    // Nothing to run: an empty saga is trivially complete.
    phase: steps.length === 0 ? "committed" : "forward",
    log: [],
    attempts: zeros(steps),
    compensationAttempts: zeros(steps),
    inFlight: null,
    deliveries: zeros(steps),
    effects: zeros(steps),
    crashed: false,
  };
}

const bump = (counts: Record<string, number>, id: string) => ({ ...counts, [id]: counts[id] + 1 });

/** Outcome of a step's `attempt`-th forward try (1-based). */
function forwardOutcome(s: SagaState, step: SagaStep, attempt: number): "ok" | "transient" | "permanent" {
  if (step.id !== s.failAt) return "ok";
  if (kindOf(step) === "retriable") return attempt <= TRANSIENT_FAILURES ? "transient" : "ok";
  return "permanent";
}

/** Outcome of a step's `attempt`-th compensation try (1-based). */
function compensationOutcome(s: SagaState, step: SagaStep, attempt: number): "ok" | "failed" | "escalate" {
  const fault = s.compensationFault;
  if (fault?.stepId !== step.id) return "ok";
  const fails = fault.persistent || attempt <= TRANSIENT_FAILURES;
  if (!fails) return "ok";
  return attempt >= ESCALATE_AFTER ? "escalate" : "failed";
}

const failedLabel = (step: SagaStep) => `${step.action} failed${step.failure ? ` (${step.failure})` : ""}`;
const attemptLabel = (label: string, attempt: number) => (attempt > 1 ? `${label} (retry ${attempt - 1})` : label);

/** The step a forward move works on: the first one not yet done. */
const currentForward = (s: SagaState) => s.steps.findIndex((st) => s.status[st.id] !== "done");
/** The step a compensation move works on: the latest one still done or mid-compensation. */
function currentCompensation(s: SagaState): number {
  let i = s.steps.length - 1;
  while (i >= 0 && s.status[s.steps[i].id] !== "done" && s.status[s.steps[i].id] !== "compensating") i--;
  return i;
}

/** Applies a forward outcome to status and phase; the messages are the caller's. */
function settleForward(s: SagaState, i: number, outcome: "ok" | "transient" | "permanent"): SagaState {
  const step = s.steps[i];
  if (outcome === "ok") {
    return {
      ...s,
      status: { ...s.status, [step.id]: "done" },
      phase: i === s.steps.length - 1 ? "committed" : "forward",
    };
  }
  if (outcome === "transient") return { ...s, status: { ...s.status, [step.id]: "retrying" } };
  const anyDone = s.steps.some((st) => s.status[st.id] === "done");
  return { ...s, status: { ...s.status, [step.id]: "failed" }, phase: anyDone ? "compensating" : "aborted" };
}

function settleCompensation(s: SagaState, i: number, outcome: "ok" | "failed" | "escalate"): SagaState {
  const step = s.steps[i];
  if (outcome === "escalate") {
    return { ...s, status: { ...s.status, [step.id]: "stuck" }, phase: "compensation-failed" };
  }
  if (outcome === "failed") return { ...s, status: { ...s.status, [step.id]: "compensating" } };
  const status: Record<string, StepStatus> = { ...s.status, [step.id]: "compensated" };
  const remaining = s.steps.some((st) => status[st.id] === "done");
  return { ...s, status, phase: remaining ? "compensating" : "aborted" };
}

/** Orchestration: send the next command (forward or compensation). The participant acts on receipt. */
function sendCommand(s: SagaState): SagaState {
  if (s.phase === "forward") {
    const step = s.steps[currentForward(s)];
    const attempt = s.attempts[step.id] + 1;
    const ok = forwardOutcome(s, step, attempt) === "ok";
    return {
      ...s,
      attempts: bump(s.attempts, step.id),
      deliveries: bump(s.deliveries, step.id),
      effects: ok && s.effects[step.id] === 0 ? bump(s.effects, step.id) : s.effects,
      status: { ...s.status, [step.id]: s.status[step.id] === "retrying" ? "retrying" : "running" },
      inFlight: { stepId: step.id, direction: "forward", resent: false },
      log: [...s.log, { from: ORCHESTRATOR, to: step.service, kind: "command", label: attemptLabel(step.action, attempt) }],
    };
  }
  const step = s.steps[currentCompensation(s)];
  const attempt = s.compensationAttempts[step.id] + 1;
  return {
    ...s,
    compensationAttempts: bump(s.compensationAttempts, step.id),
    inFlight: { stepId: step.id, direction: "compensation", resent: false },
    log: [
      ...s.log,
      { from: ORCHESTRATOR, to: step.service, kind: "command", label: attemptLabel(step.compensation!, attempt) },
    ],
  };
}

/** Orchestration: the participant's reply to the in-flight command arrives. */
function receiveReply(s: SagaState, inFlight: InFlight): SagaState {
  const i = s.steps.findIndex((st) => st.id === inFlight.stepId);
  const step = s.steps[i];
  const reply = (label: string): SagaMessage => ({ from: step.service, to: ORCHESTRATOR, kind: "reply", label });
  if (inFlight.direction === "forward") {
    const outcome = forwardOutcome(s, step, s.attempts[step.id]);
    const label =
      outcome === "ok" ? `${step.action} done${inFlight.resent ? " (original result)" : ""}` : failedLabel(step);
    return settleForward({ ...s, inFlight: null, log: [...s.log, reply(label)] }, i, outcome);
  }
  const outcome = compensationOutcome(s, step, s.compensationAttempts[step.id]);
  const label = outcome === "ok" ? `${step.compensation} done` : `${step.compensation} failed`;
  return settleCompensation({ ...s, inFlight: null, log: [...s.log, reply(label)] }, i, outcome);
}

function choreographyForward(s: SagaState): SagaState {
  const i = currentForward(s);
  const step = s.steps[i];
  const attempt = s.attempts[step.id] + 1;
  const outcome = forwardOutcome(s, step, attempt);
  const counted = {
    ...s,
    attempts: bump(s.attempts, step.id),
    deliveries: bump(s.deliveries, step.id),
    effects: outcome === "ok" && s.effects[step.id] === 0 ? bump(s.effects, step.id) : s.effects,
  };

  let messages: SagaMessage[];
  if (outcome === "ok") {
    const nextService = s.steps[i + 1]?.service ?? CUSTOMER;
    messages = [{ from: step.service, to: nextService, kind: "event", label: `${step.action} done` }];
  } else if (outcome === "transient") {
    // The participant's own consumer retries; nobody else is involved.
    messages = [{ from: step.service, to: step.service, kind: "local", label: `${failedLabel(step)}, retrying` }];
  } else {
    // One failure event; every participant that already did its part hears it and reacts on its own.
    const listeners = s.steps.filter((st) => s.status[st.id] === "done").map((st) => st.service).reverse();
    const to = listeners.length > 0 ? listeners : [CUSTOMER];
    messages = to.map((service) => ({ from: step.service, to: service, kind: "event", label: failedLabel(step) }));
  }
  return settleForward({ ...counted, log: [...s.log, ...messages] }, i, outcome);
}

function choreographyCompensate(s: SagaState): SagaState {
  const i = currentCompensation(s);
  const step = s.steps[i];
  const attempt = s.compensationAttempts[step.id] + 1;
  const outcome = compensationOutcome(s, step, attempt);
  const label = attemptLabel(
    outcome === "ok" ? step.compensation! : `${step.compensation} failed${outcome === "failed" ? ", retrying" : ""}`,
    attempt,
  );
  const message: SagaMessage = { from: step.service, to: step.service, kind: "local", label };
  return settleCompensation(
    { ...s, compensationAttempts: bump(s.compensationAttempts, step.id), log: [...s.log, message] },
    i,
    outcome,
  );
}

/**
 * Advances exactly one move and appends its message(s). In orchestration a move is one command
 * or one reply; in choreography it is one participant reacting to an event.
 */
export function next(s: SagaState): SagaState {
  if (isTerminal(s) || s.crashed) return s;
  if (s.mode === "choreography") return s.phase === "forward" ? choreographyForward(s) : choreographyCompensate(s);
  return s.inFlight ? receiveReply(s, s.inFlight) : sendCommand(s);
}

/** Steps until the saga finishes (or the orchestrator is down). */
export function runToEnd(s: SagaState): SagaState {
  let cur = s;
  while (!isTerminal(cur) && !cur.crashed) cur = next(cur);
  return cur;
}

/**
 * The orchestrator process dies. Its saga state was committed together with each command (state
 * table + outbox), so nothing durable is lost; a reply that was in transit is. No-op in
 * choreography (there is no orchestrator) and on a finished saga.
 */
export function crash(s: SagaState): SagaState {
  if (s.mode !== "orchestration" || isTerminal(s) || s.crashed) return s;
  return { ...s, crashed: true };
}

/**
 * Restart: load the saga from its persisted state and continue. A command that was in flight may
 * already have been acted on, so it is sent again with the same idempotency key; the participant
 * recognises it and returns the original result instead of acting twice.
 */
export function recover(s: SagaState): SagaState {
  if (!s.crashed) return s;
  const restarted = { ...s, crashed: false };
  const inFlight = s.inFlight;
  if (!inFlight) return restarted;
  const step = s.steps.find((st) => st.id === inFlight.stepId)!;
  const forward = inFlight.direction === "forward";
  const label = forward ? step.action : step.compensation!;
  return {
    ...restarted,
    inFlight: { ...inFlight, resent: true },
    deliveries: forward ? bump(s.deliveries, step.id) : s.deliveries,
    log: [...s.log, { from: ORCHESTRATOR, to: step.service, kind: "command", label: `${label} (re-sent)` }],
  };
}

/* ---------- Why a timeout doesn't mean the operation failed ---------- */

/** What really happened to a ChargePayment whose timeout fired. */
export type TimeoutReality = "never-arrived" | "reply-lost" | "still-processing";
export const TIMEOUT_REALITIES: TimeoutReality[] = ["never-arrived", "reply-lost", "still-processing"];
/** What the orchestrator does about the timeout. */
export type TimeoutResponse = "treat-as-failed" | "retry-same-key" | "query-status";
export const TIMEOUT_RESPONSES: TimeoutResponse[] = ["treat-as-failed", "retry-same-key", "query-status"];

export type TimeoutResolution = {
  /** Times the customer's card ends up charged. */
  charges: number;
  /** Where order 42 ends up (or waits). */
  order: "CANCELLED" | "CONFIRMED" | "PAYMENT_UNKNOWN";
  /** A charged customer with a cancelled order: the worst outcome. */
  bad: boolean;
};

export function resolveTimeout(reality: TimeoutReality, response: TimeoutResponse): TimeoutResolution {
  const charged = reality !== "never-arrived";
  switch (response) {
    case "treat-as-failed":
      // Cancelling on a guess: wrong whenever the charge did (or will) go through.
      return { charges: charged ? 1 : 0, order: "CANCELLED", bad: charged };
    case "retry-same-key":
      // Same paymentId: a charge that already happened is returned, not repeated.
      return { charges: 1, order: "CONFIRMED", bad: false };
    case "query-status":
      // Still in progress: the lookup can't settle it now, so reconciliation will.
      if (reality === "still-processing") return { charges: 1, order: "PAYMENT_UNKNOWN", bad: false };
      // Charged: carry on. Not found: nothing was charged, so re-send with the same paymentId.
      return { charges: 1, order: "CONFIRMED", bad: false };
  }
}

/* ---------- Idempotent compensation: the inventory side ---------- */

/** Units of SKU-1 each order reserves. */
export const RESERVE_UNITS = 2;

export type InventoryLedger = {
  reservations: Record<string, "RESERVED" | "RELEASED">;
  /** Orders whose release found nothing to undo: a late reserve for them is refused. */
  tombstones: string[];
  /** Units currently held by reservations. */
  held: number;
};
export type InventoryCommand = { type: "reserve" | "release"; orderId: string };
export type InventoryResult = { ledger: InventoryLedger; ok: boolean; note: string };

export function emptyInventory(): InventoryLedger {
  return { reservations: {}, tombstones: [], held: 0 };
}

/** Inventory Service handling a reserve or a release, idempotently and tolerant of reordering. */
export function applyInventory(ledger: InventoryLedger, cmd: InventoryCommand): InventoryResult {
  const current = ledger.reservations[cmd.orderId];
  if (cmd.type === "reserve") {
    if (ledger.tombstones.includes(cmd.orderId)) {
      return { ledger, ok: false, note: `order ${cmd.orderId} is already cancelled (tombstone): refused` };
    }
    if (current) return { ledger, ok: true, note: "already reserved: same result, nothing held twice" };
    return {
      ledger: {
        ...ledger,
        reservations: { ...ledger.reservations, [cmd.orderId]: "RESERVED" },
        held: ledger.held + RESERVE_UNITS,
      },
      ok: true,
      note: `reserved ${RESERVE_UNITS} units`,
    };
  }
  if (current === "RESERVED") {
    return {
      ledger: {
        ...ledger,
        reservations: { ...ledger.reservations, [cmd.orderId]: "RELEASED" },
        held: ledger.held - RESERVE_UNITS,
      },
      ok: true,
      note: "1 row updated: released",
    };
  }
  if (current === "RELEASED") return { ledger, ok: true, note: "0 rows updated: already released, report success" };
  return {
    ledger: { ...ledger, tombstones: [...ledger.tombstones, cmd.orderId] },
    ok: true,
    note: "nothing to undo: success, tombstone recorded",
  };
}

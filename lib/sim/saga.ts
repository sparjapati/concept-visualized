export type SagaMode = "orchestration" | "choreography";
export type SagaStep = { id: string; service: string; action: string; compensation: string };

export const BOOKING_STEPS: SagaStep[] = [
  { id: "flight", service: "Flight Service", action: "Reserve seat", compensation: "Release seat" },
  { id: "hotel", service: "Hotel Service", action: "Reserve room", compensation: "Cancel room" },
  { id: "car", service: "Car Service", action: "Reserve car", compensation: "Cancel car" },
  { id: "payment", service: "Payment Service", action: "Charge card", compensation: "Refund card" },
];

export type StepStatus = "pending" | "done" | "failed" | "compensated";
export type SagaMessage = { from: string; to: string; kind: "command" | "event" | "reply"; label: string };
export type SagaPhase = "forward" | "compensating" | "committed" | "aborted";
export type SagaState = {
  mode: SagaMode;
  steps: SagaStep[];
  failAt: string | null;
  status: Record<string, StepStatus>;
  phase: SagaPhase;
  log: SagaMessage[];
};

export const ORCHESTRATOR = "Booking Orchestrator";
/** Choreography endpoints that are not services: where the saga's outcome is announced. */
export const CUSTOMER = "Customer";

export function createSaga(mode: SagaMode, steps: SagaStep[], failAt: string | null): SagaState {
  return {
    mode,
    steps,
    failAt,
    status: Object.fromEntries(steps.map((s) => [s.id, "pending" as StepStatus])),
    phase: "forward",
    log: [],
  };
}

function withStatus(s: SagaState, id: string, status: StepStatus): Record<string, StepStatus> {
  return { ...s.status, [id]: status };
}

function forward(s: SagaState): SagaState {
  const i = s.steps.findIndex((st) => s.status[st.id] === "pending");
  const step = s.steps[i];
  const nextService = s.steps[i + 1]?.service ?? CUSTOMER;
  const prevService = s.steps[i - 1]?.service ?? CUSTOMER;
  const failed = step.id === s.failAt;

  let messages: SagaMessage[];
  if (s.mode === "orchestration") {
    messages = [
      { from: ORCHESTRATOR, to: step.service, kind: "command", label: step.action },
      {
        from: step.service,
        to: ORCHESTRATOR,
        kind: "reply",
        label: failed ? `${step.action} failed` : `${step.action} done`,
      },
    ];
  } else {
    messages = [
      failed
        ? { from: step.service, to: prevService, kind: "event", label: `${step.action} failed` }
        : { from: step.service, to: nextService, kind: "event", label: `${step.action} done` },
    ];
  }

  if (failed) {
    const anyDone = s.steps.some((st) => s.status[st.id] === "done");
    return {
      ...s,
      status: withStatus(s, step.id, "failed"),
      phase: anyDone ? "compensating" : "aborted",
      log: [...s.log, ...messages],
    };
  }
  return {
    ...s,
    status: withStatus(s, step.id, "done"),
    phase: i === s.steps.length - 1 ? "committed" : "forward",
    log: [...s.log, ...messages],
  };
}

function compensate(s: SagaState): SagaState {
  let i = s.steps.length - 1;
  while (i >= 0 && s.status[s.steps[i].id] !== "done") i--;
  const step = s.steps[i];
  const prevService = s.steps[i - 1]?.service ?? CUSTOMER;
  const messages: SagaMessage[] =
    s.mode === "orchestration"
      ? [
          { from: ORCHESTRATOR, to: step.service, kind: "command", label: step.compensation },
          { from: step.service, to: ORCHESTRATOR, kind: "reply", label: `${step.compensation} done` },
        ]
      : [{ from: step.service, to: prevService, kind: "event", label: `${step.compensation} done` }];
  const status = withStatus(s, step.id, "compensated");
  const remaining = s.steps.some((st) => status[st.id] === "done");
  return { ...s, status, phase: remaining ? "compensating" : "aborted", log: [...s.log, ...messages] };
}

/** Advances exactly one step (forward or compensation) and appends its message(s). */
export function next(s: SagaState): SagaState {
  if (s.phase === "forward") return forward(s);
  if (s.phase === "compensating") return compensate(s);
  return s;
}

export function runToEnd(s: SagaState): SagaState {
  let cur = s;
  while (cur.phase === "forward" || cur.phase === "compensating") cur = next(cur);
  return cur;
}

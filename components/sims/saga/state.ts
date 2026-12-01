import {
  CHECKOUT_STEPS,
  crash,
  createSaga,
  isTerminal,
  kindOf,
  next,
  recover,
  type SagaMode,
  type SagaState,
} from "@/lib/sim/saga";

/** The sim runs the checkout saga: order, stock, payment (the pivot), shipment (retriable). */
export const STEPS = CHECKOUT_STEPS;
/** Auto-play advances one move this often (instant under reduced motion). */
export const PLAY_INTERVAL_MS = 800;

/** How the first compensation behaves: works, fails for a while, or keeps failing. */
export type CompFaultChoice = "none" | "transient" | "persistent";

export type SagaSimState = {
  mode: SagaMode;
  failAt: string | null;
  compFault: CompFaultChoice;
  saga: SagaState;
  /** Log length before the latest move, so the view can highlight the messages that move added. */
  lastMoveFrom: number;
  playing: boolean;
};

export type SagaPreset =
  | "success"
  | "declined"
  | "shipping-retry"
  | "compensation-retry"
  | "compensation-stuck"
  | "choreography-declined"
  /** Stops with the orchestrator down while ChargePayment is in flight. */
  | "crash";

export type SagaSimAction =
  | { type: "setMode"; mode: SagaMode }
  | { type: "setFailAt"; failAt: string | null }
  | { type: "setCompFault"; fault: CompFaultChoice }
  | { type: "next" }
  | { type: "runToEnd" }
  | { type: "setPlaying"; on: boolean }
  | { type: "reset" }
  | { type: "crash" }
  | { type: "recover" }
  /** Starts a fresh run of the scenario a paragraph describes. */
  | { type: "preset"; preset: SagaPreset };

/**
 * The step whose compensation runs first when `failAt` fails permanently: the latest undoable
 * step before it. Null when nothing gets compensated (no failure, first step, or a retriable step).
 */
export function compensationTarget(failAt: string | null): string | null {
  const i = STEPS.findIndex((s) => s.id === failAt);
  if (i < 0 || kindOf(STEPS[i]) === "retriable") return null;
  for (let j = i - 1; j >= 0; j--) if (kindOf(STEPS[j]) === "compensatable") return STEPS[j].id;
  return null;
}

function fresh(mode: SagaMode, failAt: string | null, compFault: CompFaultChoice, playing = false): SagaSimState {
  const target = compensationTarget(failAt);
  const compensationFault =
    target && compFault !== "none" ? { stepId: target, persistent: compFault === "persistent" } : null;
  return { mode, failAt, compFault, saga: createSaga(mode, STEPS, failAt, { compensationFault }), lastMoveFrom: 0, playing };
}

export function initialSagaSimState(): SagaSimState {
  return fresh("orchestration", null, "none");
}

const PRESETS: Record<Exclude<SagaPreset, "crash">, [SagaMode, string | null, CompFaultChoice]> = {
  success: ["orchestration", null, "none"],
  declined: ["orchestration", "payment", "none"],
  "shipping-retry": ["orchestration", "shipping", "none"],
  "compensation-retry": ["orchestration", "payment", "transient"],
  "compensation-stuck": ["orchestration", "payment", "persistent"],
  "choreography-declined": ["choreography", "payment", "none"],
};

function withSaga(state: SagaSimState, saga: SagaState): SagaSimState {
  if (saga === state.saga) return state.playing && (isTerminal(saga) || saga.crashed) ? { ...state, playing: false } : state;
  const playing = state.playing && !isTerminal(saga) && !saga.crashed;
  return { ...state, saga, lastMoveFrom: state.saga.log.length, playing };
}

export function sagaReducer(state: SagaSimState, action: SagaSimAction): SagaSimState {
  switch (action.type) {
    case "setMode":
      return fresh(action.mode, state.failAt, state.compFault);
    case "setFailAt":
      return fresh(state.mode, action.failAt, state.compFault);
    case "setCompFault":
      return fresh(state.mode, state.failAt, action.fault);
    case "reset":
      return fresh(state.mode, state.failAt, state.compFault);
    case "next":
      return withSaga(state, next(state.saga));
    case "runToEnd": {
      // Step to the end, highlighting only the final move, as if the reader had stepped there.
      let saga = state.saga;
      let lastMoveFrom = state.lastMoveFrom;
      for (let moved = next(saga); moved !== saga; moved = next(saga)) {
        lastMoveFrom = saga.log.length;
        saga = moved;
      }
      if (saga === state.saga) return state.playing ? { ...state, playing: false } : state;
      return { ...state, saga, lastMoveFrom, playing: false };
    }
    case "setPlaying": {
      const on = action.on && !isTerminal(state.saga) && !state.saga.crashed;
      return on === state.playing ? state : { ...state, playing: on };
    }
    case "crash": {
      const saga = crash(state.saga);
      return saga === state.saga ? state : { ...state, saga, playing: false };
    }
    case "recover":
      return withSaga(state, recover(state.saga));
    case "preset": {
      if (action.preset === "crash") {
        let s = fresh("orchestration", null, "none");
        while (s.saga.inFlight?.stepId !== "payment") s = sagaReducer(s, { type: "next" });
        return { ...s, saga: crash(s.saga) };
      }
      const [mode, failAt, compFault] = PRESETS[action.preset];
      return fresh(mode, failAt, compFault, true);
    }
  }
}

/** Saga state on the orchestrator's main path, named as each step's command goes out or its reply comes in. */
const PENDING_STATE: Record<string, string> = {
  order: "STARTED",
  inventory: "STOCK_PENDING",
  payment: "PAYMENT_PENDING",
  shipping: "SHIPMENT_PENDING",
};
const DONE_STATE: Record<string, string> = {
  order: "ORDER_CREATED",
  inventory: "STOCK_RESERVED",
  payment: "PAYMENT_COMPLETED",
};

/** The saga's row in the orchestrator's state table, e.g. PAYMENT_PENDING or COMPENSATING. */
export function sagaStateLabel(saga: SagaState): string {
  switch (saga.phase) {
    case "committed":
      return "COMPLETED";
    case "compensating":
      return "COMPENSATING";
    case "compensation-failed":
      return "COMPENSATION_FAILED";
    case "aborted":
      return Object.values(saga.status).includes("compensated") ? "COMPENSATED" : "FAILED";
    case "forward": {
      const current = saga.steps.find((s) => saga.status[s.id] !== "done");
      if (!current) return "COMPLETED";
      if (saga.status[current.id] !== "pending") return PENDING_STATE[current.id] ?? "PENDING";
      const lastDone = [...saga.steps].reverse().find((s) => saga.status[s.id] === "done");
      return lastDone ? (DONE_STATE[lastDone.id] ?? "PENDING") : "STARTED";
    }
  }
}

/** Order 42 as the customer's app sees it: never deleted, only moved to a final status. */
export function orderStatus(saga: SagaState): "PENDING" | "CONFIRMED" | "CANCELLED" | "NOT_CREATED" {
  if (saga.phase === "committed") return "CONFIRMED";
  if (saga.status.order === "failed") return "NOT_CREATED";
  if (saga.status.order === "compensated") return "CANCELLED";
  return "PENDING";
}

import {
  createTransaction,
  isBlocked,
  isDone,
  next,
  recoverCoordinator,
  type CoordinatorFault,
  type ParticipantFault,
  type TwoPhaseState,
} from "@/lib/sim/two-phase-commit";

/** The sim's faults always hit the last participant, so the others have prepared by then. */
export const FAULTY_PARTICIPANT = "Payment";
/** Auto-play advances one move this often (instant under reduced motion). */
export const PLAY_INTERVAL_MS = 900;

export type TwoPhaseSimState = {
  participantFault: ParticipantFault;
  coordinatorFault: CoordinatorFault;
  txn: TwoPhaseState;
  /** Log length before the latest move, so the view can highlight the messages that move added. */
  lastMoveFrom: number;
  playing: boolean;
};

export type TwoPhasePreset =
  | "happy"
  | "vote-no"
  | "crash-before-vote"
  | "crash-after-vote"
  | "crash-after-commit"
  /** Stop blocked: the coordinator crashed with every participant prepared. */
  | "coordinator-before-log"
  | "coordinator-after-log";

export type TwoPhaseSimAction =
  | { type: "setParticipantFault"; fault: ParticipantFault }
  | { type: "setCoordinatorFault"; fault: CoordinatorFault }
  | { type: "next" }
  | { type: "runToEnd" }
  | { type: "setPlaying"; on: boolean }
  | { type: "reset" }
  | { type: "recoverCoordinator" }
  | { type: "preset"; preset: TwoPhasePreset };

function fresh(participantFault: ParticipantFault, coordinatorFault: CoordinatorFault, playing = false): TwoPhaseSimState {
  const txn = createTransaction({ faults: { [FAULTY_PARTICIPANT]: participantFault }, coordinatorFault });
  return { participantFault, coordinatorFault, txn, lastMoveFrom: 0, playing };
}

export function initialTwoPhaseSimState(): TwoPhaseSimState {
  return fresh("none", "none");
}

/** Nothing more happens without the reader: finished, or blocked until the coordinator restarts. */
export function isStopped(txn: TwoPhaseState): boolean {
  return isDone(txn) || !txn.coordinator.up;
}

function withTxn(state: TwoPhaseSimState, txn: TwoPhaseState): TwoPhaseSimState {
  if (txn === state.txn) return state.playing ? { ...state, playing: false } : state;
  return { ...state, txn, lastMoveFrom: state.txn.log.length, playing: state.playing && !isStopped(txn) };
}

const PARTICIPANT_PRESETS: Record<Exclude<TwoPhasePreset, `coordinator-${string}`>, ParticipantFault> = {
  happy: "none",
  "vote-no": "vote-no",
  "crash-before-vote": "crash-before-vote",
  "crash-after-vote": "crash-after-vote",
  "crash-after-commit": "crash-after-commit",
};

export function twoPhaseReducer(state: TwoPhaseSimState, action: TwoPhaseSimAction): TwoPhaseSimState {
  switch (action.type) {
    case "setParticipantFault":
      return fresh(action.fault, state.coordinatorFault);
    case "setCoordinatorFault":
      return fresh(state.participantFault, action.fault);
    case "reset":
      return fresh(state.participantFault, state.coordinatorFault);
    case "next":
      return withTxn(state, next(state.txn));
    case "recoverCoordinator":
      return withTxn(state, recoverCoordinator(state.txn));
    case "runToEnd": {
      // Step until nothing moves, highlighting only the final move, as if the reader had stepped there.
      let txn = state.txn;
      let lastMoveFrom = state.lastMoveFrom;
      for (let moved = next(txn); moved !== txn; moved = next(txn)) {
        lastMoveFrom = txn.log.length;
        txn = moved;
      }
      if (txn === state.txn) return state.playing ? { ...state, playing: false } : state;
      return { ...state, txn, lastMoveFrom, playing: false };
    }
    case "setPlaying": {
      const on = action.on && !isStopped(state.txn);
      return on === state.playing ? state : { ...state, playing: on };
    }
    case "preset": {
      if (action.preset === "coordinator-before-log" || action.preset === "coordinator-after-log") {
        const fault = action.preset === "coordinator-before-log" ? "crash-before-log" : "crash-after-log";
        const stopped = twoPhaseReducer(fresh("none", fault), { type: "runToEnd" });
        if (!isBlocked(stopped.txn)) throw new Error("coordinator preset should end blocked");
        return stopped;
      }
      return fresh(PARTICIPANT_PRESETS[action.preset], "none", true);
    }
  }
}

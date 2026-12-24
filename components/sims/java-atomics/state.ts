import { framePlayerReducer, initialFramePlayer, type FramePlayerAction, type FramePlayerState } from "@/components/viz/frame-player";
import {
  abaFrames,
  callSum,
  initialCounter,
  runCounter,
  stepCounter,
  type AbaVariant,
  type CounterMode,
  type CounterState,
} from "@/lib/sim/java-atomics";

export type View = CounterMode | "aba";

export type AtomicsSimState = {
  view: View;
  threads: number;
  sim: CounterState;
  playing: boolean;
  aba: FramePlayerState<AbaVariant>;
};

export type AtomicsAction =
  | { type: "setView"; view: View }
  | { type: "setThreads"; threads: number }
  | { type: "step" }
  | { type: "runToEnd" }
  | { type: "reset" }
  | { type: "newSeed" }
  | { type: "setPlaying"; on: boolean }
  | { type: "callSum" }
  /** A prose "show me": a counter mode with a thread count, playing. */
  | { type: "demo"; mode: CounterMode; threads: number; seed?: number }
  /** A prose "show me" for ABA: the variant, playing from the start. */
  | { type: "abaDemo"; variant: AbaVariant }
  | { type: "aba"; action: FramePlayerAction<AbaVariant> };

export const DEFAULT_THREADS = 4;
const DEFAULT_SEED = 1;

const abaTotal = (v: AbaVariant) => abaFrames(v).length - 1;
const abaReducer = framePlayerReducer<AbaVariant>(abaTotal);

export function initialAtomicsState(): AtomicsSimState {
  return {
    view: "plain",
    threads: DEFAULT_THREADS,
    sim: initialCounter("plain", DEFAULT_THREADS, DEFAULT_SEED),
    playing: false,
    aba: initialFramePlayer<AbaVariant>("reference"),
  };
}

export function atomicsReducer(state: AtomicsSimState, action: AtomicsAction): AtomicsSimState {
  const { sim } = state;
  switch (action.type) {
    case "setView":
      if (action.view === "aba") return { ...state, view: "aba", playing: false, aba: { ...state.aba, playing: false } };
      return { ...state, view: action.view, sim: initialCounter(action.view, state.threads, sim.seed), playing: false };
    case "setThreads":
      return { ...state, threads: action.threads, sim: initialCounter(sim.mode, action.threads, sim.seed), playing: false };
    case "step": {
      const next = stepCounter(sim);
      return { ...state, sim: next, playing: state.playing && !next.finished };
    }
    case "runToEnd":
      return { ...state, sim: runCounter(sim), playing: false };
    case "reset":
      return { ...state, sim: initialCounter(sim.mode, state.threads, sim.seed), playing: false };
    case "newSeed":
      return { ...state, sim: initialCounter(sim.mode, state.threads, sim.seed + 1), playing: false };
    case "setPlaying":
      if (action.on && sim.finished) return { ...state, sim: initialCounter(sim.mode, state.threads, sim.seed), playing: true };
      return { ...state, playing: action.on };
    case "callSum":
      return { ...state, sim: callSum(sim) };
    case "demo":
      return {
        ...state,
        view: action.mode,
        threads: action.threads,
        sim: initialCounter(action.mode, action.threads, action.seed ?? sim.seed),
        playing: true,
        aba: { ...state.aba, playing: false },
      };
    case "abaDemo":
      return { ...state, view: "aba", playing: false, aba: abaReducer(state.aba, { type: "setVariant", variant: action.variant, play: true }) };
    case "aba":
      return { ...state, aba: abaReducer(state.aba, action.action) };
  }
}

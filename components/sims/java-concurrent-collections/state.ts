import {
  DEMOS,
  countTick,
  initialCount,
  initialIter,
  isDone,
  iterTick,
  runCount,
  runIter,
  type CountKind,
  type CountState,
  type IterKind,
  type IterState,
} from "@/lib/sim/java-concurrent-collections";

export type Scenario = "count" | "iterate";

export type MapSimState = {
  scenario: Scenario;
  countKind: CountKind;
  iterKind: IterKind;
  threads: number;
  seed: number;
  count: CountState;
  iter: IterState;
  playing: boolean;
};

export type MapSimAction =
  | { type: "setScenario"; scenario: Scenario }
  | { type: "setCountKind"; kind: CountKind }
  | { type: "setIterKind"; kind: IterKind }
  | { type: "setThreads"; threads: number }
  | { type: "step" }
  | { type: "finish" }
  | { type: "reset" }
  | { type: "newSeed" }
  | { type: "setPlaying"; on: boolean }
  /** A prose "show me": a scenario and map with a seed that reaches its outcome, playing. */
  | { type: "demo"; scenario: "count"; kind: CountKind }
  | { type: "demo"; scenario: "iterate"; kind: IterKind };

function rebuild(s: Omit<MapSimState, "count" | "iter">): MapSimState {
  return { ...s, count: initialCount(s.countKind, s.threads, s.seed), iter: initialIter(s.iterKind, s.threads, s.seed) };
}

export function initialMapSimState(): MapSimState {
  return rebuild({ scenario: "count", countKind: "hashmap", iterKind: "hashmap", threads: 4, seed: 2, playing: false });
}

export const isOver = (s: MapSimState) => (s.scenario === "count" ? s.count.threads.every(isDone) : s.iter.outcome !== "running");

export function mapSimReducer(state: MapSimState, action: MapSimAction): MapSimState {
  switch (action.type) {
    case "setScenario":
      return rebuild({ ...state, scenario: action.scenario, playing: false });
    case "setCountKind":
      return rebuild({ ...state, countKind: action.kind, playing: false });
    case "setIterKind":
      return rebuild({ ...state, iterKind: action.kind, playing: false });
    case "setThreads":
      return rebuild({ ...state, threads: action.threads, playing: false });
    case "step": {
      const next =
        state.scenario === "count" ? { ...state, count: countTick(state.count) } : { ...state, iter: iterTick(state.iter) };
      return { ...next, playing: state.playing && !isOver(next) };
    }
    case "finish":
      return state.scenario === "count"
        ? { ...state, count: runCount(state.count), playing: false }
        : { ...state, iter: runIter(state.iter), playing: false };
    case "reset":
      return rebuild({ ...state, playing: false });
    case "newSeed":
      return rebuild({ ...state, seed: state.seed + 1, playing: false });
    case "setPlaying":
      if (action.on && isOver(state)) return rebuild({ ...state, playing: true });
      return { ...state, playing: action.on };
    case "demo": {
      if (action.scenario === "count") {
        const d = DEMOS.count[action.kind];
        return rebuild({ ...state, scenario: "count", countKind: action.kind, threads: d.threads, seed: d.seed, playing: true });
      }
      const d = DEMOS.iterate[action.kind];
      return rebuild({ ...state, scenario: "iterate", iterKind: action.kind, threads: d.threads, seed: d.seed, playing: true });
    }
  }
}

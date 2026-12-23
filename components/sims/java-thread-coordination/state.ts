import {
  DEFAULT_CONFIG,
  demoSeed,
  initialSim,
  spuriousWakeup,
  step,
  type BufferConfig,
  type Mode,
  type SimState,
} from "@/lib/sim/java-thread-coordination";

export type BufferSimState = { sim: SimState; playing: boolean };

export type BufferAction =
  | { type: "setMode"; mode: Mode }
  | { type: "setConfig"; config: BufferConfig }
  | { type: "step"; pick?: string }
  | { type: "spurious" }
  | { type: "reset" }
  | { type: "newSeed" }
  | { type: "setPlaying"; on: boolean }
  /** A prose "show me": the mode, with a config and seed that reach its outcome quickly, playing. */
  | { type: "demo"; mode: Mode };

export function initialBufferSimState(): BufferSimState {
  return { sim: initialSim("if", DEFAULT_CONFIG, 1), playing: false };
}

export function bufferReducer(state: BufferSimState, action: BufferAction): BufferSimState {
  const { sim } = state;
  switch (action.type) {
    case "setMode":
      return { sim: initialSim(action.mode, sim.config, sim.seed), playing: false };
    case "setConfig":
      return { sim: initialSim(sim.mode, action.config, sim.seed), playing: false };
    case "step": {
      const next = step(sim, action.pick);
      return { sim: next, playing: state.playing && next.outcome === "running" };
    }
    case "spurious":
      return { ...state, sim: spuriousWakeup(sim) };
    case "reset":
      return { sim: initialSim(sim.mode, sim.config, sim.seed), playing: false };
    case "newSeed":
      return { sim: initialSim(sim.mode, sim.config, sim.seed + 1), playing: false };
    case "setPlaying":
      if (action.on && sim.outcome !== "running") {
        return { sim: initialSim(sim.mode, sim.config, sim.seed), playing: true };
      }
      return { ...state, playing: action.on };
    case "demo": {
      const demo = demoSeed(action.mode);
      return { sim: initialSim(action.mode, demo.config, demo.seed), playing: true };
    }
  }
}

import { DEFAULT_SETUP, demoSetup, initialSim, step, type Mode, type SimState, type Setup } from "@/lib/sim/java-deadlock";

export type DeadlockSimState = { sim: SimState; playing: boolean };

export type DeadlockAction =
  | { type: "setMode"; mode: Mode }
  | { type: "setSetup"; setup: Setup }
  | { type: "step"; pick?: string }
  | { type: "reset" }
  | { type: "newSeed" }
  | { type: "setPlaying"; on: boolean }
  /** A prose "show me": the mode with a setup and seed that reach its outcome quickly, playing. */
  | { type: "demo"; mode: Mode; setup?: Partial<Setup> };

export function initialDeadlockState(): DeadlockSimState {
  const demo = demoSetup("opposite");
  return { sim: initialSim("opposite", DEFAULT_SETUP, demo.seed), playing: false };
}

export function deadlockReducer(state: DeadlockSimState, action: DeadlockAction): DeadlockSimState {
  const { sim } = state;
  switch (action.type) {
    case "setMode":
      return { sim: initialSim(action.mode, sim.setup, sim.seed), playing: false };
    case "setSetup":
      return { sim: initialSim(sim.mode, action.setup, sim.seed), playing: false };
    case "step": {
      const next = step(sim, action.pick);
      return { sim: next, playing: state.playing && next.outcome === "running" && next !== sim };
    }
    case "reset":
      return { sim: initialSim(sim.mode, sim.setup, sim.seed), playing: false };
    case "newSeed":
      return { sim: initialSim(sim.mode, sim.setup, sim.seed + 1), playing: false };
    case "setPlaying":
      if (action.on && sim.outcome !== "running") return { sim: initialSim(sim.mode, sim.setup, sim.seed), playing: true };
      return { ...state, playing: action.on };
    case "demo": {
      const demo = demoSetup(action.mode);
      return { sim: initialSim(action.mode, { ...demo.setup, ...action.setup }, demo.seed), playing: true };
    }
  }
}

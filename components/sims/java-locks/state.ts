import {
  DEFAULT_CONFIG,
  demoSim,
  initialSim,
  run,
  step,
  type LockConfig,
  type LockSim,
  type PresetKey,
} from "@/lib/sim/java-locks";

export type LocksSimState = { sim: LockSim; playing: boolean; preset: PresetKey | null };

export type LocksAction =
  | { type: "setConfig"; config: LockConfig }
  | { type: "step" }
  | { type: "skip"; ticks: number }
  | { type: "reset" }
  | { type: "newSeed" }
  | { type: "setPlaying"; on: boolean }
  /** A prose "show me": the preset's workload, run ahead so the counters mean something, playing. */
  | { type: "demo"; preset: PresetKey };

export function initialLocksState(): LocksSimState {
  return { sim: initialSim(DEFAULT_CONFIG, 1), playing: false, preset: null };
}

export function locksReducer(state: LocksSimState, action: LocksAction): LocksSimState {
  const { sim } = state;
  switch (action.type) {
    case "setConfig":
      return { sim: initialSim(action.config, sim.seed), playing: false, preset: null };
    case "step": {
      const next = step(sim);
      return { ...state, sim: next, playing: state.playing && next.outcome === "running" };
    }
    case "skip":
      return { ...state, sim: run(sim, action.ticks) };
    case "reset":
      return { ...state, sim: initialSim(sim.config, sim.seed), playing: false };
    case "newSeed":
      return { ...state, sim: initialSim(sim.config, sim.seed + 1), playing: false };
    case "setPlaying":
      if (action.on && sim.outcome !== "running") {
        return { ...state, sim: initialSim(sim.config, sim.seed), playing: true };
      }
      return { ...state, playing: action.on };
    case "demo":
      return { sim: demoSim(action.preset), playing: true, preset: action.preset };
  }
}

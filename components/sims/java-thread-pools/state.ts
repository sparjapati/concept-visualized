import { DEFAULT_CONFIG, PRESETS, advance, clampConfig, initialPool, type PoolConfig, type PoolSim, type PresetKey } from "@/lib/sim/java-thread-pools";

/** The longest step one tick may advance simulated time, so a frame after a long pause doesn't replay a backlog. */
export const MAX_TICK_MS = 100;

export type PoolSimState = { sim: PoolSim; running: boolean };

export type PoolAction =
  | { type: "tick"; dtMs: number }
  /** Changes a setting and restarts the run with it (the pool is rebuilt, as a constructor would). */
  | { type: "set"; patch: Partial<PoolConfig> }
  | { type: "setRunning"; on: boolean }
  | { type: "reset" }
  /** Starts fresh in a preset configuration a paragraph describes, then plays. */
  | { type: "preset"; preset: PresetKey };

export const initialPoolSimState = (): PoolSimState => ({ sim: initialPool(DEFAULT_CONFIG), running: false });

function withPatch(config: PoolConfig, patch: Partial<PoolConfig>): PoolConfig {
  const next = { ...config, ...patch };
  // Lowering max below core pulls core down with it; raising core above max pushes max up (clampConfig).
  if (patch.max !== undefined && patch.core === undefined && next.core > next.max) next.core = next.max;
  return clampConfig(next);
}

export function poolReducer(state: PoolSimState, action: PoolAction): PoolSimState {
  const { sim } = state;
  switch (action.type) {
    case "tick":
      return { ...state, sim: advance(sim, sim.now + Math.min(Math.max(action.dtMs, 0), MAX_TICK_MS)) };
    case "set":
      return { ...state, sim: initialPool(withPatch(sim.config, action.patch)) };
    case "setRunning":
      return { ...state, running: action.on };
    case "reset":
      return { running: false, sim: initialPool(sim.config) };
    case "preset":
      return { running: true, sim: initialPool({ ...DEFAULT_CONFIG, ...PRESETS[action.preset] }) };
  }
}

import { DEFAULT_VT_CONFIG, TICK_MS, VT_PRESETS, advanceVt, initialVt, type VtConfig, type VtPresetKey, type VtSim } from "@/lib/sim/java-virtual-threads";

/** Simulated ms per real ms: the illustrative 300 ms I/O call takes 1.2 s on screen at 1× speed. */
export const TIME_SCALE = 0.25;
/** The longest real step one frame may advance, so a frame after a long pause doesn't replay a backlog. */
export const MAX_FRAME_MS = 100;

export type VtSimState = { sim: VtSim; running: boolean; /** Real-time remainder not yet worth a whole tick, in simulated ms. */ carryMs: number };

export type VtAction =
  | { type: "tick"; dtMs: number }
  /** Changes a setting and restarts the run with it. */
  | { type: "set"; patch: Partial<VtConfig> }
  | { type: "setRunning"; on: boolean }
  | { type: "reset" }
  /** Starts fresh in a preset a paragraph describes, then plays. */
  | { type: "preset"; preset: VtPresetKey };

export const initialVtSimState = (): VtSimState => ({ sim: initialVt(DEFAULT_VT_CONFIG), running: false, carryMs: 0 });

export function vtReducer(state: VtSimState, action: VtAction): VtSimState {
  const { sim } = state;
  switch (action.type) {
    case "tick": {
      if (sim.finishedAt !== null) return { ...state, running: false };
      const budget = state.carryMs + Math.min(Math.max(action.dtMs, 0), MAX_FRAME_MS) * TIME_SCALE;
      const ticks = Math.floor(budget / TICK_MS);
      if (ticks === 0) return { ...state, carryMs: budget };
      const next = advanceVt(sim, sim.now + ticks * TICK_MS);
      return { sim: next, carryMs: budget - ticks * TICK_MS, running: next.finishedAt === null };
    }
    case "set":
      return { running: state.running, carryMs: 0, sim: initialVt({ ...sim.config, ...action.patch }) };
    case "setRunning":
      if (action.on && sim.finishedAt !== null) return { running: true, carryMs: 0, sim: initialVt(sim.config) };
      return { ...state, running: action.on };
    case "reset":
      return { running: false, carryMs: 0, sim: initialVt(sim.config) };
    case "preset":
      return { running: true, carryMs: 0, sim: initialVt({ ...DEFAULT_VT_CONFIG, ...VT_PRESETS[action.preset] }) };
  }
}

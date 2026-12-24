import { DEFAULT_CONFIG, MAP_H, MAP_W, PRESETS, type SearchConfig, type XY } from "@/lib/sim/proximity-search";

export type ProximityState = { rider: XY; cfg: SearchConfig };

export type ProximityAction =
  | { type: "move"; rider: XY }
  | { type: "nudge"; dx: number; dy: number }
  | { type: "set"; patch: Partial<SearchConfig> }
  | { type: "reset" }
  /** Puts the sim into the state a paragraph describes: a rider position plus settings on top of the defaults. */
  | { type: "demo"; preset: keyof typeof PRESETS; patch?: Partial<SearchConfig> };

const clamp = (p: XY): XY => ({ x: Math.min(MAP_W, Math.max(0, p.x)), y: Math.min(MAP_H, Math.max(0, p.y)) });

export const initialProximityState = (): ProximityState => ({ rider: PRESETS.downtown.rider, cfg: DEFAULT_CONFIG });

export function proximityReducer(state: ProximityState, action: ProximityAction): ProximityState {
  switch (action.type) {
    case "move":
      return { ...state, rider: clamp(action.rider) };
    case "nudge":
      return { ...state, rider: clamp({ x: state.rider.x + action.dx, y: state.rider.y + action.dy }) };
    case "set":
      return { ...state, cfg: { ...state.cfg, ...action.patch } };
    case "reset":
      return initialProximityState();
    case "demo": {
      const p = PRESETS[action.preset];
      return { rider: p.rider, cfg: { ...DEFAULT_CONFIG, ...(p.cfg as Partial<SearchConfig>), ...action.patch } };
    }
  }
}

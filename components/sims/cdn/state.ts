import { createModel, purgeAll, runSeconds, setConfig, stepSecond, type CdnConfig, type CdnModel } from "@/lib/sim/cdn";

/** Sim-clock milliseconds per simulated second: about three simulated seconds per real second at 1×. */
export const STEP_MS = 350;
/** The most simulated seconds one frame may advance, so a frame after a long pause doesn't jump. */
export const MAX_STEPS_PER_TICK = 2;
/** Simulated seconds a "show me" runs instantly first, so the caches are warm when it starts. */
export const WARM_UP_S = 240;

export const DEFAULT_CONFIG: CdnConfig = { setup: "cdn", ttlS: 60, collapsing: true, spike: false };

export type CdnState = { model: CdnModel; running: boolean; carryMs: number };

export type CdnAction =
  | { type: "tick"; dtMs: number }
  | { type: "set"; patch: Partial<CdnConfig> }
  | { type: "setRunning"; on: boolean }
  | { type: "purge" }
  | { type: "reset" }
  /** Starts from the settings a paragraph describes, optionally warmed up and then purged, and plays. */
  | { type: "demo"; patch: Partial<CdnConfig>; warm?: boolean; purge?: boolean };

export const initialCdnState = (): CdnState => ({ model: createModel(DEFAULT_CONFIG), running: false, carryMs: 0 });

export function cdnReducer(state: CdnState, action: CdnAction): CdnState {
  switch (action.type) {
    case "tick": {
      if (!state.running) return state;
      let carryMs = state.carryMs + Math.max(action.dtMs, 0);
      let model = state.model;
      let steps = 0;
      while (carryMs >= STEP_MS && steps < MAX_STEPS_PER_TICK) {
        model = stepSecond(model);
        carryMs -= STEP_MS;
        steps++;
      }
      // Drop whatever a long frame left over beyond the cap.
      return { ...state, model, carryMs: Math.min(carryMs, STEP_MS) };
    }
    case "set":
      // Settings change mid-run, as on a real CDN: a TTL change applies to the next fetch.
      return { ...state, model: setConfig(state.model, action.patch) };
    case "setRunning":
      return { ...state, running: action.on };
    case "purge":
      return { ...state, model: purgeAll(state.model) };
    case "reset":
      return { model: createModel(state.model.config), running: false, carryMs: 0 };
    case "demo": {
      let model = createModel({ ...DEFAULT_CONFIG, ...action.patch });
      if (action.warm) model = runSeconds(model, WARM_UP_S);
      if (action.purge) model = purgeAll(model);
      return { model, running: true, carryMs: 0 };
    }
  }
}

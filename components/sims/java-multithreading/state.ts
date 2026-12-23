import { initialRun, runToEnd, stepRun, type Mode, type RunConfig, type RunState, type Workload } from "@/lib/sim/java-multithreading";

/** Simulated milliseconds per real millisecond, so the slow steps don't take minutes. */
export const SIM_RATE = 2;
/** The longest real step one frame may advance, so a frame after a long pause doesn't replay a backlog. */
export const MAX_TICK_MS = 100;

export type RunSimState = { run: RunState; running: boolean };

export type RunAction =
  | { type: "tick"; dtMs: number }
  | { type: "configure"; patch: Partial<RunConfig> }
  | { type: "setRunning"; on: boolean }
  | { type: "reset" }
  | { type: "skip" }
  /** Sets up what a paragraph describes, from the start, and plays. */
  | { type: "demo"; mode: Mode; workload?: Workload; tasks?: number; poolSize?: number };

export const DEFAULT_CONFIG: RunConfig = { mode: "thread", workload: "io", tasks: 400, poolSize: 20 };

export const initialRunSimState = (): RunSimState => ({ run: initialRun(DEFAULT_CONFIG), running: false });

export function runReducer(state: RunSimState, action: RunAction): RunSimState {
  const { run } = state;
  switch (action.type) {
    case "tick": {
      const next = stepRun(run, Math.min(Math.max(action.dtMs, 0), MAX_TICK_MS) * SIM_RATE);
      return { run: next, running: state.running && next.finishedAtMs === null };
    }
    case "configure":
      return { run: initialRun({ ...run.config, ...action.patch }), running: false };
    case "setRunning":
      if (action.on && run.finishedAtMs !== null) return { run: initialRun(run.config), running: true };
      return { ...state, running: action.on };
    case "reset":
      return { run: initialRun(run.config), running: false };
    case "skip":
      return { run: runToEnd(run), running: false };
    case "demo": {
      const config: RunConfig = {
        mode: action.mode,
        workload: action.workload ?? DEFAULT_CONFIG.workload,
        tasks: action.tasks ?? DEFAULT_CONFIG.tasks,
        poolSize: action.poolSize ?? DEFAULT_CONFIG.poolSize,
      };
      return { run: initialRun(config), running: true };
    }
  }
}

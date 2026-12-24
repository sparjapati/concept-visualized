import {
  advance,
  createWorld,
  handleCommand,
  projectorBusy,
  staleCommand,
  startRebuild,
  takeSnapshot,
  type Command,
  type CommandResult,
  type World,
} from "@/lib/sim/event-sourcing-cqrs";

/** Projector lags the reader can pick, in sim-clock milliseconds (illustrative). */
export const LAGS = [500, 2000, 5000] as const;
/** The most time one frame may add, so a frame after a long pause doesn't jump. */
const MAX_TICK_MS = 250;

export const DEPOSIT = 50;
export const WITHDRAW = 80;

/** The last thing the reader did, for the caption. */
export type LastAction =
  | { kind: "command"; who: "A" | "B"; command: Command; result: CommandResult }
  | { kind: "snapshot"; version: number }
  | { kind: "rebuild" }
  | null;

export type EsState = {
  world: World;
  lagMs: number;
  readYourWrites: boolean;
  /** The projector's play/pause: the sim's visible running state. */
  projectorOn: boolean;
  /** Time travel: show the state at this version; null follows the latest. */
  travel: number | null;
  last: LastAction;
};

export type DemoStep = { type: "command"; command: Command } | { type: "stale" } | { type: "snapshot" } | { type: "rebuild" };

export type Demo = {
  lagMs?: number;
  readYourWrites?: boolean;
  /** Steps applied in order to a fresh account. */
  steps: DemoStep[];
  /** Let the projector catch up before the last step, so only that step's lag shows. */
  settleBeforeLast?: boolean;
  travel?: number | null;
};

export type EsAction =
  | { type: "tick"; dtMs: number }
  | { type: "command"; command: Command }
  | { type: "stale" }
  | { type: "snapshot" }
  | { type: "rebuild" }
  | { type: "setLag"; lagMs: number }
  | { type: "setReadYourWrites"; on: boolean }
  | { type: "setProjector"; on: boolean }
  | { type: "travel"; to: number | null }
  | { type: "reset" }
  | { type: "demo"; demo: Demo };

export const initialEsState = (): EsState => ({
  world: createWorld(),
  lagMs: LAGS[1],
  readYourWrites: false,
  projectorOn: true,
  travel: null,
  last: null,
});

/** Brings the read model up to date at once (used to set up a demo's starting point). */
function settle(world: World): World {
  const p = { ...world.projection, rebuilding: false };
  let w: World = { ...world, projection: p };
  while (projectorBusy(w)) w = advance(w, 0, { lagMs: -Infinity, running: true });
  return w;
}

function step(state: EsState, s: DemoStep): EsState {
  switch (s.type) {
    case "command": {
      const r = handleCommand(state.world, s.command);
      return { ...state, world: r.world, last: { kind: "command", who: "A", command: s.command, result: r.result } };
    }
    case "stale": {
      const command: Command = { type: "withdraw", amount: WITHDRAW };
      const r = staleCommand(state.world, command);
      return { ...state, world: r.world, last: { kind: "command", who: "B", command, result: r.result } };
    }
    case "snapshot": {
      const world = takeSnapshot(state.world);
      return { ...state, world, last: { kind: "snapshot", version: world.snapshot?.version ?? 0 } };
    }
    case "rebuild":
      return { ...state, world: startRebuild(state.world), last: { kind: "rebuild" }, projectorOn: true };
  }
}

export function esReducer(state: EsState, action: EsAction): EsState {
  switch (action.type) {
    case "tick":
      return {
        ...state,
        world: advance(state.world, Math.min(Math.max(action.dtMs, 0), MAX_TICK_MS), { lagMs: state.lagMs, running: state.projectorOn }),
      };
    case "command":
      return step({ ...state, travel: null }, { type: "command", command: action.command });
    case "stale":
      return step({ ...state, travel: null }, { type: "stale" });
    case "snapshot":
      return step(state, { type: "snapshot" });
    case "rebuild":
      return step(state, { type: "rebuild" });
    case "setLag":
      return { ...state, lagMs: action.lagMs };
    case "setReadYourWrites":
      return { ...state, readYourWrites: action.on };
    case "setProjector":
      return { ...state, projectorOn: action.on };
    case "travel":
      return { ...state, travel: action.to !== null && action.to >= state.world.events.length ? null : action.to };
    case "reset":
      return { ...initialEsState(), lagMs: state.lagMs, readYourWrites: state.readYourWrites };
    case "demo": {
      const d = action.demo;
      let s: EsState = {
        ...initialEsState(),
        lagMs: d.lagMs ?? state.lagMs,
        readYourWrites: d.readYourWrites ?? false,
      };
      d.steps.forEach((st, i) => {
        if (d.settleBeforeLast && i === d.steps.length - 1) s = { ...s, world: settle(s.world) };
        s = step(s, st);
      });
      const travel = d.travel ?? null;
      return { ...s, projectorOn: true, travel: travel !== null && travel < s.world.events.length ? travel : null };
    }
  }
}

/** Whether the sim clock should run: the projector is on and has events to apply. */
export function isRunning(state: EsState): boolean {
  return state.projectorOn && projectorBusy(state.world);
}

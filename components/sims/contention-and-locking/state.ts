import { createWorld, isDone, nextInTurn, raceStep, stepTxn, type ContentionConfig, type World } from "@/lib/sim/contention-and-locking";

export type Mode = "turns" | "race";

/** Sim-clock milliseconds between statements when playing two buyers in turns, and in a race. */
export const TURN_MS = 900;
export const RACE_MS = 110;
/** The most time one frame may add, so a frame after a long pause doesn't run many statements at once. */
const MAX_TICK_MS = 250;

export const SEAT_COUNTS = [1, 2, 5] as const;
export const RACE_BUYERS = [10, 50] as const;

export type ContentionSettings = Omit<ContentionConfig, "buyers"> & {
  mode: Mode;
  raceBuyers: number;
};

export const DEFAULT_SETTINGS: ContentionSettings = {
  engine: "postgres",
  strategy: "naive",
  lockWait: "wait",
  seats: 1,
  mode: "turns",
  raceBuyers: 10,
};

export function configOf(s: ContentionSettings): ContentionConfig {
  return {
    engine: s.engine,
    strategy: s.strategy,
    lockWait: s.lockWait,
    seats: s.seats,
    buyers: s.mode === "turns" ? 2 : s.raceBuyers,
  };
}

export type ContentionState = {
  settings: ContentionSettings;
  world: World;
  /** Seed for the race's interleaving; "New interleaving" bumps it. */
  seed: number;
  running: boolean;
  /** Sim time accumulated towards the next statement. */
  acc: number;
};

export type ContentionAction =
  | { type: "tick"; dtMs: number }
  | { type: "step"; txn: number }
  | { type: "set"; patch: Partial<ContentionSettings> }
  | { type: "setRunning"; on: boolean }
  | { type: "reset" }
  | { type: "shuffle" }
  /** Starts a fresh run with the settings a paragraph describes, and plays it. */
  | { type: "demo"; patch: Partial<ContentionSettings> };

export const initialContentionState = (): ContentionState => ({
  settings: DEFAULT_SETTINGS,
  world: createWorld(configOf(DEFAULT_SETTINGS)),
  seed: 1,
  running: false,
  acc: 0,
});

/** One automatic statement: the next buyer in turn, or a pseudo-random one in a race. */
function autoStep(state: ContentionState): World {
  if (state.settings.mode === "race") return raceStep(state.world, state.seed);
  const i = nextInTurn(state.world);
  return i === null ? state.world : stepTxn(state.world, i);
}

export function contentionReducer(state: ContentionState, action: ContentionAction): ContentionState {
  switch (action.type) {
    case "tick": {
      if (!state.running) return state;
      const interval = state.settings.mode === "race" ? RACE_MS : TURN_MS;
      let acc = state.acc + Math.min(Math.max(action.dtMs, 0), MAX_TICK_MS);
      let world = state.world;
      let next = state;
      while (acc >= interval && !isDone(world)) {
        acc -= interval;
        world = autoStep({ ...next, world });
        next = { ...next, world };
      }
      const done = isDone(world);
      return { ...state, world, acc: done ? 0 : acc, running: !done };
    }
    case "step":
      // A hand step pauses auto-play, so the reader controls the interleaving.
      return {
        ...state,
        world: stepTxn(state.world, action.txn),
        running: false,
        acc: 0,
      };
    case "set": {
      const settings = { ...state.settings, ...action.patch };
      return {
        ...state,
        settings,
        world: createWorld(configOf(settings)),
        running: false,
        acc: 0,
      };
    }
    case "setRunning": {
      if (!action.on) return { ...state, running: false };
      // Play after a finished run starts it again.
      const world = isDone(state.world) ? createWorld(configOf(state.settings)) : state.world;
      return { ...state, world, running: true, acc: 0 };
    }
    case "reset":
      return {
        ...state,
        world: createWorld(configOf(state.settings)),
        running: false,
        acc: 0,
      };
    case "shuffle":
      return {
        ...state,
        seed: state.seed + 1,
        world: createWorld(configOf(state.settings)),
        running: false,
        acc: 0,
      };
    case "demo": {
      const settings = { ...DEFAULT_SETTINGS, ...action.patch };
      return {
        ...state,
        settings,
        world: createWorld(configOf(settings)),
        running: true,
        acc: 0,
      };
    }
  }
}

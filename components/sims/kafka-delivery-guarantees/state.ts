import {
  addConsumer,
  createWorld,
  crashBroker,
  crashConsumer,
  isDone,
  removeConsumer,
  stepWithScript,
  type KafkaConfig,
  type ScriptEvent,
  type World,
} from "@/lib/sim/kafka-delivery-guarantees";

/** Sim-clock milliseconds per tick. */
export const TICK_MS = 520;
/** The most time one frame may add, so a frame after a long pause doesn't run many ticks at once. */
const MAX_FRAME_MS = 250;

export type KafkaSettings = Omit<KafkaConfig, "seed">;

export const DEFAULT_SETTINGS: KafkaSettings = {
  partitions: 3,
  consumers: 2,
  commit: "after",
  acks: "all",
  keys: "keyed",
};

const SEED = 1;
const configOf = (s: KafkaSettings): KafkaConfig => ({ ...s, seed: SEED });

export type KafkaState = {
  settings: KafkaSettings;
  world: World;
  running: boolean;
  acc: number;
  /** Actions a "show me" button scheduled at given ticks (replayed by Replay, cleared by Reset). */
  script: ScriptEvent[];
};

export type KafkaAction =
  | { type: "tick"; dtMs: number }
  | { type: "step" }
  | { type: "set"; patch: Partial<KafkaSettings> }
  | { type: "setRunning"; on: boolean }
  | { type: "reset" }
  | { type: "crashConsumer" }
  | { type: "crashBroker" }
  | { type: "addConsumer" }
  | { type: "removeConsumer" }
  /** Starts a fresh run with the settings and scheduled failures a paragraph describes, and plays it. */
  | { type: "demo"; patch: Partial<KafkaSettings>; script?: ScriptEvent[] };

export const initialKafkaState = (): KafkaState => ({
  settings: DEFAULT_SETTINGS,
  world: createWorld(configOf(DEFAULT_SETTINGS)),
  running: false,
  acc: 0,
  script: [],
});

const fresh = (state: KafkaState, settings: KafkaSettings, script: ScriptEvent[] = []): KafkaState => ({
  ...state,
  settings,
  world: createWorld(configOf(settings)),
  running: false,
  acc: 0,
  script,
});

export function kafkaReducer(state: KafkaState, action: KafkaAction): KafkaState {
  switch (action.type) {
    case "tick": {
      if (!state.running) return state;
      let acc = state.acc + Math.min(Math.max(action.dtMs, 0), MAX_FRAME_MS);
      let world = state.world;
      while (acc >= TICK_MS && !isDone(world)) {
        acc -= TICK_MS;
        world = stepWithScript(world, state.script);
      }
      const done = isDone(world);
      return { ...state, world, acc: done ? 0 : acc, running: !done };
    }
    case "step":
      return { ...state, world: stepWithScript(state.world, state.script), running: false, acc: 0 };
    case "set":
      return fresh(state, { ...state.settings, ...action.patch });
    case "setRunning": {
      if (!action.on) return { ...state, running: false };
      const world = isDone(state.world) ? createWorld(configOf(state.settings)) : state.world;
      return { ...state, world, running: true, acc: 0 };
    }
    case "reset":
      return fresh(state, state.settings);
    case "crashConsumer":
      return { ...state, world: crashConsumer(state.world) };
    case "crashBroker":
      return { ...state, world: crashBroker(state.world) };
    case "addConsumer":
    case "removeConsumer": {
      // Before the run starts, changing the count just sets up a different group.
      if (state.world.tick === 0) {
        const consumers = state.settings.consumers + (action.type === "addConsumer" ? 1 : -1);
        if (consumers < 1 || consumers > 6) return state;
        return fresh(state, { ...state.settings, consumers }, state.script);
      }
      const world = action.type === "addConsumer" ? addConsumer(state.world) : removeConsumer(state.world);
      return { ...state, world };
    }
    case "demo":
      return { ...fresh(state, { ...DEFAULT_SETTINGS, ...action.patch }, action.script ?? []), running: true };
  }
}

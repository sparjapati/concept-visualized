import {
  createScenario,
  createWorld,
  currentLeader,
  heal,
  kill,
  partitionLeader,
  restart,
  step,
  write,
  type ScenarioName,
  type World,
} from "@/lib/sim/raft-leader-election";

/** Sim-clock milliseconds per tick (one tick stands for 10 ms of cluster time). */
export const TICK_MS = 70;
/** The most time one frame may add, so a frame after a long pause doesn't run many ticks at once. */
const MAX_FRAME_MS = 250;
const SEED = 7;

export type RaftSettings = { nodes: 3 | 5; preVote: boolean };
export const DEFAULT_SETTINGS: RaftSettings = { nodes: 5, preVote: false };

export type RaftState = {
  settings: RaftSettings;
  world: World;
  running: boolean;
  /** Sim time since the last tick, so messages glide between ticks. */
  acc: number;
  /** The server the reader clicked; null targets the current leader. */
  selected: number | null;
};

export type RaftAction =
  | { type: "tick"; dtMs: number }
  | { type: "step" }
  | { type: "setRunning"; on: boolean }
  | { type: "reset" }
  | { type: "set"; patch: Partial<RaftSettings> }
  | { type: "select"; id: number }
  | { type: "write" }
  | { type: "toggleNode" }
  | { type: "split" }
  | { type: "heal" }
  /** Starts a scripted scenario (or a fresh cluster) with the given settings, and plays it. */
  | { type: "demo"; scenario?: ScenarioName; patch?: Partial<RaftSettings> };

const build = (settings: RaftSettings, scenario: ScenarioName | null): World =>
  scenario ? createScenario(scenario, { ...settings, seed: SEED }) : createWorld({ ...settings, seed: SEED });

const settingsOf = (w: World): RaftSettings => ({ nodes: w.config.nodes, preVote: w.config.preVote });

export const initialRaftState = (): RaftState => ({
  settings: DEFAULT_SETTINGS,
  world: build(DEFAULT_SETTINGS, null),
  running: false,
  acc: 0,
  selected: null,
});

/** The server a write goes to: the clicked one if it leads, otherwise the leader with the highest term. */
export function writeTarget(state: RaftState): number | null {
  const { world, selected } = state;
  if (selected !== null && world.nodes[selected]?.alive && world.nodes[selected].role === "leader") return selected;
  return currentLeader(world)?.id ?? null;
}

/** The server Crash / Restart acts on: the clicked one, otherwise the current leader. */
export function faultTarget(state: RaftState): number | null {
  return state.selected ?? currentLeader(state.world)?.id ?? null;
}

export function raftReducer(state: RaftState, action: RaftAction): RaftState {
  switch (action.type) {
    case "tick": {
      if (!state.running) return state;
      let acc = state.acc + Math.min(Math.max(action.dtMs, 0), MAX_FRAME_MS);
      let world = state.world;
      while (acc >= TICK_MS) {
        acc -= TICK_MS;
        world = step(world);
      }
      return { ...state, world, acc };
    }
    case "step":
      return { ...state, world: step(state.world), running: false, acc: 0 };
    case "setRunning":
      return { ...state, running: action.on, acc: 0 };
    case "reset":
      return { ...state, world: build(state.settings, state.world.scenario), running: false, acc: 0, selected: null };
    case "set": {
      const settings = { ...state.settings, ...action.patch };
      return { ...state, settings, world: build(settings, null), running: false, acc: 0, selected: null };
    }
    case "select":
      return { ...state, selected: state.selected === action.id ? null : action.id };
    case "write": {
      const id = writeTarget(state);
      return id === null ? state : { ...state, world: write(state.world, id) };
    }
    case "toggleNode": {
      const id = faultTarget(state);
      if (id === null) return state;
      const world = state.world.nodes[id].alive ? kill(state.world, id) : restart(state.world, id);
      // Keep pointing at a crashed leader so the same button restarts it.
      return { ...state, world, selected: id };
    }
    case "split":
      return { ...state, world: partitionLeader(state.world) };
    case "heal":
      return { ...state, world: heal(state.world) };
    case "demo": {
      const world = build({ ...state.settings, ...action.patch }, action.scenario ?? null);
      return { ...state, settings: settingsOf(world), world, running: true, acc: 0, selected: null };
    }
  }
}

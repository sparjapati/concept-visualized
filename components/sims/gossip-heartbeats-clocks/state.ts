import {
  DEFAULT_FD,
  allInformed,
  averageRounds,
  clockScript,
  crash,
  createClocks,
  createFd,
  createGossip,
  deliver,
  fdRun,
  fdStep,
  gcPause,
  gossipRound,
  localEvent,
  recover,
  selectEvent,
  sendMessage,
  type ClockScript,
  type ClockWorld,
  type FdWorld,
  type GossipStyle,
  type GossipWorld,
  type Network,
} from "@/lib/sim/gossip-heartbeats-clocks";

export type Mode = "gossip" | "failure" | "clocks";

/** Sim-clock ms per gossip round while playing. */
export const ROUND_MS = 900;
/** Sim-clock ms per 100 ms failure-detector step: cluster time runs at 2×. */
export const FD_TICK_MS = 50;
/** The most time one frame may add, so a frame after a long pause doesn't run many steps at once. */
const MAX_FRAME_MS = 250;

export type GossipSettings = { n: 8 | 12 | 16; fanout: 1 | 2 | 3; style: GossipStyle };
export type FdSettings = { network: Network; timeoutMs: 2000 | 5000 };

export type SimState = {
  mode: Mode;
  gossipSettings: GossipSettings;
  gossipSeed: number;
  gossip: GossipWorld;
  /** Mean rounds to reach everyone over 200 seeds, for the current settings. */
  gossipAverage: number;
  fdSettings: FdSettings;
  fd: FdWorld;
  clocks: ClockWorld;
  /** The process the clock buttons act on. */
  clockProc: number;
  running: boolean;
  acc: number;
};

export type SimAction =
  | { type: "mode"; mode: Mode }
  | { type: "tick"; dtMs: number }
  | { type: "setRunning"; on: boolean }
  | { type: "step" }
  | { type: "reset" }
  | { type: "gossip"; patch: Partial<GossipSettings> }
  | { type: "reseed" }
  | { type: "fd"; patch: Partial<FdSettings> }
  | { type: "gc" }
  | { type: "toggleCrash" }
  | { type: "clockProc"; proc: number }
  | { type: "local" }
  | { type: "send"; to: number }
  | { type: "deliver"; msg: number }
  | { type: "select"; id: number }
  /** Prose "show me" presets. */
  | { type: "demoGossip"; patch?: Partial<GossipSettings> }
  | { type: "demoFd"; patch?: Partial<FdSettings>; fault?: "crash" | "gc" }
  | { type: "demoClocks"; script: ClockScript };

export const DEFAULT_GOSSIP: GossipSettings = { n: 16, fanout: 1, style: "push" };
export const DEFAULT_FD_SETTINGS: FdSettings = { network: "calm", timeoutMs: 5000 };

const buildGossip = (s: GossipSettings, seed: number) => createGossip({ n: s.n, fanout: s.fanout, style: s.style, seed });
const buildFd = (s: FdSettings) => createFd({ ...DEFAULT_FD, network: s.network, timeoutMs: s.timeoutMs });
/** Seconds of healthy heartbeats before a preset's fault, so the chart has history. */
const WARMUP_MS = 12_000;

export const initialState = (): SimState => ({
  mode: "gossip",
  gossipSettings: DEFAULT_GOSSIP,
  gossipSeed: 1,
  gossip: buildGossip(DEFAULT_GOSSIP, 1),
  gossipAverage: averageRounds(DEFAULT_GOSSIP.n, DEFAULT_GOSSIP.fanout, DEFAULT_GOSSIP.style),
  fdSettings: DEFAULT_FD_SETTINGS,
  fd: buildFd(DEFAULT_FD_SETTINGS),
  clocks: createClocks(),
  clockProc: 0,
  running: false,
  acc: 0,
});

function withGossip(state: SimState, settings: GossipSettings, seed: number): SimState {
  return {
    ...state,
    mode: "gossip",
    gossipSettings: settings,
    gossipSeed: seed,
    gossip: buildGossip(settings, seed),
    gossipAverage: averageRounds(settings.n, settings.fanout, settings.style),
    acc: 0,
  };
}

export function reducer(state: SimState, action: SimAction): SimState {
  switch (action.type) {
    case "mode":
      return { ...state, mode: action.mode, running: false, acc: 0 };
    case "tick": {
      if (!state.running) return state;
      let acc = state.acc + Math.min(Math.max(action.dtMs, 0), MAX_FRAME_MS);
      if (state.mode === "gossip") {
        let gossip = state.gossip;
        while (acc >= ROUND_MS && !allInformed(gossip)) {
          acc -= ROUND_MS;
          gossip = gossipRound(gossip);
        }
        return { ...state, gossip, acc, running: !allInformed(gossip) };
      }
      if (state.mode === "failure") {
        let fd = state.fd;
        while (acc >= FD_TICK_MS) {
          acc -= FD_TICK_MS;
          fd = fdStep(fd);
        }
        return { ...state, fd, acc };
      }
      return { ...state, running: false };
    }
    case "setRunning": {
      if (state.mode === "clocks") return state;
      // Play on a finished gossip run starts it again.
      const restart = action.on && state.mode === "gossip" && allInformed(state.gossip);
      return {
        ...state,
        running: action.on,
        acc: 0,
        gossip: restart ? buildGossip(state.gossipSettings, state.gossipSeed) : state.gossip,
      };
    }
    case "step":
      if (state.mode === "gossip") return allInformed(state.gossip) ? state : { ...state, gossip: gossipRound(state.gossip), running: false };
      if (state.mode === "failure") return { ...state, fd: fdRun(state.fd, 1000), running: false };
      return state;
    case "reset":
      if (state.mode === "gossip") return { ...state, gossip: buildGossip(state.gossipSettings, state.gossipSeed), running: false, acc: 0 };
      if (state.mode === "failure") return { ...state, fd: buildFd(state.fdSettings), running: false, acc: 0 };
      return { ...state, clocks: createClocks() };
    case "gossip":
      return { ...withGossip(state, { ...state.gossipSettings, ...action.patch }, state.gossipSeed), running: false };
    case "reseed":
      return { ...state, gossipSeed: state.gossipSeed + 1, gossip: buildGossip(state.gossipSettings, state.gossipSeed + 1), running: false, acc: 0 };
    case "fd": {
      const fdSettings = { ...state.fdSettings, ...action.patch };
      return { ...state, fdSettings, fd: buildFd(fdSettings), running: false, acc: 0 };
    }
    case "gc":
      return { ...state, fd: gcPause(state.fd), running: true };
    case "toggleCrash":
      return { ...state, fd: state.fd.crashedAt === null ? crash(state.fd) : recover(state.fd), running: true };
    case "clockProc":
      return { ...state, clockProc: action.proc };
    case "local":
      return { ...state, clocks: localEvent(state.clocks, state.clockProc) };
    case "send":
      return { ...state, clocks: sendMessage(state.clocks, state.clockProc, action.to) };
    case "deliver":
      return { ...state, clocks: deliver(state.clocks, action.msg) };
    case "select":
      return { ...state, clocks: selectEvent(state.clocks, action.id) };
    case "demoGossip":
      return { ...withGossip(state, { ...state.gossipSettings, ...action.patch }, state.gossipSeed), running: true };
    case "demoFd": {
      const fdSettings = { ...state.fdSettings, ...action.patch };
      let fd = fdRun(buildFd(fdSettings), WARMUP_MS);
      if (action.fault === "crash") fd = crash(fd);
      if (action.fault === "gc") fd = gcPause(fd);
      return { ...state, mode: "failure", fdSettings, fd, running: true, acc: 0 };
    }
    case "demoClocks":
      return { ...state, mode: "clocks", clocks: clockScript(action.script), running: false, acc: 0 };
  }
}

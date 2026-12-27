"use client";

import { createSimStore } from "@/components/viz/sim-store";
import type { LinkParams, Scenario } from "@/lib/sim/tcp-udp";
import { SEGMENTS, isLost } from "@/lib/sim/tcp-udp";

/** The link and stream settings, plus the replay cursor (null = the whole run is shown). */
export type TcpUdpState = LinkParams & { cursor: number | null; playing: boolean };

export type TcpUdpPreset = "clean" | "fast-retransmit" | "timeout" | "live" | "heavy-loss" | "far";

export type TcpUdpAction =
  | { type: "set"; rttMs?: number; lossPct?: number; scenario?: Scenario }
  | { type: "reshuffle" }
  | { type: "toggleDrop"; seq: number }
  | { type: "clearDrops" }
  | { type: "preset"; preset: TcpUdpPreset }
  | { type: "play"; end: number }
  | { type: "pause" }
  | { type: "seek"; cursor: number | null }
  | { type: "tick"; dtMs: number; end: number };

const DEFAULTS: TcpUdpState = { rttMs: 100, lossPct: 0, seed: 1, drops: { 5: true }, scenario: "file", cursor: null, playing: false };

const PRESETS: Record<TcpUdpPreset, Partial<TcpUdpState>> = {
  clean: { rttMs: 100, lossPct: 0, drops: {}, scenario: "file" },
  "fast-retransmit": { rttMs: 100, lossPct: 0, drops: { 5: true }, scenario: "file" },
  timeout: { rttMs: 100, lossPct: 0, drops: { [SEGMENTS - 1]: true }, scenario: "file" },
  live: { rttMs: 100, lossPct: 0, drops: { 5: true }, scenario: "live" },
  "heavy-loss": { rttMs: 100, lossPct: 15, seed: 4, drops: {}, scenario: "file" },
  far: { rttMs: 300, lossPct: 0, drops: {}, scenario: "file" },
};

/** A full replay takes this long in real time (at 1× sim speed), whatever the run's length. */
export const REPLAY_MS = 6000;

/** Settings changes stop a replay and show the new run's result in full. */
const stopped = { cursor: null, playing: false } as const;

export function tcpUdpReducer(state: TcpUdpState, action: TcpUdpAction): TcpUdpState {
  switch (action.type) {
    case "set":
      return {
        ...state,
        rttMs: action.rttMs ?? state.rttMs,
        lossPct: action.lossPct ?? state.lossPct,
        scenario: action.scenario ?? state.scenario,
        ...stopped,
      };
    case "reshuffle":
      return { ...state, seed: state.seed + 1, ...stopped };
    case "toggleDrop":
      return { ...state, drops: { ...state.drops, [action.seq]: !isLost(state, action.seq, 0) }, ...stopped };
    case "clearDrops":
      return { ...state, drops: {}, lossPct: 0, ...stopped };
    case "preset":
      return { ...state, ...PRESETS[action.preset], ...stopped };
    case "play": {
      const atEnd = state.cursor === null || state.cursor >= action.end;
      return { ...state, playing: true, cursor: atEnd ? 0 : state.cursor };
    }
    case "pause":
      return { ...state, playing: false };
    case "seek":
      return { ...state, playing: false, cursor: action.cursor };
    case "tick": {
      if (!state.playing || state.cursor === null) return state;
      // Cap a step, so a frame after a long pause can't jump far.
      const step = (Math.min(action.dtMs, 100) * action.end) / REPLAY_MS;
      const cursor = state.cursor + step;
      return cursor >= action.end ? { ...state, cursor: null, playing: false } : { ...state, cursor };
    }
  }
}

const store = createSimStore("TcpUdp", tcpUdpReducer, (): TcpUdpState => DEFAULTS);

/** Shares the link settings between the sim and the "show me" buttons in the page's prose. */
export const TcpUdpProvider = store.Provider;
export const useTcpUdp = store.useSim;
export const ShowMeTcpUdp = store.ShowMe;

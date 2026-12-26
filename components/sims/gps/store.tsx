"use client";

import { createSimStore } from "@/components/viz/sim-store";
import { MAP_HEIGHT, MAP_WIDTH, type Point } from "@/lib/sim/gps";

/** The reader's choices: which satellites the receiver sees, where it really is, and how wrong its clock is. */
export type GpsState = {
  /** Ids of the visible satellites, in SATELLITES order. */
  visible: string[];
  /** The receiver's true position, km on the illustrative map. */
  receiver: Point;
  /** Receiver clock bias, µs (positive = its clock runs ahead). */
  biasUs: number;
  /** Standard deviation of the per-satellite range noise, km (illustrative). */
  noiseKm: number;
  /** Seed of the current noise draw, so "new noise" is repeatable. */
  seed: number;
  /** Draw each circle shrunk by the solved c·Δt, so they meet at the solved fix. */
  correct: boolean;
};

export type GpsPreset = "two" | "bias" | "solved" | "bunched" | "canyon";

export type GpsAction =
  | { type: "toggle"; id: string }
  | { type: "move"; to: Point }
  | { type: "nudge"; dx: number; dy: number }
  | { type: "set"; patch: Partial<Pick<GpsState, "biasUs" | "noiseKm" | "correct">> }
  | { type: "reroll" }
  | { type: "preset"; preset: GpsPreset };

/** How close to the map's edge the receiver may go, km: it stays inside the ring of satellites. */
const RECEIVER_MARGIN = 12;
export const RECEIVER_MIN: Point = { x: RECEIVER_MARGIN, y: RECEIVER_MARGIN };
export const RECEIVER_MAX: Point = { x: MAP_WIDTH - RECEIVER_MARGIN, y: MAP_HEIGHT - RECEIVER_MARGIN };
export const DEFAULT_RECEIVER: Point = { x: 44, y: 46 };
export const BIAS_MIN_US = -40;
export const BIAS_MAX_US = 40;
export const NOISE_OPTIONS_KM = [0, 0.3, 1, 2] as const;

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, Math.round(n * 10) / 10));
const clampPoint = (p: Point): Point => ({ x: clamp(p.x, RECEIVER_MIN.x, RECEIVER_MAX.x), y: clamp(p.y, RECEIVER_MIN.y, RECEIVER_MAX.y) });

const ORDER = ["G1", "G2", "G3", "G4", "G5", "G6"];

const PRESETS: Record<GpsPreset, Omit<GpsState, "seed">> = {
  two: { visible: ["G1", "G2"], receiver: DEFAULT_RECEIVER, biasUs: 0, noiseKm: 0, correct: false },
  bias: { visible: ["G1", "G2", "G3"], receiver: DEFAULT_RECEIVER, biasUs: 20, noiseKm: 0, correct: false },
  solved: { visible: ["G1", "G2", "G3"], receiver: DEFAULT_RECEIVER, biasUs: 20, noiseKm: 0, correct: true },
  bunched: { visible: ["G4", "G5", "G6"], receiver: DEFAULT_RECEIVER, biasUs: 20, noiseKm: 0.3, correct: true },
  canyon: { visible: ["G2", "G4", "G5", "G6"], receiver: DEFAULT_RECEIVER, biasUs: 20, noiseKm: 1, correct: true },
};

export function gpsReducer(state: GpsState, action: GpsAction): GpsState {
  switch (action.type) {
    case "toggle": {
      const on = state.visible.includes(action.id);
      const visible = on ? state.visible.filter((v) => v !== action.id) : [...state.visible, action.id];
      return { ...state, visible: ORDER.filter((id) => visible.includes(id)) };
    }
    case "move":
      return { ...state, receiver: clampPoint(action.to) };
    case "nudge":
      return { ...state, receiver: clampPoint({ x: state.receiver.x + action.dx, y: state.receiver.y + action.dy }) };
    case "set":
      return { ...state, ...action.patch };
    case "reroll":
      return { ...state, seed: state.seed + 1 };
    case "preset":
      return { ...PRESETS[action.preset], seed: state.seed };
  }
}

const store = createSimStore("Gps", gpsReducer, (): GpsState => ({ ...PRESETS.bias, biasUs: 0, correct: true, seed: 1 }));

/** Shares the receiver, satellites and clock between the GPS map and the "show me" buttons in the prose. */
export const GpsProvider = store.Provider;
export const useGps = store.useSim;
export const ShowMeGps = store.ShowMe;

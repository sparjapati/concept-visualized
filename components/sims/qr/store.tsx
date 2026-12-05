"use client";

import { createSimStore } from "@/components/viz/sim-store";
import { DEFAULT_TEXT, type Level } from "@/lib/sim/qr";

export type QrView = "scan" | "layers";
export const LOGO_PERCENTS = [0, 20, 30, 40] as const;

/** The reader's text and level, the damage done so far, and which mask is forced (null = lowest penalty). */
export type QrState = {
  text: string;
  level: Level;
  view: QrView;
  /** Modules flipped by hand or by scuffing, as y * size + x. */
  flips: number[];
  /** Width of the centre logo as a percentage of the code. */
  logo: number;
  mask: number | null;
  /** How many times "scuff" was pressed: the seed of the next scuff, so it is repeatable. */
  scuffs: number;
};

export type QrAction =
  | { type: "set"; patch: Partial<Pick<QrState, "text" | "level" | "view" | "logo" | "mask">> }
  | { type: "toggle"; indices: number[] }
  | { type: "scuff"; indices: number[] }
  | { type: "clear" };

export function qrReducer(state: QrState, action: QrAction): QrState {
  switch (action.type) {
    case "set": {
      const changesCode = (action.patch.text !== undefined && action.patch.text !== state.text) || (action.patch.level !== undefined && action.patch.level !== state.level);
      return { ...state, ...action.patch, flips: changesCode ? [] : state.flips, scuffs: changesCode ? 0 : state.scuffs };
    }
    case "toggle": {
      // If every module of the group is already flipped, un-flip them; otherwise flip them all.
      const set = new Set(state.flips);
      const allFlipped = action.indices.every((i) => set.has(i));
      for (const i of action.indices) {
        if (allFlipped) set.delete(i);
        else set.add(i);
      }
      return { ...state, flips: [...set] };
    }
    case "scuff": {
      const set = new Set(state.flips);
      for (const i of action.indices) set.add(i);
      return { ...state, flips: [...set], scuffs: state.scuffs + 1 };
    }
    case "clear":
      return { ...state, flips: [], logo: 0, scuffs: 0 };
  }
}

const store = createSimStore("Qr", qrReducer, (): QrState => ({ text: DEFAULT_TEXT, level: "M", view: "layers", flips: [], logo: 0, mask: null, scuffs: 0 }));

/** Shares the text, level, damage and mask between the QR sims and the "show me" buttons in the prose. */
export const QrProvider = store.Provider;
export const useQr = store.useSim;
export const ShowMeQr = store.ShowMe;

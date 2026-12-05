"use client";

import { createSimStore } from "@/components/viz/sim-store";
import { SNAPSHOT, fullCopy, initialFs, reflink, removeFile, writeBlock, type Fs, type OpResult } from "@/lib/sim/reflink";

export type CloneState = { fs: Fs; gb: number; made: number; last: Pick<OpResult, "ok" | "message" | "seconds" | "blocksWritten" | "blocksFreed"> | null };
export type CloneAction =
  | { type: "copy"; mode: "full" | "reflink" }
  | { type: "write"; file: string; index: number }
  | { type: "delete"; file: string }
  | { type: "size"; gb: number }
  | { type: "reset" };

export const initialClone = (): CloneState => ({ fs: initialFs(), gb: 100, made: 0, last: null });

export function cloneReducer(state: CloneState, action: CloneAction): CloneState {
  let r: OpResult;
  switch (action.type) {
    case "reset":
      return { ...initialClone(), gb: state.gb };
    case "size":
      return { ...state, gb: action.gb };
    case "copy": {
      const name = `devbox-${state.made + 1}`;
      r = (action.mode === "full" ? fullCopy : reflink)(state.fs, SNAPSHOT, name, state.gb);
      return { ...state, fs: r.fs, made: r.ok ? state.made + 1 : state.made, last: r };
    }
    case "write":
      r = writeBlock(state.fs, action.file, action.index);
      return { ...state, fs: r.fs, last: r };
    case "delete":
      r = removeFile(state.fs, action.file);
      return { ...state, fs: r.fs, last: r };
  }
}

const store = createSimStore("Reflink", cloneReducer, initialClone);
export const ReflinkProvider = store.Provider;
export const useReflink = store.useSim;
export const ShowMeClone = store.ShowMe;

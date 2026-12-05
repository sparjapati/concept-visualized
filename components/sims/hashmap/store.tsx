"use client";

import { createSimStore } from "@/components/viz/sim-store";
import {
  MORE_KEYS,
  STARTER_KEYS,
  emptyMap,
  get,
  mapOf,
  put,
  sameHashKeys,
  type GetResult,
  type MapState,
  type PutResult,
  type Resize,
} from "@/lib/sim/hashmap";

/** What the reader just did, kept so the sim can walk through the key's journey. */
export type Operation =
  | { kind: "put"; key: string; result: PutResult; batch: number }
  | { kind: "get"; key: string; result: GetResult };

export type HashMapState = {
  map: MapState;
  op: Operation | null;
  /** The most recent resize, kept until the next one so its lo/hi split can be read. */
  resize: Resize | null;
  /** The bucket whose chain is shown in detail; null means "follow the last operation". */
  selected: number | null;
  /** The next value to store, so entries are distinguishable. */
  nextValue: number;
};

export type HashMapAction =
  | { type: "put"; keys: string[] }
  | { type: "get"; key: string }
  | { type: "select"; index: number }
  | { type: "reset" }
  | { type: "clear" }
  /** Put several keys of a preset family: "words" or "same-hash". */
  | { type: "preset"; family: "words" | "same-hash"; count: number }
  /** Start from a map made of exactly these keys. */
  | { type: "load"; keys: string[] };

export function initialHashMapState(): HashMapState {
  return { map: mapOf(STARTER_KEYS), op: null, resize: null, selected: null, nextValue: STARTER_KEYS.length + 1 };
}

function putAll(state: HashMapState, keys: string[]): HashMapState {
  let { map, resize, nextValue } = state;
  let op = state.op;
  for (const key of keys) {
    const result = put(map, key, nextValue++);
    map = result.map;
    const lastResize = result.resizes.filter((r) => r.moves.length > 0).at(-1);
    if (lastResize) resize = lastResize;
    op = { kind: "put", key, result, batch: keys.length };
  }
  return { map, op, resize, selected: null, nextValue };
}

/** The first `count` keys of a family that the map does not hold yet. */
function nextKeys(map: MapState, family: "words" | "same-hash", count: number): string[] {
  const held = new Set(map.bins.flatMap((b) => b.entries.map((e) => e.key)));
  const pool = family === "words" ? MORE_KEYS : sameHashKeys(64);
  return pool.filter((k) => !held.has(k)).slice(0, count);
}

export function hashMapReducer(state: HashMapState, action: HashMapAction): HashMapState {
  switch (action.type) {
    case "put":
      return putAll(state, action.keys);
    case "preset":
      return putAll(state, nextKeys(state.map, action.family, action.count));
    case "get":
      return { ...state, op: { kind: "get", key: action.key, result: get(state.map, action.key) }, selected: null };
    case "select":
      return { ...state, selected: action.index };
    case "reset":
      return initialHashMapState();
    case "clear":
      return { map: emptyMap(), op: null, resize: null, selected: null, nextValue: 1 };
    case "load":
      return putAll({ map: emptyMap(), op: null, resize: null, selected: null, nextValue: 1 }, action.keys);
  }
}

const store = createSimStore("HashMap", hashMapReducer, initialHashMapState);

/** Shares the map between the bucket sim and the "show me" buttons in the page's prose. */
export const HashMapProvider = store.Provider;
export const useHashMap = store.useSim;
export const ShowMeHashMap = store.ShowMe;

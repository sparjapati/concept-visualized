import {
  addKey,
  classify,
  emptyFilter,
  naiveDelete,
  probeKey,
  query,
  rebuild,
  sampleKey,
  type BloomFilter,
  type Verdict,
} from "@/lib/sim/bloom-filters";

/** Simulated time between two keys while the filter is being filled. */
export const FILL_STEP_MS = 140;
/** Keys a "+10" press adds. */
export const BATCH = 10;

export type LastOp =
  | { kind: "add"; key: string; positions: number[]; newlySet: number; alreadyMaybe: boolean }
  | { kind: "query"; key: string; positions: number[]; set: boolean[]; verdict: Verdict; fresh: boolean }
  | { kind: "delete"; key: string; positions: number[]; cleared: number[]; falseNegatives: string[] }
  | { kind: "rebuild"; m: number; k: number }
  | { kind: "fill-done"; n: number };

export type Tally = { tn: number; fp: number; tp: number };

export type BloomSimState = {
  filter: BloomFilter;
  /** Index of the next sample key to add. */
  nextSample: number;
  /** Index of the next never-added key to query. */
  nextProbe: number;
  lastOp: LastOp | null;
  tally: Tally;
  /** Auto-fill: one key every FILL_STEP_MS until `fillTo` keys are in. */
  filling: boolean;
  fillTo: number;
  fillClockMs: number;
};

export type BloomDemo = {
  m: number;
  k: number;
  /** Sample keys added straight away. */
  n: number;
  /** What happens next. */
  then?: "query-fresh" | "fill" | "delete";
};

export type BloomAction =
  | { type: "setM"; m: number }
  | { type: "setK"; k: number }
  | { type: "add"; key: string }
  | { type: "addBatch" }
  | { type: "query"; key: string }
  | { type: "queryFresh" }
  | { type: "naiveDelete" }
  | { type: "startFill" }
  | { type: "setFilling"; on: boolean }
  | { type: "tick"; dtMs: number }
  | { type: "reset" }
  | { type: "demo"; demo: BloomDemo };

const INITIAL_M = 64;
const INITIAL_K = 3;

export const initialBloomSimState = (m = INITIAL_M, k = INITIAL_K): BloomSimState => ({
  filter: emptyFilter(m, k),
  nextSample: 0,
  nextProbe: 0,
  lastOp: null,
  tally: { tn: 0, fp: 0, tp: 0 },
  filling: false,
  fillTo: m,
  fillClockMs: 0,
});

/** Where an auto-fill stops: one key per bit, far past any sensible design point. */
export const fillTarget = (m: number): number => m;

function addSample(state: BloomSimState): BloomSimState {
  const key = sampleKey(state.nextSample);
  const r = addKey(state.filter, key);
  return {
    ...state,
    filter: r.filter,
    nextSample: state.nextSample + 1,
    lastOp: { kind: "add", key, positions: r.positions, newlySet: r.newlySet, alreadyMaybe: r.alreadyMaybe },
  };
}

function runQuery(state: BloomSimState, key: string, fresh: boolean): BloomSimState {
  const q = query(state.filter, key);
  const verdict = classify(state.filter, key);
  const tally = { ...state.tally };
  if (verdict === "definitely-not") tally.tn++;
  else if (verdict === "false-positive") tally.fp++;
  else tally.tp++;
  return { ...state, tally, lastOp: { kind: "query", key, positions: q.positions, set: q.set, verdict, fresh } };
}

function queryFresh(state: BloomSimState): BloomSimState {
  const added = new Set(state.filter.keys);
  let i = state.nextProbe;
  while (added.has(probeKey(i))) i++;
  return { ...runQuery(state, probeKey(i), true), nextProbe: i + 1 };
}

function deleteFirst(state: BloomSimState): BloomSimState {
  const key = state.filter.keys[0];
  if (key === undefined) return state;
  const positions = query(state.filter, key).positions;
  const r = naiveDelete(state.filter, key);
  return { ...state, filter: r.filter, filling: false, lastOp: { kind: "delete", key, positions, cleared: r.cleared, falseNegatives: r.falseNegatives } };
}

function withSamples(state: BloomSimState, n: number): BloomSimState {
  let next = state;
  for (let i = 0; i < n; i++) next = addSample(next);
  return next;
}

export function bloomReducer(state: BloomSimState, action: BloomAction): BloomSimState {
  switch (action.type) {
    case "setM":
    case "setK": {
      const m = action.type === "setM" ? action.m : state.filter.m;
      const k = action.type === "setK" ? action.k : state.filter.k;
      return {
        ...state,
        filter: rebuild(state.filter.keys, m, k),
        fillTo: fillTarget(m),
        tally: { tn: 0, fp: 0, tp: 0 },
        lastOp: { kind: "rebuild", m, k },
      };
    }
    case "add": {
      const key = action.key.trim();
      if (!key) return state;
      const r = addKey(state.filter, key);
      return { ...state, filter: r.filter, lastOp: { kind: "add", key, positions: r.positions, newlySet: r.newlySet, alreadyMaybe: r.alreadyMaybe } };
    }
    case "addBatch":
      return withSamples(state, BATCH);
    case "query": {
      const key = action.key.trim();
      return key ? runQuery(state, key, false) : state;
    }
    case "queryFresh":
      return queryFresh(state);
    case "naiveDelete":
      return deleteFirst(state);
    case "startFill":
      return { ...state, filling: state.filter.keys.length < state.fillTo, fillClockMs: 0 };
    case "setFilling":
      return { ...state, filling: action.on && state.filter.keys.length < state.fillTo };
    case "tick": {
      if (!state.filling) return state;
      let next: BloomSimState = { ...state, fillClockMs: state.fillClockMs + Math.max(0, action.dtMs) };
      // At most a few keys per frame, so a long pause doesn't dump a backlog in one go.
      for (let steps = 0; next.fillClockMs >= FILL_STEP_MS && steps < 3; steps++) {
        next = { ...addSample(next), fillClockMs: next.fillClockMs - FILL_STEP_MS };
        if (next.filter.keys.length >= next.fillTo) {
          return { ...next, filling: false, fillClockMs: 0, lastOp: { kind: "fill-done", n: next.filter.keys.length } };
        }
      }
      return { ...next, fillClockMs: Math.min(next.fillClockMs, FILL_STEP_MS) };
    }
    case "reset":
      return initialBloomSimState(state.filter.m, state.filter.k);
    case "demo": {
      const d = action.demo;
      let next = withSamples(initialBloomSimState(d.m, d.k), d.n);
      if (d.then === "query-fresh") next = queryFresh(next);
      if (d.then === "delete") next = deleteFirst(next);
      if (d.then === "fill") next = { ...next, filling: true, fillClockMs: 0 };
      return next;
    }
  }
}

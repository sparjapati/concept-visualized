import {
  INITIAL_KEYS,
  KEY_MAX,
  KEY_MIN,
  MAX_KEYS,
  buildTree,
  insertCost,
  query,
  randomKeys,
  type InsertResult,
  type Order,
  type QueryResult,
} from "@/lib/sim/database-indexing";

/** Time between one page lighting up and the next, so the reader can follow the path. */
export const REVEAL_MS = 380;

export type LastOp = { type: "query"; result: QueryResult } | { type: "insert"; result: InsertResult } | null;

export type IndexSimState = {
  order: Order;
  /** Keys in insertion order; a row's table page follows its position here. */
  keys: number[];
  /** Indexes the table carries; the tree drawn is the first, the others pay the same per write. */
  indexCount: number;
  seed: number;
  last: LastOp;
  /** Milliseconds since the last operation started lighting up its pages. */
  elapsed: number;
  animating: boolean;
};

export type IndexDemo = {
  order?: Order;
  indexCount?: number;
  op?: { type: "query"; lo: number; hi: number } | { type: "insert"; key: number };
};

export type IndexAction =
  | { type: "tick"; dtMs: number }
  | { type: "settle" }
  | { type: "setOrder"; order: Order }
  | { type: "setIndexCount"; count: number }
  | { type: "insert"; key: number }
  | { type: "insertRandom"; count: number }
  | { type: "query"; lo: number; hi: number }
  | { type: "reset" }
  | { type: "demo"; demo: IndexDemo };

export const initialIndexState = (): IndexSimState => ({
  order: 4,
  keys: [...INITIAL_KEYS],
  indexCount: 1,
  seed: 100,
  last: null,
  elapsed: 0,
  animating: false,
});

/** The pages the last operation lights up, in order: index pages, then table pages. */
export function revealSteps(last: LastOp): number {
  if (!last) return 0;
  if (last.type === "insert") return last.result.indexPath.length + 1;
  return last.result.indexPath.length + (last.result.heapPages > 0 ? 1 : 0);
}

export const revealed = (s: IndexSimState): number =>
  s.animating ? Math.min(Math.floor(s.elapsed / REVEAL_MS) + 1, revealSteps(s.last)) : revealSteps(s.last);

const clampKey = (k: number) => Math.min(Math.max(Math.round(k), KEY_MIN), KEY_MAX);

function start(state: IndexSimState, last: LastOp): IndexSimState {
  return { ...state, last, elapsed: 0, animating: last !== null };
}

function doQuery(state: IndexSimState, lo: number, hi: number): IndexSimState {
  const [a, b] = [clampKey(lo), clampKey(hi)].sort((x, y) => x - y);
  return start(state, { type: "query", result: query(state.keys, buildTree(state.keys, state.order), a, b) });
}

function doInsert(state: IndexSimState, key: number): IndexSimState {
  const k = clampKey(key);
  if (state.keys.includes(k) || state.keys.length >= MAX_KEYS) return state;
  const keys = [...state.keys, k];
  return start({ ...state, keys }, { type: "insert", result: insertCost(keys, state.order, state.indexCount) });
}

export function indexReducer(state: IndexSimState, action: IndexAction): IndexSimState {
  switch (action.type) {
    case "tick": {
      if (!state.animating) return state;
      const elapsed = state.elapsed + Math.min(Math.max(action.dtMs, 0), 100);
      const done = Math.floor(elapsed / REVEAL_MS) + 1 > revealSteps(state.last);
      return { ...state, elapsed, animating: !done };
    }
    case "settle":
      return { ...state, animating: false };
    case "setOrder":
      // A new order is a different tree: rebuild it from the same rows and clear the last result.
      return { ...state, order: action.order, last: null, animating: false };
    case "setIndexCount": {
      const indexCount = Math.min(Math.max(action.count, 1), 5);
      const last: LastOp =
        state.last?.type === "insert" ? { type: "insert", result: insertCost(state.keys, state.order, indexCount) } : state.last;
      return { ...state, indexCount, last };
    }
    case "insert":
      return doInsert(state, action.key);
    case "insertRandom": {
      const room = MAX_KEYS - state.keys.length;
      const fresh = randomKeys(state.keys, Math.min(action.count, room), state.seed);
      if (fresh.length === 0) return state;
      const keys = [...state.keys, ...fresh];
      return start({ ...state, keys, seed: state.seed + 1 }, { type: "insert", result: insertCost(keys, state.order, state.indexCount) });
    }
    case "query":
      return doQuery(state, action.lo, action.hi);
    case "reset":
      return { ...initialIndexState(), order: state.order, indexCount: state.indexCount };
    case "demo": {
      const d = action.demo;
      const base: IndexSimState = {
        ...initialIndexState(),
        order: d.order ?? 4,
        indexCount: d.indexCount ?? 1,
      };
      if (!d.op) return base;
      return d.op.type === "query" ? doQuery(base, d.op.lo, d.op.hi) : doInsert(base, d.op.key);
    }
  }
}

import {
  addServer,
  assignKeys,
  createRing,
  movedKeys,
  removeServer,
  setVnodesPerServer,
  type HashRing,
} from "@/lib/sim/hash-ring";

/** Server names in the order "Add server" brings them in; also the maximum fleet size. */
export const SERVER_NAMES = ["N1", "N2", "N3", "N4", "N5", "N6"] as const;
export const KEY_COUNT = 80;
export const KEYS: string[] = Array.from({ length: KEY_COUNT }, (_, i) => `key-${i + 1}`);
export const DEFAULT_SERVERS = ["N1", "N2", "N3", "N4"];
export const DEFAULT_VNODES = 1;
export const MIN_VNODES = 1;
export const MAX_VNODES = 50;

export type Assignment = Record<string, string | null>;

/** One membership or vnode change, and the keys whose owner it changed. */
export type RingChange = {
  id: number;
  label: string;
  before: Assignment;
  moved: string[];
};

export type RingState = {
  ring: HashRing;
  assignment: Assignment;
  change: RingChange | null;
  nextChangeId: number;
};

type Op = { type: "add" } | { type: "remove"; server: string } | { type: "setVnodes"; n: number };

export type RingAction =
  | Op
  | { type: "reset" }
  /** Start from an exact ring (silently), then apply `then`, so prose can show a described state. */
  | { type: "scenario"; servers: string[]; vnodes: number; then: Op };

export function initialRingState(): RingState {
  const ring = createRing(DEFAULT_SERVERS, DEFAULT_VNODES);
  return { ring, assignment: assignKeys(ring, KEYS), change: null, nextChangeId: 1 };
}

export function nextServerName(ring: HashRing): string | null {
  return SERVER_NAMES.find((name) => !ring.servers.includes(name)) ?? null;
}

/** Applies `op` to `ring`, or returns null when it is not allowed (fleet full, last server, unknown server). */
function applyOp(ring: HashRing, op: Op): { ring: HashRing; label: string } | null {
  switch (op.type) {
    case "add": {
      const name = nextServerName(ring);
      return name ? { ring: addServer(ring, name), label: `Added ${name}` } : null;
    }
    case "remove":
      if (ring.servers.length <= 1 || !ring.servers.includes(op.server)) return null;
      return { ring: removeServer(ring, op.server), label: `Removed ${op.server}` };
    case "setVnodes": {
      const n = Math.min(MAX_VNODES, Math.max(MIN_VNODES, Math.round(op.n)));
      if (n === ring.vnodesPerServer) return null;
      const plural = n === 1 ? "vnode" : "vnodes";
      return { ring: setVnodesPerServer(ring, n), label: `${n} ${plural} per server` };
    }
  }
}

function withChange(state: RingState, base: HashRing, op: Op): RingState {
  const result = applyOp(base, op);
  if (!result) return state;
  const before = assignKeys(base, KEYS);
  const after = assignKeys(result.ring, KEYS);
  return {
    ring: result.ring,
    assignment: after,
    change: { id: state.nextChangeId, label: result.label, before, moved: movedKeys(before, after) },
    nextChangeId: state.nextChangeId + 1,
  };
}

export function ringReducer(state: RingState, action: RingAction): RingState {
  switch (action.type) {
    case "reset":
      return { ...initialRingState(), nextChangeId: state.nextChangeId };
    case "scenario":
      return withChange(state, createRing(action.servers, action.vnodes), action.then);
    default:
      return withChange(state, state.ring, action);
  }
}

/** Moved keys grouped by (old owner → new owner), largest group first. */
export function movesByRoute(change: RingChange, assignment: Assignment) {
  const counts = new Map<string, { from: string | null; to: string | null; count: number }>();
  for (const key of change.moved) {
    const from = change.before[key];
    const to = assignment[key];
    const route = `${from}→${to}`;
    const entry = counts.get(route) ?? { from, to, count: 0 };
    entry.count += 1;
    counts.set(route, entry);
  }
  return [...counts.values()].sort((a, b) => b.count - a.count);
}

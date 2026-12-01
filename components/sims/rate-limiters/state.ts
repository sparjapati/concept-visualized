import {
  fixedWindow,
  leakyBucket,
  slidingWindowCounter,
  tokenBucket,
  type FixedWindowState,
  type LeakyBucketState,
  type SlidingCounterState,
  type TokenBucketState,
} from "@/lib/sim/rate-limiters";

/** Every lane allows the same long-term rate: LIMIT requests per WINDOW_MS. */
export const LIMIT = 6;
export const WINDOW_MS = 2 * 1000;
export const REFILL_PER_SEC = LIMIT / (WINDOW_MS / 1000);

export const TOKEN = tokenBucket({ capacity: LIMIT, refillPerSec: REFILL_PER_SEC });
export const FIXED = fixedWindow({ limit: LIMIT, windowMs: WINDOW_MS });
export const SLIDING = slidingWindowCounter({ limit: LIMIT, windowMs: WINDOW_MS });

/** Capacity in the control-loop timelines (probabilistic drop), in requests/sec. */
export const CONTROL_LOOP_CAPACITY = 1000;
/**
 * Requests/sec per second in the "traffic spike" timeline: a modest spike (+25% over capacity),
 * so only "a small amount of excess traffic" passes before the new policy arrives.
 */
export const SPIKE_TRAFFIC = [800, 800, 800, 1250, 1250, 1250, 800, 800];

export const LANE_KEYS = ["token", "fixed", "sliding"] as const;
export type LaneKey = (typeof LANE_KEYS)[number];

/** How much simulated time the timeline shows. */
export const VIEW_MS = 8 * 1000;
/**
 * The longest step one tick may advance simulated time. A frame after a long pause (hidden tab,
 * sim scrolled away) only moves time this far, so no backlog of stream requests is replayed.
 */
export const MAX_TICK_MS = 100;
export const BURST_SIZE = 10;
export const MIN_RATE = 1;
export const MAX_RATE = 10;
export const DEFAULT_RATE = 2;
/** The boundary demo fires each half this far before and after a fixed-window boundary. */
export const BOUNDARY_OFFSET_MS = 150;
/** Leaves the reader this long to see the boundary demo coming. */
const BOUNDARY_LEAD_MS = 600;

type LaneStates = { token: TokenBucketState; fixed: FixedWindowState; sliding: SlidingCounterState };
type LaneCounts = Record<LaneKey, number>;

export type RequestDot = {
  id: number;
  t: number;
  /** Position within its batch, so simultaneous requests stack instead of overlapping. */
  stack: number;
  results: Record<LaneKey, boolean>;
};

/** What the reader's last action did, for the readout under the lanes. */
export type BatchSummary = { group: number; label: string; sent: number; allowed: LaneCounts };

type Scheduled = { at: number; count: number; group: number };

export type LimiterSimState = {
  now: number;
  running: boolean;
  lanes: LaneStates;
  requests: RequestDot[];
  totals: Record<LaneKey, { allowed: number; rejected: number }>;
  streaming: boolean;
  ratePerSec: number;
  nextStreamAt: number;
  scheduled: Scheduled[];
  summary: BatchSummary | null;
  nextId: number;
};

export type LimiterDemo = "burst" | "boundary" | { stream: number };

export type LimiterAction =
  | { type: "tick"; dtMs: number }
  | { type: "send"; count: number }
  | { type: "setStreaming"; on: boolean }
  | { type: "setRate"; perSec: number }
  | { type: "setRunning"; on: boolean }
  | { type: "boundary" }
  | { type: "reset" }
  /** Starts from a fresh state, then sets up what a paragraph describes. */
  | { type: "demo"; demo: LimiterDemo };

const zeroCounts = (): LaneCounts => ({ token: 0, fixed: 0, sliding: 0 });

function freshAt(now: number, ratePerSec: number, nextId: number): LimiterSimState {
  return {
    now,
    running: true,
    lanes: { token: TOKEN.initial(now), fixed: FIXED.initial(now), sliding: SLIDING.initial(now) },
    requests: [],
    totals: {
      token: { allowed: 0, rejected: 0 },
      fixed: { allowed: 0, rejected: 0 },
      sliding: { allowed: 0, rejected: 0 },
    },
    streaming: false,
    ratePerSec,
    nextStreamAt: now,
    scheduled: [],
    summary: null,
    nextId,
  };
}

export function initialLimiterState(): LimiterSimState {
  return freshAt(0, DEFAULT_RATE, 1);
}

/** Runs `count` simultaneous requests at time `t` through every lane; `group` adds them to the summary. */
function fire(state: LimiterSimState, t: number, count: number, group: number | null): LimiterSimState {
  let { lanes, nextId } = state;
  const totals = { ...state.totals };
  const requests = [...state.requests];
  const allowed = zeroCounts();
  for (let i = 0; i < count; i++) {
    const token = TOKEN.tryAcquire(lanes.token, t);
    const fixed = FIXED.tryAcquire(lanes.fixed, t);
    const sliding = SLIDING.tryAcquire(lanes.sliding, t);
    lanes = { token: token.state, fixed: fixed.state, sliding: sliding.state };
    const results = { token: token.allowed, fixed: fixed.allowed, sliding: sliding.allowed };
    for (const key of LANE_KEYS) {
      const ok = results[key];
      totals[key] = { allowed: totals[key].allowed + (ok ? 1 : 0), rejected: totals[key].rejected + (ok ? 0 : 1) };
      if (ok) allowed[key] += 1;
    }
    requests.push({ id: nextId++, t, stack: i, results });
  }
  const summary =
    group !== null && state.summary?.group === group
      ? {
          ...state.summary,
          sent: state.summary.sent + count,
          allowed: {
            token: state.summary.allowed.token + allowed.token,
            fixed: state.summary.allowed.fixed + allowed.fixed,
            sliding: state.summary.allowed.sliding + allowed.sliding,
          },
        }
      : state.summary;
  return { ...state, lanes, totals, requests, nextId, summary };
}

function startGroup(state: LimiterSimState, label: string): { state: LimiterSimState; group: number } {
  const group = (state.summary?.group ?? 0) + 1;
  return { state: { ...state, summary: { group, label, sent: 0, allowed: zeroCounts() } }, group };
}

function send(state: LimiterSimState, count: number): LimiterSimState {
  const label = count === 1 ? "Sent 1 request" : `Burst of ${count} at once`;
  const started = startGroup(state, label);
  return fire(started.state, state.now, count, started.group);
}

/** Fresh lanes, then LIMIT requests just before the next fixed-window boundary and LIMIT just after. */
function boundary(state: LimiterSimState): LimiterSimState {
  const fresh = { ...freshAt(state.now, state.ratePerSec, state.nextId), summary: state.summary };
  const boundaryAt = Math.ceil((state.now + BOUNDARY_LEAD_MS + BOUNDARY_OFFSET_MS) / WINDOW_MS) * WINDOW_MS;
  const started = startGroup(fresh, `${LIMIT} just before a window boundary + ${LIMIT} just after`);
  return {
    ...started.state,
    scheduled: [
      { at: boundaryAt - BOUNDARY_OFFSET_MS, count: LIMIT, group: started.group },
      { at: boundaryAt + BOUNDARY_OFFSET_MS, count: LIMIT, group: started.group },
    ],
  };
}

function tick(state: LimiterSimState, dtMs: number): LimiterSimState {
  if (!state.running) return state;
  const end = state.now + Math.min(Math.max(dtMs, 0), MAX_TICK_MS);

  const events: { at: number; count: number; group: number | null }[] = [];
  let nextStreamAt = state.nextStreamAt;
  if (state.streaming) {
    for (; nextStreamAt <= end; nextStreamAt += 1000 / state.ratePerSec) {
      events.push({ at: nextStreamAt, count: 1, group: null });
    }
  }
  const due = state.scheduled.filter((s) => s.at <= end);
  events.push(...due);
  events.sort((a, b) => a.at - b.at);

  let next: LimiterSimState = {
    ...state,
    nextStreamAt,
    scheduled: state.scheduled.filter((s) => s.at > end),
  };
  for (const e of events) next = fire(next, e.at, e.count, e.group);

  const oldest = end - VIEW_MS - 500;
  const requests = next.requests[0] && next.requests[0].t < oldest ? next.requests.filter((r) => r.t >= oldest) : next.requests;
  return { ...next, now: end, requests };
}

/**
 * Whether anything on the timeline is still changing. Once the last dot has scrolled off (and
 * nothing is streaming or scheduled) every lane has settled, so the clock can stop: an idle sim,
 * including a fresh one, uses no frames and doesn't move until the reader does something.
 */
export function isLimiterActive(state: LimiterSimState): boolean {
  return state.streaming || state.scheduled.length > 0 || state.requests.length > 0;
}

const clampRate = (perSec: number) => Math.min(MAX_RATE, Math.max(MIN_RATE, Math.round(perSec)));

export function limiterReducer(state: LimiterSimState, action: LimiterAction): LimiterSimState {
  switch (action.type) {
    case "tick":
      return tick(state, action.dtMs);
    case "send":
      return send(state, action.count);
    case "setStreaming":
      return { ...state, streaming: action.on, nextStreamAt: state.now, running: action.on || state.running };
    case "setRate": {
      const ratePerSec = clampRate(action.perSec);
      return { ...state, ratePerSec, nextStreamAt: Math.min(state.nextStreamAt, state.now + 1000 / ratePerSec) };
    }
    case "setRunning":
      return { ...state, running: action.on };
    case "boundary":
      return boundary(state);
    case "reset":
      return freshAt(state.now, state.ratePerSec, state.nextId);
    case "demo": {
      const fresh = freshAt(state.now, state.ratePerSec, state.nextId);
      if (action.demo === "burst") return send(fresh, BURST_SIZE);
      if (action.demo === "boundary") return boundary(fresh);
      return { ...fresh, streaming: true, ratePerSec: clampRate(action.demo.stream) };
    }
  }
}

// ── Leaky bucket (its own small visual) ──────────────────────────────────────

export const LEAK_CAPACITY = 5;
export const LEAK_PER_SEC = 2;
export const LEAKY = leakyBucket({ capacity: LEAK_CAPACITY, leakPerSec: LEAK_PER_SEC });
export const LEAK_VIEW_MS = 6 * 1000;

export type Arrival = {
  id: number;
  t: number;
  stack: number;
  accepted: boolean;
  /** When it leaves the bucket towards the service; null when it was dropped. */
  departAt: number | null;
};

export type LeakyState = { now: number; running: boolean; bucket: LeakyBucketState; arrivals: Arrival[]; nextId: number };

export type LeakyAction =
  | { type: "tick"; dtMs: number }
  | { type: "send"; count: number }
  | { type: "setRunning"; on: boolean }
  | { type: "reset" };

export function initialLeakyState(now = 0): LeakyState {
  return { now, running: true, bucket: LEAKY.initial(now), arrivals: [], nextId: 1 };
}

/** Whether any request is still in the bucket or on screen; an idle bucket needs no clock. */
export function isLeakyActive(state: LeakyState): boolean {
  return state.arrivals.length > 0;
}

export function leakyReducer(state: LeakyState, action: LeakyAction): LeakyState {
  switch (action.type) {
    case "tick": {
      if (!state.running) return state;
      const now = state.now + Math.min(Math.max(action.dtMs, 0), MAX_TICK_MS);
      const oldest = now - LEAK_VIEW_MS - 500;
      const arrivals = state.arrivals.filter((a) => Math.max(a.t, a.departAt ?? a.t) >= oldest);
      return { ...state, now, arrivals: arrivals.length === state.arrivals.length ? state.arrivals : arrivals };
    }
    case "send": {
      let { bucket, nextId } = state;
      const arrivals = [...state.arrivals];
      for (let i = 0; i < action.count; i++) {
        const d = LEAKY.tryAcquire(bucket, state.now);
        bucket = d.state;
        arrivals.push({
          id: nextId++,
          t: state.now,
          stack: i,
          accepted: d.allowed,
          departAt: d.allowed ? bucket.lastDepartureMs : null,
        });
      }
      return { ...state, bucket, arrivals, nextId, running: true };
    }
    case "setRunning":
      return { ...state, running: action.on };
    case "reset":
      return { ...initialLeakyState(state.now), nextId: state.nextId };
  }
}

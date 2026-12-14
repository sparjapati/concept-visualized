/**
 * Circuit breaker: a pure model of Resilience4j's CircuitBreaker state machine (CLOSED → OPEN →
 * HALF_OPEN → CLOSED/OPEN) with its real rules: a count-based or time-based sliding window,
 * failure-rate and slow-call-rate thresholds (tripping at >=), a minimum number of calls, a wait
 * in OPEN, and a fixed number of trial calls in HALF_OPEN. Plus a caller sending a steady stream
 * of calls to a dependency through it, with a fixed pool of threads, so the page can show what
 * happens with and without the breaker. Deterministic: no randomness, all time is passed in.
 */

export type BreakerState = "CLOSED" | "OPEN" | "HALF_OPEN";
export type WindowType = "COUNT_BASED" | "TIME_BASED";

export type BreakerConfig = {
  /** Percent; the breaker opens when the failure rate is >= this. */
  failureRateThreshold: number;
  /** Percent; the breaker opens when the share of slow calls is >= this. */
  slowCallRateThreshold: number;
  /** A call that takes strictly longer than this is slow. */
  slowCallDurationThresholdMs: number;
  slidingWindowType: WindowType;
  /** Calls (count-based) or seconds (time-based). */
  slidingWindowSize: number;
  /** No rate is calculated until the window holds at least this many calls. */
  minimumNumberOfCalls: number;
  waitDurationInOpenStateMs: number;
  permittedNumberOfCallsInHalfOpenState: number;
};

/** Resilience4j's defaults, from the DEFAULT_ constants in CircuitBreakerConfig (2.x). */
export const RESILIENCE4J_DEFAULTS: BreakerConfig = {
  failureRateThreshold: 50,
  slowCallRateThreshold: 100,
  slowCallDurationThresholdMs: 60 * 1000,
  slidingWindowType: "COUNT_BASED",
  slidingWindowSize: 100,
  minimumNumberOfCalls: 100,
  waitDurationInOpenStateMs: 60 * 1000,
  permittedNumberOfCallsInHalfOpenState: 10,
};

/** Illustrative values for the sim: small enough to watch, same rules as the real thing. */
const SIM_BASE = {
  failureRateThreshold: 50,
  slowCallRateThreshold: 50,
  slowCallDurationThresholdMs: 1000,
  minimumNumberOfCalls: 5,
  waitDurationInOpenStateMs: 5 * 1000,
  permittedNumberOfCallsInHalfOpenState: 3,
} as const;

export const SIM_CONFIGS: Record<WindowType, BreakerConfig> = {
  COUNT_BASED: { ...SIM_BASE, slidingWindowType: "COUNT_BASED", slidingWindowSize: 10 },
  TIME_BASED: { ...SIM_BASE, slidingWindowType: "TIME_BASED", slidingWindowSize: 5 },
};

// ---------------------------------------------------------------------------------------------
// The sliding window

/** One recorded outcome: when it was recorded (on completion), and whether it failed or was slow. */
export type Recorded = { atMs: number; failed: boolean; slow: boolean };

export type WindowSnapshot = { calls: number; failed: number; slow: number; failureRate: number; slowRate: number };

const epochSecond = (ms: number) => Math.floor(ms / 1000);

/** The records still inside the window at `nowMs`: the last N calls, or the last N epoch seconds. */
export function inWindow(records: readonly Recorded[], cfg: BreakerConfig, nowMs: number): Recorded[] {
  if (cfg.slidingWindowType === "COUNT_BASED") return records.slice(-cfg.slidingWindowSize);
  const oldest = epochSecond(nowMs) - cfg.slidingWindowSize + 1;
  return records.filter((r) => epochSecond(r.atMs) >= oldest);
}

export function snapshot(records: readonly Recorded[], cfg: BreakerConfig, nowMs: number): WindowSnapshot {
  const kept = inWindow(records, cfg, nowMs);
  const calls = kept.length;
  const failed = kept.filter((r) => r.failed).length;
  const slow = kept.filter((r) => r.slow).length;
  const pct = (n: number) => (calls === 0 ? 0 : (n / calls) * 100);
  return { calls, failed, slow, failureRate: pct(failed), slowRate: pct(slow) };
}

export type Verdict = "below-minimum" | "below-thresholds" | "failure-rate" | "slow-rate" | "both";

/** The effective minimum: Resilience4j caps it at the window size for a count-based window only. */
export function effectiveMinimum(cfg: BreakerConfig): number {
  return cfg.slidingWindowType === "COUNT_BASED" ? Math.min(cfg.minimumNumberOfCalls, cfg.slidingWindowSize) : cfg.minimumNumberOfCalls;
}

/** Resilience4j's checkIfThresholdsExceeded: no rate below the minimum, then each rate >= its threshold. */
export function verdict(s: WindowSnapshot, cfg: BreakerConfig, minimum = effectiveMinimum(cfg)): Verdict {
  if (s.calls === 0 || s.calls < minimum) return "below-minimum";
  const failing = s.failureRate >= cfg.failureRateThreshold;
  const slow = s.slowRate >= cfg.slowCallRateThreshold;
  if (failing && slow) return "both";
  if (failing) return "failure-rate";
  if (slow) return "slow-rate";
  return "below-thresholds";
}

export const trips = (v: Verdict) => v === "failure-rate" || v === "slow-rate" || v === "both";

// ---------------------------------------------------------------------------------------------
// The state machine

/** A permission to call, tagged with the state it was granted in, so a late result can be told apart. */
export type Permit = { generation: number };

export type Breaker = {
  state: BreakerState;
  /** Bumped on every transition; results from an older generation are not recorded. */
  generation: number;
  /** CLOSED: the sliding window. HALF_OPEN: the trial calls' results. */
  records: Recorded[];
  openedAtMs: number | null;
  /** Trial permissions left to hand out in HALF_OPEN. */
  permitsLeft: number;
  lastTrip: Verdict | null;
};

export function initialBreaker(): Breaker {
  return { state: "CLOSED", generation: 0, records: [], openedAtMs: null, permitsLeft: 0, lastTrip: null };
}

function transition(b: Breaker, cfg: BreakerConfig, to: BreakerState, atMs: number, trip: Verdict | null = b.lastTrip): Breaker {
  return {
    state: to,
    generation: b.generation + 1,
    records: [],
    openedAtMs: to === "OPEN" ? atMs : b.openedAtMs,
    permitsLeft: to === "HALF_OPEN" ? cfg.permittedNumberOfCallsInHalfOpenState : 0,
    lastTrip: trip,
  };
}

/**
 * Asks to make a call. OPEN rejects until the wait is over; the first call after it moves the
 * breaker to HALF_OPEN (Resilience4j's default, automaticTransitionFromOpenToHalfOpenEnabled =
 * false). HALF_OPEN hands out a fixed number of trial permissions and rejects the rest.
 */
export function tryAcquire(b: Breaker, cfg: BreakerConfig, nowMs: number): { breaker: Breaker; permit: Permit | null } {
  let breaker = b;
  if (breaker.state === "OPEN") {
    if (nowMs < (breaker.openedAtMs ?? 0) + cfg.waitDurationInOpenStateMs) return { breaker, permit: null };
    breaker = transition(breaker, cfg, "HALF_OPEN", nowMs);
  }
  if (breaker.state === "HALF_OPEN") {
    if (breaker.permitsLeft === 0) return { breaker, permit: null };
    breaker = { ...breaker, permitsLeft: breaker.permitsLeft - 1 };
  }
  return { breaker, permit: { generation: breaker.generation } };
}

/** Records a finished call and applies any transition it causes. */
export function onResult(
  b: Breaker,
  cfg: BreakerConfig,
  nowMs: number,
  result: { durationMs: number; failed: boolean; permit: Permit },
): Breaker {
  if (result.permit.generation !== b.generation || b.state === "OPEN") return b;
  const record: Recorded = { atMs: nowMs, failed: result.failed, slow: result.durationMs > cfg.slowCallDurationThresholdMs };

  if (b.state === "CLOSED") {
    const records = inWindow([...b.records, record], cfg, nowMs);
    const v = verdict(snapshot(records, cfg, nowMs), cfg);
    return trips(v) ? transition(b, cfg, "OPEN", nowMs, v) : { ...b, records };
  }

  // HALF_OPEN: a count-based window the size of the trial, decided once every trial call is in.
  const records = [...b.records, record];
  const permitted = cfg.permittedNumberOfCallsInHalfOpenState;
  if (records.length < permitted) return { ...b, records };
  const halfOpenCfg: BreakerConfig = { ...cfg, slidingWindowType: "COUNT_BASED", slidingWindowSize: permitted, minimumNumberOfCalls: permitted };
  const v = verdict(snapshot(records, halfOpenCfg, nowMs), halfOpenCfg);
  return trips(v) ? transition(b, cfg, "OPEN", nowMs, v) : transition(b, cfg, "CLOSED", nowMs);
}

// ---------------------------------------------------------------------------------------------
// The caller sim: a steady stream of calls to a dependency, through the breaker

export const DEP_MODES = ["healthy", "flaky", "down", "slow"] as const;
export type DepMode = (typeof DEP_MODES)[number];

/** Illustrative: one call every 250 ms (4 a second). */
export const CALL_INTERVAL_MS = 250;
/** Illustrative: the caller's threads that block while a call is out. */
export const POOL_SIZE = 6;
/** Illustrative latencies. "slow" is over the 1 s slow-call threshold but succeeds. */
export const DEP_LATENCY_MS: Record<DepMode, number> = { healthy: 200, flaky: 200, down: 100, slow: 2500 };
/** In "flaky" mode every FLAKY_EVERY-th call that reaches the dependency fails (33%). */
export const FLAKY_EVERY = 3;
/** How much history the sim keeps for drawing. */
export const VIEW_MS = 10 * 1000;

/** ok / slow / error went through; rejected failed fast at the breaker; no-thread never started. */
export type Fate = "ok" | "slow" | "error" | "rejected" | "no-thread";

export type SimCall = {
  id: number;
  startMs: number;
  endMs: number;
  fate: Fate;
  /** False while the call is still out at the dependency. */
  done: boolean;
  permit: Permit | null;
};

export type Transition = { atMs: number; to: BreakerState; trip: Verdict | null };

export type SimTotals = Record<Fate, number> & { reached: number };

export type SimState = {
  now: number;
  mode: DepMode;
  breakerOn: boolean;
  config: BreakerConfig;
  breaker: Breaker;
  nextCallAt: number;
  nextId: number;
  /** Calls that have reached the dependency, for the flaky pattern. */
  depCalls: number;
  inFlight: SimCall[];
  /** Recent calls, for the timeline. */
  log: SimCall[];
  transitions: Transition[];
  totals: SimTotals;
};

const zeroTotals = (): SimTotals => ({ ok: 0, slow: 0, error: 0, rejected: 0, "no-thread": 0, reached: 0 });

export function initialSim(windowType: WindowType = "COUNT_BASED"): SimState {
  return {
    now: 0,
    mode: "healthy",
    breakerOn: true,
    config: SIM_CONFIGS[windowType],
    breaker: initialBreaker(),
    nextCallAt: 0,
    nextId: 1,
    depCalls: 0,
    inFlight: [],
    log: [],
    transitions: [{ atMs: 0, to: "CLOSED", trip: null }],
    totals: zeroTotals(),
  };
}

function noteTransition(s: SimState, before: Breaker, after: Breaker, atMs: number): Transition[] {
  if (after.state === before.state) return s.transitions;
  return [...s.transitions, { atMs, to: after.state, trip: after.state === "OPEN" ? after.lastTrip : null }];
}

function complete(s: SimState, c: SimCall): SimState {
  const done: SimCall = { ...c, done: true };
  let { breaker, transitions } = s;
  if (s.breakerOn && c.permit) {
    const next = onResult(breaker, s.config, c.endMs, { durationMs: c.endMs - c.startMs, failed: c.fate === "error", permit: c.permit });
    transitions = noteTransition(s, breaker, next, c.endMs);
    breaker = next;
  }
  return {
    ...s,
    breaker,
    transitions,
    inFlight: s.inFlight.filter((x) => x.id !== c.id),
    log: s.log.map((x) => (x.id === c.id ? done : x)),
    totals: { ...s.totals, [c.fate]: s.totals[c.fate] + 1 },
  };
}

function arrive(s: SimState, t: number): SimState {
  const id = s.nextId;
  const base = { ...s, nextId: id + 1, nextCallAt: t + CALL_INTERVAL_MS };
  const instant = (fate: Fate, extra: Partial<SimState> = {}): SimState => ({
    ...base,
    ...extra,
    log: [...base.log, { id, startMs: t, endMs: t, fate, done: true, permit: null }],
    totals: { ...base.totals, [fate]: base.totals[fate] + 1 },
  });

  // Every thread is blocked on an earlier call: this request can't even start.
  if (s.inFlight.length >= POOL_SIZE) return instant("no-thread");

  let permit: Permit | null = null;
  let { breaker, transitions } = s;
  if (s.breakerOn) {
    const r = tryAcquire(breaker, s.config, t);
    transitions = noteTransition(s, breaker, r.breaker, t);
    breaker = r.breaker;
    if (r.permit === null) return instant("rejected", { breaker, transitions });
    permit = r.permit;
  }

  const depCalls = s.depCalls + 1;
  const fate: Fate =
    s.mode === "down" || (s.mode === "flaky" && depCalls % FLAKY_EVERY === 0) ? "error" : s.mode === "slow" ? "slow" : "ok";
  const call: SimCall = { id, startMs: t, endMs: t + DEP_LATENCY_MS[s.mode], fate, done: false, permit };
  return {
    ...base,
    breaker,
    transitions,
    depCalls,
    inFlight: [...s.inFlight, call],
    log: [...base.log, call],
    totals: { ...base.totals, reached: base.totals.reached + 1 },
  };
}

/** Drops history older than the view, keeping calls still in flight and the state band's start. */
function prune(s: SimState): SimState {
  const from = s.now - VIEW_MS;
  const log = s.log.filter((c) => !c.done || c.endMs >= from || c.startMs >= from);
  const firstVisible = s.transitions.findIndex((t) => t.atMs >= from);
  const keepFrom = firstVisible === -1 ? s.transitions.length - 1 : Math.max(0, firstVisible - 1);
  return { ...s, log, transitions: s.transitions.slice(keepFrom) };
}

/**
 * Advances the sim to `toMs`, processing completions and arrivals in time order. At the same
 * instant a completion goes first, so it frees its thread for the arrival.
 */
export function runSim(state: SimState, toMs: number): SimState {
  let s = state;
  for (;;) {
    const nextDone = s.inFlight.reduce<SimCall | null>((a, c) => (a === null || c.endMs < a.endMs ? c : a), null);
    const doneAt = nextDone?.endMs ?? Infinity;
    const t = Math.min(doneAt, s.nextCallAt);
    if (t > toMs) break;
    s = { ...s, now: t };
    s = nextDone && doneAt <= s.nextCallAt ? complete(s, nextDone) : arrive(s, t);
  }
  return prune({ ...s, now: toMs });
}

/** Switches the breaker in or out; it starts fresh and CLOSED either way. */
export function setBreakerOn(s: SimState, on: boolean): SimState {
  if (on === s.breakerOn) return s;
  return {
    ...s,
    breakerOn: on,
    breaker: { ...initialBreaker(), generation: s.breaker.generation + 1 },
    transitions: [...s.transitions, { atMs: s.now, to: "CLOSED", trip: null }],
  };
}

/** Changes the window type; the breaker starts fresh and CLOSED with the new config. */
export function setWindowType(s: SimState, type: WindowType): SimState {
  if (s.config.slidingWindowType === type) return s;
  return {
    ...s,
    config: SIM_CONFIGS[type],
    breaker: { ...initialBreaker(), generation: s.breaker.generation + 1 },
    transitions: [...s.transitions, { atMs: s.now, to: "CLOSED", trip: null }],
  };
}

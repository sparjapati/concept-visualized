/**
 * Pure logic for the "Gossip, Heartbeats and Logical Clocks" page. Three independent models:
 *
 * 1. Gossip: synchronous rounds of epidemic dissemination (Demers et al. 1987). Every round each
 *    node contacts `fanout` distinct random peers and pushes, pulls or exchanges the rumour.
 * 2. Failure detection: one observer receiving heartbeats from one monitored node over a network
 *    with jitter, compared under a fixed timeout and a phi accrual detector (Hayashibara et al.
 *    2004, normal-distribution phi as in Akka / Apache Pekko).
 * 3. Clocks: three processes doing local events, sends and receives, each event stamped with a
 *    Lamport clock (1978), a vector clock (Fidge / Mattern 1988), a skewed wall clock and a
 *    hybrid logical clock (Kulkarni et al. 2014), plus the true happened-before relation.
 *
 * Everything is deterministic: randomness comes from a seeded PRNG kept in the state, so the same
 * seed and actions always give the same run.
 */

// ---------------------------------------------------------------------------------------------
// Seeded randomness
// ---------------------------------------------------------------------------------------------

/** One mulberry32 step: a value in [0, 1) and the next state, so the PRNG can live in immutable state. */
export function nextRandom(state: number): [number, number] {
  const a = (state + 0x6d2b79f5) >>> 0;
  let t = a;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return [((t ^ (t >>> 14)) >>> 0) / 4294967296, a];
}

// ---------------------------------------------------------------------------------------------
// Part 1: gossip
// ---------------------------------------------------------------------------------------------

export type GossipStyle = "push" | "pull" | "pushpull";

export type GossipConfig = { n: number; fanout: number; style: GossipStyle; seed: number };

/** One contact in a round: `from` chose `to`; `informed` is the node it newly informed, if any. */
export type Contact = { from: number; to: number; informed: number | null };

export type GossipWorld = {
  config: GossipConfig;
  /** Whether each node knows the rumour. */
  informed: boolean[];
  /** The round each node learned it (0 for the origin), or null. */
  learnedAt: (number | null)[];
  round: number;
  /** Informed-node count after each round; index 0 is the start (just the origin). */
  history: number[];
  /** Messages sent so far (push: informed senders; pull and push-pull: every node's contacts). */
  messages: number;
  /** The contacts made in the latest round, for drawing. */
  contacts: Contact[];
  rng: number;
};

export function createGossip(config: GossipConfig, origin = 0): GossipWorld {
  const informed = Array.from({ length: config.n }, (_, i) => i === origin);
  return {
    config,
    informed,
    learnedAt: informed.map((v) => (v ? 0 : null)),
    round: 0,
    history: [1],
    messages: 0,
    contacts: [],
    rng: (config.seed * 2654435761) >>> 0,
  };
}

export const allInformed = (w: GossipWorld) => w.informed.every(Boolean);
export const informedCount = (w: GossipWorld) => w.informed.filter(Boolean).length;

/** `k` distinct peers of `self`, chosen uniformly at random (rejection sampling; k is small). */
function pickPeers(n: number, self: number, k: number, rng: number): [number[], number] {
  const count = Math.min(k, n - 1);
  const peers: number[] = [];
  let s = rng;
  while (peers.length < count) {
    const [r, next] = nextRandom(s);
    s = next;
    let p = Math.floor(r * (n - 1));
    if (p >= self) p++;
    if (!peers.includes(p)) peers.push(p);
  }
  return [peers, s];
}

/**
 * One synchronous round: every node picks `fanout` random peers; what is exchanged depends on the
 * style and on who was informed at the start of the round.
 */
export function gossipRound(w: GossipWorld): GossipWorld {
  const { n, fanout, style } = w.config;
  const before = w.informed;
  const informed = [...before];
  const learnedAt = [...w.learnedAt];
  const round = w.round + 1;
  const contacts: Contact[] = [];
  let rng = w.rng;
  let messages = w.messages;
  const learn = (node: number): number | null => {
    if (informed[node]) return null;
    informed[node] = true;
    learnedAt[node] = round;
    return node;
  };
  for (let i = 0; i < n; i++) {
    // Push gossip is rumour-driven: a node with nothing to say stays quiet.
    if (style === "push" && !before[i]) continue;
    const [peers, next] = pickPeers(n, i, fanout, rng);
    rng = next;
    for (const p of peers) {
      messages++;
      let got: number | null = null;
      if ((style === "push" || style === "pushpull") && before[i]) got = learn(p);
      if ((style === "pull" || style === "pushpull") && before[p] && !before[i]) got = learn(i) ?? got;
      contacts.push({ from: i, to: p, informed: got });
    }
  }
  return { ...w, informed, learnedAt, round, history: [...w.history, informed.filter(Boolean).length], messages, contacts, rng };
}

/** Plays rounds until everyone knows (or `maxRounds`), returning the final world. */
export function runGossip(config: GossipConfig, maxRounds = 200): GossipWorld {
  let w = createGossip(config);
  while (!allInformed(w) && w.round < maxRounds) w = gossipRound(w);
  return w;
}

/** Mean rounds for everyone to learn the rumour, over `seeds` seeded runs (1…seeds). */
export function averageRounds(n: number, fanout: number, style: GossipStyle, seeds = 200): number {
  let total = 0;
  for (let s = 1; s <= seeds; s++) total += runGossip({ n, fanout, style, seed: s }).round;
  return total / seeds;
}

/**
 * Pittel (1987): push gossip with fanout 1 informs all n nodes in log2(n) + ln(n) + O(1) rounds,
 * with high probability.
 */
export const pittelRounds = (n: number) => Math.log2(n) + Math.log(n);

// ---------------------------------------------------------------------------------------------
// Part 2: failure detection
// ---------------------------------------------------------------------------------------------

/** ln(erfc(x)), from the Numerical Recipes erfc approximation (fractional error < 1.2e-7), without underflow. */
export function logErfc(x: number): number {
  const z = Math.abs(x);
  const t = 1 / (1 + 0.5 * z);
  const log =
    Math.log(t) +
    (-z * z -
      1.26551223 +
      t *
        (1.00002368 +
          t *
            (0.37409196 +
              t * (0.09678418 + t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))));
  return x >= 0 ? log : Math.log(2 - Math.exp(log));
}

/**
 * Phi accrual (Hayashibara et al. 2004), normal-distribution form as in Akka / Apache Pekko:
 * phi = -log10(1 - F(t)), F the normal CDF with the mean and standard deviation of recent
 * heartbeat inter-arrival times, t the time since the last heartbeat. phi = 1 means a 10% chance
 * that a heartbeat still arrives, phi = 8 means 10^-8.
 */
export function phiNormal(sinceLastMs: number, meanMs: number, stdMs: number): number {
  const z = (sinceLastMs - meanMs) / (stdMs * Math.SQRT2);
  // 1 - F(t) = erfc(z) / 2
  return -(Math.log(0.5) + logErfc(z)) / Math.LN10;
}

/**
 * Cassandra's variant (org.apache.cassandra.gms.FailureDetector): it assumes exponentially
 * distributed inter-arrival times, so phi = -log10(e^(-t/mean)) = t / (mean × ln 10).
 */
export const phiExponential = (sinceLastMs: number, meanMs: number) => sinceLastMs / (meanMs * Math.LN10);

export type Network = "calm" | "jittery";

export type FdConfig = {
  network: Network;
  /** The fixed-timeout detector's timeout. */
  timeoutMs: number;
  /** Phi above which the node is suspected; 8 is the default in Cassandra and Akka. */
  threshold: number;
  /** Inter-arrival samples kept (illustrative: Cassandra and Akka keep 1,000). */
  window: number;
  /** Floor on the standard deviation (Akka's min-std-deviation, 100 ms by default). */
  minStdMs: number;
  seed: number;
};

export const HEARTBEAT_MS = 1000;
export const FD_STEP_MS = 100;
/** Samples of phi kept for the chart: 24 s at one per step. */
export const FD_HISTORY = 240;
/** How long the "GC pause" freezes the monitored node (illustrative). */
export const GC_PAUSE_MS = 3000;

export const DEFAULT_FD: FdConfig = { network: "calm", timeoutMs: 5000, threshold: 8, window: 50, minStdMs: 100, seed: 1 };

export type FdSample = { t: number; phi: number; sinceLast: number; fixedSuspect: boolean; phiSuspect: boolean; down: boolean };

export type DetectorStats = { suspect: boolean; falsePositives: number; detectedAfterMs: number | null };

export type FdWorld = {
  config: FdConfig;
  t: number;
  nextSendAt: number;
  pausedUntil: number | null;
  crashedAt: number | null;
  /** Heartbeats in flight: [sequence, send time, arrival time]. */
  inflight: [number, number, number][];
  nextSeq: number;
  lastSeq: number;
  lastArrival: number;
  intervals: number[];
  phi: DetectorStats;
  fixed: DetectorStats;
  samples: FdSample[];
  /** Arrival times of recent heartbeats, for the chart's tick marks. */
  arrivals: number[];
  rng: number;
  /** What just happened, newest last. */
  log: { t: number; text: string; tone: "success" | "failure" | "side" | "neutral" }[];
};

/** One network delay for a heartbeat, ms. Jittery: wider noise plus occasional long stalls (illustrative). */
function networkDelay(network: Network, rng: number): [number, number] {
  let s = rng;
  const draw = () => {
    const [v, n] = nextRandom(s);
    s = n;
    return v;
  };
  // Box–Muller for a normal draw.
  const u = Math.max(draw(), 1e-12);
  const normal = Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * draw());
  let delay: number;
  if (network === "calm") delay = 20 + Math.abs(normal) * 15;
  else {
    delay = 20 + Math.abs(normal) * 120;
    if (draw() < 0.15) delay += 800 + draw() * 1000;
  }
  return [Math.round(delay), s];
}

export function meanStd(xs: number[]): { mean: number; std: number } {
  if (xs.length === 0) return { mean: HEARTBEAT_MS, std: 0 };
  const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
  const variance = xs.reduce((a, b) => a + (b - mean) ** 2, 0) / xs.length;
  return { mean, std: Math.sqrt(variance) };
}

/** The observer's current phi for a world. */
export function currentPhi(w: FdWorld): number {
  const { mean, std } = meanStd(w.intervals);
  return phiNormal(w.t - w.lastArrival, mean, Math.max(std, w.config.minStdMs));
}

const fresh = (): DetectorStats => ({ suspect: false, falsePositives: 0, detectedAfterMs: null });

export function createFd(config: FdConfig): FdWorld {
  // Warm-up: 20 heartbeats that already arrived before t = 0, so phi has a history to work from.
  let rng = (config.seed * 40503 + 17) >>> 0;
  const arrivals: number[] = [];
  for (let k = -20; k <= 0; k++) {
    const [d, next] = networkDelay(config.network, rng);
    rng = next;
    arrivals.push(k * HEARTBEAT_MS + d);
  }
  arrivals.sort((a, b) => a - b);
  const intervals = arrivals.slice(1).map((a, i) => a - arrivals[i]);
  const lastArrival = arrivals[arrivals.length - 1];
  return {
    config,
    t: Math.max(0, lastArrival),
    nextSendAt: HEARTBEAT_MS,
    pausedUntil: null,
    crashedAt: null,
    inflight: [],
    nextSeq: 1,
    lastSeq: 0,
    lastArrival,
    intervals: intervals.slice(-config.window),
    phi: fresh(),
    fixed: fresh(),
    samples: [],
    arrivals: arrivals.filter((a) => a >= 0),
    rng,
    log: [],
  };
}

const isDown = (w: FdWorld) => w.crashedAt !== null;

/** Advances the world by one step (100 ms): sends, deliveries, then both detectors' verdicts. */
export function fdStep(w: FdWorld): FdWorld {
  const t = w.t + FD_STEP_MS;
  let { nextSendAt, pausedUntil, nextSeq, lastSeq, lastArrival, rng } = w;
  let inflight = [...w.inflight];
  let intervals = w.intervals;
  let arrivals = w.arrivals;
  const log = [...w.log];

  if (pausedUntil !== null && t >= pausedUntil) {
    log.push({ t, text: "GC pause over: the node sends its next heartbeat at once.", tone: "neutral" });
    nextSendAt = pausedUntil;
    pausedUntil = null;
  }
  if (!isDown(w) && pausedUntil === null) {
    while (nextSendAt <= t) {
      const [d, next] = networkDelay(w.config.network, rng);
      rng = next;
      inflight.push([nextSeq++, nextSendAt, nextSendAt + d]);
      nextSendAt += HEARTBEAT_MS;
    }
  }

  inflight.sort((a, b) => a[2] - b[2]);
  const due = inflight.filter(([, , at]) => at <= t);
  inflight = inflight.filter(([, , at]) => at > t);
  for (const [seq, , at] of due) {
    if (seq <= lastSeq) continue; // overtaken by a newer heartbeat: stale
    intervals = [...intervals, at - lastArrival].slice(-w.config.window);
    lastArrival = at;
    lastSeq = seq;
    arrivals = [...arrivals, at];
  }
  arrivals = arrivals.filter((a) => a > t - FD_HISTORY * FD_STEP_MS);

  const sinceLast = t - lastArrival;
  const { mean, std } = meanStd(intervals);
  const phiValue = phiNormal(sinceLast, mean, Math.max(std, w.config.minStdMs));
  const down = isDown(w);

  const judge = (prev: DetectorStats, suspectNow: boolean, name: string): DetectorStats => {
    if (suspectNow === prev.suspect) return prev;
    if (!suspectNow) {
      log.push({ t, text: `${name}: heartbeat arrived, node trusted again.`, tone: "success" });
      return { ...prev, suspect: false };
    }
    if (down) {
      const after = t - (w.crashedAt ?? t);
      log.push({ t, text: `${name}: crash detected after ${(after / 1000).toFixed(1)} s.`, tone: "success" });
      return { ...prev, suspect: true, detectedAfterMs: prev.detectedAfterMs ?? after };
    }
    log.push({ t, text: `${name}: false positive, the node is alive but suspected.`, tone: "failure" });
    return { ...prev, suspect: true, falsePositives: prev.falsePositives + 1 };
  };

  const fixedSuspect = sinceLast > w.config.timeoutMs;
  const phiSuspect = phiValue >= w.config.threshold;
  const fixed = judge(w.fixed, fixedSuspect, `Timeout ${w.config.timeoutMs / 1000} s`);
  const phi = judge(w.phi, phiSuspect, "Phi accrual");

  const samples = [...w.samples, { t, phi: phiValue, sinceLast, fixedSuspect, phiSuspect, down }].slice(-FD_HISTORY);
  return {
    ...w,
    t,
    nextSendAt,
    pausedUntil,
    inflight,
    nextSeq,
    lastSeq,
    lastArrival,
    intervals,
    phi,
    fixed,
    samples,
    arrivals,
    rng,
    log: log.slice(-6),
  };
}

export function fdRun(w: FdWorld, ms: number): FdWorld {
  let x = w;
  for (let i = 0; i < Math.round(ms / FD_STEP_MS); i++) x = fdStep(x);
  return x;
}

/** Freezes the monitored node for `GC_PAUSE_MS`: it is alive, but sends nothing. */
export function gcPause(w: FdWorld): FdWorld {
  if (isDown(w) || w.pausedUntil !== null) return w;
  return {
    ...w,
    pausedUntil: w.t + GC_PAUSE_MS,
    log: [...w.log, { t: w.t, text: `Stop-the-world GC pause: no heartbeats for ${GC_PAUSE_MS / 1000} s.`, tone: "side" as const }].slice(-6),
  };
}

export function crash(w: FdWorld): FdWorld {
  if (isDown(w)) return w;
  return {
    ...w,
    crashedAt: w.t,
    pausedUntil: null,
    phi: { ...w.phi, detectedAfterMs: null },
    fixed: { ...w.fixed, detectedAfterMs: null },
    log: [...w.log, { t: w.t, text: "The node crashed: no more heartbeats.", tone: "failure" as const }].slice(-6),
  };
}

export function recover(w: FdWorld): FdWorld {
  if (!isDown(w)) return w;
  return {
    ...w,
    crashedAt: null,
    nextSendAt: w.t,
    log: [...w.log, { t: w.t, text: "The node restarted and sends heartbeats again.", tone: "neutral" as const }].slice(-6),
  };
}

// ---------------------------------------------------------------------------------------------
// Part 3: logical clocks
// ---------------------------------------------------------------------------------------------

export const PROCESSES = 3;
/** Illustrative wall-clock skew per process, ms: P2's clock runs 250 ms behind. */
export const SKEW_MS = [0, -250, 40];
/** True time that passes per action, ms. */
export const ACTION_MS = 100;
/** Most events one run holds (room on the diagram). */
export const MAX_EVENTS = 18;

export type Hlc = { l: number; c: number };
export type EventKind = "local" | "send" | "recv";

export type ClockEvent = {
  id: number;
  proc: number;
  kind: EventKind;
  label: string;
  lamport: number;
  vc: number[];
  /** True (global) time, which no process can read. */
  trueMs: number;
  /** The process's own wall clock: true time plus its skew. */
  wallMs: number;
  hlc: Hlc;
  /** For a send or a receive: the message id. */
  msg?: number;
  /** For a receive: the id of the matching send. */
  sendId?: number;
  /** For a send: the receiver. */
  to?: number;
};

export type Message = { msg: number; from: number; to: number; sendId: number; lamport: number; vc: number[]; hlc: Hlc };

export type ClockWorld = {
  events: ClockEvent[];
  pending: Message[];
  lamport: number[];
  vc: number[][];
  hlc: Hlc[];
  trueMs: number;
  nextMsg: number;
  /** Up to two selected event ids, for the verdict. */
  selected: number[];
};

export function createClocks(): ClockWorld {
  return {
    events: [],
    pending: [],
    lamport: Array(PROCESSES).fill(0),
    vc: Array.from({ length: PROCESSES }, () => Array(PROCESSES).fill(0)),
    hlc: Array.from({ length: PROCESSES }, () => ({ l: 0, c: 0 })),
    trueMs: 0,
    nextMsg: 1,
    selected: [],
  };
}

const LABELS = "abcdefghijklmnopqrstuvwxyz";

/** HLC send / local event (Kulkarni et al. 2014, Fig. 5): l = max(l, pt); c counts events within one l. */
export function hlcLocal(h: Hlc, pt: number): Hlc {
  const l = Math.max(h.l, pt);
  return { l, c: l === h.l ? h.c + 1 : 0 };
}

/** HLC receive of a message stamped `m`. */
export function hlcReceive(h: Hlc, m: Hlc, pt: number): Hlc {
  const l = Math.max(h.l, m.l, pt);
  let c: number;
  if (l === h.l && l === m.l) c = Math.max(h.c, m.c) + 1;
  else if (l === h.l) c = h.c + 1;
  else if (l === m.l) c = m.c + 1;
  else c = 0;
  return { l, c };
}

export const hlcLess = (a: Hlc, b: Hlc) => a.l < b.l || (a.l === b.l && a.c < b.c);

export type VcOrder = "before" | "after" | "concurrent" | "equal";

/** Vector clock comparison: a ≤ b in every entry and different means a happened before b. */
export function compareVc(a: number[], b: number[]): VcOrder {
  let less = false;
  let greater = false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] < b[i]) less = true;
    if (a[i] > b[i]) greater = true;
  }
  if (less && greater) return "concurrent";
  if (less) return "before";
  if (greater) return "after";
  return "equal";
}

function addEvent(w: ClockWorld, proc: number, kind: EventKind, stamp: { lamport: number; vc: number[]; hlc: Hlc }, extra: Partial<ClockEvent>): ClockWorld {
  const trueMs = w.trueMs + ACTION_MS;
  const event: ClockEvent = {
    id: w.events.length,
    proc,
    kind,
    label: LABELS[w.events.length] ?? `e${w.events.length}`,
    lamport: stamp.lamport,
    vc: stamp.vc,
    trueMs,
    wallMs: trueMs + SKEW_MS[proc],
    hlc: stamp.hlc,
    ...extra,
  };
  const lamport = [...w.lamport];
  lamport[proc] = stamp.lamport;
  const vc = w.vc.map((v, i) => (i === proc ? stamp.vc : v));
  const hlc = w.hlc.map((h, i) => (i === proc ? stamp.hlc : h));
  const events = [...w.events, event];
  return { ...w, events, lamport, vc, hlc, trueMs, selected: lastTwo(events) };
}

const lastTwo = (events: ClockEvent[]) => events.slice(-2).map((e) => e.id);

const full = (w: ClockWorld) => w.events.length >= MAX_EVENTS;

/** Lamport IR1 / vector tick: a local event (a write, say). */
export function localEvent(w: ClockWorld, proc: number): ClockWorld {
  if (full(w)) return w;
  const pt = w.trueMs + ACTION_MS + SKEW_MS[proc];
  const vc = [...w.vc[proc]];
  vc[proc]++;
  return addEvent(w, proc, "local", { lamport: w.lamport[proc] + 1, vc, hlc: hlcLocal(w.hlc[proc], pt) }, {});
}

/** A send is an event too: tick, then stamp the message with the new clock values. */
export function sendMessage(w: ClockWorld, from: number, to: number): ClockWorld {
  if (full(w) || from === to) return w;
  const pt = w.trueMs + ACTION_MS + SKEW_MS[from];
  const vc = [...w.vc[from]];
  vc[from]++;
  const stamp = { lamport: w.lamport[from] + 1, vc, hlc: hlcLocal(w.hlc[from], pt) };
  const msg = w.nextMsg;
  const next = addEvent(w, from, "send", stamp, { msg, to });
  const sendId = next.events.length - 1;
  return { ...next, nextMsg: msg + 1, pending: [...next.pending, { msg, from, to, sendId, ...stamp }] };
}

/** Lamport IR2: on receipt, clock = max(own, message) + 1. Vector: element-wise max, then tick own entry. */
export function deliver(w: ClockWorld, msg: number): ClockWorld {
  const m = w.pending.find((p) => p.msg === msg);
  if (!m || full(w)) return w;
  const pt = w.trueMs + ACTION_MS + SKEW_MS[m.to];
  const vc = w.vc[m.to].map((v, i) => Math.max(v, m.vc[i]));
  vc[m.to]++;
  const stamp = { lamport: Math.max(w.lamport[m.to], m.lamport) + 1, vc, hlc: hlcReceive(w.hlc[m.to], m.hlc, pt) };
  const next = addEvent(w, m.to, "recv", stamp, { msg, sendId: m.sendId });
  return { ...next, pending: next.pending.filter((p) => p.msg !== msg) };
}

export function selectEvent(w: ClockWorld, id: number): ClockWorld {
  if (!w.events[id]) return w;
  if (w.selected.includes(id)) return { ...w, selected: w.selected.filter((s) => s !== id) };
  return { ...w, selected: [...w.selected, id].slice(-2) };
}

/**
 * Ground truth: a → b (Lamport's happened-before) iff a precedes b on the same process, or a chain
 * of process order and send → receive edges leads from a to b.
 */
export function happenedBefore(events: ClockEvent[], a: number, b: number): boolean {
  if (a === b) return false;
  const next = (e: ClockEvent): number[] => {
    const out: number[] = [];
    const later = events.find((x) => x.proc === e.proc && x.id > e.id);
    if (later) out.push(later.id);
    if (e.kind === "send") {
      const recv = events.find((x) => x.kind === "recv" && x.sendId === e.id);
      if (recv) out.push(recv.id);
    }
    return out;
  };
  const seen = new Set<number>();
  const stack = [a];
  while (stack.length) {
    const id = stack.pop()!;
    for (const n of next(events[id])) {
      if (n === b) return true;
      if (!seen.has(n)) {
        seen.add(n);
        stack.push(n);
      }
    }
  }
  return false;
}

export type Relation = "before" | "after" | "concurrent";

export type Verdict = {
  a: ClockEvent;
  b: ClockEvent;
  /** The truth (and what vector clocks report). */
  relation: Relation;
  /** Lamport's total order (ties broken by process id): which looks first. */
  lamportFirst: "a" | "b";
  /** True when Lamport's order alone can't say whether the pair is causal or concurrent. */
  lamportAmbiguous: boolean;
  /** Wall-clock order disagrees with a causal order (a receive stamped before its send, say). */
  wallWrong: boolean;
  wallFirst: "a" | "b" | "tie";
  hlcFirst: "a" | "b";
};

/** Lamport total order: (timestamp, process id). */
export const lamportLess = (a: ClockEvent, b: ClockEvent) => a.lamport < b.lamport || (a.lamport === b.lamport && a.proc < b.proc);

export function verdict(w: ClockWorld, idA: number, idB: number): Verdict | null {
  const a = w.events[idA];
  const b = w.events[idB];
  if (!a || !b || a.id === b.id) return null;
  const vcOrder = compareVc(a.vc, b.vc);
  const relation: Relation = vcOrder === "before" ? "before" : vcOrder === "after" ? "after" : "concurrent";
  const lamportFirst = lamportLess(a, b) ? "a" : "b";
  // On one process the order is known anyway; across processes, Lamport order is consistent with
  // causality but equally consistent with concurrency.
  const lamportAmbiguous = a.proc !== b.proc;
  const wallFirst = a.wallMs === b.wallMs ? "tie" : a.wallMs < b.wallMs ? "a" : "b";
  const causalFirst = relation === "before" ? "a" : relation === "after" ? "b" : null;
  const wallWrong = causalFirst !== null && wallFirst !== causalFirst;
  return { a, b, relation, lamportFirst, lamportAmbiguous, wallWrong, wallFirst, hlcFirst: hlcLess(a.hlc, b.hlc) ? "a" : "b" };
}

/** Pairs where Lamport timestamps differ but the events are concurrent: the order Lamport invents. */
export function inventedOrders(w: ClockWorld): number {
  let count = 0;
  for (const a of w.events)
    for (const b of w.events) if (a.id < b.id && a.lamport !== b.lamport && compareVc(a.vc, b.vc) === "concurrent") count++;
  return count;
}

export type ClockScript = "chain" | "concurrent" | "blind" | "skew";

/** Preset runs for the page's "show me" buttons; each ends with the interesting pair selected. */
export function clockScript(name: ClockScript): ClockWorld {
  let w = createClocks();
  const pick = (a: string, b: string) => {
    const ia = w.events.findIndex((e) => e.label === a);
    const ib = w.events.findIndex((e) => e.label === b);
    w = { ...w, selected: [ia, ib] };
  };
  switch (name) {
    case "chain":
      // a: P1 writes; b: P1 sends to P2; c: P2 receives; d: P2 writes. a → d through the message.
      w = localEvent(w, 0);
      w = sendMessage(w, 0, 1);
      w = deliver(w, 1);
      w = localEvent(w, 1);
      pick("a", "d");
      break;
    case "concurrent":
      // Two clients write the same key on P1 and P2 without hearing from each other, then sync.
      w = localEvent(w, 0);
      w = localEvent(w, 1);
      w = sendMessage(w, 0, 2);
      w = sendMessage(w, 1, 2);
      w = deliver(w, 1);
      w = deliver(w, 2);
      pick("a", "b");
      break;
    case "blind":
      // P1 does three things, P3 one: Lamport stamps d=1 and c=3, but neither knows of the other.
      w = localEvent(w, 0);
      w = localEvent(w, 0);
      w = localEvent(w, 0);
      w = localEvent(w, 2);
      pick("d", "c");
      break;
    case "skew":
      // P1 sends to P2, whose wall clock runs 250 ms behind: the receive looks older than the send.
      w = localEvent(w, 0);
      w = sendMessage(w, 0, 1);
      w = deliver(w, 1);
      pick("b", "c");
      break;
  }
  return w;
}

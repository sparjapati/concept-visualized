/**
 * Consistency and quorums: a pure model of one write followed by one read on a leaderless,
 * Dynamo-style replica set of N nodes (Cassandra, ScyllaDB, Riak). The coordinator sends the
 * write to every replica (Cassandra: "write operations are always sent to all replicas, regardless
 * of consistency level") and tells the client it succeeded once W replicas have acknowledged.
 * Right after that, the same client reads: the coordinator asks R replicas and returns the newest
 * version among their replies. With read repair on, it then writes that version back to any
 * contacted replica that replied with an older one (Cassandra 4.0+'s blocking read repair).
 *
 * A replica can be:
 * - ok: applies the write after one network transit;
 * - slow: applies it late (a GC pause, a disk stall, a replication backlog), but answers reads at
 *   normal speed;
 * - down: misses the write entirely and is back up by the time the read arrives, before any hint
 *   has been replayed to it (hinted handoff replays later).
 *
 * With a strict quorum, only home replicas count towards W, so a write that can't reach W of them
 * times out, though the replicas it did reach keep the value. With a sloppy quorum (the Dynamo
 * paper's choice), a healthy node outside the replica set stores the write as a hint for a down
 * replica and its ack counts towards W.
 *
 * Deterministic: every run is built from a seed. Network delays are illustrative.
 */
import { mulberry32 } from "./probabilistic-drop";

export type Fault = "ok" | "slow" | "down";
export const FAULTS: readonly Fault[] = ["ok", "slow", "down"];

export const MIN_N = 3;
export const MAX_N = 5;

export type QuorumConfig = {
  /** Replicas holding the key (Cassandra's replication factor). */
  n: number;
  /** Acks the coordinator waits for before telling the client the write succeeded. */
  w: number;
  /** Replies the coordinator waits for before answering a read. */
  r: number;
  /** One per possible replica (always MAX_N long); only the first `n` are used. */
  faults: Fault[];
  /** Whether a stand-in node's hint counts towards W while a home replica is down. */
  sloppy: boolean;
  /** Whether a read writes the newest version back to the stale replicas it contacted. */
  readRepair: boolean;
};

export const DEFAULT_QUORUM_CONFIG: QuorumConfig = {
  n: 3,
  w: 2,
  r: 2,
  faults: Array<Fault>(MAX_N).fill("ok"),
  sloppy: false,
  readRepair: true,
};

/** Illustrative one-way network delay between the coordinator and a node: 10–40 ms. */
export const MIN_DELAY_MS = 10;
export const MAX_DELAY_MS = 40;
/**
 * Illustrative long tail: a write message is sometimes held up (a busy queue, a retransmit) for
 * an extra 40–160 ms. Real replica latencies are long-tailed like this, which is what makes
 * R + W <= N reads stale some of the time rather than almost never.
 */
export const TAIL_CHANCE = 0.3;
export const MIN_TAIL_MS = 40;
export const MAX_TAIL_MS = 160;
/** Illustrative: how much later a slow replica applies a write. */
export const SLOW_LAG_MS = 250;
/** Illustrative: how long the coordinator waits for W acks before reporting a timeout. */
export const WRITE_TIMEOUT_MS = 500;
/** The client reads this long after it hears back about the write. */
export const READ_GAP_MS = 1;

/** A majority of n replicas: Cassandra's QUORUM is n/2 + 1, rounded down. */
export function quorum(n: number): number {
  return Math.floor(n / 2) + 1;
}

/** Any R replicas and any W replicas out of N must share at least one node exactly when R + W > N. */
export function overlaps(n: number, w: number, r: number): boolean {
  return r + w > n;
}

export type Ack = {
  /** "replica" is a home replica that applied the write; "hint" a stand-in node holding it for `replica`. */
  kind: "replica" | "hint";
  replica: number;
  /** When the coordinator receives the ack. */
  at: number;
};

export type Reply = { replica: number; version: 1 | 2; arriveAt: number; replyAt: number };

/**
 * - fresh: the read returned the latest acknowledged value;
 * - stale: it returned an older one;
 * - failed-write-seen: the write was reported failed, yet the read returned its value.
 */
export type Outcome = "fresh" | "stale" | "failed-write-seen";

export type QuorumRun = {
  seed: number;
  config: QuorumConfig;
  /** One-way delay to each replica (and to its stand-in, for a down replica), before any tail. */
  delay: number[];
  /** Extra time the write message to each replica was held up (0 for most). */
  tail: number[];
  /** When each replica applied the new value; Infinity if it never got it during the run. */
  applyAt: number[];
  /** For a down replica under a sloppy quorum: when the stand-in stored the hint. Else null. */
  hintAt: (number | null)[];
  /** The first W acks, in order; fewer than W if the write failed. */
  acks: Ack[];
  acked: boolean;
  /** When the client heard the write succeeded; null if it timed out. */
  ackAt: number | null;
  readAt: number;
  replies: Reply[];
  readDoneAt: number;
  /** The version the read returned (1 = old, 2 = the new write). */
  result: 1 | 2;
  /** The newest version the client was told was written. */
  latestAcked: 1 | 2;
  outcome: Outcome;
  /** Contacted replicas that read repair updated at `readDoneAt`. */
  repaired: number[];
  /** When the run has nothing left to show. */
  endAt: number;
};

function shuffle<T>(xs: T[], rand: () => number): T[] {
  const out = [...xs];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** One write, then one read, under `config`, with delays and the read set drawn from `seed`. */
export function runQuorum(config: QuorumConfig, seed: number): QuorumRun {
  const { n, w, r, sloppy, readRepair } = config;
  const rand = mulberry32(seed * 7919 + n * 131 + w * 17 + r);
  const span = MAX_DELAY_MS - MIN_DELAY_MS;
  const delay = Array.from({ length: n }, () => MIN_DELAY_MS + Math.round(rand() * span));
  const tail = Array.from({ length: n }, () => (rand() < TAIL_CHANCE ? MIN_TAIL_MS + Math.round(rand() * (MAX_TAIL_MS - MIN_TAIL_MS)) : 0));
  const readDelay = Array.from({ length: n }, () => MIN_DELAY_MS + Math.round(rand() * span));
  const order = shuffle(
    Array.from({ length: n }, (_, i) => i),
    rand,
  );
  const faults = config.faults.slice(0, n);

  const applyAt = faults.map((f, i) => (f === "down" ? Infinity : delay[i] + tail[i] + (f === "slow" ? SLOW_LAG_MS : 0)));
  const hintAt = faults.map((f, i) => (f === "down" && sloppy ? delay[i] : null));

  const candidates: Ack[] = [];
  faults.forEach((f, i) => {
    if (f !== "down") candidates.push({ kind: "replica", replica: i, at: applyAt[i] + delay[i] });
    else if (hintAt[i] !== null) candidates.push({ kind: "hint", replica: i, at: hintAt[i]! + delay[i] });
  });
  candidates.sort((a, b) => a.at - b.at || a.replica - b.replica);
  const acked = candidates.length >= w;
  const acks = candidates.slice(0, w);
  const ackAt = acked ? acks[w - 1].at : null;
  const readAt = (ackAt ?? WRITE_TIMEOUT_MS) + READ_GAP_MS;

  const readSet = order.slice(0, r);
  const replies: Reply[] = readSet.map((i) => {
    const arriveAt = readAt + readDelay[i];
    return { replica: i, version: applyAt[i] <= arriveAt ? 2 : 1, arriveAt, replyAt: arriveAt + readDelay[i] };
  });
  const readDoneAt = Math.max(...replies.map((p) => p.replyAt));
  const result: 1 | 2 = replies.some((p) => p.version === 2) ? 2 : 1;
  const latestAcked: 1 | 2 = acked ? 2 : 1;
  const outcome: Outcome = result < latestAcked ? "stale" : !acked && result === 2 ? "failed-write-seen" : "fresh";
  const repaired = readRepair ? replies.filter((p) => p.version < result).map((p) => p.replica) : [];

  const lastApply = Math.max(0, ...applyAt.filter(Number.isFinite));
  const endAt = Math.max(readDoneAt, lastApply);

  return {
    seed,
    config,
    delay,
    tail,
    applyAt,
    hintAt,
    acks,
    acked,
    ackAt,
    readAt,
    replies,
    readDoneAt,
    result,
    latestAcked,
    outcome,
    repaired,
    endAt,
  };
}

/** The version replica `i` holds at time `t`, counting the write and any read repair. */
export function versionAt(run: QuorumRun, i: number, t: number): 1 | 2 {
  if (run.applyAt[i] <= t) return 2;
  if (run.repaired.includes(i) && t >= run.readDoneAt) return 2;
  return 1;
}

export type BatchStats = {
  runs: number;
  /** Writes that timed out for lack of W acks. */
  failed: number;
  stale: number;
  /** Reads that returned the value of a write reported as failed. */
  failedSeen: number;
  /** Replicas read repair fixed, summed over the runs. */
  repairs: number;
};

/** Many independent runs of the same settings, seeds 1..runs. */
export function batchStats(config: QuorumConfig, runs: number): BatchStats {
  const s: BatchStats = { runs, failed: 0, stale: 0, failedSeen: 0, repairs: 0 };
  for (let seed = 1; seed <= runs; seed++) {
    const run = runQuorum(config, seed);
    if (!run.acked) s.failed++;
    if (run.outcome === "stale") s.stale++;
    if (run.outcome === "failed-write-seen") s.failedSeen++;
    s.repairs += run.repaired.length;
  }
  return s;
}

/** The first seed from `from` whose run satisfies `want`, or null within `limit` tries. */
export function findSeed(config: QuorumConfig, want: (run: QuorumRun) => boolean, from = 0, limit = 2000): number | null {
  for (let seed = from; seed < from + limit; seed++) if (want(runQuorum(config, seed))) return seed;
  return null;
}

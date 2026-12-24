/**
 * Distributed locks: three workers (A, B, C) take turns on one lock to write a report to a storage
 * service, with one of three lock styles and one injected fault.
 *
 * Lock styles:
 * - `ttl`: a single Redis primary. Acquire is `SET lock:report <random> NX PX <ttl>`; waiters
 *   retry on a timer; release is a compare-and-delete (Lua, or `DELEX … IFEQ` in Redis 8.4+), so a
 *   worker never deletes a key that now belongs to someone else. Storage accepts every write.
 * - `fenced`: the same lock, plus a fencing token from `INCR` on a counter in the same Redis. Every
 *   write carries its token and storage rejects a token lower than the highest it has accepted
 *   (Kleppmann 2016: equal tokens are accepted, since one holder writes many times).
 * - `session`: a ZooKeeper-style lock. Each worker creates an ephemeral sequential znode; the lowest
 *   sequence number holds the lock and every other worker watches its predecessor, so a hand-off
 *   is a notification, not a poll. The node lives as long as the worker's session, which expires
 *   when no heartbeat arrives for the session timeout. The sequence number is the fencing token.
 *
 * Faults (on worker A, the first holder):
 * - `gc-pause`: A checks its lease ("8 s left"), then freezes for `PAUSE`, longer than the TTL. No
 *   heartbeats, no code runs; when it wakes it still believes it holds the lock and writes.
 * - `slow-write`: A's write is held in the network for `NET_DELAY`. A's request times out, A
 *   assumes the write failed and releases; the packet arrives later anyway.
 * - `failover`: the lock server's primary crashes `CRASH_AT` ticks after A acquired. Redis
 *   replicates asynchronously, so the promoted replica has neither A's key nor the counter's
 *   increment. ZooKeeper commits a write on a quorum before acknowledging it, so the new leader
 *   still has A's node, and session timeouts are reset after the election.
 *
 * A write is *stale* when the writer isn't the lock server's current holder at the moment the
 * write reaches storage. All times are ticks of 100 ms of model time; every duration is
 * illustrative. Pure: `simulate` precomputes every tick of a run.
 */

export type LockStyle = "ttl" | "fenced" | "session";
export type Fault = "none" | "gc-pause" | "slow-write" | "failover";

export const LOCK_STYLES: readonly LockStyle[] = ["ttl", "fenced", "session"];
export const FAULTS: readonly Fault[] = ["none", "gc-pause", "slow-write", "failover"];
export const WORKERS = ["A", "B", "C"] as const;

/** Model ticks per second of model time. */
export const TICKS_PER_SECOND = 10;
/** Lock TTL (Redis PX) and ZooKeeper session timeout: 10 s. */
export const TTL = 10 * TICKS_PER_SECOND;
/** A Redis waiter retries SET NX every second. */
export const RETRY = 1 * TICKS_PER_SECOND;
/** When each worker first asks for the lock. */
export const REQUEST_AT = [0, 2, 4] as const;
/** From acquiring to sending the write: 2 s of work. */
export const WORK = 2 * TICKS_PER_SECOND;
/** Network latency of a write to storage. */
export const LATENCY = 5;
/** After the write is acknowledged, the holder keeps the lock for 1 s, then releases. */
export const HOLD_AFTER_ACK = 1 * TICKS_PER_SECOND;
/** A worker gives up waiting for the write's response after 2 s. */
export const WRITE_TIMEOUT = 2 * TICKS_PER_SECOND;
/** The GC pause: 15 s, longer than the TTL. */
export const PAUSE = 15 * TICKS_PER_SECOND;
/** Extra network delay on A's write in the slow-write fault: 9 s. */
export const NET_DELAY = 9 * TICKS_PER_SECOND;
/** A ZooKeeper watch notification and the re-check after it. */
export const NOTIFY = 2;
/** Failover: the primary crashes at 0.3 s; a replica (or new leader) serves again at 1.5 s. */
export const CRASH_AT = 3;
export const PROMOTE_AT = 15;
/** Redis replication lag: the replica is 0.5 s behind the primary. */
export const REPLICATION_LAG = 5;

const MAX_TICKS = 400;
const TAIL = 5;

export type Phase = "idle" | "waiting" | "holding" | "awaiting-ack" | "done";
export type Lane = "none" | "waiting" | "holding" | "stale";
export type Tone = "neutral" | "primary" | "success" | "failure" | "side";

export type WorkerState = {
  phase: Phase;
  /** Fencing token (fenced, session); null for the plain TTL lock. */
  token: number | null;
  /** Redis: next retry; ZooKeeper: when to (re)create the node after an outage. */
  nextRetry: number;
  writeAt: number;
  /** A paused worker runs no code (and sends no heartbeat) until this tick. */
  pausedUntil: number;
  pauseDone: boolean;
  ackAt: number | null;
  ackRejected: boolean;
  ackDeadline: number;
  /** ZooKeeper: the sequence number of this worker's znode, while it exists. */
  node: number | null;
  /** ZooKeeper: acquire (after a watch notification) at this tick. */
  acquireAt: number | null;
  lastHeartbeat: number;
  sessionExpired: boolean;
};

export type Write = {
  from: number;
  token: number | null;
  sentAt: number;
  arriveAt: number;
  accepted: boolean;
  /** The writer wasn't the lock server's holder when the write arrived. */
  stale: boolean;
  /** Highest token storage had accepted before this write (fenced styles). */
  maxSeen: number;
};

export type LockEvent = {
  tick: number;
  text: string;
  tone: Tone;
  worker?: number;
  /** A short label for the timeline's axis (lease expiry, crash, failover). */
  mark?: string;
};

export type ServerSnapshot = {
  up: boolean;
  holder: number | null;
  /** Server-side lease left: the key's TTL, or the holder's session time left. */
  leaseLeft: number | null;
  /** Tokens issued so far (fenced: the counter on the current primary; session: last sequence number). */
  counter: number;
  /** ZooKeeper: the znodes, lowest first. */
  queue: { worker: number; seq: number }[];
};

export type Outcome = {
  /** Most workers believing at once that they hold the lock. */
  maxBelievers: number;
  staleAccepted: number;
  staleRejected: number;
  duplicateToken: boolean;
  verdict: "safe" | "fenced" | "corrupted";
};

export type Run = {
  style: LockStyle;
  fault: Fault;
  /** Last tick of the run. */
  end: number;
  lanes: Lane[][];
  paused: boolean[][];
  server: ServerSnapshot[];
  writes: Write[];
  events: LockEvent[];
  acquiredAt: number[];
  tokensIssued: number[];
  workers: WorkerState[];
  outcome: Outcome;
};

type RedisState = { key: { owner: number; expiresAt: number } | null; counter: number };

const name = (i: number) => WORKERS[i];
const secs = (ticks: number) => `${(ticks / TICKS_PER_SECOND).toFixed(1).replace(/\.0$/, "")} s`;

export function simulate(config: { style: LockStyle; fault: Fault }): Run {
  const { style, fault } = config;
  const zk = style === "session";
  const fenced = style !== "ttl";
  const n = WORKERS.length;

  const workers: WorkerState[] = WORKERS.map(() => ({
    phase: "idle",
    token: null,
    nextRetry: 0,
    writeAt: 0,
    pausedUntil: 0,
    pauseDone: false,
    ackAt: null,
    ackRejected: false,
    ackDeadline: 0,
    node: null,
    acquireAt: null,
    lastHeartbeat: 0,
    sessionExpired: false,
  }));
  const lanes: Lane[][] = WORKERS.map(() => []);
  const paused: boolean[][] = WORKERS.map(() => []);
  const server: ServerSnapshot[] = [];
  const writes: Write[] = [];
  const events: LockEvent[] = [];
  const acquiredAt: number[] = WORKERS.map(() => -1);
  const tokensIssued: number[] = [];
  const inflight: { write: Write }[] = [];

  let redis: RedisState = { key: null, counter: 0 };
  const redisHistory: RedisState[] = [];
  let up = true;
  let zkSeq = 0;
  let maxToken = 0;
  let maxBelievers = 0;
  let end = MAX_TICKS;

  const log = (tick: number, text: string, tone: Tone, worker?: number, mark?: string) => events.push({ tick, text, tone, worker, mark });

  const zkQueue = () =>
    workers
      .map((w, i) => ({ worker: i, seq: w.node }))
      .filter((q): q is { worker: number; seq: number } => q.seq !== null)
      .sort((a, b) => a.seq - b.seq);

  const holder = (): number | null => {
    if (!up) return null;
    if (zk) return zkQueue()[0]?.worker ?? null;
    return redis.key?.owner ?? null;
  };

  const startHolding = (i: number, tick: number, token: number | null) => {
    const w = workers[i];
    w.phase = "holding";
    w.token = token;
    w.writeAt = tick + WORK;
    acquiredAt[i] = tick;
    if (token !== null) tokensIssued.push(token);
    const tokenText = token === null ? "" : `, token ${token}`;
    log(tick, `${name(i)} acquires the lock${tokenText}`, "success", i);
  };

  const tryRedis = (i: number, tick: number) => {
    const w = workers[i];
    if (!up) {
      w.phase = "waiting";
      w.nextRetry = tick + RETRY;
      log(tick, `${name(i)}: SET NX fails, the lock server is down`, "side", i);
      return;
    }
    if (redis.key === null) {
      redis = { ...redis, key: { owner: i, expiresAt: tick + TTL } };
      let token: number | null = null;
      if (fenced) {
        redis = { ...redis, counter: redis.counter + 1 };
        token = redis.counter;
      }
      startHolding(i, tick, token);
      return;
    }
    if (w.phase === "idle") log(tick, `${name(i)}: SET NX returns nil (held by ${name(redis.key.owner)}); retries every ${secs(RETRY)}`, "neutral", i);
    w.phase = "waiting";
    w.nextRetry = tick + RETRY;
  };

  const createNode = (i: number, tick: number) => {
    const w = workers[i];
    if (!up) {
      w.phase = "waiting";
      w.nextRetry = PROMOTE_AT;
      log(tick, `${name(i)}: no ZooKeeper leader; the client retries after the election`, "side", i);
      return;
    }
    zkSeq += 1;
    w.node = zkSeq;
    w.lastHeartbeat = tick;
    w.sessionExpired = false;
    const q = zkQueue();
    if (q[0].worker === i) {
      startHolding(i, tick, zkSeq);
      return;
    }
    const pred = q[q.findIndex((x) => x.worker === i) - 1];
    w.phase = "waiting";
    log(tick, `${name(i)} creates lock-${zkSeq} and watches lock-${pred.seq} (${name(pred.worker)})`, "neutral", i);
  };

  const release = (i: number, tick: number, why: string) => {
    const w = workers[i];
    w.phase = "done";
    if (zk) {
      if (w.node === null) {
        log(tick, `${name(i)} ${why}; its session had expired, so its node was already gone`, "side", i);
      } else {
        log(tick, `${name(i)} ${why}: deletes lock-${w.node}`, "neutral", i);
        w.node = null;
      }
      return;
    }
    if (!up) {
      log(tick, `${name(i)} ${why}, but the lock server is down; the key expires on its own`, "side", i);
      return;
    }
    if (redis.key?.owner === i) {
      redis = { ...redis, key: null };
      log(tick, `${name(i)} ${why}: compare-and-delete removes its key`, "neutral", i);
    } else {
      const other = redis.key ? `the value is ${name(redis.key.owner)}’s` : "the key is gone";
      log(tick, `${name(i)} ${why}: compare-and-delete finds ${other}, nothing deleted`, "side", i);
    }
  };

  for (let tick = 0; tick <= MAX_TICKS; tick++) {
    // 1. Lock-server faults.
    if (fault === "failover" && tick === CRASH_AT) {
      up = false;
      log(
        tick,
        zk
          ? "ZooKeeper leader crashes: clients are disconnected (Curator: SUSPENDED) while the ensemble elects a new one"
          : `Redis primary crashes before replicating ${fenced ? "A’s key and INCR" : "A’s key"}`,
        "failure",
        undefined,
        "crash",
      );
    }
    if (fault === "failover" && tick === PROMOTE_AT) {
      up = true;
      if (zk) {
        workers.forEach((w) => {
          if (w.node !== null) w.lastHeartbeat = tick;
        });
        log(tick, "New leader elected; every quorum-committed node, A’s included, survived", "success", undefined, "new leader");
      } else {
        const at = CRASH_AT - REPLICATION_LAG;
        redis = at >= 0 && redisHistory[at] ? redisHistory[at] : { key: null, counter: 0 };
        log(tick, `Replica promoted: it has ${redis.key ? `${name(redis.key.owner)}’s key` : "no lock key"}${fenced ? `, counter ${redis.counter}` : ""}`, "failure", undefined, "promoted");
      }
    }

    // 2. Expiry: the Redis key's TTL, or a ZooKeeper session without heartbeats.
    if (up && !zk && redis.key && redis.key.expiresAt <= tick) {
      log(tick, `${name(redis.key.owner)}’s key expires (TTL ${secs(TTL)}): the lock is free`, "side", redis.key.owner, "TTL ends");
      redis = { ...redis, key: null };
    }
    if (up && zk) {
      workers.forEach((w, i) => {
        if (w.node !== null && tick - w.lastHeartbeat >= TTL) {
          log(tick, `${name(i)}’s session expired (no heartbeat for ${secs(TTL)}): its node lock-${w.node} is deleted`, "side", i, "session ends");
          w.node = null;
          w.sessionExpired = true;
        }
      });
      // Watches: the worker whose predecessor went away re-checks and finds itself lowest.
      const first = zkQueue()[0];
      if (first) {
        const w = workers[first.worker];
        if (w.phase === "waiting" && w.acquireAt === null) w.acquireAt = tick + NOTIFY;
      }
    }

    // 3. Writes reaching storage.
    for (let k = inflight.length - 1; k >= 0; k--) {
      const { write } = inflight[k];
      if (write.arriveAt !== tick) continue;
      inflight.splice(k, 1);
      const h = holder();
      write.stale = h !== write.from;
      write.maxSeen = maxToken;
      write.accepted = !fenced || (write.token ?? 0) >= maxToken;
      if (write.accepted && fenced) maxToken = Math.max(maxToken, write.token ?? 0);
      writes.push(write);
      const who = name(write.from);
      const t = write.token === null ? "" : ` (token ${write.token})`;
      if (!write.accepted) {
        log(tick, `Storage rejects ${who}’s write${t}: it has seen token ${write.maxSeen}`, "success", write.from);
      } else if (write.stale) {
        const now = h === null ? "after its lock was gone" : `while ${name(h)} holds the lock`;
        log(tick, `Storage accepts ${who}’s write${t} ${now}: two writers`, "failure", write.from);
      } else {
        log(tick, `Storage accepts ${who}’s write${t}`, "primary", write.from);
      }
      const w = workers[write.from];
      if (w.phase === "awaiting-ack") {
        w.ackAt = tick;
        w.ackRejected = !write.accepted;
      }
    }

    // 4. Workers.
    workers.forEach((w, i) => {
      if (tick < w.pausedUntil) return;
      if (w.pausedUntil > 0 && tick === w.pausedUntil) {
        log(tick, `${name(i)} wakes from the GC pause, still sure it holds the lock`, "failure", i);
      }
      switch (w.phase) {
        case "idle":
          if (tick >= REQUEST_AT[i]) {
            if (zk) createNode(i, tick);
            else tryRedis(i, tick);
          }
          break;
        case "waiting":
          if (zk) {
            if (w.node === null && up && tick >= w.nextRetry) createNode(i, tick);
            else if (w.acquireAt !== null && tick >= w.acquireAt) {
              w.acquireAt = null;
              startHolding(i, tick, w.node);
            }
          } else if (tick >= w.nextRetry) tryRedis(i, tick);
          break;
        case "holding":
          if (fault === "gc-pause" && i === 0 && !w.pauseDone && tick === w.writeAt - 1) {
            w.pauseDone = true;
            const check = zk ? "it still holds the lock" : `its lease (${secs((redis.key?.expiresAt ?? tick) - tick)} left)`;
            log(tick, `${name(i)} checks ${check}, then a GC pause freezes it for ${secs(PAUSE)}`, "side", i);
            w.pausedUntil = tick + PAUSE;
            return;
          }
          if (tick >= w.writeAt) {
            const delay = fault === "slow-write" && i === 0 ? NET_DELAY : 0;
            const write: Write = {
              from: i,
              token: w.token,
              sentAt: tick,
              arriveAt: tick + LATENCY + delay,
              accepted: false,
              stale: false,
              maxSeen: 0,
            };
            inflight.push({ write });
            w.phase = "awaiting-ack";
            w.ackDeadline = tick + WRITE_TIMEOUT;
            w.ackAt = null;
            if (delay > 0) log(tick, `${name(i)} sends its write; the network holds the packet`, "side", i);
          }
          break;
        case "awaiting-ack":
          if (w.ackAt !== null && w.ackRejected) release(i, tick, "is told its token is stale and releases");
          else if (w.ackAt !== null && tick >= w.ackAt + HOLD_AFTER_ACK) release(i, tick, "finishes and releases");
          else if (w.ackAt === null && tick >= w.ackDeadline) release(i, tick, `gets no reply in ${secs(WRITE_TIMEOUT)}, assumes the write failed and releases`);
          break;
        case "done":
          break;
      }
      // Heartbeats keep a live session's node (a paused worker returned early above).
      if (zk && up && w.node !== null) w.lastHeartbeat = tick;
    });

    if (!zk) redisHistory[tick] = redis;

    // 5. Record the tick.
    const h = holder();
    let believers = 0;
    workers.forEach((w, i) => {
      const believes = w.phase === "holding" || w.phase === "awaiting-ack";
      if (believes) believers += 1;
      lanes[i][tick] = w.phase === "waiting" ? "waiting" : believes ? (h === i ? "holding" : "stale") : "none";
      paused[i][tick] = tick < w.pausedUntil;
    });
    maxBelievers = Math.max(maxBelievers, believers);
    let leaseLeft: number | null = null;
    if (up && h !== null) {
      leaseLeft = zk ? TTL - (tick - workers[h].lastHeartbeat) : (redis.key?.expiresAt ?? tick) - tick;
    }
    server.push({
      up,
      holder: h,
      leaseLeft,
      counter: zk ? zkSeq : redis.counter,
      queue: zk ? zkQueue() : [],
    });

    if (workers.every((w) => w.phase === "done") && inflight.length === 0) {
      end = Math.min(tick + TAIL, MAX_TICKS);
      // Pad the tail so every array covers [0, end].
      for (let t = tick + 1; t <= end; t++) {
        for (let i = 0; i < n; i++) {
          lanes[i][t] = "none";
          paused[i][t] = false;
        }
        server.push(server[server.length - 1]);
      }
      break;
    }
  }

  const staleAccepted = writes.filter((w) => w.stale && w.accepted).length;
  const staleRejected = writes.filter((w) => w.stale && !w.accepted).length;
  const duplicateToken = new Set(tokensIssued).size !== tokensIssued.length;
  return {
    style,
    fault,
    end,
    lanes,
    paused,
    server,
    writes,
    events,
    acquiredAt,
    tokensIssued,
    workers,
    outcome: {
      maxBelievers,
      staleAccepted,
      staleRejected,
      duplicateToken,
      verdict: staleAccepted > 0 ? "corrupted" : staleRejected > 0 ? "fenced" : "safe",
    },
  };
}

const cache = new Map<string, Run>();

/** `simulate`, memoised per combination (runs are pure). */
export function runFor(style: LockStyle, fault: Fault): Run {
  const key = `${style}/${fault}`;
  let run = cache.get(key);
  if (!run) {
    run = simulate({ style, fault });
    cache.set(key, run);
  }
  return run;
}

export function laneAt(run: Run, worker: number, tick: number): Lane {
  return run.lanes[worker][Math.min(Math.max(tick, 0), run.end)];
}

export type Snapshot = ServerSnapshot & {
  tick: number;
  lanes: Lane[];
  paused: boolean[];
  /** Writes that have reached storage by this tick, in arrival order. */
  writes: Write[];
  events: LockEvent[];
  /** Storage's current value (the last accepted writer) and highest accepted token. */
  value: number | null;
  maxToken: number;
};

/** The state of a run at a tick, clamped to [0, end]. */
export function snapshotAt(run: Run, rawTick: number): Snapshot {
  const tick = Math.min(Math.max(Math.floor(rawTick), 0), run.end);
  const writes = run.writes.filter((w) => w.arriveAt <= tick);
  const accepted = writes.filter((w) => w.accepted);
  return {
    ...run.server[tick],
    tick,
    lanes: run.lanes.map((l) => l[tick]),
    paused: run.paused.map((p) => p[tick]),
    writes,
    events: run.events.filter((e) => e.tick <= tick),
    value: accepted.length ? accepted[accepted.length - 1].from : null,
    maxToken: accepted.reduce((m, w) => Math.max(m, w.token ?? 0), 0),
  };
}

/** Most workers believing at once that they hold the lock, from the start up to `tick`. */
export function believersUpTo(run: Run, rawTick: number): number {
  const tick = Math.min(Math.max(Math.floor(rawTick), 0), run.end);
  let max = 0;
  for (let t = 0; t <= tick; t++) {
    let count = 0;
    for (const lane of run.lanes) if (lane[t] === "holding" || lane[t] === "stale") count += 1;
    max = Math.max(max, count);
  }
  return max;
}

export { secs as formatTicks };

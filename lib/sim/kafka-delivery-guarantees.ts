/**
 * Kafka delivery guarantees: one producer writing keyed records into a topic with P partitions on
 * three brokers, and one consumer group with C consumers reading them in batches and committing
 * offsets. One step is one tick of illustrative time.
 *
 * What the model takes from Kafka (Apache Kafka 4.x behaviour):
 *
 * - Partitioning: a keyed record goes to `toPositive(murmur2(keyBytes)) % P` (the producer's
 *   built-in partitioner, `BuiltInPartitioner.partitionForKey`). A keyless record goes to a
 *   "sticky" partition that changes after a batch's worth of records (KIP-480, KIP-794).
 * - Replication: each partition has a leader on one of three brokers and two followers
 *   (replication factor 3). A record is replicated to the in-sync replicas a fixed lag after the
 *   leader appends it; the high watermark is the end of the replicated prefix, and consumers only
 *   ever read below it.
 * - acks: `0` counts a record as sent as soon as it leaves the producer; `1` once the leader has
 *   appended it; `all` once every in-sync replica has it. If a leader crashes, the new leader
 *   (a former in-sync follower) truncates whatever was not replicated: lost for acks 0 and 1,
 *   retried for acks=all because it was never acknowledged. A retry of a record that did reach
 *   the followers is dropped by the broker as a duplicate (idempotent producer: producer id +
 *   sequence number). While a partition has no leader, sends to it fail: acks=0 never retries.
 * - Consumer group: partitions are split between live members with range assignment (the first
 *   entry in the classic consumer's default `partition.assignment.strategy`). A rebalance waits
 *   until every member has finished its current batch (the classic eager protocol's barrier),
 *   then hands each partition to its new owner, which starts from the committed offset.
 * - Commit strategy: `before` commits the batch's end offset as soon as it is polled (at most
 *   once), `after` commits once the whole batch is processed (at least once), `transactional`
 *   writes the batch's outputs and its offsets in one Kafka transaction that commits at the end
 *   of the batch or aborts on a crash (exactly once, as seen by a read_committed reader).
 * - A crashed consumer keeps its partitions until the group notices (session timeout), and
 *   restarts and rejoins a few ticks later.
 *
 * The producer sends two records per tick; a consumer spends one tick polling and one per record.
 * Timings (replication lag, failover, session timeout, restart) and sizes (records, batch) are
 * illustrative. Pure: every exported function returns a new world.
 */

export type CommitMode = "before" | "after" | "transactional";
export type Acks = "0" | "1" | "all";
export type KeyMode = "keyed" | "none";

export const COMMIT_MODES: readonly CommitMode[] = ["before", "after", "transactional"];
export const ACKS: readonly Acks[] = ["0", "1", "all"];

export type KafkaConfig = {
  partitions: number;
  consumers: number;
  commit: CommitMode;
  acks: Acks;
  keys: KeyMode;
  /** Seed for which key each record gets and where keyless records stick. */
  seed: number;
};

/**
 * The six record keys (say, user ids), hashed for real as UTF-8 bytes. These six names happen to
 * spread evenly over 2–6 partitions; most key sets don't (see the hot-partition test).
 */
export const KEYS = ["ava", "bill", "cleo", "dev", "emma", "fay"] as const;
/** The short tag a key is drawn with: its initial, A–F. */
export const keyTag = (key: string) => key.charAt(0).toUpperCase();
export const MIN_PARTITIONS = 2;
export const MAX_PARTITIONS = 6;
export const MAX_CONSUMERS = 6;
export const BROKERS = 3;
/** Replication factor 3 with min.insync.replicas 2: shown as text; one broker crash never breaks it. */
export const REPLICATION_FACTOR = 3;
export const MIN_INSYNC = 2;

/** Illustrative sizes and timings, in records and ticks. */
export const TOTAL_RECORDS = 30;
/** Records the producer sends per tick (twice what one consumer processes, so lag can build). */
export const PRODUCE_PER_TICK = 2;
export const BATCH_SIZE = 3;
export const REPLICATION_LAG = 2;
export const ACK_DELAY = 1;
export const FAILOVER_TICKS = 2;
export const DETECT_TICKS = 2;
export const RESTART_TICKS = 6;
export const STICKY_RECORDS = 4;
const MAX_TICKS = 400;

export type Tone = "neutral" | "primary" | "success" | "failure" | "side";

export type Rec = {
  id: number;
  key: string;
  /** 1-based position of this record among its key's records: A1, A2, … */
  seq: number;
  offset: number;
  /** Tick at which the followers have it; it is below the high watermark from then on. */
  replicatedAt: number;
};

export type Partition = {
  index: number;
  log: Rec[];
  /** Broker leading this partition; null during a failover. */
  leader: number | null;
  electAt: number | null;
  /** High watermark: records below it are replicated and readable. */
  hw: number;
  /** The group's committed offset: where a new owner starts. */
  committed: number;
  /** The current owner's fetch position (next offset to poll). */
  position: number;
  /** Index of the consumer that owns it, or null. */
  owner: number | null;
};

export type Batch = {
  partition: number;
  offsets: number[];
  /** How many of `offsets` have been processed. */
  done: number;
  /** Transactional mode: ids whose outputs are written but not yet committed. */
  pending: number[];
};

export type ConsumerStatus = "active" | "crashed" | "left";

export type Consumer = {
  name: string;
  status: ConsumerStatus;
  /** Still counted by the group coordinator (a crashed consumer is until the session times out). */
  member: boolean;
  /** Leaving gracefully at the next rebalance. */
  leaving: boolean;
  partitions: number[];
  batch: Batch | null;
  /** Round-robin pointer over owned partitions. */
  rr: number;
  detectAt: number | null;
  restartAt: number | null;
};

type Retry = { id: number; key: string; seq: number; partition: number; alreadyWritten: boolean };

export type KafkaEvent = { tick: number; text: string; tone: Tone };

export type World = {
  config: KafkaConfig;
  tick: number;
  rng: number;
  produced: number;
  partitions: Partition[];
  consumers: Consumer[];
  keySeq: Record<string, number>;
  sticky: { partition: number; left: number };
  retries: Retry[];
  /** acks=all: id → tick its acknowledgement reaches the producer. */
  ackAt: Record<number, number>;
  /** Times each record's effect became visible downstream, by id. */
  effects: number[];
  /** Highest seq whose effect is visible, per key. */
  lastSeq: Record<string, number>;
  orderBreaks: number;
  /** Out-of-order applications, per key. */
  keyBreaks: Record<string, number>;
  /** Ids the producer counted as sent that the brokers no longer have. */
  lostOnWrite: number[];
  dedupedRetries: number;
  aborted: number;
  rebalances: number;
  rebalancePending: boolean;
  pendingCrash: boolean;
  brokerDown: number | null;
  events: KafkaEvent[];
};

/* ---------- partitioner ---------- */

/** Kafka's murmur2 (`org.apache.kafka.common.utils.Utils.murmur2`), on 32-bit ints. */
export function murmur2(bytes: Uint8Array): number {
  const length = bytes.length;
  const m = 0x5bd1e995;
  const r = 24;
  let h = (0x9747b28c ^ length) | 0;
  const length4 = length >> 2;
  for (let i = 0; i < length4; i++) {
    const i4 = i << 2;
    let k = (bytes[i4] & 0xff) | ((bytes[i4 + 1] & 0xff) << 8) | ((bytes[i4 + 2] & 0xff) << 16) | ((bytes[i4 + 3] & 0xff) << 24);
    k = Math.imul(k, m);
    k ^= k >>> r;
    k = Math.imul(k, m);
    h = Math.imul(h, m);
    h ^= k;
  }
  const index = length4 << 2;
  const rest = length - index;
  if (rest === 3) h ^= (bytes[index + 2] & 0xff) << 16;
  if (rest >= 2) h ^= (bytes[index + 1] & 0xff) << 8;
  if (rest >= 1) {
    h ^= bytes[index] & 0xff;
    h = Math.imul(h, m);
  }
  h ^= h >>> 13;
  h = Math.imul(h, m);
  h ^= h >>> 15;
  return h | 0;
}

/** `Utils.toPositive(Utils.murmur2(serializedKey)) % numPartitions`. */
export function partitionForKey(key: string, partitions: number): number {
  return (murmur2(new TextEncoder().encode(key)) & 0x7fffffff) % partitions;
}

/* ---------- helpers ---------- */

function nextRandom(w: World): number {
  // mulberry32
  w.rng = (w.rng + 0x6d2b79f5) | 0;
  let t = w.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

const clone = (w: World): World => structuredClone(w);
const log = (w: World, text: string, tone: Tone = "neutral") => {
  w.events.push({ tick: w.tick, text, tone });
  if (w.events.length > 40) w.events.splice(0, w.events.length - 40);
};
export const recLabel = (r: { key: string; seq: number }) => `${keyTag(r.key)}${r.seq}`;

export function consumerName(i: number): string {
  return `c${i + 1}`;
}

function newConsumer(i: number): Consumer {
  return {
    name: consumerName(i),
    status: "active",
    member: true,
    leaving: false,
    partitions: [],
    batch: null,
    rr: 0,
    detectAt: null,
    restartAt: null,
  };
}

/** Range assignment over live members, in member order. */
function assign(w: World) {
  const members = w.consumers.map((c, i) => ({ c, i })).filter(({ c }) => c.status === "active" && c.member);
  for (const c of w.consumers) c.partitions = [];
  for (const p of w.partitions) {
    p.owner = null;
    p.position = p.committed;
  }
  const n = members.length;
  if (n === 0) return;
  const P = w.partitions.length;
  const per = Math.floor(P / n);
  const extra = P % n;
  let start = 0;
  members.forEach(({ c, i }, k) => {
    const count = per + (k < extra ? 1 : 0);
    for (let p = start; p < start + count; p++) {
      c.partitions.push(p);
      w.partitions[p].owner = i;
    }
    c.rr = 0;
    start += count;
  });
}

export function createWorld(config: KafkaConfig): World {
  const w: World = {
    config,
    tick: 0,
    rng: config.seed | 0,
    produced: 0,
    partitions: Array.from({ length: config.partitions }, (_, i) => ({
      index: i,
      log: [],
      leader: i % BROKERS,
      electAt: null,
      hw: 0,
      committed: 0,
      position: 0,
      owner: null,
    })),
    consumers: Array.from({ length: config.consumers }, (_, i) => newConsumer(i)),
    keySeq: {},
    sticky: { partition: 0, left: 0 },
    retries: [],
    ackAt: {},
    effects: [],
    lastSeq: {},
    orderBreaks: 0,
    keyBreaks: {},
    lostOnWrite: [],
    dedupedRetries: 0,
    aborted: 0,
    rebalances: 0,
    rebalancePending: false,
    pendingCrash: false,
    brokerDown: null,
    events: [],
  };
  assign(w);
  return w;
}

/* ---------- producer and brokers ---------- */

function stickyPartition(w: World): number {
  const P = w.partitions.length;
  if (w.sticky.left <= 0) {
    // A new batch: KIP-794 picks the next partition at random (weighted by broker load when
    // adaptive partitioning is on); here uniformly, and never the same one twice in a row.
    const shift = 1 + Math.floor(nextRandom(w) * (P - 1));
    w.sticky = { partition: w.produced === 0 ? Math.floor(nextRandom(w) * P) : (w.sticky.partition + shift) % P, left: STICKY_RECORDS };
  }
  w.sticky.left -= 1;
  return w.sticky.partition;
}

function append(w: World, id: number, key: string, seq: number, partition: number) {
  const p = w.partitions[partition];
  p.log.push({ id, key, seq, offset: p.log.length, replicatedAt: w.tick + REPLICATION_LAG });
  if (w.config.acks === "all") w.ackAt[id] = w.tick + REPLICATION_LAG + ACK_DELAY;
}

function produce(w: World) {
  for (let i = 0; i < PRODUCE_PER_TICK; i++) produceOne(w);
}

function produceOne(w: World) {
  let rec: { id: number; key: string; seq: number; partition: number } | null = null;
  const retryIdx = w.retries.findIndex((r) => w.partitions[r.partition].leader !== null);
  if (retryIdx >= 0) {
    const [r] = w.retries.splice(retryIdx, 1);
    if (r.alreadyWritten) {
      w.dedupedRetries += 1;
      log(w, `retry of ${recLabel(r)} to p${r.partition}: broker already has that producer id + sequence, so it is dropped`, "success");
      return;
    }
    append(w, r.id, r.key, r.seq, r.partition);
    log(w, `retry of ${recLabel(r)} written to p${r.partition}’s new leader`, "success");
    return;
  }
  if (w.produced >= TOTAL_RECORDS) return;
  const key = KEYS[Math.floor(nextRandom(w) * KEYS.length)];
  const seq = (w.keySeq[key] ?? 0) + 1;
  w.keySeq[key] = seq;
  const id = w.produced;
  const partition = w.config.keys === "keyed" ? partitionForKey(key, w.partitions.length) : stickyPartition(w);
  w.produced += 1;
  rec = { id, key, seq, partition };
  if (w.partitions[partition].leader === null) {
    if (w.config.acks === "0") {
      w.lostOnWrite.push(id);
      log(w, `${recLabel(rec)} sent to p${partition} while it has no leader: acks=0 never hears of the failure, lost`, "failure");
    } else {
      w.retries.push({ ...rec, alreadyWritten: false });
      log(w, `${recLabel(rec)}: p${partition} has no leader yet, the producer will retry`, "side");
    }
    return;
  }
  append(w, id, key, seq, partition);
}

function replicate(w: World) {
  for (const p of w.partitions) {
    if (p.electAt !== null && p.electAt <= w.tick) {
      const next = ((w.brokerDown ?? 0) + 1) % BROKERS;
      p.leader = next;
      p.electAt = null;
      log(w, `p${p.index}: broker B${next + 1}, an in-sync follower, is elected leader`, "primary");
    }
    if (p.leader === null) continue;
    let hw = p.hw;
    while (hw < p.log.length && p.log[hw].replicatedAt <= w.tick) hw += 1;
    p.hw = hw;
  }
}

/** Crashes the broker leading the partition with the newest unreplicated record (or p0's leader). */
export function crashBroker(world: World): World {
  if (world.brokerDown !== null) return world;
  const w = clone(world);
  let target = w.partitions[0].leader ?? 0;
  let newest = -1;
  for (const p of w.partitions) {
    for (const r of p.log.slice(p.hw)) {
      if (r.id > newest && p.leader !== null) {
        newest = r.id;
        target = p.leader;
      }
    }
  }
  w.brokerDown = target;
  log(w, `broker B${target + 1} crashes`, "failure");
  for (const p of w.partitions) {
    if (p.leader !== target) continue;
    const kept = p.log.slice(0, p.hw);
    const truncated = p.log.slice(p.hw);
    for (const r of truncated) {
      if (w.config.acks === "all") {
        w.retries.push({ id: r.id, key: r.key, seq: r.seq, partition: p.index, alreadyWritten: false });
        delete w.ackAt[r.id];
        log(w, `${recLabel(r)} on p${p.index} was not replicated and never acknowledged: the producer will retry`, "side");
      } else {
        w.lostOnWrite.push(r.id);
        log(w, `${recLabel(r)} on p${p.index} was ${w.config.acks === "1" ? "acknowledged by the leader" : "sent"} but never replicated: lost`, "failure");
      }
    }
    if (w.config.acks === "all") {
      for (const r of kept) {
        if ((w.ackAt[r.id] ?? -1) > w.tick) {
          // Replicated, but the acknowledgement died with the leader: the producer resends it.
          w.retries.push({ id: r.id, key: r.key, seq: r.seq, partition: p.index, alreadyWritten: true });
          delete w.ackAt[r.id];
        }
      }
    }
    p.log = kept;
    p.leader = null;
    p.electAt = w.tick + FAILOVER_TICKS;
  }
  return w;
}

/* ---------- consumer group ---------- */

function applyEffect(w: World, r: Rec) {
  w.effects[r.id] = (w.effects[r.id] ?? 0) + 1;
  const last = w.lastSeq[r.key];
  if (w.effects[r.id] > 1) {
    log(w, `${recLabel(r)} processed again: a duplicate`, "side");
  } else if (last !== undefined && r.seq < last) {
    w.orderBreaks += 1;
    w.keyBreaks[r.key] = (w.keyBreaks[r.key] ?? 0) + 1;
    log(w, `${recLabel(r)} applied after ${keyTag(r.key)}${last}: out of order for key “${r.key}”`, "failure");
  }
  w.lastSeq[r.key] = Math.max(last ?? 0, r.seq);
}

function groupStep(w: World) {
  w.consumers.forEach((c) => {
    if (c.status === "crashed" && c.member && c.detectAt !== null && c.detectAt <= w.tick) {
      c.member = false;
      c.detectAt = null;
      w.rebalancePending = true;
      log(w, `session timeout: the group drops ${c.name} and rebalances`, "side");
    }
    if (c.status === "crashed" && c.restartAt !== null && c.restartAt <= w.tick) {
      c.status = "active";
      c.member = true;
      c.restartAt = null;
      c.batch = null;
      w.rebalancePending = true;
      log(w, `${c.name} restarts and rejoins the group`, "primary");
    }
  });
  const busy = w.consumers.some((c) => c.status === "active" && c.member && c.batch);
  if (w.rebalancePending && !busy) {
    for (const c of w.consumers) {
      if (c.leaving) {
        c.status = "left";
        c.member = false;
        c.leaving = false;
      }
    }
    assign(w);
    w.rebalancePending = false;
    w.rebalances += 1;
    log(w, `rebalance #${w.rebalances}: new owners start from the committed offsets`, "primary");
  }
}

function finishBatch(w: World, c: Consumer) {
  const b = c.batch!;
  const p = w.partitions[b.partition];
  const end = b.offsets[b.offsets.length - 1] + 1;
  if (w.config.commit === "transactional") {
    for (const id of b.pending) {
      const r = p.log.find((x) => x.id === id);
      if (r) applyEffect(w, r);
    }
    p.committed = Math.max(p.committed, end);
  } else if (w.config.commit === "after") {
    p.committed = Math.max(p.committed, end);
  }
  c.batch = null;
}

function consumerStep(w: World) {
  w.consumers.forEach((c) => {
    if (c.status !== "active" || !c.member) return;
    if (!c.batch && !w.rebalancePending && c.partitions.length > 0) {
      for (let k = 0; k < c.partitions.length; k++) {
        const pi = c.partitions[(c.rr + k) % c.partitions.length];
        const p = w.partitions[pi];
        if (p.leader === null || p.position >= p.hw) continue;
        const end = Math.min(p.hw, p.position + BATCH_SIZE);
        const offsets = Array.from({ length: end - p.position }, (_, j) => p.position + j);
        c.batch = { partition: pi, offsets, done: 0, pending: [] };
        p.position = end;
        c.rr = (c.rr + k + 1) % c.partitions.length;
        if (w.config.commit === "before") p.committed = Math.max(p.committed, end);
        break;
      }
      // The poll (a fetch round trip) takes this tick; processing starts on the next.
      return;
    }
    const b = c.batch;
    if (!b) return;
    const p = w.partitions[b.partition];
    const r = p.log[b.offsets[b.done]];
    if (r) {
      if (w.config.commit === "transactional") b.pending.push(r.id);
      else applyEffect(w, r);
    }
    b.done += 1;
    if (b.done >= b.offsets.length) finishBatch(w, c);
  });
}

function crash(w: World, i: number) {
  const c = w.consumers[i];
  const b = c.batch!;
  const p = w.partitions[b.partition];
  const left = b.offsets.length - b.done;
  if (w.config.commit === "before") {
    log(w, `${c.name} crashes after ${b.done} of ${b.offsets.length} on p${b.partition}; offset ${p.committed} was committed at poll, so ${left} record${left === 1 ? " is" : "s are"} skipped`, "failure");
  } else if (w.config.commit === "after") {
    log(w, `${c.name} crashes after ${b.done} of ${b.offsets.length} on p${b.partition}; committed offset is still ${p.committed}, so ${b.done} will be redelivered`, "side");
  } else {
    w.aborted += b.pending.length;
    log(w, `${c.name} crashes after ${b.done} of ${b.offsets.length} on p${b.partition}; its transaction aborts: ${b.pending.length} output${b.pending.length === 1 ? "" : "s"} and the offset commit discarded`, "success");
  }
  c.status = "crashed";
  c.batch = null;
  c.detectAt = w.tick + DETECT_TICKS;
  c.restartAt = w.tick + RESTART_TICKS;
  w.pendingCrash = false;
}

function tryPendingCrash(w: World) {
  if (!w.pendingCrash) return;
  const i = w.consumers.findIndex((c) => c.status === "active" && c.member && c.batch && c.batch.done > 0 && c.batch.done < c.batch.offsets.length);
  if (i >= 0) crash(w, i);
}

/* ---------- actions ---------- */

/** Asks for a consumer to crash mid-batch: now if one is mid-batch, else at the first chance. */
export function crashConsumer(world: World): World {
  const w = clone(world);
  w.pendingCrash = true;
  tryPendingCrash(w);
  return w;
}

export const activeConsumers = (w: World) => w.consumers.filter((c) => c.status !== "left" && !c.leaving);

export function addConsumer(world: World): World {
  if (activeConsumers(world).length >= MAX_CONSUMERS) return world;
  const w = clone(world);
  const c = newConsumer(w.consumers.length);
  w.consumers.push(c);
  w.rebalancePending = true;
  log(w, `${c.name} joins the group`, "primary");
  return w;
}

/** The newest live consumer leaves gracefully: it finishes and commits its batch first. */
export function removeConsumer(world: World): World {
  const live = world.consumers.map((c, i) => ({ c, i })).filter(({ c }) => c.status === "active" && c.member && !c.leaving);
  if (live.length <= 1) return world;
  const w = clone(world);
  const { i } = live[live.length - 1];
  w.consumers[i].leaving = true;
  w.rebalancePending = true;
  log(w, `${w.consumers[i].name} leaves the group (after finishing its batch)`, "primary");
  return w;
}

/* ---------- stepping ---------- */

export function isDone(w: World): boolean {
  return (
    w.produced >= TOTAL_RECORDS &&
    w.retries.length === 0 &&
    !w.rebalancePending &&
    w.consumers.every((c) => c.status !== "crashed" && !c.batch) &&
    w.partitions.every((p) => p.leader !== null && p.hw === p.log.length && p.committed === p.log.length)
  );
}

export function step(world: World): World {
  if (isDone(world) || world.tick >= MAX_TICKS) return world;
  const w = clone(world);
  w.tick += 1;
  groupStep(w);
  produce(w);
  replicate(w);
  consumerStep(w);
  tryPendingCrash(w);
  if (w.pendingCrash && isDone(w)) {
    w.pendingCrash = false;
    log(w, "no consumer was left mid-batch to crash", "neutral");
  }
  return w;
}

export type ScriptAction = "crashConsumer" | "crashBroker" | "addConsumer" | "removeConsumer";
export type ScriptEvent = { at: number; action: ScriptAction };

export function applyAction(w: World, action: ScriptAction): World {
  switch (action) {
    case "crashConsumer":
      return crashConsumer(w);
    case "crashBroker":
      return crashBroker(w);
    case "addConsumer":
      return addConsumer(w);
    case "removeConsumer":
      return removeConsumer(w);
  }
}

/** Applies each scripted action when the clock reaches its tick, then steps. */
export function stepWithScript(w: World, script: readonly ScriptEvent[]): World {
  let next = w;
  for (const e of script) if (e.at === w.tick) next = applyAction(next, e.action);
  return step(next);
}

export function runScenario(config: KafkaConfig, script: readonly ScriptEvent[] = []): World {
  let w = createWorld(config);
  while (!isDone(w) && w.tick < MAX_TICKS) w = stepWithScript(w, script);
  return w;
}

/* ---------- reading the world ---------- */

/** Offsets of records a live consumer has polled but not finished. */
function inFlight(w: World): Set<string> {
  const s = new Set<string>();
  for (const c of w.consumers) {
    if (c.status === "active" && c.batch) for (const o of c.batch.offsets.slice(c.batch.done)) s.add(`${c.batch.partition}:${o}`);
  }
  return s;
}

/** True when this record sits below its partition's committed offset with no effect: skipped for good. */
export function isSkipped(w: World, p: Partition, r: Rec, flying = inFlight(w)): boolean {
  if (r.offset >= p.committed || (w.effects[r.id] ?? 0) > 0) return false;
  if (flying.has(`${p.index}:${r.offset}`)) return false;
  // Transactional: the batch commits its offsets only with its outputs, so nothing is skipped.
  return true;
}

export type Outcome = {
  done: boolean;
  tick: number;
  produced: number;
  /** Records whose effect is visible at least once. */
  processed: number;
  /** Lost on write (acks) plus skipped by a commit-before crash. */
  lost: number;
  lostOnWrite: number;
  skipped: number;
  /** Extra visible effects beyond the first. */
  duplicates: number;
  orderBreaks: number;
  lag: number;
  rebalances: number;
  aborted: number;
  dedupedRetries: number;
  idleConsumers: number;
};

/** Records the producer is still waiting to hear back about (acks=all only). */
export function awaitingAck(w: World): number {
  return Object.values(w.ackAt).filter((t) => t > w.tick).length;
}

export function lagOf(p: Partition): number {
  return p.log.length - p.committed;
}

export function outcome(w: World): Outcome {
  const flying = inFlight(w);
  let skipped = 0;
  for (const p of w.partitions) for (const r of p.log) if (isSkipped(w, p, r, flying)) skipped += 1;
  let processed = 0;
  let duplicates = 0;
  for (const n of w.effects) {
    if (!n) continue;
    processed += 1;
    duplicates += n - 1;
  }
  const idleConsumers = w.consumers.filter((c) => c.status === "active" && c.member && c.partitions.length === 0).length;
  return {
    done: isDone(w),
    tick: w.tick,
    produced: w.produced,
    processed,
    lost: w.lostOnWrite.length + skipped,
    lostOnWrite: w.lostOnWrite.length,
    skipped,
    duplicates,
    orderBreaks: w.orderBreaks,
    lag: w.partitions.reduce((s, p) => s + lagOf(p), 0),
    rebalances: w.rebalances,
    aborted: w.aborted,
    dedupedRetries: w.dedupedRetries,
    idleConsumers,
  };
}

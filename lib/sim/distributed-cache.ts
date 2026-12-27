/**
 * Distributed cache model: up to six cache nodes in front of a database, read through cache-aside.
 *
 * Real mechanisms:
 * - placement: `hash(key) mod N`, a consistent-hash ring with virtual nodes (the site's FNV-1a +
 *   fmix32 ring from `hash-ring.ts`), or Redis Cluster hash slots (`CRC16-XMODEM(key) mod 16384`,
 *   hash tags honoured) with an explicit slot → node table that is rebalanced on joins and deaths
 * - per-node LRU with a fixed capacity in keys (a JS Map in recency order)
 * - Zipf key popularity, sampled with a seeded PRNG, plus an optional viral "hot key"
 * - replication factor 2 as Redis Cluster does it: each primary has its own replica process holding
 *   a copy of its data (modelled as an exact mirror; real replication is asynchronous, so the last
 *   writes can be missing). While the dead primary is undetected, clients read the replica; after
 *   DETECT_S the replica is promoted in place, so no key changes owner. Without a replica the
 *   node's keys are lost and, once detected, it leaves the routing table and its keys remap
 * - failure detection after DETECT_S: until then requests to the dead node time out first
 *
 * Illustrative, not measured: the total QPS, the node QPS limit, the detection delay, the key
 * count and capacity, and the time axis (the sim replays a sample of the traffic, so recovery is
 * slowed down compared with a real cluster serving every request).
 */
import { createRing, hash, type HashRing } from "./hash-ring";

export const KEYS = 4000;
export const SLOTS = 16384;
export const NODE_IDS = ["n1", "n2", "n3", "n4", "n5", "n6"] as const;
export const MAX_NODES = NODE_IDS.length;
export const MIN_NODES = 2;
/** Simulated seconds per step. */
export const STEP_S = 0.1;
/** Sampled requests per step. */
export const REQ_PER_STEP = 50;
/** Illustrative total read rate the samples stand for. */
export const QPS = 100_000;
export const SCALE = QPS / (REQ_PER_STEP / STEP_S);
/** Illustrative per-node limit used to flag overload. */
export const NODE_QPS_LIMIT = 40_000;
/** Illustrative failure-detection delay (Redis Cluster's cluster-node-timeout defaults to 15 s). */
export const DETECT_S = 2;
/** One history point per bucket. */
export const BUCKET_STEPS = 5;
export const HISTORY = 40;
const WARM_S = 30;
export const MAX_SPLITS = 8;
export const HOT_KEY = 0;

export type Placement = "modulo" | "ring" | "slots";
export type HotFix = "none" | "near" | "split";

export type Config = {
  placement: Placement;
  vnodes: number;
  /** Zipf exponent. */
  skew: number;
  /** Keys each node can hold before LRU eviction. */
  capacity: number;
  replicas: 1 | 2;
  /** Extra share of all traffic aimed at key k0 (a viral key). */
  hotShare: number;
  hotFix: HotFix;
  splits: number;
};

export const DEFAULT_CONFIG: Config = {
  placement: "ring", vnodes: 100, skew: 0.9, capacity: 400, replicas: 1, hotShare: 0, hotFix: "none", splits: 4,
};

// ---------------------------------------------------------------- hashing

/** CRC16-XMODEM (poly 0x1021, init 0), the variant the Redis Cluster spec names. */
export function crc16(input: string): number {
  let crc = 0;
  for (const byte of new TextEncoder().encode(input)) {
    crc ^= byte << 8;
    for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc;
}

/** HASH_SLOT = CRC16(key) mod 16384, hashing only a non-empty {tag} when there is one. */
export function hashSlot(key: string): number {
  const open = key.indexOf("{");
  if (open !== -1) {
    const close = key.indexOf("}", open + 1);
    if (close > open + 1) return crc16(key.slice(open + 1, close)) % SLOTS;
  }
  return crc16(key) % SLOTS;
}

type KeyInfo = { name: string; h: number; slot: number };
const info = (name: string): KeyInfo => ({ name, h: hash(name), slot: hashSlot(name) });
const KEY_INFO: KeyInfo[] = Array.from({ length: KEYS }, (_, i) => info(`k${i}`));
/** Suffixed copies of the hot key. No hash tag, so each copy lands on its own slot. */
const COPY_INFO: KeyInfo[] = Array.from({ length: MAX_SPLITS }, (_, j) => info(`k${HOT_KEY}#${j}`));

// ---------------------------------------------------------------- LRU

/** A get: true on a hit, and the key becomes most recently used. */
export function lruGet(m: Map<string, true>, key: string): boolean {
  if (!m.has(key)) return false;
  m.delete(key);
  m.set(key, true);
  return true;
}

/** A set: inserts as most recent and returns the evicted least recent key, if any. */
export function lruSet(m: Map<string, true>, key: string, capacity: number): string | null {
  m.delete(key);
  m.set(key, true);
  if (m.size <= capacity) return null;
  const oldest = m.keys().next().value as string;
  m.delete(oldest);
  return oldest;
}

// ---------------------------------------------------------------- popularity

export function zipfWeights(n: number, s: number): number[] {
  const w = Array.from({ length: n }, (_, i) => 1 / (i + 1) ** s);
  const total = w.reduce((a, b) => a + b, 0);
  return w.map((x) => x / total);
}

const cdfCache = new Map<number, Float64Array>();
function zipfCdf(s: number): Float64Array {
  const hit = cdfCache.get(s);
  if (hit) return hit;
  const w = zipfWeights(KEYS, s);
  const cdf = new Float64Array(KEYS);
  let acc = 0;
  w.forEach((x, i) => { acc += x; cdf[i] = acc; });
  cdfCache.set(s, cdf);
  return cdf;
}

function sampleZipf(cdf: Float64Array, u: number): number {
  let lo = 0;
  let hi = cdf.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (cdf[mid] < u) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** mulberry32: returns the next value in [0, 1) and the new seed. */
function rand(seed: number): [number, number] {
  const next = (seed + 0x6d2b79f5) >>> 0;
  let t = next;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return [((t ^ (t >>> 14)) >>> 0) / 4294967296, next];
}

// ---------------------------------------------------------------- topology

export type Topology = { placement: Placement; members: string[]; ring: HashRing | null; slotOwner: string[] | null };

const ringCache = new Map<string, HashRing>();
function ringFor(members: string[], vnodes: number): HashRing {
  const k = `${members.join(",")}|${vnodes}`;
  let r = ringCache.get(k);
  if (!r) {
    r = createRing(members, vnodes);
    if (ringCache.size > 64) ringCache.clear();
    ringCache.set(k, r);
  }
  return r;
}

/** Contiguous, even slot ranges, as `redis-cli --cluster create` hands them out. */
export function assignSlots(members: string[]): string[] {
  return Array.from({ length: SLOTS }, (_, i) => members[Math.floor((i * members.length) / SLOTS)]);
}

/** A new node takes slots from every existing node until each holds floor(16384 / (N + 1)) at most. */
export function addSlotsNode(owner: string[], id: string): string[] {
  const members = [...new Set(owner)];
  const target = Math.floor(SLOTS / (members.length + 1));
  const next = [...owner];
  const counts = new Map(members.map((m) => [m, owner.filter((o) => o === m).length]));
  let given = 0;
  // take the highest-numbered slots of each node, round-robin, from the fullest node first
  for (let i = SLOTS - 1; i >= 0 && given < target; i--) {
    const from = next[i];
    const c = counts.get(from)!;
    if (c > target) {
      next[i] = id;
      counts.set(from, c - 1);
      given++;
    }
  }
  return next;
}

/** A removed node's slots go to the survivors, each slot to the one holding the fewest. */
export function removeSlotsNode(owner: string[], members: string[], dead: string): string[] {
  const survivors = members.filter((m) => m !== dead);
  if (survivors.length === 0) return owner;
  const counts = new Map(survivors.map((m) => [m, owner.filter((o) => o === m).length]));
  return owner.map((o) => {
    if (o !== dead) return o;
    let best = survivors[0];
    for (const m of survivors) if (counts.get(m)! < counts.get(best)!) best = m;
    counts.set(best, counts.get(best)! + 1);
    return best;
  });
}

export function makeTopology(placement: Placement, members: string[], vnodes: number, slotOwner?: string[]): Topology {
  return {
    placement,
    members: [...members],
    ring: placement === "ring" ? ringFor(members, vnodes) : null,
    slotOwner: placement === "slots" ? (slotOwner ?? assignSlots(members)) : null,
  };
}

function ringIndex(ring: HashRing, h: number): number {
  const { nodes } = ring;
  let lo = 0;
  let hi = nodes.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (nodes[mid].position < h) lo = mid + 1;
    else hi = mid;
  }
  return lo % nodes.length;
}

function primaryOfInfo(t: Topology, k: KeyInfo): string {
  if (t.placement === "ring" && t.ring) return t.ring.nodes[ringIndex(t.ring, k.h)].server;
  if (t.placement === "slots" && t.slotOwner) return t.slotOwner[k.slot];
  return t.members[k.h % t.members.length];
}

/** The node a key's reads and writes go to. */
export function primaryOf(t: Topology, key: number): string {
  return primaryOfInfo(t, KEY_INFO[key]);
}

/** Fraction of the keyspace whose primary differs between two topologies. */
export function remapFraction(before: Topology, after: Topology): number {
  let moved = 0;
  for (const k of KEY_INFO) if (primaryOfInfo(before, k) !== primaryOfInfo(after, k)) moved++;
  return moved / KEYS;
}

/** The textbook expectation: modulo moves N/(N+1) on add and (N−1)/N on removal; ring and slots 1/(N+1) and 1/N. */
export function expectedRemap(placement: Placement, kind: "add" | "remove", n: number): number {
  if (placement === "modulo") return kind === "add" ? n / (n + 1) : (n - 1) / n;
  return kind === "add" ? 1 / (n + 1) : 1 / n;
}

export function keyShares(t: Topology): Record<string, number> {
  const out: Record<string, number> = Object.fromEntries(t.members.map((m) => [m, 0]));
  for (const k of KEY_INFO) out[primaryOfInfo(t, k)] += 1 / KEYS;
  return out;
}

/** Request share per node (reads go to the primary), and the share a client near-cache absorbs. */
export function loadShares(t: Topology, c: Config): { perNode: Record<string, number>; absorbed: number } {
  const perNode: Record<string, number> = Object.fromEntries(t.members.map((m) => [m, 0]));
  const w = zipfWeights(KEYS, c.skew);
  let absorbed = 0;
  w.forEach((x, i) => {
    let weight = (1 - c.hotShare) * x;
    if (i === HOT_KEY) {
      weight += c.hotShare;
      if (c.hotFix === "near") { absorbed += weight; return; }
      if (c.hotFix === "split") {
        const n = clampSplits(c.splits);
        for (let j = 0; j < n; j++) perNode[primaryOfInfo(t, COPY_INFO[j])] += weight / n;
        return;
      }
    }
    perNode[primaryOfInfo(t, KEY_INFO[i])] += weight;
  });
  return { perNode, absorbed };
}

/** max / mean; 1 is perfectly even. */
export function imbalance(values: number[]): number {
  if (values.length === 0) return 1;
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  return mean === 0 ? 1 : Math.max(...values) / mean;
}

const clampSplits = (n: number) => Math.max(2, Math.min(MAX_SPLITS, Math.round(n)));

// ---------------------------------------------------------------- the running cluster

export type NodeState = {
  id: string;
  /** The primary process is up (or its replica has been promoted). */
  alive: boolean;
  downAt: number | null;
  /** Has a replica process standing by (replication factor 2). */
  hasReplica: boolean;
  /** Currently served by a promoted replica, which has no replica of its own yet. */
  promoted: boolean;
};
export type Point = { t: number; hitRatio: number; dbQps: number; timeouts: number; nearShare: number };
type Bucket = { req: number; hit: number; near: number; timeout: number; db: number; steps: number };
export type Change = { label: string; remapped: number; expected: number | null };

export type CacheState = {
  config: Config;
  nodes: NodeState[];
  /** Nodes the clients route to (a dead node stays until it is detected). */
  members: string[];
  slotOwner: string[];
  /** Each node's cache; for a dead node with a replica, the replica's copy. */
  caches: Record<string, Map<string, true>>;
  seed: number;
  now: number;
  carryMs: number;
  running: boolean;
  bucket: Bucket;
  history: Point[];
  last: Point | null;
  events: { t: number; label: string }[];
  change: Change | null;
};

export type PresetName =
  | "modKill" | "ringKill" | "slotsKill" | "replicaKill" | "modAdd" | "ringAdd" | "slotsAdd"
  | "vnodes1" | "vnodes100" | "hotKey" | "hotNear" | "hotSplit" | "steady";

export type CacheAction =
  | { type: "tick"; dtMs: number }
  | { type: "run"; on: boolean }
  | { type: "kill"; id: string }
  | { type: "revive"; id: string }
  | { type: "add" }
  | { type: "config"; patch: Partial<Config> }
  | { type: "reset" }
  | { type: "preset"; name: PresetName };

const EMPTY_BUCKET: Bucket = { req: 0, hit: 0, near: 0, timeout: 0, db: 0, steps: 0 };
const MAX_EVENTS = 6;

export function topologyOf(s: Pick<CacheState, "config" | "members" | "slotOwner">): Topology {
  return makeTopology(s.config.placement, s.members, s.config.vnodes, s.slotOwner);
}

function cloneCaches(c: CacheState["caches"]): CacheState["caches"] {
  return Object.fromEntries(Object.entries(c).map(([k, m]) => [k, new Map(m)]));
}

/** Runs `steps` steps on fresh copies of the caches; records history unless `quiet`. */
function advance(s: CacheState, steps: number, quiet: boolean): CacheState {
  if (steps <= 0) return s;
  const caches = cloneCaches(s.caches);
  const cdf = zipfCdf(s.config.skew);
  const c = s.config;
  let { seed, now, nodes, members, slotOwner, bucket, history, last, change, events } = s;
  let topo = makeTopology(c.placement, members, c.vnodes, slotOwner);
  let alive = new Map(nodes.map((n) => [n.id, n.alive]));
  const splits = clampSplits(c.splits);

  for (let step = 0; step < steps; step++) {
    // failure detection: promote the replica in place, or drop the node from the routing table
    for (const n of nodes) {
      if (n.alive || n.downAt === null || now + 1e-9 < n.downAt + DETECT_S) continue;
      if (n.hasReplica) {
        nodes = nodes.map((x) => (x.id === n.id ? { ...x, alive: true, downAt: null, hasReplica: false, promoted: true } : x));
        change = { label: `replica of ${n.id} promoted`, remapped: 0, expected: null };
        if (!quiet) events = [...events, { t: now, label: "promoted" }].slice(-MAX_EVENTS);
      } else if (members.includes(n.id) && members.length > 1) {
        const before = topo;
        const nBefore = members.length;
        if (c.placement === "slots") slotOwner = removeSlotsNode(slotOwner, members, n.id);
        members = members.filter((m) => m !== n.id);
        topo = makeTopology(c.placement, members, c.vnodes, slotOwner);
        change = { label: `${n.id} removed`, remapped: remapFraction(before, topo), expected: expectedRemap(c.placement, "remove", nBefore) };
        if (!quiet) events = [...events, { t: now, label: "detected" }].slice(-MAX_EVENTS);
      }
      alive = new Map(nodes.map((x) => [x.id, x.alive]));
    }

    const b = { ...bucket };
    for (let r = 0; r < REQ_PER_STEP; r++) {
      let u: number;
      [u, seed] = rand(seed);
      let key: KeyInfo;
      let isHot: boolean;
      if (u < c.hotShare) {
        isHot = true;
        key = KEY_INFO[HOT_KEY];
      } else {
        let v: number;
        [v, seed] = rand(seed);
        const i = sampleZipf(cdf, v);
        isHot = i === HOT_KEY;
        key = KEY_INFO[i];
      }
      b.req++;
      if (isHot && c.hotFix === "near") { b.near++; continue; }
      if (isHot && c.hotFix === "split") {
        let v: number;
        [v, seed] = rand(seed);
        key = COPY_INFO[Math.floor(v * splits)];
      }
      const primary = primaryOfInfo(topo, key);
      if (alive.get(primary)) {
        if (lruGet(caches[primary], key.name)) { b.hit++; continue; }
        b.db++; // cache-aside: read the database, then fill the cache
        lruSet(caches[primary], key.name, c.capacity);
        continue;
      }
      // primary down but not yet detected: the request times out first
      b.timeout++;
      const node = nodes.find((n) => n.id === primary);
      if (node?.hasReplica && lruGet(caches[primary], key.name)) { b.hit++; continue; } // read from its replica
      b.db++;
    }
    b.steps++;
    now = Math.round((now + STEP_S) * 1000) / 1000;
    if (b.steps >= BUCKET_STEPS) {
      const point: Point = {
        t: now,
        hitRatio: b.req ? (b.hit + b.near) / b.req : 0,
        dbQps: (b.db / b.req) * QPS,
        timeouts: (b.timeout / b.req) * QPS,
        nearShare: b.req ? b.near / b.req : 0,
      };
      last = point;
      if (!quiet) history = [...history, point].slice(-HISTORY);
      bucket = EMPTY_BUCKET;
    } else {
      bucket = b;
    }
  }
  return { ...s, caches, seed, now, nodes, members, slotOwner, bucket, history, last, change, events };
}

function build(config: Config, count = 4): CacheState {
  const ids: string[] = NODE_IDS.slice(0, count);
  const s: CacheState = {
    config,
    nodes: ids.map((id) => ({ id, alive: true, downAt: null, hasReplica: config.replicas === 2, promoted: false })),
    members: [...ids],
    slotOwner: assignSlots(ids),
    caches: Object.fromEntries(ids.map((id) => [id, new Map<string, true>()])),
    seed: 42,
    now: 0,
    carryMs: 0,
    running: false,
    bucket: EMPTY_BUCKET,
    history: [],
    last: null,
    events: [],
    change: null,
  };
  // warm the caches so experiments start from a steady state, then start the clock at zero
  const warm = advance(s, Math.round(WARM_S / STEP_S), true);
  return { ...warm, now: 0, bucket: EMPTY_BUCKET, history: [], events: [] };
}

export const initialCache = (): CacheState => build(DEFAULT_CONFIG);

function kill(s: CacheState, id: string): CacheState {
  const node = s.nodes.find((n) => n.id === id);
  if (!node || !node.alive || s.nodes.filter((n) => n.alive).length <= 1) return s;
  return {
    ...s,
    nodes: s.nodes.map((n) => (n.id === id ? { ...n, alive: false, downAt: s.now } : n)),
    // without a replica the memory is gone with the process; with one, the replica keeps a copy
    caches: node.hasReplica ? s.caches : { ...s.caches, [id]: new Map() },
    events: [...s.events, { t: s.now, label: `${id} down` }].slice(-MAX_EVENTS),
    change: null,
    running: true,
  };
}

function join(s: CacheState, id: string, label: string): CacheState {
  const before = topologyOf(s);
  const nBefore = s.members.length;
  const wasMember = s.members.includes(id);
  // a node that comes back before it was detected rejoins in place, still empty
  const members = wasMember ? s.members : [...s.members, id];
  const slotOwner = s.config.placement === "slots" && !wasMember ? addSlotsNode(s.slotOwner, id) : s.slotOwner;
  const fresh: NodeState = { id, alive: true, downAt: null, hasReplica: s.config.replicas === 2, promoted: false };
  const exists = s.nodes.some((n) => n.id === id);
  const next: CacheState = {
    ...s,
    nodes: exists ? s.nodes.map((n) => (n.id === id ? fresh : n)) : [...s.nodes, fresh],
    members,
    slotOwner,
    caches: { ...s.caches, [id]: new Map() },
    events: [...s.events, { t: s.now, label }].slice(-MAX_EVENTS),
    running: true,
  };
  const remapped = remapFraction(before, topologyOf(next));
  return { ...next, change: { label, remapped, expected: wasMember ? null : expectedRemap(s.config.placement, "add", nBefore) } };
}

function preset(name: PresetName): CacheState {
  const p = (patch: Partial<Config>) => build({ ...DEFAULT_CONFIG, ...patch });
  const go = (s: CacheState) => advance(s, 2 * BUCKET_STEPS, false);
  switch (name) {
    case "modKill": return kill(go(p({ placement: "modulo" })), "n2");
    case "ringKill": return kill(go(p({ placement: "ring" })), "n2");
    case "slotsKill": return kill(go(p({ placement: "slots" })), "n2");
    case "replicaKill": return kill(go(p({ placement: "ring", replicas: 2 })), "n2");
    case "modAdd": return join(go(p({ placement: "modulo" })), "n5", "n5 added");
    case "ringAdd": return join(go(p({ placement: "ring" })), "n5", "n5 added");
    case "slotsAdd": return join(go(p({ placement: "slots" })), "n5", "n5 added");
    case "vnodes1": return p({ placement: "ring", vnodes: 1 });
    case "vnodes100": return p({ placement: "ring", vnodes: 100 });
    case "hotKey": return p({ hotShare: 0.4, hotFix: "none" });
    case "hotNear": return p({ hotShare: 0.4, hotFix: "near" });
    case "hotSplit": return p({ hotShare: 0.4, hotFix: "split", splits: 8 });
    case "steady": return p({});
  }
}

export function cacheReducer(s: CacheState, a: CacheAction): CacheState {
  switch (a.type) {
    case "tick": {
      const total = s.carryMs + Math.max(0, Math.min(a.dtMs, 60_000));
      const steps = Math.floor(total / (STEP_S * 1000));
      const next = advance(s, steps, false);
      return { ...next, carryMs: total - steps * STEP_S * 1000 };
    }
    case "run": return { ...s, running: a.on };
    case "kill": return kill(s, a.id);
    case "revive": return join(s, a.id, `${a.id} back, empty`);
    case "add": {
      const id = NODE_IDS.find((n) => !s.nodes.some((x) => x.id === n));
      return id ? join(s, id, `${id} added`) : s;
    }
    case "config": return build({ ...s.config, ...a.patch }, Math.max(MIN_NODES, s.nodes.length));
    case "reset": return build(s.config);
    case "preset": return preset(a.name);
  }
}

// ---------------------------------------------------------------- estimate

export type EstimateInput = {
  keys: number;
  keyBytes: number;
  valueBytes: number;
  /** Per-entry bookkeeping (hash table entry, object header, LRU / TTL fields): illustrative. */
  overheadBytes: number;
  nodeRamGB: number;
  /** Share of RAM given to data (headroom for fragmentation, replication buffers, forks). */
  usableShare: number;
  replicas: number;
  peakReadQps: number;
  peakWriteQps: number;
};

export function estimate(i: EstimateInput) {
  const bytesPerKey = i.keyBytes + i.valueBytes + i.overheadBytes;
  const datasetGB = (i.keys * bytesPerKey) / 1e9;
  const usableGB = i.nodeRamGB * i.usableShare;
  const shards = Math.ceil(datasetGB / usableGB);
  const totalNodes = shards * i.replicas;
  const totalQps = i.peakReadQps + i.peakWriteQps;
  const qpsPerShard = totalQps / shards;
  const networkGbps = (totalQps * (i.keyBytes + i.valueBytes) * 8) / 1e9;
  return { bytesPerKey, datasetGB, usableGB, shards, totalNodes, totalQps, qpsPerShard, networkGbps, networkPerShardGbps: networkGbps / shards };
}

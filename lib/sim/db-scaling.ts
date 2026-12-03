/**
 * Database scaling: replication (a leader and two followers under sync, semi-sync or async
 * replication, as short scripted runs), leaderless quorums, and sharding (choosing a shard key for
 * an order service, rebalancing from 4 to 5 nodes, and salting a hot key).
 * Pure: the page renders what these functions return.
 */
import { assignKeys, createRing, addServer, hash, modNOwner, movedKeys } from "./hash-ring";

// ——— Replication ———

export const REPLICATION_MODES = ["sync", "semi-sync", "async"] as const;
export type ReplicationMode = (typeof REPLICATION_MODES)[number];

export const REPLICATION_SCENARIOS = [
  "read-your-writes",
  "read-your-writes-fixed",
  "monotonic",
  "monotonic-fixed",
  "leader-crash",
  "follower-down",
] as const;
export type ReplicationScenario = (typeof REPLICATION_SCENARIOS)[number];

export type NodeName = "leader" | "f1" | "f2";
export type NodeView = {
  name: NodeName;
  role: "leader" | "follower";
  /** The writes this node has applied, oldest first. */
  log: string[];
  down?: boolean;
};
export type ReadView = { from: NodeName; saw: string; tone: "fresh" | "stale" | "backwards" };
export type Tone = "success" | "failure" | "side";

export type ReplicationFrame = {
  caption: string;
  nodes: NodeView[];
  /** The client's latest operation, as one line. */
  client: string | null;
  read: ReadView | null;
  outcome: { tone: Tone; text: string } | null;
};

/** Which followers the leader waits for before acknowledging a write. */
export function waitsFor(mode: ReplicationMode, up: NodeName[]): NodeName[] {
  const followers = up.filter((n) => n !== "leader");
  if (mode === "sync") return ["f1", "f2"];
  if (mode === "semi-sync") return followers.slice(0, 1);
  return [];
}

class ReplicaSet {
  logs: Record<NodeName, string[]> = { leader: [], f1: [], f2: [] };
  roles: Record<NodeName, "leader" | "follower"> = { leader: "leader", f1: "follower", f2: "follower" };
  down = new Set<NodeName>();
  readonly frames: ReplicationFrame[] = [];

  constructor(readonly mode: ReplicationMode) {}

  seed(writes: string[]) {
    for (const n of ["leader", "f1", "f2"] as const) this.logs[n] = [...writes];
  }

  /** The leader takes a write; the followers it waits for apply it before the ack, the others lag. */
  write(value: string): { acked: boolean; waitedFor: NodeName[] } {
    const up = (["leader", "f1", "f2"] as const).filter((n) => !this.down.has(n));
    const wait = waitsFor(this.mode, up);
    if (wait.some((n) => this.down.has(n))) return { acked: false, waitedFor: wait };
    this.logs.leader.push(value);
    for (const n of wait) this.logs[n].push(value);
    return { acked: true, waitedFor: wait };
  }

  /** Followers catch up on everything the leader has. */
  catchUp(node: NodeName) {
    this.logs[node] = [...this.logs.leader];
  }

  last(node: NodeName) {
    return this.logs[node].at(-1) ?? "—";
  }

  record(caption: string, extra: Partial<Pick<ReplicationFrame, "client" | "read" | "outcome">> = {}) {
    this.frames.push({
      caption,
      nodes: (["leader", "f1", "f2"] as const).map((name) => ({
        name,
        role: this.roles[name],
        log: [...this.logs[name]],
        down: this.down.has(name) || undefined,
      })),
      client: extra.client ?? null,
      read: extra.read ?? null,
      outcome: extra.outcome ?? null,
    });
  }
}

const ACK: Record<ReplicationMode, string> = {
  sync: "The leader waits for both followers before acknowledging.",
  "semi-sync": "The leader waits for one follower (f1) before acknowledging; f2 catches up later.",
  async: "The leader acknowledges at once; both followers catch up later.",
};

function readYourWrites(mode: ReplicationMode, fixed: boolean): ReplicationFrame[] {
  const rs = new ReplicaSet(mode);
  rs.seed(["bio v1"]);
  rs.record("A user’s bio is v1 on every node. Reads are spread over the followers.");
  rs.write("bio v2");
  rs.record(`The user saves bio v2. ${ACK[mode]}`, { client: "UPDATE profile SET bio = v2 → OK" });
  const from: NodeName = fixed ? "leader" : "f2";
  const saw = rs.last(from);
  const fresh = saw === "bio v2";
  rs.record(
    fixed
      ? "They reload at once. They wrote within the last 5 s, so their read goes to the leader."
      : "They reload at once, and the read lands on f2.",
    {
      client: `SELECT bio → ${saw}`,
      read: { from, saw, tone: fresh ? "fresh" : "stale" },
      outcome: fresh
        ? { tone: "success", text: fixed ? "They see their own write. Routing their reads to the leader briefly is the simplest fix." : "Fresh: with synchronous replication every follower already has it." }
        : { tone: "failure", text: "They see the old bio, assume the save failed, and do it again: a read-your-writes violation." },
    },
  );
  return rs.frames;
}

function monotonic(mode: ReplicationMode, fixed: boolean): ReplicationFrame[] {
  const rs = new ReplicaSet(mode);
  rs.seed(["comment 1", "comment 2"]);
  rs.write("comment 3");
  rs.catchUp("f1"); // f1 is the quick follower; f2 is the lagging one
  rs.record(
    mode === "sync"
      ? `Someone posts comment 3. ${ACK[mode]}`
      : `Someone posts comment 3. ${ACK[mode]} A moment later f1 has it; f2 is still behind.`,
  );
  const first: NodeName = fixed ? "f2" : "f1";
  const second: NodeName = "f2";
  const a = rs.logs[first].length;
  rs.record(fixed ? "A reader is pinned to f2 (their user ID hashes to it) and loads the thread." : "A reader loads the thread; the read goes to f1.", {
    client: `${a} comments`,
    read: { from: first, saw: `${a} comments`, tone: a === 3 ? "fresh" : "stale" },
  });
  const b = rs.logs[second].length;
  const backwards = b < a;
  rs.record(fixed ? "They refresh; sticky routing sends them to f2 again." : "They refresh, and this read goes to f2.", {
    client: `${b} comments`,
    read: { from: second, saw: `${b} comments`, tone: backwards ? "backwards" : b === 3 ? "fresh" : "stale" },
    outcome: backwards
      ? { tone: "failure", text: "Comment 3 vanished: time went backwards. That’s a monotonic-reads violation." }
      : fixed && b < 3
        ? { tone: "side", text: "Still behind, but never backwards: sticky routing gives monotonic reads, not fresh ones." }
        : { tone: "success", text: "Every read saw all three comments." },
  });
  return rs.frames;
}

function leaderCrash(mode: ReplicationMode): ReplicationFrame[] {
  const rs = new ReplicaSet(mode);
  rs.seed(["w1"]);
  rs.record("The leader and both followers have w1.");
  rs.write("w2");
  if (mode === "async") rs.catchUp("f1");
  rs.write("w3");
  rs.record(`w2 and w3 are written and acknowledged to the client. ${ACK[mode]}`, { client: "w2 OK, w3 OK" });
  rs.down.add("leader");
  rs.record("The leader crashes.");
  // Promote the follower with the most writes.
  const promoted: NodeName = rs.logs.f1.length >= rs.logs.f2.length ? "f1" : "f2";
  rs.roles[promoted] = "leader";
  rs.roles.leader = "follower";
  const lost = rs.logs.leader.filter((w) => !rs.logs[promoted].includes(w));
  rs.record(`Failover promotes ${promoted}, the most up-to-date follower.`, {
    outcome: lost.length
      ? { tone: "failure", text: `${lost.join(", ")} was acknowledged but never reached ${promoted}: it’s gone. And if the old leader returns, its extra write must be discarded.` }
      : { tone: "success", text: `${promoted} has every acknowledged write. Nothing is lost.` },
  });
  return rs.frames;
}

function followerDown(mode: ReplicationMode): ReplicationFrame[] {
  const rs = new ReplicaSet(mode);
  rs.seed(["w1"]);
  rs.down.add("f1");
  rs.record("Follower f1 goes down.");
  const { acked, waitedFor } = rs.write("w2");
  const ack =
    mode === "semi-sync"
      ? `Semi-sync waits for one live follower: f1 is down, so the leader waits for ${waitedFor[0]}.`
      : ACK[mode];
  rs.record(`A client writes w2. ${ack}`, {
    client: acked ? "w2 OK" : "w2 … waiting",
    outcome: acked
      ? { tone: "success", text: mode === "semi-sync" ? "Semi-sync waits for any one follower, so f2 acknowledges and writes carry on." : "The leader doesn’t wait, so writes carry on." }
      : { tone: "failure", text: "The leader waits for f1, which is down, so every write blocks. One dead follower stops the database." },
  });
  return rs.frames;
}

/** Every frame of one replication scenario under one mode; frame 0 is the setup. */
export function replicationFrames(mode: ReplicationMode, scenario: ReplicationScenario): ReplicationFrame[] {
  switch (scenario) {
    case "read-your-writes":
      return readYourWrites(mode, false);
    case "read-your-writes-fixed":
      return readYourWrites(mode, true);
    case "monotonic":
      return monotonic(mode, false);
    case "monotonic-fixed":
      return monotonic(mode, true);
    case "leader-crash":
      return leaderCrash(mode);
    case "follower-down":
      return followerDown(mode);
  }
}

// ——— Leaderless quorums ———

export type Quorum = {
  n: number;
  w: number;
  r: number;
  /** The nodes a write reached and a read asked, as indexes. */
  written: number[];
  read: number[];
  overlap: number[];
  /** W + R > N: every read overlaps the latest acknowledged write. */
  guaranteed: boolean;
  writesSurvive: number;
  readsSurvive: number;
};

/** A write to the first W nodes and a read from the last R: the worst case for overlap. */
export function quorum(n: number, w: number, r: number): Quorum {
  const written = Array.from({ length: w }, (_, i) => i);
  const read = Array.from({ length: r }, (_, i) => n - 1 - i).reverse();
  return {
    n,
    w,
    r,
    written,
    read,
    overlap: written.filter((i) => read.includes(i)),
    guaranteed: w + r > n,
    writesSurvive: n - w,
    readsSurvive: n - r,
  };
}

// ——— Choosing a shard key (the worked example) ———

export const SHARD_KEYS = ["customer-id", "order-id", "created-at", "region"] as const;
export type ShardKey = (typeof SHARD_KEYS)[number];

export const NODES = 8;
export const LOGICAL_PARTITIONS = 1024;

export type QueryShape = { id: string; label: string; share: number };

export const QUERY_MIX: QueryShape[] = [
  { id: "customer", label: "This customer’s orders, newest first", share: 71 },
  { id: "order", label: "This one order by ID", share: 22 },
  { id: "status", label: "All orders in status PROCESSING", share: 5 },
  { id: "revenue", label: "Revenue by day", share: 2 },
];

/** Six regions with the skew the note describes: one region is 60% of traffic. */
const REGION_SHARES = [60, 12, 10, 8, 6, 4];

export type ShardKeyReport = {
  /** Share of new writes landing on each node, 0..1. */
  writeShares: number[];
  /** Shards each query shape touches: 1, or all of them. */
  touches: Record<string, number>;
  /** Share of traffic that is single-shard, 0..100. */
  singleShard: number;
};

const partitionNode = (p: number) => Math.floor((p * NODES) / LOGICAL_PARTITIONS);

/** Where an hour of new orders lands, and which queries stay on one shard, for one shard key. */
export function shardKeyReport(key: ShardKey, partitionInOrderId: boolean): ShardKeyReport {
  const counts = Array<number>(NODES).fill(0);
  const ORDERS = 4000;
  for (let i = 0; i < ORDERS; i++) {
    const customer = `c${hash(`customer-${i}`) % 20000}`;
    let node: number;
    if (key === "customer-id") node = partitionNode(hash(customer) % LOGICAL_PARTITIONS);
    else if (key === "order-id") node = partitionNode(hash(`order-${100000 + i}`) % LOGICAL_PARTITIONS);
    else if (key === "created-at") node = NODES - 1; // range-sharded on time: every new order is in the newest range
    else {
      // The customer's region, one region per node; two nodes have no region at all.
      const pick = hash(customer) % 100;
      let acc = 0;
      node = REGION_SHARES.findIndex((s) => (acc += s) > pick);
    }
    counts[node]++;
  }
  const writeShares = counts.map((c) => c / ORDERS);

  const touches: Record<string, number> = {
    customer: key === "customer-id" || key === "region" ? 1 : NODES,
    order: key === "order-id" || (key === "customer-id" && partitionInOrderId) ? 1 : NODES,
    status: NODES,
    revenue: key === "created-at" ? 1 : NODES,
  };
  const singleShard = QUERY_MIX.filter((q) => touches[q.id] === 1).reduce((n, q) => n + q.share, 0);
  return { writeShares, touches, singleShard };
}

// ——— Rebalancing from 4 nodes to 5 ———

export const REBALANCE_KEYS = 6000;

export type RebalanceResult = { method: "mod-n" | "fixed-partitions" | "consistent-hashing"; moved: number };

/** Share of keys whose node changes when a fifth node joins four, under each routing method. */
export function rebalance(): RebalanceResult[] {
  const keys = Array.from({ length: REBALANCE_KEYS }, (_, i) => `key-${i}`);

  const modN = keys.filter((k) => modNOwner(k, 4) !== modNOwner(k, 5)).length;

  // Fixed partitions: the key → partition map never changes; the new node takes whole partitions
  // from the others until each holds about a fifth of them.
  const before = Array.from({ length: LOGICAL_PARTITIONS }, (_, p) => p % 4);
  const after = [...before];
  const quota = Math.floor(LOGICAL_PARTITIONS / 5);
  for (let p = 0, taken = 0; p < LOGICAL_PARTITIONS && taken < quota; p += 5, taken++) after[p] = 4;
  const fixed = keys.filter((k) => {
    const p = hash(k) % LOGICAL_PARTITIONS;
    return before[p] !== after[p];
  }).length;

  const ring4 = createRing(["n1", "n2", "n3", "n4"], 128);
  const ring5 = addServer(ring4, "n5");
  const ring = movedKeys(assignKeys(ring4, keys), assignKeys(ring5, keys)).length;

  return [
    { method: "mod-n", moved: modN / keys.length },
    { method: "fixed-partitions", moved: fixed / keys.length },
    { method: "consistent-hashing", moved: ring / keys.length },
  ];
}

// ——— Key salting ———

export const SALT_NODES = 8;

/** Each node's share of writes to one hot key salted into `buckets` keys, and how many nodes it reaches. */
export function saltedLoad(buckets: number): { shares: number[]; nodesUsed: number } {
  const counts = Array<number>(SALT_NODES).fill(0);
  for (let b = 0; b < buckets; b++) {
    const key = buckets === 1 ? "likes:post123" : `likes:post123:${String(b).padStart(2, "0")}`;
    counts[hash(key) % SALT_NODES]++;
  }
  return { shares: counts.map((c) => c / buckets), nodesUsed: counts.filter((c) => c > 0).length };
}

/**
 * A small HDFS-style cluster: 3 racks × 4 DataNodes and a NameNode. A file is split into blocks and
 * each block is either replicated 3× with the default rack-aware policy (Hadoop
 * BlockPlacementPolicyDefault) or striped with the RS-6-3-1024k erasure-coding policy (Hadoop 3.0+).
 * `run` replays failures second by second: a killed node goes silent, turns stale after 30 s, is
 * declared dead after 630 s, and only then does the NameNode schedule repairs.
 */

export const RACKS = 3;
export const NODES_PER_RACK = 4;
export const NODES: readonly string[] = Array.from({ length: RACKS * NODES_PER_RACK }, (_, i) => `r${Math.floor(i / NODES_PER_RACK) + 1}n${(i % NODES_PER_RACK) + 1}`);
export const WRITER_NODE = "r1n1";

/** hdfs-default.xml: dfs.heartbeat.interval = 3 s. */
export const HEARTBEAT_S = 3;
/** hdfs-default.xml: dfs.namenode.heartbeat.recheck-interval = 300000 ms. */
export const RECHECK_S = 5 * 60;
/** hdfs-default.xml: dfs.namenode.stale.datanode.interval = 30000 ms. */
export const STALE_AFTER_S = 30;
/** DatanodeManager: heartbeatExpireInterval = 2 × recheck + 10 × heartbeat (10.5 min with defaults). */
export const DEAD_AFTER_S = 2 * RECHECK_S + 10 * HEARTBEAT_S;
/** hdfs-default.xml: dfs.namenode.redundancy.interval.seconds = 3 s (how often repair work is computed). */
export const REDUNDANCY_INTERVAL_S = 3;
/** Illustrative transfer speed for one repair copy. */
export const COPY_MB_PER_S = 100;
export const REPLICATION = 3;
export const EC_POLICY = { name: "RS-6-3-1024k", data: 6, parity: 3, cellMB: 1 } as const;

export type Mode = "replication" | "ec";
export type Writer = "datanode" | "outside";
export type Config = { mode: Mode; fileMB: number; blockMB: number; writer: Writer };
export const initialConfig: Config = { mode: "replication", fileMB: 1024, blockMB: 128, writer: "datanode" };

export type Role = "replica" | "data" | "parity";
export type Unit = { node: string; role: Role; /** Position in the pipeline (replicas) or in the stripe (EC). */ index: number; sizeMB: number };
/** A replicated block, or an erasure-coded block group with its 9 internal blocks. */
export type Block = {
  id: number;
  sizeMB: number;
  units: Unit[];
  /** Readable units needed to serve the data: 1 replica, or one per non-empty data cell block. */
  need: number;
};

export const rackOf = (node: string) => Number(node.slice(1, node.indexOf("n"))) - 1;
const nodesOnRack = (rack: number) => NODES.filter((n) => rackOf(n) === rack);

/** Deterministic pseudo-random numbers, so a layout is the same on every render and in tests. */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const pick = <T,>(items: readonly T[], r: () => number): T | undefined => items[Math.floor(r() * items.length)];
function shuffle<T>(items: readonly T[], r: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * The default policy's next target given the replicas already chosen: none yet → the writer's node
 * (or a random node); one → a node on a different rack; two on one rack → a different rack; two on
 * different racks → the second one's rack (a different node there).
 */
function nextTarget(chosen: string[], candidates: readonly string[], r: () => number, writer: string | null): string | undefined {
  const free = candidates.filter((n) => !chosen.includes(n));
  let pool: string[];
  if (chosen.length === 0) pool = writer && free.includes(writer) ? [writer] : free;
  else if (chosen.length === 1 || rackOf(chosen[0]) === rackOf(chosen[1])) pool = free.filter((n) => rackOf(n) !== rackOf(chosen[0]));
  else pool = free.filter((n) => rackOf(n) === rackOf(chosen[1]));
  return pick(pool.length ? pool : free, r);
}

/** Splits `D` MB of a block group into 1 MB cells dealt round-robin over the 6 data blocks. */
function stripedSizes(groupMB: number): number[] {
  const { data, parity, cellMB } = EC_POLICY;
  const full = Math.floor(groupMB / cellMB);
  const rest = groupMB - full * cellMB;
  const sizes = Array.from({ length: data }, (_, i) => (Math.floor(full / data) + (i < full % data ? 1 : 0)) * cellMB);
  if (rest > 0) sizes[full % data] += rest;
  return [...sizes, ...Array(parity).fill(sizes[0])];
}

export function layout(config: Config): Block[] {
  const { fileMB, blockMB, mode } = config;
  const writer = config.writer === "datanode" ? WRITER_NODE : null;
  if (mode === "replication") {
    const count = Math.ceil(fileMB / blockMB);
    return Array.from({ length: count }, (_, id) => {
      const sizeMB = Math.min(blockMB, fileMB - id * blockMB);
      const r = rng(1000 + id);
      const chosen: string[] = [];
      for (let i = 0; i < REPLICATION; i++) chosen.push(nextTarget(chosen, NODES, r, writer)!);
      return { id, sizeMB, need: 1, units: chosen.map((node, index) => ({ node, role: "replica" as const, index, sizeMB })) };
    });
  }
  const groupCapacity = EC_POLICY.data * blockMB;
  const count = Math.ceil(fileMB / groupCapacity);
  return Array.from({ length: count }, (_, id) => {
    const sizeMB = Math.min(groupCapacity, fileMB - id * groupCapacity);
    const r = rng(2000 + id);
    // Rack fault tolerant: 3 nodes on each of the 3 racks, interleaved so every rack holds a mix.
    const perRack = Array.from({ length: RACKS }, (_, rack) => shuffle(nodesOnRack(rack), r).slice(0, 3));
    const nodes = Array.from({ length: 9 }, (_, i) => perRack[i % RACKS][Math.floor(i / RACKS)]);
    const sizes = stripedSizes(sizeMB);
    // A data block with no cells in it (a tiny file) is never created; parity always is.
    const units = nodes
      .map((node, index) => ({ node, role: index < EC_POLICY.data ? ("data" as const) : ("parity" as const), index, sizeMB: sizes[index] }))
      .filter((u) => u.sizeMB > 0);
    return { id, sizeMB, units, need: units.filter((u) => u.role === "data").length };
  });
}

export function storage(config: Config) {
  const blocks = layout(config);
  const rawMB = blocks.reduce((sum, b) => sum + b.units.reduce((s, u) => s + u.sizeMB, 0), 0);
  const ec = config.mode === "ec";
  return {
    rawMB,
    overhead: rawMB / config.fileMB,
    /** Any this many nodes can fail without losing data. */
    nodeFailures: ec ? EC_POLICY.parity : REPLICATION - 1,
    rackFailures: 1,
    /** One inode plus one object per block (or block group) in NameNode memory. */
    namespaceObjects: 1 + blocks.length,
  };
}

/** How the NameNode sees a node: live, silent (missed heartbeats), stale (30 s), dead (630 s). */
export type NodeView = "live" | "silent" | "stale" | "dead";
/**
 * ok: readable. failed: on a crashed node the NameNode still counts. missing: on a node declared
 * dead. copying: a repair in flight.
 */
export type UnitStatus = "ok" | "failed" | "missing" | "copying";
export type UnitState = Unit & { status: UnitStatus; doneAt?: number; repaired?: boolean; superseded?: boolean };
export type BlockState = { id: number; sizeMB: number; units: UnitState[]; need: number; target: number; lost: boolean };
export type DfsEvent = { t: number; text: string };
export type Snapshot = {
  now: number;
  nodes: Record<string, NodeView>;
  blocks: BlockState[];
  /** Blocks the NameNode knows are short of copies. */
  underReplicated: number;
  /** Blocks actually short of readable copies, whether the NameNode knows yet or not. */
  atRisk: number;
  lost: number;
  /** Bytes read from surviving nodes to repair. */
  repairMB: number;
  events: DfsEvent[];
};

function viewOf(killedAt: number | undefined, t: number): NodeView {
  if (killedAt === undefined || t < killedAt) return "live";
  const gone = t - killedAt;
  return gone >= DEAD_AFTER_S ? "dead" : gone >= STALE_AFTER_S ? "stale" : "silent";
}

const label = (mode: Mode, id: number) => (mode === "ec" ? `group ${id + 1}` : `block ${id + 1}`);

/** Replays the cluster from t = 0 to `now` (whole seconds), with nodes crashing at the given times. */
export function run(config: Config, kills: Record<string, number>, now: number): Snapshot {
  const { mode } = config;
  const blocks: BlockState[] = layout(config).map((b) => ({ ...b, target: b.units.length, lost: false, units: b.units.map((u) => ({ ...u, status: "ok" as UnitStatus })) }));
  const events: DfsEvent[] = [];
  let repairMB = 0;
  const crashed = (node: string, t: number) => kills[node] !== undefined && kills[node] <= t;
  const end = Math.max(0, Math.floor(now));

  for (let t = 0; t <= end; t++) {
    for (const node of NODES) {
      const k = kills[node];
      if (k === undefined) continue;
      if (t === k) events.push({ t, text: `${node} crashed; its heartbeats stop` });
      if (t === k + STALE_AFTER_S) events.push({ t, text: `${node} marked stale (no heartbeat for 30 s)` });
      if (t === k + DEAD_AFTER_S) events.push({ t, text: `${node} declared dead; NameNode queues its blocks` });
    }

    for (const b of blocks) {
      if (b.lost) continue;
      for (const u of b.units) {
        if (u.status === "copying" && u.doneAt !== undefined && t >= u.doneAt) {
          u.status = crashed(u.node, t) ? "failed" : "ok";
          if (u.status === "ok") events.push({ t, text: `${label(mode, b.id)} ${mode === "ec" ? "rebuilt" : "copied"} to ${u.node}` });
        }
        if (crashed(u.node, t) && (u.status === "ok" || u.status === "copying")) u.status = u.status === "copying" ? "missing" : "failed";
        if (viewOf(kills[u.node], t) === "dead" && u.status === "failed") u.status = "missing";
      }
      if (b.units.filter((u) => u.status === "ok").length < b.need) {
        b.lost = true;
        b.units.forEach((u) => u.status === "copying" && (u.status = "missing"));
        events.push({ t, text: `${label(mode, b.id)} lost: fewer than ${b.need} readable ${mode === "ec" ? "cells" : "copies"} left` });
      }
    }

    if (t % REDUNDANCY_INTERVAL_S !== 0) continue;
    const liveView = NODES.filter((n) => viewOf(kills[n], t) !== "dead");
    const healthy = NODES.filter((n) => !crashed(n, t));
    const short = blocks
      .filter((b) => !b.lost && b.units.filter((u) => u.status !== "missing").length < b.target)
      .sort((a, b) => a.units.filter((u) => u.status !== "missing").length - b.units.filter((u) => u.status !== "missing").length);
    let budget = 2 * liveView.length; // dfs.namenode.replication.work.multiplier.per.iteration = 2
    let scheduled = 0;
    for (const b of short) {
      const r = rng(3000 + b.id * 7919 + t);
      while (budget > 0 && b.units.filter((u) => u.status !== "missing").length < b.target) {
        const present = b.units.filter((u) => u.status !== "missing");
        const sources = present.filter((u) => u.status === "ok");
        if (sources.length < b.need) break;
        let node: string | undefined;
        let missing: UnitState | undefined;
        if (mode === "replication") {
          const ordered = [...sources.map((u) => u.node), ...present.filter((u) => u.status !== "ok").map((u) => u.node)];
          node = nextTarget(ordered.slice(0, 2), healthy.filter((n) => !ordered.includes(n)), r, null);
        } else {
          missing = b.units.find((u) => u.status === "missing" && !u.superseded);
          if (!missing) break;
          const used = present.map((u) => u.node);
          const count = (rack: number) => used.filter((n) => rackOf(n) === rack).length;
          const free = healthy.filter((n) => !used.includes(n));
          const least = Math.min(...free.map((n) => count(rackOf(n))));
          node = pick(free.filter((n) => count(rackOf(n)) === least), r);
        }
        if (!node) break;
        const proto = mode === "ec" ? missing! : b.units[0];
        const sizeMB = proto.sizeMB;
        const readMB = mode === "ec" ? b.need * sizeMB : sizeMB;
        repairMB += readMB;
        b.units.push({ ...proto, node, status: "copying", repaired: true, doneAt: t + Math.max(1, Math.ceil(sizeMB / COPY_MB_PER_S)) });
        // An EC rebuild replaces one specific internal block.
        if (missing) missing.superseded = true;
        budget--;
        scheduled++;
      }
    }
    if (scheduled > 0) events.push({ t, text: `NameNode schedules ${scheduled} ${mode === "ec" ? "rebuild" : "copy"}${scheduled === 1 ? "" : "s"}` });
  }

  const nodes = Object.fromEntries(NODES.map((n) => [n, viewOf(kills[n], end)]));
  const live = blocks.filter((b) => !b.lost);
  return {
    now: end,
    nodes,
    blocks,
    underReplicated: live.filter((b) => b.units.filter((u) => u.status === "ok" || u.status === "failed").length < b.target).length,
    atRisk: live.filter((b) => b.units.filter((u) => u.status === "ok").length < b.target).length,
    lost: blocks.filter((b) => b.lost).length,
    repairMB,
    events,
  };
}

/** Network distance as HDFS NetworkTopology counts it: same node 0, same rack 2, other rack 4. */
export function distance(a: string | null, b: string): number {
  if (!a) return 4;
  return a === b ? 0 : rackOf(a) === rackOf(b) ? 2 : 4;
}

export type ReadPlan = { servedBy: string[]; failedTries: string[]; degraded: boolean; ok: boolean };

/**
 * The client asks the NameNode for the block's locations (sorted nearest first), then reads straight
 * from DataNodes, moving to the next location when one does not answer. EC reads the 6 data cells,
 * swapping in parity cells (and decoding) for any that are gone.
 */
export function readPlan(config: Config, block: BlockState): ReadPlan {
  const reader = config.writer === "datanode" ? WRITER_NODE : null;
  const known = block.units.filter((u) => u.status === "ok" || u.status === "failed");
  if (block.lost) return { servedBy: [], failedTries: [], degraded: false, ok: false };
  if (config.mode === "replication") {
    const sorted = [...known].sort((a, b) => distance(reader, a.node) - distance(reader, b.node));
    const failedTries: string[] = [];
    for (const u of sorted) {
      if (u.status === "ok") return { servedBy: [u.node], failedTries, degraded: false, ok: true };
      failedTries.push(u.node);
    }
    return { servedBy: [], failedTries, degraded: false, ok: false };
  }
  const ok = known.filter((u) => u.status === "ok");
  const data = ok.filter((u) => u.role === "data");
  const failedTries = known.filter((u) => u.status === "failed" && u.role === "data").map((u) => u.node);
  const fill = ok.filter((u) => u.role === "parity").slice(0, Math.max(0, block.need - data.length));
  const servedBy = [...data, ...fill].map((u) => u.node);
  return { servedBy, failedTries, degraded: data.length < block.need, ok: servedBy.length === block.need };
}

/** Simulated seconds per real second while the clock runs, so a 10.5-minute timeout takes ~10 s. */
export const TIME_SCALE = 60;

export type View = "write" | "read";
export type DfsState = { config: Config; kills: Record<string, number>; now: number; running: boolean; selected: number; view: View };
export const initialState: DfsState = { config: initialConfig, kills: {}, now: 0, running: false, selected: 0, view: "write" };

export type DfsAction =
  | { type: "config"; patch: Partial<Config> }
  | { type: "kill"; nodes: readonly string[] }
  /** Crash every node holding the selected block (replication) or one more than parity can cover (EC). */
  | { type: "killBlock" }
  | { type: "tick"; dtMs: number }
  | { type: "skip"; seconds: number }
  | { type: "run"; on: boolean }
  | { type: "select"; id: number }
  | { type: "view"; view: View }
  | { type: "reset" }
  /** For "show me" buttons: a fresh cluster in the given state. */
  | { type: "preset"; config?: Partial<Config>; kill?: readonly string[]; killBlock?: boolean; now?: number; view?: View; running?: boolean };

/** When nothing more can happen: every crash has passed the dead timeout and its repairs are done. */
export function settledAt(kills: Record<string, number>): number {
  const times = Object.values(kills);
  return times.length ? Math.max(...times) + DEAD_AFTER_S + 30 : 0;
}

function blockNodes(config: Config, id: number): string[] {
  const block = layout(config)[id];
  if (!block) return [];
  const count = config.mode === "ec" ? EC_POLICY.parity + 1 : block.units.length;
  return block.units.slice(0, count).map((u) => u.node);
}

function killAt(state: DfsState, nodes: readonly string[]): DfsState {
  const kills = { ...state.kills };
  for (const n of nodes) if (kills[n] === undefined) kills[n] = state.now;
  return { ...state, kills, running: true };
}

export function dfsReducer(state: DfsState, action: DfsAction): DfsState {
  switch (action.type) {
    case "config":
      return { ...initialState, view: state.view, config: { ...state.config, ...action.patch } };
    case "kill":
      return killAt(state, action.nodes);
    case "killBlock":
      return killAt(state, blockNodes(state.config, state.selected));
    case "tick": {
      const now = state.now + (action.dtMs / 1000) * TIME_SCALE;
      const end = settledAt(state.kills);
      return now >= end ? { ...state, now: end, running: false } : { ...state, now };
    }
    case "skip": {
      const end = settledAt(state.kills);
      return { ...state, now: Math.min(state.now + action.seconds, Math.max(end, state.now)) };
    }
    case "run":
      return { ...state, running: action.on && state.now < settledAt(state.kills) };
    case "select":
      return { ...state, selected: action.id };
    case "view":
      return { ...state, view: action.view };
    case "reset":
      return { ...initialState, view: state.view, config: state.config };
    case "preset": {
      let next: DfsState = { ...initialState, config: { ...initialConfig, ...action.config }, view: action.view ?? "write" };
      if (action.kill) next = killAt(next, action.kill);
      if (action.killBlock) next = killAt(next, blockNodes(next.config, 0));
      const now = action.now ?? 0;
      return { ...next, now, running: (action.running ?? Object.keys(next.kills).length > 0) && now < settledAt(next.kills) };
    }
  }
}

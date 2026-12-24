/**
 * A Raft cluster, tick by tick, following Figure 2 of Ongaro & Ousterhout, "In Search of an
 * Understandable Consensus Algorithm (Extended Version)" (2014): terms, randomized election
 * timeouts, RequestVote with the log up-to-date check, AppendEntries with the prevLogIndex /
 * prevLogTerm consistency check and conflict truncation, and the commit rule (a majority AND an
 * entry from the leader's current term). Optional pre-vote and check-quorum follow Ongaro's 2014
 * thesis (sections 9.6 and 6.2) and etcd's raft library.
 *
 * Pure and deterministic: every random choice comes from a seeded PRNG kept in the world.
 * Times are in ticks; one tick stands for 10 ms (illustrative).
 */

/** Illustrative: one tick of simulated time. */
export const MS_PER_TICK = 10;
/** Election timeout range in ticks: 150–300 ms, the paper's example range. */
export const ELECTION_MIN = 15;
export const ELECTION_MAX = 30;
/** Leader heartbeat interval in ticks (illustrative: 50 ms). */
export const HEARTBEAT = 5;
/** One-way message delay in ticks (illustrative: 40 ms, slow so messages are visible). */
export const LATENCY = 4;
/** Keep the most recent events only. */
const MAX_EVENTS = 30;

export type Role = "follower" | "precandidate" | "candidate" | "leader";
export type Entry = { term: number; cmd: string };
export type Tone = "neutral" | "primary" | "success" | "failure" | "side";
export type RaftEvent = { tick: number; text: string; tone: Tone };
export type CommitRule = "raft" | "count";

export type RaftNode = {
  id: number;
  alive: boolean;
  role: Role;
  /** Persistent: currentTerm, votedFor and the log survive a crash. */
  term: number;
  votedFor: number | null;
  /** log[0] is index 1. */
  log: Entry[];
  /** Volatile: reset to 0 on restart, relearned from the leader. */
  commitIndex: number;
  leaderId: number | null;
  electionDeadline: number;
  votes: number[];
  /** Leader only. */
  nextIndex: number[];
  matchIndex: number[];
  nextHeartbeat: number;
  leaderSince: number;
  /** Last tick a peer answered this leader (check-quorum). */
  lastAck: number[];
  /** Last tick this node heard from a current leader (pre-vote's "leader still alive" check). */
  lastHeardLeader: number;
};

export type Msg =
  | { kind: "RequestVote"; pre: boolean; term: number; lastLogIndex: number; lastLogTerm: number }
  | { kind: "Vote"; pre: boolean; term: number; granted: boolean }
  | { kind: "AppendEntries"; term: number; prevLogIndex: number; prevLogTerm: number; entries: Entry[]; leaderCommit: number }
  | { kind: "AppendResp"; term: number; success: boolean; matchIndex: number; prevLogIndex: number };

export type Packet = { id: number; from: number; to: number; sentAt: number; deliverAt: number; msg: Msg };

export type RaftConfig = {
  nodes: 3 | 5;
  /** Pre-vote and check-quorum together, as etcd runs them. */
  preVote: boolean;
  seed: number;
  /** "count" is the unsafe rule Figure 8 warns against: commit as soon as a majority has the entry. */
  commitRule: CommitRule;
  /** When false, followers never time out on their own (a scripted scenario starts elections). */
  autoTimeouts: boolean;
};

export type ScenarioName = "partition" | "kill-leader" | "isolate-follower" | "figure8" | "figure8-unsafe" | "figure8-fixed";

export type World = {
  config: RaftConfig;
  tick: number;
  rng: number;
  nodes: RaftNode[];
  packets: Packet[];
  nextPacketId: number;
  /** Cut links as "a-b" with a < b. */
  cut: string[];
  /** The smaller side of the current partition, for display. */
  minority: number[] | null;
  nextCmd: number;
  events: RaftEvent[];
  /** Every node that became leader, per term (Election Safety: at most one). */
  leadersByTerm: Record<number, number[]>;
  /** The first entry committed at each index (index 1 at [0]). */
  committed: Entry[];
  violations: string[];
  elections: number;
  scenario: ScenarioName | null;
  scriptStep: number;
  scriptReadyAt: number;
};

export const nodeName = (id: number) => `N${id + 1}`;
export const cmdName = (n: number) => String.fromCharCode(65 + (n % 26));
export const majority = (n: number) => Math.floor(n / 2) + 1;
const pairKey = (a: number, b: number) => (a < b ? `${a}-${b}` : `${b}-${a}`);
const lastIndex = (n: RaftNode) => n.log.length;
const lastTerm = (n: RaftNode) => n.log.at(-1)?.term ?? 0;
const termAt = (n: RaftNode, index: number) => (index === 0 ? 0 : (n.log[index - 1]?.term ?? -1));

/** mulberry32: returns [value in 0..1, next state]. */
function nextRandom(state: number): [number, number] {
  const s = (state + 0x6d2b79f5) >>> 0;
  let t = s;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return [((t ^ (t >>> 14)) >>> 0) / 4294967296, s];
}

function randomTimeout(w: World): number {
  const [r, next] = nextRandom(w.rng);
  w.rng = next;
  return ELECTION_MIN + Math.floor(r * (ELECTION_MAX - ELECTION_MIN + 1));
}

function log(w: World, text: string, tone: Tone = "neutral") {
  w.events.push({ tick: w.tick, text, tone });
  if (w.events.length > MAX_EVENTS) w.events.splice(0, w.events.length - MAX_EVENTS);
}

function violate(w: World, text: string) {
  if (!w.violations.includes(text)) w.violations.push(text);
  log(w, text, "failure");
}

function freshNode(id: number, count: number): RaftNode {
  return {
    id,
    alive: true,
    role: "follower",
    term: 0,
    votedFor: null,
    log: [],
    commitIndex: 0,
    leaderId: null,
    electionDeadline: 0,
    votes: [],
    nextIndex: Array(count).fill(1),
    matchIndex: Array(count).fill(0),
    nextHeartbeat: 0,
    leaderSince: 0,
    lastAck: Array(count).fill(0),
    lastHeardLeader: -1_000_000,
  };
}

export const DEFAULT_CONFIG: RaftConfig = { nodes: 5, preVote: false, seed: 7, commitRule: "raft", autoTimeouts: true };

export function createWorld(patch: Partial<RaftConfig> = {}): World {
  const config = { ...DEFAULT_CONFIG, ...patch };
  const w: World = {
    config,
    tick: 0,
    rng: config.seed >>> 0,
    nodes: Array.from({ length: config.nodes }, (_, i) => freshNode(i, config.nodes)),
    packets: [],
    nextPacketId: 1,
    cut: [],
    minority: null,
    nextCmd: 0,
    events: [],
    leadersByTerm: {},
    committed: [],
    violations: [],
    elections: 0,
    scenario: null,
    scriptStep: 0,
    scriptReadyAt: 0,
  };
  for (const n of w.nodes) n.electionDeadline = randomTimeout(w);
  return w;
}

// ---------------------------------------------------------------------------------------------
// Messages

function send(w: World, from: number, to: number, msg: Msg) {
  if (!w.nodes[from].alive || w.cut.includes(pairKey(from, to))) return;
  w.packets.push({ id: w.nextPacketId++, from, to, sentAt: w.tick, deliverAt: w.tick + LATENCY, msg });
}

function sendAppend(w: World, leader: RaftNode, peer: number) {
  const prevLogIndex = leader.nextIndex[peer] - 1;
  send(w, leader.id, peer, {
    kind: "AppendEntries",
    term: leader.term,
    prevLogIndex,
    prevLogTerm: termAt(leader, prevLogIndex),
    entries: leader.log.slice(prevLogIndex),
    leaderCommit: leader.commitIndex,
  });
}

function broadcastAppend(w: World, leader: RaftNode) {
  for (const p of w.nodes) if (p.id !== leader.id) sendAppend(w, leader, p.id);
  leader.nextHeartbeat = w.tick + HEARTBEAT;
}

// ---------------------------------------------------------------------------------------------
// Role changes

function resetTimer(w: World, n: RaftNode) {
  n.electionDeadline = w.tick + randomTimeout(w);
}

function stepDown(w: World, n: RaftNode, term: number) {
  const wasLeader = n.role === "leader";
  n.term = term;
  n.votedFor = null;
  n.role = "follower";
  n.leaderId = null;
  n.votes = [];
  if (wasLeader) {
    resetTimer(w, n);
    log(w, `${nodeName(n.id)} sees term ${term} and steps down to follower`, "side");
  }
}

function startElection(w: World, n: RaftNode, pre: boolean) {
  n.leaderId = null;
  n.votes = [n.id];
  resetTimer(w, n);
  if (pre) {
    n.role = "precandidate";
    log(w, `${nodeName(n.id)} timed out: asks for pre-votes for term ${n.term + 1} (its own term stays ${n.term})`, "side");
  } else {
    n.term += 1;
    n.role = "candidate";
    n.votedFor = n.id;
    w.elections += 1;
    log(w, `${nodeName(n.id)} timed out: term ${n.term}, votes for itself and asks for votes`, "side");
  }
  for (const p of w.nodes) {
    if (p.id === n.id) continue;
    send(w, n.id, p.id, { kind: "RequestVote", pre, term: pre ? n.term + 1 : n.term, lastLogIndex: lastIndex(n), lastLogTerm: lastTerm(n) });
  }
}

function becomeLeader(w: World, n: RaftNode) {
  n.role = "leader";
  n.leaderId = n.id;
  n.nextIndex = w.nodes.map(() => lastIndex(n) + 1);
  n.matchIndex = w.nodes.map((p) => (p.id === n.id ? lastIndex(n) : 0));
  n.leaderSince = w.tick;
  n.lastAck = w.nodes.map(() => w.tick);
  n.lastHeardLeader = w.tick;
  (w.leadersByTerm[n.term] ??= []).push(n.id);
  if (w.leadersByTerm[n.term].length > 1) violate(w, `Election Safety broken: two leaders in term ${n.term}`);
  w.committed.forEach((e, i) => {
    const mine = n.log[i];
    if (!mine || mine.term !== e.term || mine.cmd !== e.cmd) violate(w, `Leader Completeness broken: ${nodeName(n.id)} leads without committed index ${i + 1}`);
  });
  log(w, `${nodeName(n.id)} has ${n.votes.length} of ${w.nodes.length} votes: leader of term ${n.term}`, "primary");
  broadcastAppend(w, n);
}

/** Moves a node's commitIndex up, recording each newly committed entry and checking it matches what was committed before. */
function commitTo(w: World, n: RaftNode, index: number) {
  for (let i = n.commitIndex + 1; i <= index; i++) {
    const e = n.log[i - 1];
    const prev = w.committed[i - 1];
    if (!prev) w.committed[i - 1] = { ...e };
    else if (prev.term !== e.term || prev.cmd !== e.cmd) {
      violate(w, `State Machine Safety broken: ${nodeName(n.id)} applies ${e.cmd} (term ${e.term}) at index ${i}, where ${prev.cmd} (term ${prev.term}) was already applied`);
    }
  }
  n.commitIndex = index;
}

function advanceCommit(w: World, leader: RaftNode) {
  for (let idx = lastIndex(leader); idx > leader.commitIndex; idx--) {
    const copies = w.nodes.filter((p) => (p.id === leader.id ? lastIndex(leader) : leader.matchIndex[p.id]) >= idx).length;
    if (copies < majority(w.nodes.length)) continue;
    const entry = leader.log[idx - 1];
    if (w.config.commitRule === "raft" && entry.term !== leader.term) continue;
    const from = leader.commitIndex + 1;
    commitTo(w, leader, idx);
    log(
      w,
      `${nodeName(leader.id)}: index ${idx === from ? idx : `${from}–${idx}`} on ${copies} of ${w.nodes.length} servers: committed and applied`,
      "success",
    );
    return;
  }
}

// ---------------------------------------------------------------------------------------------
// Handling a delivered message

function upToDate(n: RaftNode, lastLogIndex: number, lastLogTerm: number) {
  return lastLogTerm > lastTerm(n) || (lastLogTerm === lastTerm(n) && lastLogIndex >= lastIndex(n));
}

function handle(w: World, p: Packet) {
  const n = w.nodes[p.to];
  const m = p.msg;

  // Pre-vote never changes the receiver's state (thesis section 9.6).
  if (m.kind === "RequestVote" && m.pre) {
    const leaderAlive = n.role === "leader" || w.tick - n.lastHeardLeader < ELECTION_MIN;
    const granted = m.term > n.term && !leaderAlive && upToDate(n, m.lastLogIndex, m.lastLogTerm);
    send(w, n.id, p.from, { kind: "Vote", pre: true, term: granted ? m.term : n.term, granted });
    return;
  }
  if (m.kind === "Vote" && m.pre) {
    if (n.role !== "precandidate") return;
    if (m.granted && m.term === n.term + 1) {
      if (!n.votes.includes(p.from)) n.votes.push(p.from);
      if (n.votes.length >= majority(w.nodes.length)) {
        log(w, `${nodeName(n.id)} won a majority of pre-votes: starts a real election`, "side");
        startElection(w, n, false);
      }
    } else if (!m.granted && m.term > n.term) stepDown(w, n, m.term);
    return;
  }

  // Rule for all servers: a higher term in any message makes you a follower in that term.
  if (m.term > n.term) stepDown(w, n, m.term);

  switch (m.kind) {
    case "RequestVote": {
      const granted =
        m.term === n.term && (n.votedFor === null || n.votedFor === p.from) && upToDate(n, m.lastLogIndex, m.lastLogTerm);
      if (granted) {
        n.votedFor = p.from;
        resetTimer(w, n);
      }
      send(w, n.id, p.from, { kind: "Vote", pre: false, term: n.term, granted });
      return;
    }
    case "Vote": {
      if (n.role !== "candidate" || m.term !== n.term || !m.granted) return;
      if (!n.votes.includes(p.from)) n.votes.push(p.from);
      if (n.votes.length >= majority(w.nodes.length)) becomeLeader(w, n);
      return;
    }
    case "AppendEntries": {
      if (m.term < n.term) {
        send(w, n.id, p.from, { kind: "AppendResp", term: n.term, success: false, matchIndex: 0, prevLogIndex: m.prevLogIndex });
        return;
      }
      if (n.role !== "follower") {
        n.role = "follower";
        n.votes = [];
      }
      n.leaderId = p.from;
      n.lastHeardLeader = w.tick;
      resetTimer(w, n);
      if (m.prevLogIndex > lastIndex(n) || termAt(n, m.prevLogIndex) !== m.prevLogTerm) {
        send(w, n.id, p.from, { kind: "AppendResp", term: n.term, success: false, matchIndex: 0, prevLogIndex: m.prevLogIndex });
        return;
      }
      m.entries.forEach((e, k) => {
        const index = m.prevLogIndex + 1 + k;
        const existing = n.log[index - 1];
        if (existing && existing.term !== e.term) {
          if (index <= n.commitIndex) violate(w, `${nodeName(n.id)} overwrote committed index ${index}`);
          const dropped = n.log.slice(index - 1).map((x) => x.cmd).join(", ");
          n.log = n.log.slice(0, index - 1);
          log(w, `${nodeName(n.id)}: index ${index} conflicts with the leader’s log; deletes ${dropped}`, "failure");
        }
        if (!n.log[index - 1]) n.log.push({ ...e });
      });
      const lastNew = m.prevLogIndex + m.entries.length;
      const target = Math.min(m.leaderCommit, lastNew);
      if (target > n.commitIndex) commitTo(w, n, target);
      send(w, n.id, p.from, { kind: "AppendResp", term: n.term, success: true, matchIndex: lastNew, prevLogIndex: m.prevLogIndex });
      return;
    }
    case "AppendResp": {
      if (n.role !== "leader" || m.term !== n.term) return;
      n.lastAck[p.from] = w.tick;
      if (m.success) {
        n.matchIndex[p.from] = Math.max(n.matchIndex[p.from], m.matchIndex);
        n.nextIndex[p.from] = Math.max(n.nextIndex[p.from], m.matchIndex + 1);
        advanceCommit(w, n);
      } else if (m.prevLogIndex + 1 === n.nextIndex[p.from] && n.nextIndex[p.from] > 1) {
        n.nextIndex[p.from] -= 1;
        sendAppend(w, n, p.from);
      }
      return;
    }
  }
}

// ---------------------------------------------------------------------------------------------
// Commands a reader (or a script) can issue. They mutate the given world; use the exported
// immutable wrappers below from outside.

function doWrite(w: World, id: number): boolean {
  const n = w.nodes[id];
  if (!n?.alive || n.role !== "leader") return false;
  const cmd = cmdName(w.nextCmd++);
  n.log.push({ term: n.term, cmd });
  n.matchIndex[n.id] = lastIndex(n);
  log(w, `Client writes ${cmd}: leader ${nodeName(n.id)} appends it at index ${lastIndex(n)} (term ${n.term}) and replicates`, "primary");
  broadcastAppend(w, n);
  return true;
}

function doKill(w: World, id: number) {
  const n = w.nodes[id];
  if (!n.alive) return;
  n.alive = false;
  log(w, `${nodeName(id)} crashes${n.role === "leader" ? " (it was the leader)" : ""}`, "failure");
}

function doRestart(w: World, id: number) {
  const n = w.nodes[id];
  if (n.alive) return;
  n.alive = true;
  n.role = "follower";
  n.commitIndex = 0;
  n.leaderId = null;
  n.votes = [];
  n.lastHeardLeader = -1_000_000;
  resetTimer(w, n);
  log(w, `${nodeName(id)} restarts with its saved term ${n.term}, vote and log; its commit index starts at 0`, "neutral");
}

function doPartition(w: World, minority: number[]) {
  const set = new Set(minority);
  w.cut = [];
  for (let a = 0; a < w.nodes.length; a++)
    for (let b = a + 1; b < w.nodes.length; b++) if (set.has(a) !== set.has(b)) w.cut.push(pairKey(a, b));
  w.minority = [...minority].sort();
  const rest = w.nodes.map((n) => n.id).filter((id) => !set.has(id));
  log(w, `Network splits: {${w.minority.map(nodeName).join(", ")}} | {${rest.map(nodeName).join(", ")}}`, "failure");
}

function doHeal(w: World) {
  if (w.cut.length === 0) return;
  w.cut = [];
  w.minority = null;
  log(w, "Network heals: every server can reach every other again", "success");
}

/** The leader a client would find: the alive leader with the highest term. */
export function currentLeader(w: World): RaftNode | null {
  let best: RaftNode | null = null;
  for (const n of w.nodes) if (n.alive && n.role === "leader" && (!best || n.term > best.term)) best = n;
  return best;
}

function leaderMinority(w: World): number[] {
  const leader = currentLeader(w)?.id ?? 0;
  const size = Math.floor((w.nodes.length - 1) / 2);
  return Array.from({ length: size }, (_, k) => (leader + k) % w.nodes.length);
}

function isolatedFollower(w: World): number {
  const leader = currentLeader(w)?.id ?? 0;
  return (leader + w.nodes.length - 1) % w.nodes.length;
}

const edit = (w: World, f: (c: World) => void): World => {
  const c = structuredClone(w);
  f(c);
  return c;
};

/** A client write sent to `id` (rejected unless it is an alive leader). */
export const write = (w: World, id: number) => edit(w, (c) => void doWrite(c, id));
export const kill = (w: World, id: number) => edit(w, (c) => doKill(c, id));
export const restart = (w: World, id: number) => edit(w, (c) => doRestart(c, id));
/** Splits the network so the current leader is on the minority side (alone, in a 3-node cluster). */
export const partitionLeader = (w: World) => edit(w, (c) => doPartition(c, leaderMinority(c)));
/** Cuts one follower off from everyone. */
export const isolateFollower = (w: World) => edit(w, (c) => doPartition(c, [isolatedFollower(c)]));
export const partition = (w: World, minority: number[]) => edit(w, (c) => doPartition(c, minority));
export const heal = (w: World) => edit(w, (c) => doHeal(c));
/** Forces a node's election timer to fire now (scripts and tests). */
export const forceTimeout = (w: World, id: number) =>
  edit(w, (c) => {
    const n = c.nodes[id];
    if (n.alive && n.role !== "leader") startElection(c, n, c.config.preVote);
  });

// ---------------------------------------------------------------------------------------------
// Scripted scenarios: each step runs once its wait has passed and its condition holds.

type ScriptStep = { wait?: number; when?: (w: World) => boolean; run: (w: World) => void };

const timeoutNow = (w: World, id: number) => {
  const n = w.nodes[id];
  if (n.alive && n.role !== "leader") startElection(w, n, w.config.preVote);
};
const isLeader = (w: World, id: number) => w.nodes[id].alive && w.nodes[id].role === "leader";
const leaderId = (w: World) => currentLeader(w)?.id ?? -1;
const note = (text: string, tone: Tone = "neutral") => (w: World) => log(w, text, tone);
/** Every alive node has the leader's whole log committed. */
const settled = (w: World) => {
  const l = currentLeader(w);
  return !!l && l.commitIndex === l.log.length && w.nodes.every((n) => !n.alive || w.cut.length > 0 || n.commitIndex === l.commitIndex);
};

/** Figure 8's shared start: (a) and (b). N1 leads term 2; index 1 (A, term 1) is committed everywhere. */
function figure8Init(w: World) {
  for (const n of w.nodes) {
    n.term = 2;
    n.votedFor = 0;
    n.log = [{ term: 1, cmd: "A" }];
    n.commitIndex = 1;
    n.lastHeardLeader = 0;
  }
  w.committed = [{ term: 1, cmd: "A" }];
  w.nextCmd = 1;
  w.leadersByTerm = { 1: [], 2: [] };
  const n1 = w.nodes[0];
  n1.votes = w.nodes.map((n) => n.id);
  becomeLeader(w, n1);
  w.events = [];
  log(w, "Figure 8: N1 leads term 2; A (term 1) is committed on all five servers", "primary");
}

const FIGURE8_PREFIX: ScriptStep[] = [
  {
    wait: 3,
    run: (w) => {
      doPartition(w, [0, 1]);
      log(w, "(a) N1, leader of term 2, can reach only N2 for a moment", "side");
      doWrite(w, 0);
    },
  },
  {
    when: (w) => w.nodes[1].log.length >= 2,
    wait: 1,
    run: (w) => {
      doKill(w, 0);
      doHeal(w);
      log(w, "(b) N1 crashes: B (term 2) is on N1 and N2 only, not a majority", "side");
    },
  },
  { wait: 3, run: (w) => timeoutNow(w, 4) },
  {
    when: (w) => isLeader(w, 4),
    run: (w) => {
      doPartition(w, [4]);
      log(w, "(b) N5 won term 3 with votes from N3 and N4 (N2 refused: its log is newer)", "side");
      doWrite(w, 4);
    },
  },
  {
    wait: 4,
    run: (w) => {
      doKill(w, 4);
      doHeal(w);
      doRestart(w, 0);
      log(w, "(c) N5 crashes before C leaves it; N1 restarts and stands for election", "side");
      timeoutNow(w, 0);
    },
  },
];

/** N1 leads term 4 and B (index 2, term 2) is on a majority. */
const figure8Replicated = (w: World) => {
  const n1 = w.nodes[0];
  if (!isLeader(w, 0) || n1.term < 4) return false;
  return w.nodes.filter((n) => (n.id === 0 ? n1.log.length : n1.matchIndex[n.id]) >= 2).length >= majority(w.nodes.length);
};

const figure8Overwrite: ScriptStep[] = [
  {
    when: figure8Replicated,
    run: (w) => {
      const n1 = w.nodes[0];
      log(
        w,
        n1.commitIndex >= 2
          ? "(c) B is on a majority; counting copies, N1 commits and applies B though it is from term 2"
          : `(c) B is on a majority, but N1 leads term ${n1.term} and B is from term 2: Raft does not commit it by counting`,
        n1.commitIndex >= 2 ? "failure" : "primary",
      );
    },
  },
  {
    wait: 3,
    run: (w) => {
      doKill(w, 0);
      doRestart(w, 4);
      log(w, "(d) N1 crashes; N5 restarts and stands for election", "side");
      timeoutNow(w, 4);
    },
  },
  {
    when: (w) => isLeader(w, 4),
    run: (w) => {
      log(w, `(d) N5 wins term ${w.nodes[4].term}: its last log term 3 beats N2–N4’s 2, so they vote for it`, "side");
      w.config.autoTimeouts = true;
    },
  },
  {
    when: (w) => w.nodes.filter((n) => n.alive && n.log[1]?.cmd === "C").length >= 4,
    run: (w) =>
      log(
        w,
        w.violations.length > 0
          ? "C has replaced B at index 2 on every live server, but B had been applied: a committed entry was lost"
          : "C has replaced B at index 2: allowed, because B was never committed",
        w.violations.length > 0 ? "failure" : "success",
      ),
  },
];

const figure8Fixed: ScriptStep[] = [
  {
    when: figure8Replicated,
    run: (w) => {
      log(w, "(e) Before crashing, N1 replicates D, an entry from its own term 4", "primary");
      doWrite(w, 0);
    },
  },
  {
    when: (w) => w.nodes[0].commitIndex >= 3,
    run: note("(e) D is on a majority and from the current term: committing D commits B before it", "success"),
  },
  {
    wait: 3,
    run: (w) => {
      doKill(w, 0);
      doRestart(w, 4);
      log(w, "N1 crashes; N5 restarts and stands for election", "side");
      timeoutNow(w, 4);
    },
  },
  {
    wait: 25,
    run: (w) => {
      log(w, "N5 can’t win: its last log term 3 is behind the majority’s term 4. Timeouts resume", "success");
      w.config.autoTimeouts = true;
    },
  },
];

const PARTITION_STEPS: ScriptStep[] = [
  { when: (w) => leaderId(w) >= 0, wait: 2, run: (w) => doWrite(w, leaderId(w)) },
  { wait: 2, run: (w) => doWrite(w, leaderId(w)) },
  { when: settled, wait: 2, run: (w) => doPartition(w, leaderMinority(w)) },
  {
    wait: 3,
    run: (w) => {
      const old = w.minority?.[0] ?? 0;
      log(w, `A client still talking to ${nodeName(old)} sends two writes`, "neutral");
      doWrite(w, old);
      doWrite(w, old);
    },
  },
  {
    when: (w) => w.nodes.some((n) => n.alive && n.role === "leader" && !(w.minority ?? []).includes(n.id)),
    wait: 6,
    run: (w) => doWrite(w, leaderId(w)),
  },
  { wait: 40, run: (w) => doHeal(w) },
];

const KILL_LEADER_STEPS: ScriptStep[] = [
  { when: (w) => leaderId(w) >= 0, wait: 2, run: (w) => doWrite(w, leaderId(w)) },
  { when: settled, wait: 3, run: (w) => doKill(w, leaderId(w)) },
  { when: (w) => leaderId(w) >= 0, wait: 4, run: (w) => doWrite(w, leaderId(w)) },
  {
    when: settled,
    wait: 15,
    run: (w) => {
      const dead = w.nodes.find((n) => !n.alive);
      if (dead) doRestart(w, dead.id);
    },
  },
];

const ISOLATE_STEPS: ScriptStep[] = [
  { when: (w) => leaderId(w) >= 0, wait: 2, run: (w) => doWrite(w, leaderId(w)) },
  { when: settled, wait: 2, run: (w) => doPartition(w, [isolatedFollower(w)]) },
  { wait: 90, run: (w) => doHeal(w) },
];

type Scenario = { config: Partial<RaftConfig>; init?: (w: World) => void; steps: ScriptStep[] };

const SCENARIOS: Record<ScenarioName, Scenario> = {
  partition: { config: {}, steps: PARTITION_STEPS },
  "kill-leader": { config: {}, steps: KILL_LEADER_STEPS },
  "isolate-follower": { config: {}, steps: ISOLATE_STEPS },
  figure8: { config: { nodes: 5, preVote: false, autoTimeouts: false }, init: figure8Init, steps: [...FIGURE8_PREFIX, ...figure8Overwrite] },
  "figure8-unsafe": {
    config: { nodes: 5, preVote: false, autoTimeouts: false, commitRule: "count" },
    init: figure8Init,
    steps: [...FIGURE8_PREFIX, ...figure8Overwrite],
  },
  "figure8-fixed": { config: { nodes: 5, preVote: false, autoTimeouts: false }, init: figure8Init, steps: [...FIGURE8_PREFIX, ...figure8Fixed] },
};

export const isFigure8 = (s: ScenarioName | null) => s === "figure8" || s === "figure8-unsafe" || s === "figure8-fixed";

/** A world that plays a scripted scenario. `patch` sets the cluster size and pre-vote where the scenario allows. */
export function createScenario(name: ScenarioName, patch: Partial<RaftConfig> = {}): World {
  const sc = SCENARIOS[name];
  const w = createWorld({ ...patch, ...sc.config });
  w.scenario = name;
  sc.init?.(w);
  w.scriptReadyAt = w.tick + (sc.steps[0]?.wait ?? 0);
  return w;
}

export const scriptDone = (w: World) => !w.scenario || w.scriptStep >= SCENARIOS[w.scenario].steps.length;

function runScript(w: World) {
  if (!w.scenario) return;
  const steps = SCENARIOS[w.scenario].steps;
  const s = steps[w.scriptStep];
  if (!s || w.tick < w.scriptReadyAt || (s.when && !s.when(w))) return;
  s.run(w);
  w.scriptStep += 1;
  w.scriptReadyAt = w.tick + (steps[w.scriptStep]?.wait ?? 0);
}

// ---------------------------------------------------------------------------------------------
// One tick

export function step(world: World): World {
  const w = structuredClone(world);
  w.tick += 1;

  const due = w.packets.filter((p) => p.deliverAt <= w.tick);
  w.packets = w.packets.filter((p) => p.deliverAt > w.tick);
  for (const p of due) {
    if (!w.nodes[p.to].alive || w.cut.includes(pairKey(p.from, p.to))) continue;
    handle(w, p);
  }

  for (const n of w.nodes) {
    if (!n.alive) continue;
    if (n.role === "leader") {
      if (w.config.preVote && w.tick - n.leaderSince >= ELECTION_MAX) {
        const heard = w.nodes.filter((p) => p.id === n.id || w.tick - n.lastAck[p.id] < ELECTION_MAX).length;
        if (heard < majority(w.nodes.length)) {
          log(w, `Check-quorum: ${nodeName(n.id)} hasn’t heard from a majority for an election timeout and steps down`, "side");
          n.role = "follower";
          n.leaderId = null;
          resetTimer(w, n);
          continue;
        }
      }
      if (w.tick >= n.nextHeartbeat) broadcastAppend(w, n);
    } else if (w.tick >= n.electionDeadline && (w.config.autoTimeouts || n.role !== "follower")) {
      startElection(w, n, w.config.preVote);
    }
  }

  runScript(w);
  return w;
}

export function run(w: World, ticks: number): World {
  let x = w;
  for (let i = 0; i < ticks; i++) x = step(x);
  return x;
}

// ---------------------------------------------------------------------------------------------
// Read-outs for the visual

export type Summary = {
  term: number;
  leader: RaftNode | null;
  committed: number;
  elections: number;
  safe: boolean;
};

export function summary(w: World): Summary {
  return {
    term: Math.max(0, ...w.nodes.filter((n) => n.alive).map((n) => n.term)),
    leader: currentLeader(w),
    committed: w.committed.length,
    elections: w.elections,
    safe: w.violations.length === 0,
  };
}

/** Whether a link between two nodes is cut. */
export const isCut = (w: World, a: number, b: number) => w.cut.includes(pairKey(a, b));

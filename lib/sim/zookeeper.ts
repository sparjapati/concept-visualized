/**
 * ZooKeeper and coordination: three app nodes elect a leader with ephemeral sequential znodes,
 * step by step, in three runs. The leader crashes; the leader freezes in a long GC pause and wakes
 * up still writing; and the same pause with a fencing token the storage checks. Plus which side of
 * a split ensemble keeps a quorum. Pure.
 */

export const RUNS = ["crash", "gc-pause", "fenced"] as const;
export type Run = (typeof RUNS)[number];

export type NodeId = "A" | "B" | "C";
export const NODE_IDS: NodeId[] = ["A", "B", "C"];

export type AppNode = {
  id: NodeId;
  process: "running" | "crashed" | "paused";
  session: "alive" | "expired";
  /** What the node itself believes; a paused node can be wrong. */
  thinksLeader: boolean;
  /** The znode it watches, or null. */
  watching: string | null;
};

export type Znode = { name: string; owner: NodeId };
export type Write = { by: NodeId; token: number; what: string; accepted: boolean };

export type ZkFrame = {
  /** Seconds since the run started. */
  t: number;
  nodes: AppNode[];
  /** Children of /election, lowest first. */
  election: Znode[];
  /** What /app/leader says. */
  leaderZnode: NodeId | null;
  /** Writes reaching the storage, and the highest token it has accepted; null when the run has no storage. */
  storage: { fencing: boolean; highest: number; writes: Write[] } | null;
  /** Which nodes were woken by a watch in this step. */
  woken: NodeId[];
  caption: string;
  outcome?: { tone: "success" | "failure"; text: string };
};

export const SESSION_TIMEOUT_S = 10;
export const GC_PAUSE_S = 30;

const znodeName = (seq: number) => `n-${String(seq).padStart(10, "0")}`;

function node(id: NodeId, patch: Partial<AppNode> = {}): AppNode {
  return { id, process: "running", session: "alive", thinksLeader: false, watching: null, ...patch };
}

const START_ELECTION: Znode[] = [
  { name: znodeName(1), owner: "A" },
  { name: znodeName(2), owner: "B" },
  { name: znodeName(3), owner: "C" },
];

const startNodes = (): AppNode[] => [
  node("A", { thinksLeader: true }),
  node("B", { watching: znodeName(1) }),
  node("C", { watching: znodeName(2) }),
];

const START_CAPTION =
  "Each node created an ephemeral sequential znode under /election. A holds the lowest number, so it leads; B watches only A’s node, and C only B’s.";

function build(start: Omit<ZkFrame, "woken" | "caption">, steps: Partial<ZkFrame>[]): ZkFrame[] {
  const frames: ZkFrame[] = [{ ...start, woken: [], caption: START_CAPTION }];
  for (const s of steps) {
    const prev = frames[frames.length - 1];
    frames.push({ ...prev, woken: [], outcome: undefined, ...s });
  }
  return frames;
}

const set = (nodes: AppNode[], id: NodeId, patch: Partial<AppNode>) => nodes.map((n) => (n.id === id ? { ...n, ...patch } : n));

export function zkFrames(run: Run): ZkFrame[] {
  if (run === "crash") {
    const n0 = startNodes();
    const n1 = set(n0, "A", { process: "crashed" });
    const n2 = set(n1, "A", { session: "expired", thinksLeader: false });
    const n3 = set(n2, "B", { thinksLeader: true, watching: null });
    const n4 = set(n3, "A", { process: "running", session: "alive", watching: znodeName(3) });
    return build({ t: 0, nodes: n0, election: START_ELECTION, leaderZnode: "A", storage: null }, [
      { t: 0, nodes: n1, caption: "A’s process is killed. ZooKeeper can’t tell yet: A’s session is still within its timeout, so n-…01 stays." },
      {
        t: SESSION_TIMEOUT_S,
        nodes: n2,
        election: START_ELECTION.slice(1),
        caption: `No heartbeat for ${SESSION_TIMEOUT_S} s: ZooKeeper expires A’s session and deletes its ephemeral znode by itself. No cleanup code, no reaper job.`,
      },
      {
        t: SESSION_TIMEOUT_S,
        nodes: n3,
        leaderZnode: "B",
        woken: ["B"],
        caption: "Only B’s watch fires (C is watching B, so it sleeps on). B re-reads /election, finds it now holds the lowest number, and writes itself into /app/leader.",
      },
      {
        t: SESSION_TIMEOUT_S + 20,
        nodes: n4,
        election: [...START_ELECTION.slice(1), { name: znodeName(4), owner: "A" }],
        caption: "A restarts and rejoins at the back of the line with n-…04, watching C’s node. It’s a follower now.",
        outcome: { tone: "success", text: "Failover in one session timeout, with one client woken and nothing to clean up." },
      },
    ]);
  }

  const fencing = run === "fenced";
  const w41: Write = { by: "A", token: 1, what: "batch 41", accepted: true };
  const w42b: Write = { by: "B", token: 2, what: "batch 42", accepted: true };
  const w42a: Write = { by: "A", token: 1, what: "batch 42", accepted: !fencing };
  const n0 = startNodes();
  const n1 = set(n0, "A", { process: "paused" });
  const n2 = set(n1, "A", { session: "expired" });
  const n3 = set(n2, "B", { thinksLeader: true, watching: null });
  const n4 = set(n3, "A", { process: "running" });
  const n5 = set(n4, "A", { thinksLeader: false });
  return build(
    { t: 0, nodes: n0, election: START_ELECTION, leaderZnode: "A", storage: { fencing, highest: 1, writes: [w41] } },
    [
      {
        t: 1,
        nodes: n1,
        caption: `A, the leader, hits a ${GC_PAUSE_S}-second GC pause. Its process is frozen mid-job, still holding “I am leader” in memory.`,
      },
      {
        t: SESSION_TIMEOUT_S + 1,
        nodes: n2,
        election: START_ELECTION.slice(1),
        caption: "The frozen process sends no heartbeats, so ZooKeeper expires A’s session and deletes n-…01. ZooKeeper did nothing wrong.",
      },
      {
        t: SESSION_TIMEOUT_S + 1,
        nodes: n3,
        leaderZnode: "B",
        woken: ["B"],
        storage: { fencing, highest: 2, writes: [w41, w42b] },
        caption: "B’s watch fires; B becomes leader with token 2 (its sequence number) and writes batch 42.",
      },
      {
        t: GC_PAUSE_S + 1,
        nodes: n4,
        storage: { fencing, highest: 2, writes: [w41, w42b, w42a] },
        caption: fencing
          ? "A wakes up, still believing it leads, and writes batch 42 with its old token 1. The storage has already seen token 2, so it rejects the write."
          : "A wakes up, still believing it leads, and writes batch 42 too. The storage has no way to tell the two leaders apart, so it accepts both.",
      },
      {
        t: GC_PAUSE_S + 2,
        nodes: n5,
        caption: fencing
          ? "The rejection, and Curator’s session-expired callback, tell A it lost leadership; it stops. The stale leader never did any damage."
          : "Only now does A’s session-expired callback tell it to stop. Batch 42 was processed twice: split brain on top of a system built to prevent it.",
        outcome: fencing
          ? { tone: "success", text: "Fenced: the resource rejects any token lower than the highest it has seen." }
          : { tone: "failure", text: "Two leaders wrote. A lock without a fencing token is a strong hint, not a guarantee." },
      },
    ],
  );
}

/* ------------------------------------------------------------------------------------------------
 * Quorum under a partition
 * --------------------------------------------------------------------------------------------- */

export const ENSEMBLE_SIZES = [3, 4, 5, 6, 7] as const;

export type Split = {
  quorum: number;
  /** Servers on each side of the split. */
  sides: [number, number];
  /** Whether each side can elect a leader and accept writes. */
  writable: [boolean, boolean];
  /** Failures the whole ensemble tolerates. */
  tolerates: number;
};

export function split(ensemble: number, left: number): Split {
  const quorum = Math.floor(ensemble / 2) + 1;
  const sides: [number, number] = [left, ensemble - left];
  return { quorum, sides, writable: [sides[0] >= quorum, sides[1] >= quorum], tolerates: ensemble - quorum };
}

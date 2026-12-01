import {
  QUORUM,
  concurrentVersions,
  createCluster,
  heal,
  lostWrites,
  read,
  recordWrite,
  setMode,
  toggleLink,
  write,
  type CapMode,
  type Cluster,
  type Lineage,
  type Versioned,
} from "@/lib/sim/cap-cluster";

export const REPLICA_COUNT = 5;
/** The "Split 2 | 3" preset puts R1–R2 on one side and R3–R5 on the other. */
export const MINORITY_SIDE = [0, 1];
export const MAJORITY_SIDE = [2, 3, 4];
export const SPLIT_CUTS: string[] = MINORITY_SIDE.flatMap((a) => MAJORITY_SIDE.map((b) => `${a}-${b}`));

export const replicaName = (i: number) => `R${i + 1}`;

export type CapEvent =
  | { kind: "write"; at: number; value: string; outcome: "ok"; appliedTo: number[] }
  | { kind: "write"; at: number; value: string; outcome: "refused"; reachableCount: number }
  /** The writer can reach concurrent versions (written on both sides of a split, no heal yet): only Heal may settle them. */
  | { kind: "write"; at: number; value: string; outcome: "needs-heal" }
  | { kind: "read"; at: number; outcome: "ok" | "stale"; value: Versioned | null }
  | { kind: "read"; at: number; outcome: "refused"; reachableCount: number }
  /** `replaced`: older values the winner had already superseded. `lost`: writes the winner never saw. */
  | { kind: "heal"; winner: Versioned | null; replaced: Versioned[]; lost: Versioned[] };

export type CapSimState = {
  cluster: Cluster;
  lineage: Lineage;
  /** The next write stores `v<nextValue>`; refused writes don't use up a number. */
  nextValue: number;
  /** The latest operation's result, shown as a badge; cleared when links or mode change. */
  last: CapEvent | null;
};

export type CapPreset =
  /** CP: v1 everywhere, split, then R1 (minority) tries to write. */
  | "cp-split"
  /** AP: v1 everywhere, split, both sides write, then R2 reads its stale value. */
  | "ap-split"
  /** ap-split, then heal: last-write-wins silently drops the minority's write. */
  | "ap-heal";

export type CapSimAction =
  | { type: "setMode"; mode: CapMode }
  | { type: "toggleLink"; a: number; b: number }
  | { type: "split" }
  | { type: "write"; at: number }
  | { type: "read"; at: number }
  | { type: "heal" }
  | { type: "reset" }
  | { type: "preset"; preset: CapPreset };

function fresh(mode: CapMode): CapSimState {
  return { cluster: createCluster(mode, REPLICA_COUNT), lineage: {}, nextValue: 1, last: null };
}

export function initialCapSimState(): CapSimState {
  return fresh("CP");
}

const PRESETS: Record<CapPreset, [CapMode, CapSimAction[]]> = {
  "cp-split": ["CP", [{ type: "write", at: 0 }, { type: "split" }, { type: "write", at: 0 }]],
  "ap-split": [
    "AP",
    [{ type: "write", at: 0 }, { type: "split" }, { type: "write", at: 0 }, { type: "write", at: 3 }, { type: "read", at: 1 }],
  ],
  "ap-heal": ["AP", [{ type: "preset", preset: "ap-split" }, { type: "heal" }]],
};

export function capReducer(state: CapSimState, action: CapSimAction): CapSimState {
  const { cluster } = state;
  switch (action.type) {
    case "setMode":
      return { ...state, cluster: setMode(cluster, action.mode), last: null };
    case "toggleLink":
      return { ...state, cluster: toggleLink(cluster, action.a, action.b), last: null };
    case "split":
      return { ...state, cluster: { ...cluster, cut: [...SPLIT_CUTS] }, last: null };
    case "write": {
      const value = `v${state.nextValue}`;
      if (concurrentVersions(cluster, state.lineage, action.at).length > 0) {
        return { ...state, last: { kind: "write", at: action.at, value, outcome: "needs-heal" } };
      }
      const { cluster: next, result } = write(cluster, action.at, value);
      if (!result.ok) {
        return { ...state, last: { kind: "write", at: action.at, value, outcome: "refused", reachableCount: result.reachableCount } };
      }
      return {
        cluster: next,
        lineage: recordWrite(state.lineage, cluster, action.at),
        nextValue: state.nextValue + 1,
        last: { kind: "write", at: action.at, value, outcome: "ok", appliedTo: result.appliedTo },
      };
    }
    case "read": {
      const result = read(cluster, action.at);
      const last: CapEvent = result.ok
        ? { kind: "read", at: action.at, outcome: result.stale ? "stale" : "ok", value: result.value }
        : { kind: "read", at: action.at, outcome: "refused", reachableCount: result.reachableCount };
      return { ...state, last };
    }
    case "heal": {
      const { cluster: next, overwritten } = heal(cluster);
      const winner = next.data[0];
      const lost = lostWrites(state.lineage, winner, overwritten);
      const replaced = overwritten.filter((v) => !lost.includes(v));
      return { ...state, cluster: next, last: { kind: "heal", winner, replaced, lost } };
    }
    case "reset":
      return fresh(cluster.mode);
    case "preset": {
      const [mode, steps] = PRESETS[action.preset];
      return steps.reduce(capReducer, fresh(mode));
    }
  }
}

/** True when some replica can reach concurrent versions: relinked sides that both took writes and wait for Heal. */
export function hasConcurrentVersions(state: CapSimState): boolean {
  return Array.from({ length: state.cluster.size }, (_, i) => i).some(
    (i) => concurrentVersions(state.cluster, state.lineage, i).length > 0,
  );
}

export type EventTone = "success" | "failure" | "side";

const refusedBadge = (reachableCount: number) =>
  `refused: only ${reachableCount} of ${REPLICA_COUNT} reachable (needs ${QUORUM(REPLICA_COUNT)})`;

const describeValue = (v: Versioned) => `${v.value} (ts ${v.ts})`;

/** The badge and sentence the sim shows for an operation's result. */
export function describeEvent(event: CapEvent): { tone: EventTone; badge: string; text: string } {
  switch (event.kind) {
    case "write":
      switch (event.outcome) {
        case "ok":
          return { tone: "success", badge: "ok", text: `${replicaName(event.at)} wrote ${event.value} to ${event.appliedTo.map(replicaName).join(", ")}` };
        case "refused":
          return { tone: "failure", badge: refusedBadge(event.reachableCount), text: `${replicaName(event.at)} would not write ${event.value}` };
        case "needs-heal":
          return {
            tone: "failure",
            badge: "refused: concurrent values, heal first",
            text: `${replicaName(event.at)} reaches values written on both sides of the split; press Heal before writing ${event.value}`,
          };
      }
    case "read": {
      const who = replicaName(event.at);
      if (event.outcome === "refused") return { tone: "failure", badge: refusedBadge(event.reachableCount), text: `${who} would not answer` };
      const what = event.value ? `${who} answered ${describeValue(event.value)}` : `${who} answered: no value yet`;
      return event.outcome === "stale"
        ? { tone: "side", badge: "stale read", text: `${what}; a newer value exists on another replica` }
        : { tone: "success", badge: "ok", text: what };
    }
    case "heal": {
      const { winner, replaced, lost } = event;
      if (!winner || (replaced.length === 0 && lost.length === 0)) {
        return { tone: "success", badge: "nothing lost", text: "Replicas already agreed; links restored" };
      }
      const kept = `Last write wins kept ${describeValue(winner)} everywhere`;
      if (lost.length === 0) {
        return {
          tone: "success",
          badge: "nothing lost",
          text: `${kept}; ${replaced.map((v) => v.value).join(", ")} had already been superseded`,
        };
      }
      const lostText = lost.map((v) => `${v.value} (written at ${replicaName(v.writtenAt)})`).join(", ");
      return {
        tone: "side",
        badge: `${lost.length} write${lost.length === 1 ? "" : "s"} lost`,
        text: `${kept}; ${lostText} ${lost.length === 1 ? "was" : "were"} silently overwritten`,
      };
    }
  }
}

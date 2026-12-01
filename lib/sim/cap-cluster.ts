export type CapMode = "CP" | "AP";

/** A stored value with its logical timestamp; `writtenAt` is the index of the replica that took the write. */
export type Versioned = { value: string; ts: number; writtenAt: number };

/** `cut` holds severed links as "i-j" with i<j; every other pair is linked (full mesh). */
export type Cluster = { size: number; mode: CapMode; data: (Versioned | null)[]; cut: string[]; clock: number };

export const QUORUM = (size: number) => Math.floor(size / 2) + 1;

export function createCluster(mode: CapMode, size = 5): Cluster {
  return { size, mode, data: Array.from({ length: size }, () => null), cut: [], clock: 0 };
}

export function setMode(c: Cluster, mode: CapMode): Cluster {
  return { ...c, mode };
}

function check(c: Cluster, i: number) {
  if (!Number.isInteger(i) || i < 0 || i >= c.size) throw new RangeError(`replica index ${i} out of range 0..${c.size - 1}`);
}

const linkKey = (a: number, b: number) => `${Math.min(a, b)}-${Math.max(a, b)}`;

export function toggleLink(c: Cluster, a: number, b: number): Cluster {
  check(c, a);
  check(c, b);
  if (a === b) return c;
  const key = linkKey(a, b);
  const cut = c.cut.includes(key) ? c.cut.filter((k) => k !== key) : [...c.cut, key];
  return { ...c, cut };
}

/** Connected component of `from` over uncut links, sorted ascending. */
export function reachable(c: Cluster, from: number): number[] {
  check(c, from);
  const seen = new Set([from]);
  const queue = [from];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    for (let n = 0; n < c.size; n++) {
      if (!seen.has(n) && !c.cut.includes(linkKey(cur, n))) {
        seen.add(n);
        queue.push(n);
      }
    }
  }
  return [...seen].sort((a, b) => a - b);
}

export type WriteResult = { ok: true; appliedTo: number[] } | { ok: false; reason: "no-quorum"; reachableCount: number };

export function write(c: Cluster, at: number, value: string): { cluster: Cluster; result: WriteResult } {
  const group = reachable(c, at);
  if (c.mode === "CP" && group.length < QUORUM(c.size)) {
    return { cluster: c, result: { ok: false, reason: "no-quorum", reachableCount: group.length } };
  }
  const clock = c.clock + 1;
  const version: Versioned = { value, ts: clock, writtenAt: at };
  const data = c.data.map((d, i) => (group.includes(i) ? version : d));
  return { cluster: { ...c, data, clock }, result: { ok: true, appliedTo: group } };
}

export type ReadResult =
  | { ok: true; value: Versioned | null; stale: boolean }
  | { ok: false; reason: "no-quorum"; reachableCount: number };

function newest(versions: (Versioned | null)[]): Versioned | null {
  let best: Versioned | null = null;
  for (const v of versions) if (v && (!best || v.ts > best.ts)) best = v;
  return best;
}

/** CP: needs a quorum, returns the newest value in the component. AP: local value, stale if any replica anywhere is newer. */
export function read(c: Cluster, at: number): ReadResult {
  const group = reachable(c, at);
  if (c.mode === "CP") {
    if (group.length < QUORUM(c.size)) return { ok: false, reason: "no-quorum", reachableCount: group.length };
    return { ok: true, value: newest(group.map((i) => c.data[i])), stale: false };
  }
  const local = c.data[at];
  const global = newest(c.data);
  return { ok: true, value: local, stale: (global?.ts ?? 0) > (local?.ts ?? 0) };
}

/** Clears all cuts and copies the newest version everywhere; distinct older versions are reported as overwritten. */
export function heal(c: Cluster): { cluster: Cluster; overwritten: Versioned[] } {
  const winner = newest(c.data);
  const overwritten: Versioned[] = [];
  for (const d of c.data) {
    if (d && winner && d.ts !== winner.ts && !overwritten.some((o) => o.ts === d.ts)) overwritten.push(d);
  }
  const data = c.data.map(() => winner);
  return { cluster: { ...c, data, cut: [] }, overwritten };
}

/** True when `at` can reach a majority of the cluster (itself included). */
export function hasQuorum(c: Cluster, at: number): boolean {
  return reachable(c, at).length >= QUORUM(c.size);
}

/** True when replicas hold different versions. Restoring links does not change this; only `heal` converges. */
export function diverged(c: Cluster): boolean {
  return new Set(c.data.map((d) => d?.ts ?? 0)).size > 1;
}

/**
 * For each version (by ts), the versions its writer deliberately replaced: everything the writer's
 * side held at the time, plus what those had replaced. A version outside the winner's lineage was
 * written without the winner ever seeing it, so overwriting it on heal loses a write.
 */
export type Lineage = Record<number, number[]>;

/** Lineage after a successful `write(before, at, …)`, which creates version ts `before.clock + 1`. */
export function recordWrite(lineage: Lineage, before: Cluster, at: number): Lineage {
  const seen = new Set<number>();
  for (const i of reachable(before, at)) {
    const held = before.data[i];
    if (!held) continue;
    seen.add(held.ts);
    for (const ancestor of lineage[held.ts] ?? []) seen.add(ancestor);
  }
  return { ...lineage, [before.clock + 1]: [...seen].sort((a, b) => a - b) };
}

/** Of the versions `heal` overwrote, those its winner never saw: writes silently lost to last-write-wins. */
export function lostWrites(lineage: Lineage, winner: Versioned | null, overwritten: Versioned[]): Versioned[] {
  if (!winner) return [];
  const seen = new Set(lineage[winner.ts] ?? []);
  return overwritten.filter((v) => !seen.has(v.ts));
}

/**
 * Versions `at` can reach that were written concurrently with the newest one there (on another side
 * of a split, never seen by its writer). Older versions the newest one superseded are only behind,
 * not concurrent. Non-empty means a write here would silently settle a conflict only `heal` should.
 */
export function concurrentVersions(c: Cluster, lineage: Lineage, at: number): Versioned[] {
  const held = reachable(c, at)
    .map((i) => c.data[i])
    .filter((v): v is Versioned => v !== null);
  const newestHere = newest(held);
  if (!newestHere) return [];
  const others = held.filter((v, i) => v.ts !== newestHere.ts && held.findIndex((o) => o.ts === v.ts) === i);
  return lostWrites(lineage, newestHere, others);
}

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

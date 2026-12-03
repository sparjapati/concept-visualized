/**
 * Redis persistence: one minute of writes, then a crash at a chosen moment, under RDB snapshots,
 * AOF (everysec or always) and hybrid AOF; what an AOF rewrite does to the file; and how much
 * memory a fork’s copy-on-write needs during a snapshot.
 * Pure: the page reads everything from the functions below.
 */

export const MODES = ["rdb", "aof-everysec", "aof-always", "hybrid"] as const;
export type Mode = (typeof MODES)[number];

export const RUN_S = 60;
/** RDB: fork a snapshot every SNAPSHOT_EVERY_S seconds (the run compresses a real `save 60 100` style rule); the child takes SNAPSHOT_WRITE_S to write it. */
export const SNAPSHOT_EVERY_S = 20;
export const SNAPSHOT_WRITE_S = 4;
/** Hybrid: one AOF rewrite, forked at this moment, writes an RDB preamble of the state then. */
export const REWRITE_AT_S = 30;
export const REWRITE_WRITE_S = 3;

export type Op = { at: number; command: string; key: string };

/** Thirty writes, one every two seconds: mostly a page-view counter, with a cart item every fifth. */
export const OPS: Op[] = Array.from({ length: 30 }, (_, i) => {
  const at = 2 * i + 1.5;
  if (i % 5 === 2) {
    const n = (i - 2) / 5 + 1;
    return { at, command: `SET cart:${n} item-${n}`, key: `cart:${n}` };
  }
  return { at, command: "INCR views", key: "views" };
});

export type Dataset = { views: number; carts: string[] };

function stateOf(ops: Op[]): Dataset {
  return {
    views: ops.filter((o) => o.key === "views").length,
    carts: ops.filter((o) => o.key.startsWith("cart:")).map((o) => o.key),
  };
}

/** Distinct keys in a dataset: what a snapshot (or an RDB preamble) holds. */
export const keyCount = (d: Dataset) => (d.views > 0 ? 1 : 0) + d.carts.length;

export type Snapshot = { forkAt: number; doneAt: number };

export type CrashResult = {
  /** Writes the client was told OK about before the crash. */
  acknowledged: Op[];
  /** Acknowledged writes that came back after the restart. */
  survived: Op[];
  /** Acknowledged writes that didn’t. */
  lost: Op[];
  restored: Dataset;
  /** What the restart loads: snapshot keys, then commands replayed from the log. */
  restart: { snapshotKeys: number; replayed: number };
  /** How the restart got its data, in words. */
  source: string;
  snapshots: Snapshot[];
  /** Seconds of the run whose AOF fsync had happened by the crash (everysec / hybrid). */
  fsyncs: number[];
  /** Everything written before this moment was on disk at the crash; anything after was at risk. */
  durableUpTo: number;
};

const fmt = (s: number) => `${+s.toFixed(1)} s`;

/** One minute of OPS with a crash at `crashAt` seconds; what survives the restart under `mode`. */
export function crashAt(mode: Mode, crashAtS: number): CrashResult {
  const acknowledged = OPS.filter((o) => o.at < crashAtS);
  const snapshots: Snapshot[] = [];
  let fsyncs: number[] = [];
  let survived: Op[];
  let restart: CrashResult["restart"];
  let source: string;
  let durableUpTo: number;

  if (mode === "rdb") {
    for (let t = SNAPSHOT_EVERY_S; t < RUN_S; t += SNAPSHOT_EVERY_S) snapshots.push({ forkAt: t, doneAt: t + SNAPSHOT_WRITE_S });
    // The snapshot holds the dataset as it was at the fork, and only counts once its file is renamed into place.
    const last = snapshots.filter((s) => s.doneAt <= crashAtS).at(-1);
    survived = last ? acknowledged.filter((o) => o.at < last.forkAt) : [];
    const inFlight = snapshots.find((s) => s.forkAt <= crashAtS && crashAtS < s.doneAt);
    source = last
      ? `loaded dump.rdb from the fork at ${fmt(last.forkAt)}`
      : "no complete dump.rdb yet: Redis starts empty";
    if (inFlight) source += `; the snapshot forked at ${fmt(inFlight.forkAt)} was still being written, so its temp file is discarded`;
    restart = { snapshotKeys: keyCount(stateOf(survived)), replayed: 0 };
    durableUpTo = last ? last.forkAt : 0;
  } else if (mode === "aof-always") {
    // fsync before replying: everything acknowledged is on disk.
    survived = acknowledged;
    source = `replayed the AOF from the start: ${acknowledged.length} commands`;
    restart = { snapshotKeys: 0, replayed: acknowledged.length };
    durableUpTo = crashAtS;
  } else {
    // everysec: a background fsync on every whole second; a write is safe once the next one has run.
    fsyncs = Array.from({ length: Math.floor(crashAtS) }, (_, i) => i + 1);
    survived = acknowledged.filter((o) => Math.ceil(o.at) <= crashAtS);
    durableUpTo = Math.floor(crashAtS);
    if (mode === "hybrid" && crashAtS >= REWRITE_AT_S + REWRITE_WRITE_S) {
      const base = survived.filter((o) => o.at < REWRITE_AT_S);
      const tail = survived.length - base.length;
      source = `loaded the RDB preamble written at ${fmt(REWRITE_AT_S)}, then replayed the ${tail}-command tail`;
      restart = { snapshotKeys: keyCount(stateOf(base)), replayed: tail };
    } else {
      source = `replayed the AOF from the start: ${survived.length} commands`;
      if (mode === "hybrid") source += " (the rewrite hadn’t finished, so the old file was still the live one)";
      restart = { snapshotKeys: 0, replayed: survived.length };
    }
  }

  const kept = new Set(survived);
  return {
    acknowledged,
    survived,
    lost: acknowledged.filter((o) => !kept.has(o)),
    restored: stateOf(survived),
    restart,
    source,
    snapshots,
    fsyncs,
    durableUpTo,
  };
}

/** The window of writes that weren’t yet on disk when the power went: zero for always, under a second for everysec. */
export const atRiskS = (r: CrashResult, crashAtS: number) => crashAtS - r.durableUpTo;

// ── AOF rewrite ──────────────────────────────────────────────────────────────────────────────

export type AofLine = { text: string; count: number; preamble?: boolean };

/** The AOF as lines, with runs of the same command shown once with a count. */
export function collapse(commands: string[]): AofLine[] {
  const lines: AofLine[] = [];
  for (const c of commands) {
    const prev = lines.at(-1);
    if (prev && prev.text === c && !prev.preamble) prev.count++;
    else lines.push({ text: c, count: 1 });
  }
  return lines;
}

/** Replays commands into key → value, the way Redis would on restart. */
export function replay(commands: string[]): Map<string, string> {
  const db = new Map<string, string>();
  for (const c of commands) {
    const [op, key, value] = c.split(" ");
    if (op === "INCR") db.set(key, String(Number(db.get(key) ?? 0) + 1));
    else if (op === "SET") db.set(key, value);
    else if (op === "DEL") db.delete(key);
  }
  return db;
}

/**
 * BGREWRITEAOF: the shortest set of commands that rebuilds the current dataset. Plain AOF writes
 * one SET per key; hybrid writes the same state as a compact RDB preamble instead.
 */
export function rewrite(commands: string[], hybrid: boolean): { commands: string[]; lines: AofLine[] } {
  const db = replay(commands);
  const minimal = [...db].map(([k, v]) => `SET ${k} ${v}`);
  if (!hybrid) return { commands: minimal, lines: collapse(minimal) };
  return { commands: minimal, lines: db.size > 0 ? [{ text: `RDB preamble: ${db.size} key${db.size === 1 ? "" : "s"}`, count: 1, preamble: true }] : [] };
}

// ── Fork and copy-on-write ───────────────────────────────────────────────────────────────────

export const DATASET_GB = 8;
export const BOX_GB = 12;

/**
 * Memory while a snapshot is being written: parent and child share every page until the parent
 * changes one, which copies it. `touchedShare` is the fraction of pages written during the save.
 */
export function cowPeakGb(touchedShare: number): { peakGb: number; copiedGb: number; oom: boolean } {
  const copiedGb = DATASET_GB * Math.min(Math.max(touchedShare, 0), 1);
  const peakGb = DATASET_GB + copiedGb;
  return { peakGb, copiedGb, oom: peakGb > BOX_GB };
}

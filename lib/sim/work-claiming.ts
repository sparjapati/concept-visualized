/**
 * Workers draining a database table used as a work queue (an outbox), three ways:
 *
 * - `for-update`: `BEGIN; SELECT … LIMIT n FOR UPDATE`, publish while the transaction (and its row
 *   locks) stays open, then `UPDATE … PUBLISHED; COMMIT`. A second worker's identical query blocks
 *   on the first locked row; once that commits it re-evaluates the rows, finds them no longer
 *   PENDING, and moves on. No duplicates, but the workers queue behind each other.
 * - `skip-locked`: `SELECT … FOR UPDATE SKIP LOCKED`, `COMMIT`, then publish. Nobody waits, but the
 *   locks die at COMMIT while the rows are still PENDING, so the next poll can take rows another
 *   worker is still publishing: duplicates.
 * - `atomic`: one short statement, `UPDATE … SET status='PROCESSING', claimed_by=me WHERE id IN
 *   (SELECT … FOR UPDATE SKIP LOCKED) RETURNING …`, commits at once; the claim outlives the lock.
 *
 * One `tick` lets each worker (in order A, B) make one move. Pure and immutable: `tick` returns a
 * new state, or the same object once every worker is done.
 */

export type ClaimMode = "for-update" | "skip-locked" | "atomic";
export const CLAIM_MODES: readonly ClaimMode[] = ["for-update", "skip-locked", "atomic"];

export type RowStatus = "PENDING" | "PROCESSING" | "PUBLISHED";

export type JobRow = {
  id: number;
  status: RowStatus;
  /** The worker whose open transaction holds this row's lock, if any. */
  lockedBy: string | null;
  /** `claimed_by` (atomic claiming only). */
  claimedBy: string | null;
  /** How many times the row reached Kafka. */
  sends: number;
};

export type WorkerPhase =
  /** Ready to run its select / claim. */
  | "idle"
  /** Blocked on another transaction's row lock (`FOR UPDATE` without `SKIP LOCKED`). */
  | "waiting"
  /** Holds row locks in an open transaction. */
  | "selected"
  /** Committed (`skip-locked`) or claimed (`atomic`): ready to publish. */
  | "ready"
  | "publishing"
  /** Kafka acked; next it records PUBLISHED. */
  | "sent"
  | "done";

export type Worker = {
  name: string;
  /** Ticks one publish to Kafka takes; A is the slow one. */
  publishTicks: number;
  phase: WorkerPhase;
  batch: number[];
  waitingOn: number | null;
  txnOpen: boolean;
  publishLeft: number;
  /** Ticks spent blocked on another worker's lock. */
  waited: number;
};

export type ClaimTone = "primary" | "success" | "failure" | "side" | "muted";
export type ClaimLine = { worker: string; text: string; tone: ClaimTone };

export type ClaimingState = {
  mode: ClaimMode;
  tick: number;
  rows: JobRow[];
  workers: Worker[];
  log: ClaimLine[];
};

export const BATCH_SIZE = 2;
const ROW_COUNT = 6;
const WORKERS = [
  { name: "A", publishTicks: 3 },
  { name: "B", publishTicks: 1 },
] as const;

export function createClaiming(mode: ClaimMode): ClaimingState {
  return {
    mode,
    tick: 0,
    rows: Array.from({ length: ROW_COUNT }, (_, i) => ({ id: i + 1, status: "PENDING", lockedBy: null, claimedBy: null, sends: 0 })),
    workers: WORKERS.map((w) => ({
      ...w,
      phase: "idle",
      batch: [],
      waitingOn: null,
      txnOpen: false,
      publishLeft: 0,
      waited: 0,
    })),
    log: [],
  };
}

const ids = (list: number[]) => list.join(", ");

type Draft = { rows: JobRow[]; log: ClaimLine[] };

function patchRows(d: Draft, which: number[], patch: Partial<JobRow>) {
  d.rows = d.rows.map((r) => (which.includes(r.id) ? { ...r, ...patch } : r));
}

/** Rows a select would take: PENDING rows in id order; for `FOR UPDATE`, stops at the first row another worker has locked. */
function select(rows: JobRow[], me: string, skipLocked: boolean): { take: number[]; skipped: number[]; blockedOn: number | null } {
  const take: number[] = [];
  const skipped: number[] = [];
  for (const r of rows) {
    if (take.length === BATCH_SIZE) break;
    if (r.status !== "PENDING") continue;
    if (r.lockedBy !== null && r.lockedBy !== me) {
      if (!skipLocked) return { take: [], skipped, blockedOn: r.id };
      skipped.push(r.id);
      continue;
    }
    take.push(r.id);
  }
  return { take, skipped, blockedOn: null };
}

function startSelect(w: Worker, d: Draft, mode: ClaimMode, resumed: boolean): Worker {
  const say = (text: string, tone: ClaimTone = "primary") => d.log.push({ worker: w.name, text, tone });
  const { take, skipped, blockedOn } = select(d.rows, w.name, mode !== "for-update");

  if (blockedOn !== null) {
    const holder = d.rows.find((r) => r.id === blockedOn)?.lockedBy;
    if (!resumed || w.waitingOn !== blockedOn) say(`FOR UPDATE waits on row ${blockedOn} (${holder}’s lock)`, "side");
    return { ...w, phase: "waiting", waitingOn: blockedOn, txnOpen: true, waited: w.waited + 1 };
  }
  if (take.length === 0) {
    say("no PENDING rows left: done", "muted");
    return { ...w, phase: "done", batch: [], waitingOn: null, txnOpen: false };
  }

  if (mode === "atomic") {
    patchRows(d, take, { status: "PROCESSING", claimedBy: w.name });
    say(`claims rows ${ids(take)}: PROCESSING, COMMIT`);
    return { ...w, phase: "ready", batch: take, waitingOn: null, txnOpen: false };
  }

  patchRows(d, take, { lockedBy: w.name });
  if (mode === "for-update") {
    say(resumed ? `lock freed; FOR UPDATE locks rows ${ids(take)}` : `FOR UPDATE locks rows ${ids(take)}`);
  } else {
    say(skipped.length ? `SKIP LOCKED skips ${ids(skipped)}; locks ${ids(take)}` : `SKIP LOCKED locks rows ${ids(take)}`);
  }
  return { ...w, phase: "selected", batch: take, waitingOn: null, txnOpen: true };
}

function send(w: Worker, d: Draft): Worker {
  const dup = w.batch.filter((id) => (d.rows.find((r) => r.id === id)?.sends ?? 0) > 0);
  d.rows = d.rows.map((r) => (w.batch.includes(r.id) ? { ...r, sends: r.sends + 1 } : r));
  d.log.push(
    dup.length
      ? { worker: w.name, text: `Kafka acks rows ${ids(w.batch)}: DUPLICATE`, tone: "failure" }
      : { worker: w.name, text: `Kafka acks rows ${ids(w.batch)}`, tone: "success" },
  );
  return { ...w, phase: "sent", publishLeft: 0 };
}

function startPublish(w: Worker, d: Draft, mode: ClaimMode): Worker {
  const left = w.publishTicks - 1;
  if (left === 0) return send(w, d);
  d.log.push({
    worker: w.name,
    text: mode === "for-update" ? `publishing ${ids(w.batch)}; txn + locks held` : `publishing rows ${ids(w.batch)} to Kafka`,
    tone: mode === "for-update" ? "side" : "primary",
  });
  return { ...w, phase: "publishing", publishLeft: left };
}

function move(w: Worker, d: Draft, mode: ClaimMode): Worker {
  const say = (text: string, tone: ClaimTone) => d.log.push({ worker: w.name, text, tone });
  switch (w.phase) {
    case "idle":
      return startSelect(w, d, mode, false);
    case "waiting": {
      const row = d.rows.find((r) => r.id === w.waitingOn);
      if (row && row.lockedBy !== null && row.lockedBy !== w.name) return { ...w, waited: w.waited + 1 };
      return startSelect(w, d, mode, true);
    }
    case "selected":
      if (mode === "for-update") return startPublish(w, d, mode);
      patchRows(d, w.batch, { lockedBy: null });
      say(`COMMIT unlocks ${ids(w.batch)}, still PENDING`, "side");
      return { ...w, phase: "ready", txnOpen: false };
    case "ready":
      return startPublish(w, d, mode);
    case "publishing":
      return w.publishLeft <= 1 ? send(w, d) : { ...w, publishLeft: w.publishLeft - 1 };
    case "sent":
      if (mode === "for-update") {
        patchRows(d, w.batch, { status: "PUBLISHED", lockedBy: null });
        say(`PUBLISHED + COMMIT: unlocks ${ids(w.batch)}`, "success");
        return { ...w, phase: "idle", batch: [], txnOpen: false };
      }
      if (mode === "atomic") {
        const mine = w.batch.filter((id) => d.rows.find((r) => r.id === id)?.claimedBy === w.name);
        patchRows(d, mine, { status: "PUBLISHED" });
        say(`PUBLISHED where claimed_by=${w.name}: ${ids(mine)}`, "success");
        return { ...w, phase: "idle", batch: [] };
      }
      patchRows(d, w.batch, { status: "PUBLISHED" });
      say(`UPDATE rows ${ids(w.batch)} to PUBLISHED`, "success");
      return { ...w, phase: "idle", batch: [] };
    case "done":
      return w;
  }
}

export function isFinished(s: ClaimingState): boolean {
  return s.workers.every((w) => w.phase === "done");
}

/** Every worker makes one move, in order; a worker acting later in the tick sees earlier moves. */
export function tick(s: ClaimingState): ClaimingState {
  if (isFinished(s)) return s;
  const d: Draft = { rows: s.rows, log: [...s.log] };
  const workers = s.workers.map((w) => w);
  for (let i = 0; i < workers.length; i++) workers[i] = move(workers[i], d, s.mode);
  return { ...s, tick: s.tick + 1, rows: d.rows, workers, log: d.log };
}

/** Every state from the start until all workers are done. */
export function simulate(mode: ClaimMode): ClaimingState[] {
  const frames = [createClaiming(mode)];
  for (let i = 0; i < 100; i++) {
    const current = frames[frames.length - 1];
    const next = tick(current);
    if (next === current) return frames;
    frames.push(next);
  }
  throw new Error(`claiming (${mode}) did not finish`);
}

/** Rows that reached Kafka more than once. */
export function duplicateSends(s: ClaimingState): number[] {
  return s.rows.filter((r) => r.sends > 1).map((r) => r.id);
}

/** Ticks workers spent blocked on each other's locks. */
export function waitTicks(s: ClaimingState): number {
  return s.workers.reduce((sum, w) => sum + w.waited, 0);
}

/**
 * "How many rows are PENDING?" answered plainly, and with `SKIP LOCKED`, which silently omits
 * whatever is locked right now (and so under-counts while workers are busy).
 */
export function pendingCounts(s: ClaimingState): { all: number; skipLocked: number } {
  const pending = s.rows.filter((r) => r.status === "PENDING");
  return { all: pending.length, skipLocked: pending.filter((r) => r.lockedBy === null).length };
}

export function describeClaimLine(line: ClaimLine): string {
  return `${line.worker}: ${line.text}`;
}

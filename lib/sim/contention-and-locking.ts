/**
 * Contention: N transactions trying to book the last seats of one row,
 * `shows(id = 7, seats, version)`, with one of five strategies, on PostgreSQL or MySQL InnoDB.
 *
 * The model runs the real rules of each engine, one SQL statement per step:
 *
 * - MVCC reads: a plain SELECT never waits for a row lock and sees committed data only. The
 *   snapshot is taken at the transaction's first statement (PostgreSQL REPEATABLE READ and
 *   SERIALIZABLE; InnoDB REPEATABLE READ's "snapshot established by the first read"). In
 *   PostgreSQL READ COMMITTED each statement sees what was committed when it started, which for
 *   these one-read programs is the same value.
 * - Row locks: `UPDATE` and `SELECT … FOR UPDATE` take an exclusive lock held until COMMIT or
 *   ROLLBACK; another writer waits. Waiters are granted in arrival order (a simplification).
 * - After the wait, an UPDATE or locking read works on the newest committed version: PostgreSQL
 *   READ COMMITTED re-evaluates the WHERE clause against it, and InnoDB locking reads and DML read
 *   the latest committed row even in REPEATABLE READ.
 * - PostgreSQL SERIALIZABLE (and REPEATABLE READ): updating a row that a transaction committed
 *   after our snapshot fails with SQLSTATE 40001 "could not serialize access due to concurrent
 *   update", raised the moment the blocking transaction commits.
 * - InnoDB SERIALIZABLE (autocommit off): every plain SELECT becomes `SELECT … FOR SHARE`, so two
 *   readers both hold a shared lock and both need it upgraded to write: a deadlock, which InnoDB
 *   detects and breaks by rolling one back. Which one it picks is internal (it prefers the
 *   transaction that changed fewer rows); the model rolls back the one whose request closed the
 *   cycle.
 * - `NOWAIT` fails at once instead of waiting.
 *
 * Retries (after a version conflict, a 40001, a deadlock or a NOWAIT failure) start the whole
 * transaction again, up to `MAX_ATTEMPTS` attempts (illustrative). Pure and immutable: every
 * function returns a new world.
 */

export type Engine = "postgres" | "mysql";
export type Strategy = "naive" | "atomic" | "for-update" | "optimistic" | "serializable";
export type LockWait = "wait" | "nowait";

export const ENGINES: readonly Engine[] = ["postgres", "mysql"];
export const STRATEGIES: readonly Strategy[] = ["naive", "atomic", "for-update", "optimistic", "serializable"];

export type ContentionConfig = {
  engine: Engine;
  strategy: Strategy;
  /** `SELECT … FOR UPDATE` waits for the lock, or fails at once with NOWAIT. Only used by `for-update`. */
  lockWait: LockWait;
  buyers: number;
  /** Seats left in the row when the run starts. */
  seats: number;
};

/** Illustrative: how many attempts a buyer makes before giving up (a typical retry budget). */
export const MAX_ATTEMPTS = 4;
export const SHOW_ID = 7;

/** The isolation level each strategy runs at: the engine's default, except for `serializable`. */
export function isolationOf(engine: Engine, strategy: Strategy): string {
  if (strategy === "serializable") return "SERIALIZABLE";
  return engine === "postgres" ? "READ COMMITTED" : "REPEATABLE READ";
}

type Op = "read" | "read-for-update" | "update" | "commit";

const PROGRAMS: Record<Strategy, readonly Op[]> = {
  naive: ["read", "update", "commit"],
  atomic: ["update", "commit"],
  "for-update": ["read-for-update", "update", "commit"],
  optimistic: ["read", "update", "commit"],
  serializable: ["read", "update", "commit"],
};

/** How many statements one attempt of a strategy runs. */
export const programLength = (strategy: Strategy) => PROGRAMS[strategy].length;

export type TxnStatus = "ready" | "waiting" | "booked" | "sold-out" | "gave-up";
export type Tone = "neutral" | "primary" | "success" | "failure" | "side";
export type Line = { sql: string; result: string; tone: Tone };
export type LockMode = "S" | "X";

export type Txn = {
  name: string;
  status: TxnStatus;
  /** Index of the next statement in this attempt's program. */
  pc: number;
  /** 1-based attempt number. */
  attempt: number;
  retries: number;
  /** What this attempt's SELECT returned. */
  read: { seats: number; version: number } | null;
  /** Commit count when this attempt took its snapshot (its first statement). */
  snapshot: number | null;
  /** Transactions whose lock this one waits for. */
  waitingFor: number[];
  /** Index in `lines` of the statement that is blocked, so its result can be filled in. */
  blockedLine: number | null;
  /** Ticks spent waiting for locks, this wait and in total. */
  waitNow: number;
  waitTotal: number;
  /** This transaction's UPDATE wrote a value computed from a stale read (a lost update). */
  overwrote: boolean;
  lines: Line[];
};

export type RowVersion = {
  seq: number;
  seats: number;
  version: number;
  by: string;
};
export type RowLock = { mode: LockMode; holders: number[] };
export type WorldEvent = {
  tick: number;
  txn: number;
  text: string;
  tone: Tone;
};

export type World = {
  config: ContentionConfig;
  txns: Txn[];
  /** Committed versions of the row, oldest first; `seq` is the commit count that produced it. */
  history: RowVersion[];
  /** The uncommitted new version written by the lock holder, if any. */
  pending: { txn: number; seats: number; version: number } | null;
  lock: RowLock | null;
  queue: { txn: number; mode: LockMode }[];
  commits: number;
  /** Statements executed so far (one per step). */
  tick: number;
  deadlocks: number;
  /** The transaction stepped last, for the alternating order. */
  last: number;
  events: WorldEvent[];
};

const TERMINAL: readonly TxnStatus[] = ["booked", "sold-out", "gave-up"];
export const isTerminal = (t: Txn) => TERMINAL.includes(t.status);

export function buyerName(i: number, buyers: number): string {
  return buyers <= 2 ? String.fromCharCode(65 + i) : `#${i + 1}`;
}

export function createWorld(config: ContentionConfig): World {
  return {
    config,
    txns: Array.from({ length: config.buyers }, (_, i) => newTxn(buyerName(i, config.buyers))),
    history: [{ seq: 0, seats: config.seats, version: 1, by: "setup" }],
    pending: null,
    lock: null,
    queue: [],
    commits: 0,
    tick: 0,
    deadlocks: 0,
    last: -1,
    events: [],
  };
}

function newTxn(name: string): Txn {
  return {
    name,
    status: "ready",
    pc: 0,
    attempt: 1,
    retries: 0,
    read: null,
    snapshot: null,
    waitingFor: [],
    blockedLine: null,
    waitNow: 0,
    waitTotal: 0,
    overwrote: false,
    lines: [],
  };
}

export const latest = (w: World): RowVersion => w.history[w.history.length - 1];

function versionAt(w: World, snapshot: number): RowVersion {
  for (let i = w.history.length - 1; i >= 0; i--) if (w.history[i].seq <= snapshot) return w.history[i];
  return w.history[0];
}

/** Indices of transactions that can run their next statement now. */
export function readyTxns(w: World): number[] {
  return w.txns.flatMap((t, i) => (t.status === "ready" ? [i] : []));
}

export const isDone = (w: World) => w.txns.every(isTerminal);

/** Runs transaction `i`'s next statement. Returns the same world if it can't run (waiting or finished). */
export function stepTxn(world: World, i: number): World {
  if (world.txns[i]?.status !== "ready") return world;
  const w = structuredClone(world);
  w.tick += 1;
  w.last = i;
  for (const t of w.txns) {
    if (t.status === "waiting") {
      t.waitNow += 1;
      t.waitTotal += 1;
    }
  }
  exec(w, i);
  return w;
}

/** The next transaction in turn after the last one stepped (A, B, A, B…), skipping any that can't run. */
export function nextInTurn(w: World): number | null {
  const n = w.txns.length;
  for (let k = 1; k <= n; k++) {
    const i = (w.last + k + n) % n;
    if (w.txns[i].status === "ready") return i;
  }
  return null;
}

/** Deterministic pseudo-random number in [0, 1) for a seed and a step (mulberry32). */
export function rand(seed: number, step: number): number {
  let a = (seed * 0x9e3779b1 + step * 0x85ebca6b) | 0;
  a = (a + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** One step of a race: a pseudo-randomly chosen ready transaction runs its next statement. */
export function raceStep(w: World, seed: number): World {
  const ready = readyTxns(w);
  if (ready.length === 0) return w;
  return stepTxn(w, ready[Math.floor(rand(seed, w.tick) * ready.length)]);
}

/** Plays a whole race to the end. */
export function runRace(config: ContentionConfig, seed: number): World {
  let w = createWorld(config);
  for (let guard = 0; guard < 10000 && !isDone(w); guard++) {
    const next = raceStep(w, seed);
    if (next === w) break;
    w = next;
  }
  return w;
}

/** Plays two (or more) transactions in strict turns, A, B, A, B…, to the end. */
export function runInTurns(config: ContentionConfig): World {
  let w = createWorld(config);
  for (let guard = 0; guard < 10000 && !isDone(w); guard++) {
    const i = nextInTurn(w);
    if (i === null) break;
    w = stepTxn(w, i);
  }
  return w;
}

// ---- statements -------------------------------------------------------------------------------

const ROW = `shows WHERE id = ${SHOW_ID}`;

function beginSql(c: ContentionConfig): string | null {
  if (c.strategy !== "serializable") return null;
  return c.engine === "postgres" ? "BEGIN ISOLATION LEVEL SERIALIZABLE;" : "SET TRANSACTION ISOLATION LEVEL SERIALIZABLE; BEGIN;";
}

function updateSql(c: ContentionConfig, t: Txn): string {
  switch (c.strategy) {
    case "atomic":
      return `UPDATE shows SET seats = seats - 1 WHERE id = ${SHOW_ID} AND seats > 0;`;
    case "for-update":
      return `UPDATE shows SET seats = seats - 1 WHERE id = ${SHOW_ID};`;
    case "optimistic":
      return `UPDATE shows SET seats = ${(t.read?.seats ?? 0) - 1}, version = ${(t.read?.version ?? 0) + 1} WHERE id = ${SHOW_ID} AND version = ${t.read?.version ?? 0};`;
    default:
      return `UPDATE shows SET seats = ${(t.read?.seats ?? 0) - 1} WHERE id = ${SHOW_ID};`;
  }
}

function readSql(c: ContentionConfig, forUpdate: boolean): string {
  const cols = c.strategy === "optimistic" ? "seats, version" : "seats";
  if (!forUpdate) return `SELECT ${cols} FROM ${ROW};`;
  return `SELECT seats FROM ${ROW} FOR UPDATE${c.lockWait === "nowait" ? " NOWAIT" : ""};`;
}

const COMMIT_SQL = "INSERT INTO bookings …; COMMIT;";

// ---- execution --------------------------------------------------------------------------------

function event(w: World, i: number, text: string, tone: Tone) {
  w.events.push({ tick: w.tick, txn: i, text, tone });
  if (w.events.length > 40) w.events.shift();
}

/** Writes a statement's line, or fills in the line of the statement that was blocked. */
function finishLine(t: Txn, sql: string, result: string, tone: Tone) {
  const waited = t.blockedLine !== null && t.waitNow > 0 ? ` · waited ${t.waitNow}` : "";
  if (t.blockedLine !== null) {
    t.lines[t.blockedLine] = { sql, result: result + waited, tone };
    t.blockedLine = null;
  } else {
    t.lines.push({ sql, result, tone });
  }
  t.waitNow = 0;
}

function exec(w: World, i: number) {
  const c = w.config;
  const t = w.txns[i];
  const op = PROGRAMS[c.strategy][t.pc];
  if (t.pc === 0 && t.blockedLine === null) {
    const begin = beginSql(c);
    if (begin)
      t.lines.push({
        sql: begin,
        result: t.attempt > 1 ? `attempt ${t.attempt}` : "",
        tone: "neutral",
      });
    else if (t.attempt > 1)
      t.lines.push({
        sql: "BEGIN;",
        result: `attempt ${t.attempt}`,
        tone: "neutral",
      });
  }
  if (t.snapshot === null) t.snapshot = w.commits;

  switch (op) {
    case "read": {
      const sql = readSql(c, false);
      let row: RowVersion;
      if (c.engine === "mysql" && c.strategy === "serializable") {
        // InnoDB SERIALIZABLE: a plain SELECT is run as SELECT … FOR SHARE, a locking read of the newest committed row.
        const got = acquire(w, i, "S", false, sql);
        if (got !== "granted") return;
        row = latest(w);
      } else {
        row = versionAt(w, t.snapshot);
      }
      t.read = { seats: row.seats, version: row.version };
      const shared = c.engine === "mysql" && c.strategy === "serializable" ? " · shared lock" : "";
      const ver = c.strategy === "optimistic" ? `, version ${row.version}` : "";
      if (row.seats <= 0) {
        finishLine(t, sql, `seats ${row.seats}${ver} → sold out`, "neutral");
        rollback(w, i, false, "sold out");
        return;
      }
      finishLine(t, sql, `seats ${row.seats}${ver}${shared}`, "primary");
      t.pc += 1;
      return;
    }
    case "read-for-update": {
      const sql = readSql(c, true);
      const got = acquire(w, i, "X", c.lockWait === "nowait", sql);
      if (got !== "granted") return;
      const row = latest(w);
      t.read = { seats: row.seats, version: row.version };
      if (row.seats <= 0) {
        finishLine(t, sql, `seats ${row.seats} → sold out`, "neutral");
        rollback(w, i, false, "sold out");
        return;
      }
      finishLine(t, sql, `seats ${row.seats} · row locked`, "primary");
      t.pc += 1;
      return;
    }
    case "update": {
      const sql = updateSql(c, t);
      const got = acquire(w, i, "X", false, sql);
      if (got !== "granted") return;
      finishUpdate(w, i, sql);
      return;
    }
    case "commit": {
      commit(w, i);
      return;
    }
  }
}

function holds(w: World, i: number, mode: LockMode): boolean {
  if (!w.lock || !w.lock.holders.includes(i)) return false;
  return mode === "S" || w.lock.mode === "X";
}

function grantable(w: World, i: number, mode: LockMode): boolean {
  if (!w.lock) return true;
  const others = w.lock.holders.filter((h) => h !== i);
  if (mode === "X") return others.length === 0;
  return w.lock.mode === "S";
}

function grant(w: World, i: number, mode: LockMode) {
  if (!w.lock) w.lock = { mode, holders: [i] };
  else if (mode === "X") w.lock = { mode: "X", holders: [i] };
  else if (!w.lock.holders.includes(i)) w.lock.holders.push(i);
}

/**
 * Takes the row lock in `mode` for transaction `i`. Returns "granted" (the statement goes on),
 * "blocked" (it waits), or "failed" (NOWAIT, or chosen as a deadlock victim: rolled back).
 */
function acquire(w: World, i: number, mode: LockMode, nowait: boolean, sql: string): "granted" | "blocked" | "failed" {
  const t = w.txns[i];
  if (holds(w, i, mode)) return "granted";
  // A new request queues behind earlier waiters, so a stream of readers can't starve a writer.
  const queued = w.queue.some((q) => q.txn === i);
  // A holder upgrading its own lock doesn't queue behind waiters that are waiting for it.
  if (!queued && grantable(w, i, mode) && (w.queue.length === 0 || (w.lock?.holders.includes(i) ?? false))) {
    grant(w, i, mode);
    return "granted";
  }
  const holders = (w.lock?.holders ?? []).filter((h) => h !== i);
  const who = holders.map((h) => w.txns[h].name).join(", ") || w.queue.map((q) => w.txns[q.txn].name).join(", ");
  if (nowait) {
    const msg =
      w.config.engine === "postgres"
        ? `55P03: could not obtain lock on row in relation "shows"`
        : `error: ${who} holds the lock and NOWAIT is set`;
    finishLine(t, sql, msg, "failure");
    event(w, i, `${t.name}: row busy (NOWAIT), retries`, "failure");
    rollback(w, i, true, "NOWAIT");
    return "failed";
  }
  if (!queued) w.queue.push({ txn: i, mode });
  t.status = "waiting";
  t.lines.push({ sql, result: `waits for ${who}…`, tone: "side" });
  t.blockedLine = t.lines.length - 1;
  refreshWaits(w);
  event(w, i, `${t.name} waits for ${who}`, "side");
  if (inCycle(w, i)) {
    w.deadlocks += 1;
    const msg = w.config.engine === "mysql" ? "ERROR 1213: deadlock, rolled back" : "40P01: deadlock detected";
    finishLine(t, sql, msg, "failure");
    event(w, i, `deadlock: ${t.name} rolled back`, "failure");
    rollback(w, i, true, "deadlock");
    return "failed";
  }
  return "blocked";
}

/** Each waiter waits for the transactions holding the lock now. */
function refreshWaits(w: World) {
  for (const q of w.queue) {
    const t = w.txns[q.txn];
    t.waitingFor = (w.lock?.holders ?? []).filter((h) => h !== q.txn);
  }
}

/** Whether transaction `start` waits, through a chain of waits, for itself. */
function inCycle(w: World, start: number): boolean {
  const seen = new Set<number>();
  const stack = [...w.txns[start].waitingFor];
  while (stack.length) {
    const j = stack.pop()!;
    if (j === start) return true;
    if (seen.has(j)) continue;
    seen.add(j);
    if (w.txns[j].status === "waiting") stack.push(...w.txns[j].waitingFor);
  }
  return false;
}

function finishUpdate(w: World, i: number, sql: string) {
  const c = w.config;
  const t = w.txns[i];
  const row = latest(w);
  const read = t.read ?? { seats: row.seats, version: row.version };

  if (c.engine === "postgres" && c.strategy === "serializable" && row.seq > (t.snapshot ?? 0)) {
    finishLine(t, sql, "40001: could not serialize access due to concurrent update", "failure");
    event(w, i, `${t.name}: serialization failure, retries`, "failure");
    rollback(w, i, true, "40001");
    return;
  }

  let seats: number;
  let version = row.version;
  switch (c.strategy) {
    case "atomic":
      if (row.seats <= 0) {
        finishLine(t, sql, "UPDATE 0 → sold out", "neutral");
        rollback(w, i, false, "sold out");
        return;
      }
      seats = row.seats - 1;
      break;
    case "for-update":
      seats = row.seats - 1;
      break;
    case "optimistic":
      if (row.version !== read.version) {
        finishLine(t, sql, `UPDATE 0: version is now ${row.version}`, "failure");
        event(w, i, `${t.name}: version conflict, retries`, "failure");
        rollback(w, i, true, "version conflict");
        return;
      }
      seats = read.seats - 1;
      version = read.version + 1;
      break;
    default:
      seats = read.seats - 1;
  }
  w.pending = { txn: i, seats, version };
  const stale = seats !== row.seats - 1;
  t.overwrote = stale;
  t.pc += 1;
  if (stale) {
    finishLine(t, sql, `UPDATE 1: ${row.by}’s update is lost`, "failure");
    event(w, i, `${t.name} overwrote ${row.by}’s update`, "failure");
  } else {
    finishLine(t, sql, `UPDATE 1 (not committed)`, "primary");
  }
}

function commit(w: World, i: number) {
  const t = w.txns[i];
  if (w.pending?.txn === i) {
    w.commits += 1;
    w.history.push({
      seq: w.commits,
      seats: w.pending.seats,
      version: w.pending.version,
      by: t.name,
    });
    w.pending = null;
  }
  t.status = "booked";
  t.lines.push({
    sql: COMMIT_SQL,
    result: "booked",
    tone: t.overwrote ? "failure" : "success",
  });
  event(w, i, `${t.name} booked a seat`, t.overwrote ? "failure" : "success");
  release(w, i);
}

/** Ends the attempt: undoes its write and frees its locks, then either retries or stops. */
function rollback(w: World, i: number, retry: boolean, why: string) {
  const t = w.txns[i];
  if (w.pending?.txn === i) w.pending = null;
  w.queue = w.queue.filter((q) => q.txn !== i);
  t.waitingFor = [];
  t.blockedLine = null;
  t.waitNow = 0;
  t.overwrote = false;
  if (!retry) {
    t.status = "sold-out";
    event(w, i, `${t.name}: sold out`, "neutral");
  } else if (t.attempt >= MAX_ATTEMPTS) {
    t.status = "gave-up";
    t.lines.push({
      sql: "ROLLBACK;",
      result: `gave up: ${why}`,
      tone: "failure",
    });
    event(w, i, `${t.name} gave up`, "failure");
  } else {
    t.retries += 1;
    t.attempt += 1;
    t.pc = 0;
    t.read = null;
    t.snapshot = null;
    t.status = "ready";
  }
  release(w, i);
}

function release(w: World, i: number) {
  if (w.lock) {
    const holders = w.lock.holders.filter((h) => h !== i);
    w.lock = holders.length ? { mode: w.lock.mode, holders } : null;
  }
  w.queue = w.queue.filter((q) => q.txn !== i);
  grantWaiters(w);
}

/** Grants the lock to waiters at the head of the queue, in order, and completes their blocked statements. */
function grantWaiters(w: World) {
  for (let guard = 0; guard < 1000 && w.queue.length > 0; guard++) {
    const head = w.queue[0];
    if (!grantable(w, head.txn, head.mode)) break;
    w.queue.shift();
    grant(w, head.txn, head.mode);
    const t = w.txns[head.txn];
    t.status = "ready";
    t.waitingFor = [];
    refreshWaits(w);
    // The blocked statement returns now, as soon as the lock is free.
    exec(w, head.txn);
  }
  refreshWaits(w);
}

// ---- outcome ----------------------------------------------------------------------------------

export type Outcome = {
  booked: number;
  seatsLeft: number;
  /** Bookings beyond the seats there were. */
  oversold: number;
  /** Decrements that vanished: seats left minus what the bookings should have left. */
  lostUpdates: number;
  retries: number;
  deadlocks: number;
  soldOut: number;
  gaveUp: number;
  /** Seats still free while some buyer gave up. */
  unsold: number;
  /** The longest any one buyer spent waiting for locks, in steps. */
  maxWait: number;
  /** Statements run so far. */
  steps: number;
  done: boolean;
};

export function outcome(w: World): Outcome {
  const booked = w.txns.filter((t) => t.status === "booked").length;
  const seatsLeft = latest(w).seats;
  const gaveUp = w.txns.filter((t) => t.status === "gave-up").length;
  return {
    booked,
    seatsLeft,
    oversold: Math.max(0, booked - w.config.seats),
    lostUpdates: Math.max(0, seatsLeft - (w.config.seats - booked)),
    retries: w.txns.reduce((s, t) => s + t.retries, 0),
    deadlocks: w.deadlocks,
    soldOut: w.txns.filter((t) => t.status === "sold-out").length,
    gaveUp,
    unsold: gaveUp > 0 ? Math.max(0, seatsLeft) : 0,
    maxWait: w.txns.reduce((m, t) => Math.max(m, t.waitTotal), 0),
    steps: w.tick,
    done: isDone(w),
  };
}

/**
 * Write-ahead log: one ₹500 transfer committed four ways (scripted runs of frames showing memory,
 * the log and the data files across a crash), group commit as a small commit simulation, and the
 * checkpoint dial as an hour of data-file writes.
 * Pure: the page steps through the frames and reads the numbers these functions return.
 */

export const RUNS = ["no-log", "wal", "ack-early", "crash-mid"] as const;
export type WalRun = (typeof RUNS)[number];

export type AccountId = "A" | "B";
/** One account's page: the balance it holds and the LSN of the last change applied to it. */
export type Page = { id: AccountId; balance: number; lsn: number };

/**
 * cached: appended with write(), only in the OS page cache. durable: fsynced. lost: was cached
 * when the power went. torn: half-written at the crash (bad checksum). truncated: cut off by recovery.
 */
export type RecordState = "cached" | "durable" | "lost" | "torn" | "truncated";
export type LogRecord = { lsn: number; kind: "checkpoint" | "update" | "commit" | "undo"; text: string; state: RecordState };

export type Phase = "running" | "crashed" | "recovering" | "done";
export type Client = "idle" | "waiting" | "ok" | "dropped";
export type Tone = "success" | "failure";

export type WalFrame = {
  phase: Phase;
  /** Short label for the step, e.g. "fsync the log". */
  step: string;
  caption: string;
  /** The buffer pool; null while the machine is down. */
  memory: Page[] | null;
  disk: Page[];
  log: LogRecord[];
  client: Client;
  /** What this step touched, as "mem:A", "disk:B" or "log:103", so the visual can outline it. */
  changed: string[];
  outcome: { tone: Tone; text: string } | null;
};

export const START = { A: 1000, B: 200 } as const;
export const TRANSFER = 500;
export const TOTAL = START.A + START.B;

/** Records a run one step at a time, each step starting from the state the last one left. */
class Run {
  memory: Map<AccountId, Page> | null;
  disk = new Map<AccountId, Page>();
  log: LogRecord[] = [];
  client: Client = "idle";
  phase: Phase = "running";
  readonly frames: WalFrame[] = [];

  constructor(caption: string, opts: { withLog: boolean }) {
    const page = (id: AccountId, lsn: number): Page => ({ id, balance: START[id], lsn });
    this.disk.set("A", page("A", 90)).set("B", page("B", 90));
    this.memory = new Map([...this.disk].map(([id, p]) => [id, { ...p }]));
    if (opts.withLog) this.log.push({ lsn: 100, kind: "checkpoint", text: "checkpoint", state: "durable" });
    this.push("Before the transfer", caption, []);
  }

  setMemory(id: AccountId, balance: number, lsn: number) {
    this.memory!.set(id, { id, balance, lsn });
  }
  writeDisk(id: AccountId) {
    this.disk.set(id, { ...this.memory!.get(id)! });
  }
  append(lsn: number, kind: LogRecord["kind"], text: string) {
    this.log.push({ lsn, kind, text, state: "cached" });
  }
  fsync() {
    for (const r of this.log) if (r.state === "cached") r.state = "durable";
  }
  /** The power fails: memory is gone, and so is every log record that was only in the page cache. */
  crash() {
    this.memory = null;
    // A client still waiting for its answer never gets one.
    if (this.client === "waiting") this.client = "dropped";
    for (const r of this.log) if (r.state === "cached") r.state = "lost";
    this.phase = "crashed";
  }
  /** Restart: the buffer pool is refilled from the data files, which are all that survived. */
  restart() {
    this.memory = new Map([...this.disk].map(([id, p]) => [id, { ...p }]));
    this.phase = "recovering";
  }
  record(lsn: number): LogRecord {
    return this.log.find((r) => r.lsn === lsn)!;
  }

  push(step: string, caption: string, changed: string[], outcome: WalFrame["outcome"] = null) {
    const pages = (m: Map<AccountId, Page>) => (["A", "B"] as const).map((id) => ({ ...m.get(id)! }));
    this.frames.push({
      phase: this.phase,
      step,
      caption,
      memory: this.memory ? pages(this.memory) : null,
      disk: pages(this.disk),
      log: this.log.map((r) => ({ ...r })),
      client: this.client,
      changed,
      outcome,
    });
  }
}

const rupees = (n: number) => `₹${n.toLocaleString("en-IN")}`;

/** No log: write the pages to the data files directly, and crash between the two. */
function noLog(): WalFrame[] {
  const run = new Run(`Move ${rupees(TRANSFER)} from A to B with no log: the database writes each changed page straight to its data file.`, {
    withLog: false,
  });
  run.client = "waiting";
  run.setMemory("A", START.A - TRANSFER, 91);
  run.setMemory("B", START.B + TRANSFER, 92);
  run.push("Change both pages in memory", "Debit A and credit B in memory. Nothing is durable yet, so the client can’t be told OK.", ["mem:A", "mem:B"]);
  run.writeDisk("A");
  run.push(
    "Write page A + fsync",
    "Seek to A’s page in the data file, write it, fsync. One random write; B’s page is somewhere else entirely.",
    ["disk:A"],
  );
  run.crash();
  run.push("Power fails", "The power fails before B’s page is written. Memory is gone.", []);
  run.restart();
  run.phase = "done";
  run.push(
    "Restart",
    "The data files are all there is: A was debited, B never credited. No ordering of two page writes makes them atomic.",
    ["disk:A", "disk:B"],
    { tone: "failure", text: `${rupees(TRANSFER)} vanished: A + B = ${rupees(TOTAL - TRANSFER)}, not ${rupees(TOTAL)}. And a page half-written at the crash (a torn page) would be worse.` },
  );
  return run.frames;
}

/** The WAL path: change memory, append, fsync the log (the commit point), ack, crash, then REDO. */
function wal(): WalFrame[] {
  const run = new Run(`Move ${rupees(TRANSFER)} from A to B with a write-ahead log. The last checkpoint (LSN 100) says the data files are complete up to there.`, {
    withLog: true,
  });
  run.client = "waiting";
  run.setMemory("A", START.A - TRANSFER, 101);
  run.setMemory("B", START.B + TRANSFER, 102);
  run.append(101, "update", `T1: A ${START.A} → ${START.A - TRANSFER}`);
  run.append(102, "update", `T1: B ${START.B} → ${START.B + TRANSFER}`);
  run.push(
    "Change memory + append to the log",
    "Change both pages in memory and append a record for each change. write() has put them in the OS page cache: not durable.",
    ["mem:A", "mem:B", "log:101", "log:102"],
  );
  run.append(103, "commit", "T1: commit");
  run.fsync();
  run.push(
    "Append commit + fsync the log",
    "Append T1’s commit record and fsync the log: one sequential write. The moment it’s durable, T1 is committed.",
    ["log:101", "log:102", "log:103"],
  );
  run.client = "ok";
  run.push("Ack the client", "Only now is the client told OK. The data files still hold the old balances, and that’s fine.", []);
  run.crash();
  run.push("Power fails", "The power fails before any checkpoint wrote the pages. Memory is gone; the data files are stale.", []);
  run.restart();
  run.push(
    "Restart: analysis",
    "Read the log forward from the checkpoint at LSN 100: T1 has a commit record, so its changes must survive.",
    ["log:101", "log:102", "log:103"],
  );
  run.setMemory("A", START.A - TRANSFER, 101);
  run.setMemory("B", START.B + TRANSFER, 102);
  run.phase = "done";
  run.push(
    "REDO",
    "Each page’s LSN (90) is older than the record, so replay it: A = 500, B = 700. Replaying again would skip both, since the page LSN would already match.",
    ["mem:A", "mem:B"],
    { tone: "success", text: `The acknowledged transfer survived: A + B = ${rupees(TOTAL)}. The pages reach the data files at the next checkpoint.` },
  );
  return run.frames;
}

/** Ack before fsync (Redis AOF everysec, Postgres synchronous_commit = off): fast, and can lose an OK’d write. */
function ackEarly(): WalFrame[] {
  const run = new Run(
    `Move ${rupees(TRANSFER)} from A to B, telling the client OK before the log is fsynced: Redis’s AOF on everysec, or Postgres with synchronous_commit = off.`,
    { withLog: true },
  );
  run.client = "waiting";
  run.setMemory("A", START.A - TRANSFER, 101);
  run.setMemory("B", START.B + TRANSFER, 102);
  run.append(101, "update", `T1: A ${START.A} → ${START.A - TRANSFER}`);
  run.append(102, "update", `T1: B ${START.B} → ${START.B + TRANSFER}`);
  run.append(103, "commit", "T1: commit");
  run.push("Change memory + append", "Apply the change in memory and append it to the log buffer. Nothing is fsynced.", [
    "mem:A",
    "mem:B",
    "log:101",
    "log:102",
    "log:103",
  ]);
  run.client = "ok";
  run.push("Ack the client", "The client is told OK now; the fsync will happen within the next second.", []);
  run.crash();
  run.push(
    "Power fails",
    "The power fails before that fsync. The three records were only in the page cache, so they’re gone with the memory.",
    ["log:101", "log:102", "log:103"],
  );
  run.restart();
  run.phase = "done";
  run.push(
    "Restart: replay",
    "Replay from the checkpoint finds nothing after LSN 100. The data files still hold A = 1,000, B = 200.",
    ["mem:A", "mem:B"],
    { tone: "failure", text: "The client was told OK and the transfer never happened: up to a second of acknowledged writes can go this way." },
  );
  return run.frames;
}

/**
 * Recovery with work in flight: T1 committed; T2 (B pays A ₹300) had one change durable (fsynced
 * by another transaction’s commit) and its page flushed early, and its second record was torn by
 * the crash. Recovery truncates the torn tail, REDOes everything, then UNDOes T2.
 */
function crashMid(): WalFrame[] {
  const t2 = 300;
  const run = new Run("T1 moves ₹500 from A to B and commits. Then T2 starts: B pays ₹300 back to A.", { withLog: true });
  run.setMemory("A", START.A - TRANSFER, 101);
  run.setMemory("B", START.B + TRANSFER, 102);
  run.append(101, "update", `T1: A ${START.A} → ${START.A - TRANSFER}`);
  run.append(102, "update", `T1: B ${START.B} → ${START.B + TRANSFER}`);
  run.append(103, "commit", "T1: commit");
  run.fsync();
  run.client = "ok";
  run.push("T1 commits", "T1’s records and commit are fsynced, and its client is told OK. The data files still hold the old balances.", [
    "mem:A",
    "mem:B",
    "log:103",
  ]);
  run.client = "waiting";
  run.setMemory("B", START.B + TRANSFER - t2, 104);
  run.append(104, "update", `T2: B ${START.B + TRANSFER} → ${START.B + TRANSFER - t2}`);
  run.fsync();
  run.push(
    "T2 debits B",
    "T2 debits B. Another transaction’s commit fsyncs the log, carrying T2’s record with it: durable, though T2 hasn’t committed.",
    ["mem:B", "log:104"],
  );
  run.writeDisk("B");
  run.push(
    "Page B flushed early",
    "The buffer pool needs room and writes B’s page to the data file. Allowed: the record for its change (LSN 104) is durable. Uncommitted data is now on disk.",
    ["disk:B"],
  );
  run.setMemory("A", START.A - TRANSFER + t2, 105);
  run.append(105, "update", `T2: A ${START.A - TRANSFER} → ${START.A - TRANSFER + t2}`);
  run.record(105).state = "torn";
  run.crash();
  run.push("Power fails mid-write", "T2 credits A, and the power fails while its log record is being written: half of it reached the disk.", ["log:105"]);
  run.restart();
  run.record(105).state = "truncated";
  run.push(
    "Analysis",
    "Scan from the checkpoint. Record 105 fails its checksum: a torn tail is expected, so recovery stops there and truncates it. T1 has a commit record; T2 doesn’t.",
    ["log:105"],
  );
  run.setMemory("A", START.A - TRANSFER, 101);
  run.push(
    "REDO",
    "Replay every record whose LSN is newer than its page’s, committed or not. A (LSN 90) gets 101. B already reflects 104, so 102 and 104 are skipped.",
    ["mem:A"],
  );
  run.setMemory("B", START.B + TRANSFER, 106);
  run.append(106, "undo", `undo T2: B → ${START.B + TRANSFER}`);
  run.fsync();
  run.phase = "done";
  run.push(
    "UNDO",
    "T2 never committed, so roll it back: B returns to 700, and the undo is logged too, in case recovery itself crashes.",
    ["mem:B", "log:106"],
    { tone: "success", text: `T1 kept, T2 gone: A = ${rupees(START.A - TRANSFER)}, B = ${rupees(START.B + TRANSFER)}, A + B = ${rupees(TOTAL)}.` },
  );
  return run.frames;
}

export function walFrames(run: WalRun): WalFrame[] {
  switch (run) {
    case "no-log":
      return noLog();
    case "wal":
      return wal();
    case "ack-early":
      return ackEarly();
    case "crash-mid":
      return crashMid();
  }
}

// ── Group commit ─────────────────────────────────────────────────────────────────────────────

/** One fsync of the log. */
export const FSYNC_MS = 2;
export const COMMIT_WINDOW_MS = 1000;
/** Application work between one commit and the next, per client: 1–2.6 ms, so clients drift apart. */
export const thinkMs = (client: number) => 1 + ((client * 7) % 5) * 0.4;

export type Flush = { start: number; end: number; commits: number };
export type CommitStats = { commitsPerSec: number; fsyncsPerSec: number; meanLatencyMs: number; commitsPerFsync: number; flushes: Flush[] };

/**
 * `clients` connections each commit, wait for the fsync that makes their record durable, do some
 * work, and commit again, for one second. With group commit a flush takes every record waiting
 * when it starts; without, each commit gets its own flush, queued behind the others.
 */
export function simulateCommits(clients: number, grouped: boolean): CommitStats {
  const arrival = Array.from({ length: clients }, (_, i) => (i * thinkMs(i)) / clients);
  const flushes: Flush[] = [];
  let deviceFree = 0;
  let commits = 0;
  let latencyTotal = 0;
  for (;;) {
    const start = Math.max(deviceFree, Math.min(...arrival));
    if (start >= COMMIT_WINDOW_MS) break;
    const ready = arrival.map((t, i) => ({ t, i })).filter((a) => a.t <= start);
    const batch = grouped ? ready : [ready.reduce((a, b) => (b.t < a.t ? b : a))];
    const end = start + FSYNC_MS;
    for (const { t, i } of batch) {
      latencyTotal += end - t;
      arrival[i] = end + thinkMs(i);
    }
    commits += batch.length;
    flushes.push({ start, end, commits: batch.length });
    deviceFree = end;
  }
  const perSec = 1000 / COMMIT_WINDOW_MS;
  return {
    commitsPerSec: Math.round(commits * perSec),
    fsyncsPerSec: Math.round(flushes.length * perSec),
    meanLatencyMs: latencyTotal / commits,
    commitsPerFsync: commits / flushes.length,
    flushes,
  };
}

// ── Checkpoints ──────────────────────────────────────────────────────────────────────────────

export const CHECKPOINT_INTERVALS = [1, 5, 15, 30] as const;
export type CheckpointInterval = (typeof CHECKPOINT_INTERVALS)[number];
export const HOUR_MIN = 60;
/** Distinct pages dirtied per minute, until every hot page is dirty. */
export const DIRTY_GB_PER_MIN = 0.5;
/** The pages the workload keeps changing; a checkpoint never has more than this to write. */
export const HOT_SET_GB = 4;
/** How much log the workload generates, and how fast recovery replays it. */
export const WAL_GB_PER_MIN = 1;
export const REPLAY_GB_PER_SEC = 0.1;
/** Postgres’s default checkpoint_completion_target: spread the writes over 90% of the interval. */
export const SPREAD_FRACTION = 0.9;

export type CheckpointHour = {
  /** Data-file writes in each minute of the hour, in GB. */
  perMinute: number[];
  totalGb: number;
  peakGbPerMin: number;
  /** Worst case: a crash just before a checkpoint completes replays from the previous one. */
  worstRecoverySec: number;
};

/**
 * One hour of checkpoints every `interval` minutes. Each writes every page dirtied since the last
 * (a hot page changed fifty times is still written once), either in one burst or spread out.
 */
export function checkpointHour(interval: CheckpointInterval, spread: boolean): CheckpointHour {
  const perMinute = Array<number>(HOUR_MIN).fill(0);
  const dirty = Math.min(HOT_SET_GB, interval * DIRTY_GB_PER_MIN);
  const spreadOver = spread ? Math.max(1, Math.round(interval * SPREAD_FRACTION)) : 1;
  for (let at = 0; at < HOUR_MIN; at += interval) {
    for (let m = 0; m < spreadOver; m++) perMinute[at + m] += dirty / spreadOver;
  }
  const logMinutes = interval * (spread ? 1 + SPREAD_FRACTION : 1);
  return {
    perMinute,
    totalGb: perMinute.reduce((a, b) => a + b, 0),
    peakGbPerMin: Math.max(...perMinute),
    worstRecoverySec: (logMinutes * WAL_GB_PER_MIN) / REPLAY_GB_PER_SEC,
  };
}

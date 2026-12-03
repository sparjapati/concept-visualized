/**
 * Redis's single execution thread, three ways: two clients incrementing one counter (scripted runs
 * of frames, executed against a tiny Redis so the values are computed, not typed), one slow
 * command blocking every other client's GETs (a FIFO queue simulation), and four requests read,
 * executed and answered with and without I/O threads (a schedule of segments per thread).
 * Pure: the page steps through the frames and reads the numbers these functions return.
 */

/* ------------------------------------------------------------------------------------------------
 * Two clients, one counter
 * --------------------------------------------------------------------------------------------- */

export const RACES = ["get-set", "incr", "watch", "lua"] as const;
export type Race = (typeof RACES)[number];

export type ClientId = "A" | "B";
export const START_VALUE = 5;
/** Both clients add one, so a correct run ends here. */
export const EXPECTED = START_VALUE + 2;

export type LogEntry = { client: ClientId; text: string; reply: string; aborted?: boolean };
export type ClientView = { holds: string | null; last: string | null };
export type Tone = "success" | "failure";

export type RaceFrame = {
  step: string;
  caption: string;
  counter: number;
  clients: Record<ClientId, ClientView>;
  /** What the execution thread is running in this step, and who is queued behind it. */
  executing: { client: ClientId; text: string } | null;
  waiting: { client: ClientId; text: string }[];
  /** Every command the thread has run, in the order it ran them. */
  log: LogEntry[];
  /** What this step touched: "counter", "A", "B", or "log:<index>". */
  changed: string[];
  outcome: { tone: Tone; text: string } | null;
};

/** Just enough Redis to run these scripts: one key, and WATCH flags that a write makes dirty. */
class MiniRedis {
  counter = START_VALUE;
  private watching = new Map<ClientId, boolean>();

  get() {
    return this.counter;
  }
  set(by: ClientId, value: number) {
    this.counter = value;
    this.touch(by);
  }
  incr(by: ClientId) {
    this.set(by, this.counter + 1);
    return this.counter;
  }
  watch(client: ClientId) {
    this.watching.set(client, false);
  }
  /** Runs the queued SET only if nobody else wrote the key since WATCH; returns whether it ran. */
  exec(client: ClientId, value: number) {
    const dirty = this.watching.get(client);
    this.watching.delete(client);
    if (dirty !== false) return false;
    this.set(client, value);
    return true;
  }
  private touch(by: ClientId) {
    for (const c of this.watching.keys()) if (c !== by) this.watching.set(c, true);
  }
}

class RaceRun {
  readonly redis = new MiniRedis();
  readonly frames: RaceFrame[] = [];
  private log: LogEntry[] = [];
  private clients: Record<ClientId, ClientView> = { A: { holds: null, last: null }, B: { holds: null, last: null } };

  constructor(caption: string) {
    this.push("Before", caption, { changed: [] });
  }

  hold(client: ClientId, holds: string | null) {
    this.clients[client] = { ...this.clients[client], holds };
  }

  /** The thread runs one command to completion; it lands in the log and the client gets the reply. */
  run(client: ClientId, text: string, reply: string, aborted = false) {
    this.log.push({ client, text, reply, aborted });
    this.clients[client] = { ...this.clients[client], last: reply };
  }

  push(
    step: string,
    caption: string,
    opts: {
      changed: string[];
      executing?: RaceFrame["executing"];
      waiting?: RaceFrame["waiting"];
      outcome?: RaceFrame["outcome"];
    },
  ) {
    this.frames.push({
      step,
      caption,
      counter: this.redis.counter,
      clients: { A: { ...this.clients.A }, B: { ...this.clients.B } },
      executing: opts.executing ?? null,
      waiting: opts.waiting ?? [],
      log: this.log.map((e) => ({ ...e })),
      changed: opts.changed,
      outcome: opts.outcome ?? null,
    });
  }

  /** The changed-marker for the entry just added to the log. */
  get lastLog() {
    return `log:${this.log.length - 1}`;
  }

  finish(caption: string) {
    const ok = this.redis.counter === EXPECTED;
    this.push(ok ? "Both increments counted" : "An increment is lost", caption, {
      changed: ["counter"],
      outcome: ok
        ? { tone: "success", text: `counter = ${this.redis.counter}: both increments counted.` }
        : { tone: "failure", text: `counter = ${this.redis.counter}, not ${EXPECTED}: two clients added one each, and one increment vanished.` },
    });
  }
}

const INTRO = `counter is ${START_VALUE}. Clients A and B each want to add one, so it should end at ${EXPECTED}.`;
const SCRIPT = "EVAL incr.lua";

function getSet(): RaceFrame[] {
  const r = new RaceRun(`${INTRO} Each reads it with GET, adds one in application code, and writes it back with SET.`);
  const { redis } = r;

  const a = redis.get();
  r.run("A", "GET counter", String(a));
  r.hold("A", `${a}, will write ${a + 1}`);
  r.push("A: GET counter", `The thread runs A’s GET: ${a}. A now adds one in its own code, outside Redis.`, {
    executing: { client: "A", text: "GET counter" },
    changed: ["A", r.lastLog],
  });

  const b = redis.get();
  r.run("B", "GET counter", String(b));
  r.hold("B", `${b}, will write ${b + 1}`);
  r.push("B: GET counter", `While A is busy adding, B’s GET arrives and runs. It reads ${b} too: A hasn’t written anything yet.`, {
    executing: { client: "B", text: "GET counter" },
    changed: ["B", r.lastLog],
  });

  redis.set("A", a + 1);
  r.run("A", `SET counter ${a + 1}`, "OK");
  r.hold("A", null);
  r.push(`A: SET counter ${a + 1}`, `A writes ${a + 1}. Correct so far: one increment.`, {
    executing: { client: "A", text: `SET counter ${a + 1}` },
    changed: ["A", "counter", r.lastLog],
  });

  redis.set("B", b + 1);
  r.run("B", `SET counter ${b + 1}`, "OK");
  r.hold("B", null);
  r.push(`B: SET counter ${b + 1}`, `B writes the ${b + 1} it computed from its stale read, over A’s ${a + 1}. Every command ran alone; the race was in the gap between B’s GET and its SET.`, {
    executing: { client: "B", text: `SET counter ${b + 1}` },
    changed: ["B", "counter", r.lastLog],
  });

  r.finish("Single-threading made each command atomic, not the GET-then-SET sequence. The fix is a command, transaction or script that covers the whole read-add-write.");
  return r.frames;
}

function incr(): RaceFrame[] {
  const r = new RaceRun(`${INTRO} This time each sends one command: INCR counter.`);
  const { redis } = r;

  r.push("Both INCRs arrive at once", "Both requests land at the same instant. There’s one execution thread, so one runs and the other waits in line.", {
    waiting: [
      { client: "A", text: "INCR counter" },
      { client: "B", text: "INCR counter" },
    ],
    changed: ["A", "B"],
  });

  const a = redis.incr("A");
  r.run("A", "INCR counter", String(a));
  r.push("A: INCR counter", `A’s INCR reads ${a - 1}, adds one and writes ${a}, all inside one command. B’s request can’t start until it’s done.`, {
    executing: { client: "A", text: "INCR counter" },
    waiting: [{ client: "B", text: "INCR counter" }],
    changed: ["A", "counter", r.lastLog],
  });

  const b = redis.incr("B");
  r.run("B", "INCR counter", String(b));
  r.push("B: INCR counter", `Now B’s INCR runs, and reads the ${b - 1} A left: ${b - 1} + 1 = ${b}. There was no gap to race in.`, {
    executing: { client: "B", text: "INCR counter" },
    changed: ["B", "counter", r.lastLog],
  });

  r.finish("Read, add and write happen inside one command, and the thread never runs two commands at once. No lock was needed anywhere.");
  return r.frames;
}

function watch(): RaceFrame[] {
  const r = new RaceRun(`${INTRO} Each WATCHes the key, reads it, then writes inside MULTI/EXEC: the EXEC aborts if someone else wrote the key since the WATCH.`);
  const { redis } = r;

  redis.watch("A");
  const a = redis.get();
  r.run("A", "WATCH + GET counter", String(a));
  r.hold("A", `${a}, will write ${a + 1}`);
  r.push("A: WATCH, GET", `A starts watching counter and reads ${a}.`, {
    executing: { client: "A", text: "WATCH + GET counter" },
    changed: ["A", r.lastLog],
  });

  redis.watch("B");
  const b = redis.get();
  r.run("B", "WATCH + GET counter", String(b));
  r.hold("B", `${b}, will write ${b + 1}`);
  r.push("B: WATCH, GET", `B does the same and also reads ${b}: the same stale read as plain GET and SET.`, {
    executing: { client: "B", text: "WATCH + GET counter" },
    changed: ["B", r.lastLog],
  });

  redis.exec("A", a + 1);
  r.run("A", `MULTI · SET counter ${a + 1} · EXEC`, "OK");
  r.hold("A", null);
  r.push("A: EXEC succeeds", `Nobody touched counter since A’s WATCH, so A’s transaction runs and writes ${a + 1}. That write marks B’s WATCH as broken.`, {
    executing: { client: "A", text: `EXEC (SET counter ${a + 1})` },
    changed: ["A", "counter", r.lastLog],
  });

  const ran = redis.exec("B", b + 1);
  r.run("B", `MULTI · SET counter ${b + 1} · EXEC`, ran ? "OK" : "nil (aborted)", !ran);
  r.hold("B", "nothing: must retry");
  r.push("B: EXEC aborts", `counter changed after B’s WATCH, so EXEC returns nil and the SET never runs. The stale ${b + 1} doesn’t land.`, {
    executing: { client: "B", text: `EXEC (SET counter ${b + 1})` },
    changed: ["B", r.lastLog],
  });

  redis.watch("B");
  const b2 = redis.get();
  r.run("B", "WATCH + GET counter", String(b2));
  r.hold("B", `${b2}, will write ${b2 + 1}`);
  r.push("B retries: WATCH, GET", `B starts over and reads the fresh value, ${b2}.`, {
    executing: { client: "B", text: "WATCH + GET counter" },
    changed: ["B", r.lastLog],
  });

  redis.exec("B", b2 + 1);
  r.run("B", `MULTI · SET counter ${b2 + 1} · EXEC`, "OK");
  r.hold("B", null);
  r.push("B: EXEC succeeds", `No one wrote counter this time, so B’s transaction runs and writes ${b2 + 1}.`, {
    executing: { client: "B", text: `EXEC (SET counter ${b2 + 1})` },
    changed: ["B", "counter", r.lastLog],
  });

  r.finish("Correct, at the cost of a retry. Under heavy contention on one key, clients can retry over and over.");
  return r.frames;
}

function lua(): RaceFrame[] {
  const r = new RaceRun(`${INTRO} Each sends a Lua script that does the GET, the add and the SET inside Redis.`);
  const { redis } = r;

  r.push("Both scripts arrive at once", "Both EVALs land at the same instant. A script runs on the execution thread like one big command, so one waits.", {
    waiting: [
      { client: "A", text: SCRIPT },
      { client: "B", text: SCRIPT },
    ],
    changed: ["A", "B"],
  });

  const a = redis.get();
  redis.set("A", a + 1);
  r.run("A", `${SCRIPT}: GET ${a}, SET ${a + 1}`, String(a + 1));
  r.push("A’s script runs", `A’s script reads ${a} and writes ${a + 1} with nothing in between: B’s script waits for the whole thing.`, {
    executing: { client: "A", text: SCRIPT },
    waiting: [{ client: "B", text: SCRIPT }],
    changed: ["A", "counter", r.lastLog],
  });

  const b = redis.get();
  redis.set("B", b + 1);
  r.run("B", `${SCRIPT}: GET ${b}, SET ${b + 1}`, String(b + 1));
  r.push("B’s script runs", `B’s script reads the ${b} A left and writes ${b + 1}.`, {
    executing: { client: "B", text: SCRIPT },
    changed: ["B", "counter", r.lastLog],
  });

  r.finish("Read, decide and write as one unit, with no retries. The cost: every other client waits while a script runs, so scripts must be short.");
  return r.frames;
}

export function raceFrames(race: Race): RaceFrame[] {
  switch (race) {
    case "get-set":
      return getSet();
    case "incr":
      return incr();
    case "watch":
      return watch();
    case "lua":
      return lua();
  }
}

/* ------------------------------------------------------------------------------------------------
 * One slow command blocks everyone
 * --------------------------------------------------------------------------------------------- */

export const SLOW_JOBS = ["none", "keys", "scan"] as const;
export type SlowJob = (typeof SLOW_JOBS)[number];

/** The Redis docs’ figure: an entry-level laptop walks a million keys in about 40 ms. */
export const MS_PER_MILLION_KEYS = 40;
export const GET_MS = 0.01;
export const APP_CLIENTS = 4;
/** Each app client sends a GET this often, staggered so the arrivals spread out. */
export const GET_EVERY_MS = 10;
/** The admin’s slow job starts here. */
export const JOB_AT_MS = 20;
export const SCAN_COUNT = 1000;
/** Between SCAN calls the admin client waits a network round trip for the reply. */
export const RTT_MS = 0.2;
/** The window always runs past the slow job’s end by this much, so the recovery shows. */
const TAIL_MS = 30;
const MIN_WINDOW_MS = 120;

/** One stretch of the execution thread’s time. */
export type Busy = { from: number; to: number; kind: "get" | "keys" | "scan" };
export type GetResult = { client: number; at: number; start: number; waitMs: number };

export type BlockingResult = {
  windowMs: number;
  busy: Busy[];
  gets: GetResult[];
  /** When the admin’s job started and when its last reply came back; null with no job. */
  job: { from: number; to: number; calls: number } | null;
  worstWaitMs: number;
  /** GETs that waited more than 1 ms for the thread. */
  delayed: number;
};

/** Execution cost of walking `keys` keys, in ms. */
export const walkMs = (keys: number) => (keys / 1_000_000) * MS_PER_MILLION_KEYS;

/**
 * A FIFO execution thread serving four app clients’ GETs while an admin runs KEYS * (one command
 * walking every key) or SCAN (a cursor walking SCAN_COUNT keys per call, one round trip apart).
 */
export function blocking(job: SlowJob, keys: number): BlockingResult {
  // The same window for every job at this key count, sized to the longest one (SCAN: every
  // call’s work plus a round trip between calls), so switching jobs keeps the time axis fixed.
  const scanSpan = walkMs(keys) + Math.ceil(keys / SCAN_COUNT) * RTT_MS;
  const windowMs = Math.max(MIN_WINDOW_MS, Math.ceil(JOB_AT_MS + scanSpan + TAIL_MS));

  type Arrival = { at: number; client: number };
  const arrivals: Arrival[] = [];
  for (let c = 0; c < APP_CLIENTS; c++) {
    for (let t = (c * GET_EVERY_MS) / APP_CLIENTS + 1; t < windowMs; t += GET_EVERY_MS) arrivals.push({ at: t, client: c });
  }
  arrivals.sort((x, y) => x.at - y.at);

  const busy: Busy[] = [];
  const gets: GetResult[] = [];
  let free = 0;
  let next = 0;
  let adminAt: number | null = job === "none" ? null : JOB_AT_MS;
  let remaining = keys;
  let jobEnd = 0;
  let made = 0;

  // A request that arrived earlier runs first; at a tie the app client’s GET goes first.
  while (next < arrivals.length || adminAt !== null) {
    const get = arrivals[next];
    if (get && (adminAt === null || get.at <= adminAt)) {
      const start = Math.max(get.at, free);
      free = start + GET_MS;
      busy.push({ from: start, to: free, kind: "get" });
      gets.push({ client: get.client, at: get.at, start, waitMs: start - get.at });
      next++;
      continue;
    }
    const start = Math.max(adminAt!, free);
    const batch = job === "keys" ? remaining : Math.min(SCAN_COUNT, remaining);
    free = start + walkMs(batch);
    busy.push({ from: start, to: free, kind: job === "keys" ? "keys" : "scan" });
    remaining -= batch;
    made++;
    jobEnd = free;
    adminAt = remaining > 0 ? free + RTT_MS : null;
  }

  return {
    windowMs,
    busy,
    gets,
    job: job === "none" ? null : { from: JOB_AT_MS, to: jobEnd, calls: made },
    worstWaitMs: Math.max(0, ...gets.map((g) => g.waitMs)),
    delayed: gets.filter((g) => g.waitMs > 1).length,
  };
}

/* ------------------------------------------------------------------------------------------------
 * I/O threads: reading and replying in parallel, executing one at a time
 * --------------------------------------------------------------------------------------------- */

export const IO_REQUESTS = ["GET a", "GET b", "SET c 1", "INCR d"] as const;
/** Illustrative costs in time units: socket reads and writes dominate; running the command is cheap. */
export const READ_UNITS = 3;
export const EXEC_UNITS = 1;
export const WRITE_UNITS = 3;

export type Phase = "read" | "exec" | "write";
export type Segment = { lane: number; request: number; phase: Phase; from: number; to: number };
export type IoSchedule = { lanes: number; segments: Segment[]; replyAt: number[]; total: number };

/**
 * Four requests ready at once. With one thread, the main thread reads, parses and runs each in
 * turn, then writes every reply. With I/O threads, reads and writes are shared across `threads`
 * lanes (the main thread takes a share too), but every execute still runs on lane 0, one at a time.
 */
export function ioSchedule(threads: number): IoSchedule {
  const n = IO_REQUESTS.length;
  const segments: Segment[] = [];
  const replyAt: number[] = [];

  if (threads <= 1) {
    let t = 0;
    for (let i = 0; i < n; i++) {
      segments.push({ lane: 0, request: i, phase: "read", from: t, to: t + READ_UNITS });
      t += READ_UNITS;
      segments.push({ lane: 0, request: i, phase: "exec", from: t, to: t + EXEC_UNITS });
      t += EXEC_UNITS;
    }
    for (let i = 0; i < n; i++) {
      segments.push({ lane: 0, request: i, phase: "write", from: t, to: t + WRITE_UNITS });
      t += WRITE_UNITS;
      replyAt.push(t);
    }
    return { lanes: 1, segments, replyAt, total: t };
  }

  // Reads fan out across the lanes, a lane taking its next request once its last read is done.
  const laneFree = Array<number>(threads).fill(0);
  const readDone: number[] = [];
  for (let i = 0; i < n; i++) {
    const lane = i % threads;
    const from = laneFree[lane];
    segments.push({ lane, request: i, phase: "read", from, to: from + READ_UNITS });
    laneFree[lane] = from + READ_UNITS;
    readDone.push(from + READ_UNITS);
  }
  // The main thread waits for every read, then runs the commands one at a time.
  let t = Math.max(...readDone);
  for (let i = 0; i < n; i++) {
    segments.push({ lane: 0, request: i, phase: "exec", from: t, to: t + EXEC_UNITS });
    t += EXEC_UNITS;
  }
  laneFree.fill(t);
  for (let i = 0; i < n; i++) {
    const lane = i % threads;
    const from = laneFree[lane];
    segments.push({ lane, request: i, phase: "write", from, to: from + WRITE_UNITS });
    laneFree[lane] = from + WRITE_UNITS;
    replyAt.push(from + WRITE_UNITS);
  }
  return { lanes: threads, segments, replyAt, total: Math.max(...laneFree) };
}

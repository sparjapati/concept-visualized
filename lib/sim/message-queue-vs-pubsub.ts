/**
 * Message queue vs pub/sub: the same six orders sent three ways, tick by tick. A queue with three
 * competing workers (one crashes before acking, so its message is redelivered), basic pub/sub with
 * three subscribers (one goes offline and misses messages), and a retained log with two consumer
 * groups (the offline one catches up from its offset). Plus how a queue absorbs a burst.
 * Pure: the page reads the frames and numbers these functions return.
 */

export const MODES = ["queue", "pubsub", "log"] as const;
export type Mode = (typeof MODES)[number];

/** Orders #1–#6, one sent per tick. */
export const MESSAGES = 6;

/* Queue: each order takes a worker 3 ticks; an unacked order reappears 4 ticks after it was taken. */
export const WORK_TICKS = 3;
export const VISIBILITY_TICKS = 4;
export const CRASH_TICK = 3;
export const RESTART_TICK = 7;
export const CRASHED_WORKER = "W2";

/* Pub/sub and log: the analytics consumer is offline for these ticks. */
export const OFFLINE_FROM = 3;
export const OFFLINE_UNTIL = 5;
/** How many messages a consumer that is behind can read from the log per tick. */
export const CATCH_UP_PER_TICK = 2;

export type Status = "idle" | "busy" | "offline" | "crashed";

export type ConsumerView = {
  id: string;
  label: string;
  /** The queue's workers share one group; each subscriber or consumer group is its own. */
  group: string;
  status: Status;
  /** The order it's working on (queue), unacked. */
  holding?: number;
  /** Orders it has finished (queue: acked) or received (pub/sub, log), in order. */
  done: number[];
  /** Orders published while it couldn't receive them, gone for good (pub/sub). */
  missed: number[];
};

export type BrokerItem = { id: number; state: "waiting" | "in-flight" | "kept" | "passing"; by?: string };

export type MqFrame = {
  tick: number;
  /** The order sent this tick. */
  sent?: number;
  /** What the broker holds after this tick. */
  broker: BrokerItem[];
  /** For the log: how far each group has read. */
  offsets?: { group: string; read: number }[];
  consumers: ConsumerView[];
  caption: string;
};

const clone = (cs: ConsumerView[]): ConsumerView[] => cs.map((c) => ({ ...c, done: [...c.done], missed: [...c.missed] }));
const list = (ids: number[]) => ids.map((i) => `#${i}`).join(", ");

/* ------------------------------------------------------------------------------------------------
 * Queue: competing consumers, acks, a crash and a redelivery
 * --------------------------------------------------------------------------------------------- */

type QMsg = { id: number; takenBy?: string; visibleAt: number; acked: boolean; deliveries: number };
type QWorker = ConsumerView & { doneAt?: number };

function queueFrames(): MqFrame[] {
  const msgs: QMsg[] = [];
  const workers: QWorker[] = ["W1", "W2", "W3"].map((id) => ({ id, label: id, group: "workers", status: "idle", done: [], missed: [] }));
  const frames: MqFrame[] = [
    {
      tick: 0,
      broker: [],
      consumers: clone(workers),
      caption: "Three workers share one queue. Each order should be handled once, by whichever worker is free.",
    },
  ];

  for (let t = 1; ; t++) {
    const notes: string[] = [];
    let sent: number | undefined;
    if (t <= MESSAGES) {
      sent = t;
      msgs.push({ id: t, visibleAt: t, acked: false, deliveries: 0 });
    }
    for (const w of workers) {
      if (w.status === "busy" && w.doneAt === t) {
        const m = msgs.find((x) => x.id === w.holding)!;
        m.acked = true;
        w.done.push(m.id);
        notes.push(`${w.id} acks #${m.id}: only now is it deleted.`);
        Object.assign(w, { status: "idle", holding: undefined, doneAt: undefined });
      }
    }
    const crashed = workers.find((w) => w.id === CRASHED_WORKER)!;
    if (t === CRASH_TICK) {
      notes.push(`${crashed.id} crashes holding #${crashed.holding}, before acking. The broker can’t tell yet: #${crashed.holding} stays hidden until its visibility timeout.`);
      Object.assign(crashed, { status: "crashed", doneAt: undefined });
    }
    if (t === RESTART_TICK) {
      notes.push(`${crashed.id} restarts, its unfinished work lost.`);
      Object.assign(crashed, { status: "idle", holding: undefined });
    }
    for (const w of workers) {
      if (w.status !== "idle") continue;
      const m = msgs.find((x) => !x.acked && x.visibleAt <= t);
      if (!m) continue;
      const redelivery = m.deliveries > 0;
      Object.assign(m, { takenBy: w.id, visibleAt: t + VISIBILITY_TICKS, deliveries: m.deliveries + 1 });
      Object.assign(w, { status: "busy", holding: m.id, doneAt: t + WORK_TICKS });
      notes.push(
        redelivery
          ? `#${m.id}’s timeout ran out with no ack, so it’s redelivered, to ${w.id}. If ${CRASHED_WORKER} had already charged the card, this charges it again: at-least-once.`
          : `${w.id} takes #${m.id}.`,
      );
    }

    const pending = msgs.filter((m) => !m.acked);
    const waiting = pending.filter((m) => !(m.takenBy && m.visibleAt > t)).map((m) => m.id);
    if (waiting.length > 0) notes.push(`${list(waiting)} ${waiting.length === 1 ? "waits" : "wait"} in the queue: no worker is free.`);
    if (notes.length === 0) notes.push("Every worker is busy; nothing is waiting.");
    const finished = t >= MESSAGES && pending.length === 0;
    if (finished) {
      const twice = msgs.filter((m) => m.deliveries > 1).map((m) => m.id);
      notes.push(`All ${MESSAGES} orders done, each finished by one worker; ${list(twice)} was delivered twice.`);
    }
    frames.push({
      tick: t,
      sent,
      broker: pending.map((m) => (m.takenBy && m.visibleAt > t ? { id: m.id, state: "in-flight", by: m.takenBy } : { id: m.id, state: "waiting" })),
      consumers: clone(workers),
      caption: notes.join(" "),
    });
    if (finished) return frames;
  }
}

/* ------------------------------------------------------------------------------------------------
 * Basic pub/sub: every online subscriber gets a copy; an offline one misses it for good
 * --------------------------------------------------------------------------------------------- */

const offline = (t: number) => t >= OFFLINE_FROM && t < OFFLINE_UNTIL;

function pubsubFrames(): MqFrame[] {
  const subs: ConsumerView[] = [
    { id: "email", label: "Email", group: "email", status: "idle", done: [], missed: [] },
    { id: "analytics", label: "Analytics", group: "analytics", status: "idle", done: [], missed: [] },
    { id: "cache", label: "Cache", group: "cache", status: "idle", done: [], missed: [] },
  ];
  const frames: MqFrame[] = [
    { tick: 0, broker: [], consumers: clone(subs), caption: "Three services subscribe to one channel. Every order should reach all three." },
  ];
  for (let t = 1; t <= MESSAGES; t++) {
    const analytics = subs[1];
    analytics.status = offline(t) ? "offline" : "idle";
    for (const s of subs) (s.status === "offline" ? s.missed : s.done).push(t);
    const notes =
      t === OFFLINE_FROM
        ? `Analytics goes offline (a deploy). #${t} reaches Email and Cache; Analytics misses it, and nothing keeps a copy.`
        : offline(t)
          ? `#${t} reaches Email and Cache. Analytics misses this one too.`
          : t === OFFLINE_UNTIL
            ? `Analytics is back and receives #${t}, but nothing can give it ${list(analytics.missed)}: the channel stored nothing.`
            : `#${t} is copied to every subscriber at once.`;
    frames.push({
      tick: t,
      sent: t,
      broker: [{ id: t, state: "passing" }],
      consumers: clone(subs),
      caption: t === MESSAGES ? `${notes} Analytics ends with ${analytics.done.length} of ${MESSAGES} orders.` : notes,
    });
  }
  return frames;
}

/* ------------------------------------------------------------------------------------------------
 * A log with consumer groups: queue inside a group, pub/sub across groups, replay from an offset
 * --------------------------------------------------------------------------------------------- */

function logFrames(): MqFrame[] {
  // Orders are keyed by id: odd ids land in partition 0 (read by A), even ids in partition 1 (read by B).
  const consumers: ConsumerView[] = [
    { id: "A", label: "Worker A · partition 0", group: "workers", status: "idle", done: [], missed: [] },
    { id: "B", label: "Worker B · partition 1", group: "workers", status: "idle", done: [], missed: [] },
    { id: "analytics", label: "Analytics", group: "analytics", status: "idle", done: [], missed: [] },
  ];
  let analyticsRead = 0;
  const frames: MqFrame[] = [
    {
      tick: 0,
      broker: [],
      offsets: [
        { group: "workers", read: 0 },
        { group: "analytics", read: 0 },
      ],
      consumers: clone(consumers),
      caption: "Two consumer groups read one retained log. Workers split the orders between them; Analytics gets them all.",
    },
  ];
  for (let t = 1; ; t++) {
    const appended = Math.min(t, MESSAGES);
    const notes: string[] = [];
    if (t <= MESSAGES) {
      consumers[t % 2 === 1 ? 0 : 1].done.push(t);
      const reader = t % 2 === 1 ? "A" : "B";
      notes.push(t <= 2 ? `#${t} is appended and kept. ${reader} reads it: inside a group, each order goes to one consumer.` : `#${t} is appended; ${reader} reads it.`);
    }
    const analytics = consumers[2];
    if (offline(t)) {
      analytics.status = "offline";
      notes.push(t === OFFLINE_FROM ? `Analytics goes offline; its offset stays at ${analyticsRead}.` : `Analytics is still offline; the log keeps everything.`);
    } else {
      analytics.status = "idle";
      const reading: number[] = [];
      while (analyticsRead < appended && reading.length < CATCH_UP_PER_TICK) reading.push(++analyticsRead);
      analytics.done.push(...reading);
      if (reading.length > 1 || (reading.length === 1 && reading[0] !== t))
        notes.push(t === OFFLINE_UNTIL ? `Analytics is back, resumes from offset ${reading[0] - 1} and catches up on ${list(reading)}.` : `Analytics keeps catching up: ${list(reading)}.`);
      else if (reading.length === 1) notes.push("Analytics reads it too: every group gets every order.");
    }
    const finished = t >= MESSAGES && analyticsRead === MESSAGES;
    if (finished) notes.push(`Nothing missed: both groups have all ${MESSAGES}, and the log still holds them for any new group to replay.`);
    frames.push({
      tick: t,
      sent: t <= MESSAGES ? t : undefined,
      broker: Array.from({ length: appended }, (_, i) => ({ id: i + 1, state: "kept" as const })),
      offsets: [
        { group: "workers", read: appended },
        { group: "analytics", read: analyticsRead },
      ],
      consumers: clone(consumers),
      caption: notes.join(" "),
    });
    if (finished) return frames;
  }
}

export function mqFrames(mode: Mode): MqFrame[] {
  switch (mode) {
    case "queue":
      return queueFrames();
    case "pubsub":
      return pubsubFrames();
    case "log":
      return logFrames();
  }
}

/* ------------------------------------------------------------------------------------------------
 * The queue as a shock absorber
 * --------------------------------------------------------------------------------------------- */

/** A 10-second burst at BURST_RATE, then the usual BASE_RATE, against workers at WORKER_RATE each. */
export const BURST_SECONDS = 10;
export const BURST_RATE = 1_000;
export const BASE_RATE = 50;
export const WORKER_RATE = 100;
export const HORIZON_SECONDS = 60;
export const WORKER_COUNTS = [1, 2, 3, 5, 8, 10, 12] as const;

export type BurstResult = {
  capacity: number;
  /** Messages waiting at the end of each second. */
  depth: number[];
  peak: number;
  /** The first second the queue is empty again after the burst, or null if not within the horizon. */
  drainedAt: number | null;
  /** How long the last message of the burst waits: the peak backlog over the drain rate. */
  worstWaitSeconds: number;
};

export function burst(workers: number): BurstResult {
  const capacity = workers * WORKER_RATE;
  const depth: number[] = [];
  let q = 0;
  for (let s = 0; s < HORIZON_SECONDS; s++) {
    const arrivals = s < BURST_SECONDS ? BURST_RATE : BASE_RATE;
    q = Math.max(0, q + arrivals - capacity);
    depth.push(q);
  }
  const peak = Math.max(...depth);
  const after = depth.findIndex((d, s) => s >= BURST_SECONDS - 1 && d === 0);
  return { capacity, depth, peak, drainedAt: after === -1 ? null : after + 1, worstWaitSeconds: peak / capacity };
}

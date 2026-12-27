/**
 * A windowed count over one user's app taps, run the way a stream processor does it: events are
 * handled in arrival (processing-time) order, a bounded-out-of-orderness watermark trails the
 * largest event time seen, windows fire when the watermark (or, in processing time, the clock)
 * passes their end, and late events are added and re-fired within the allowed lateness, else
 * dropped or sent to a side output. All times are in seconds and illustrative.
 *
 * Conventions match Flink's: a window is [start, end); with Flink's watermark of
 * `maxTimestamp - delay - 1 ms` and its window max timestamp of `end - 1 ms`, "fires when
 * watermark ≥ end" and "expired when end + lateness ≤ watermark" below are the same conditions
 * once the watermark is written as `maxTimestamp - delay`.
 */

export type WindowType = "tumbling" | "sliding" | "session";
export type TimeDomain = "event" | "processing";
export type LateAction = "drop" | "side";

export type StreamSettings = {
  windowType: WindowType;
  /** Window size (tumbling, sliding) or inactivity gap (session), in seconds. */
  size: number;
  domain: TimeDomain;
  /** Bounded out-of-orderness: the watermark trails the largest event time by this much. */
  delay: number;
  /** How long after the watermark passes a window's end late events still update it. */
  lateness: number;
  /** What happens to an event later than the allowed lateness. */
  lateAction: LateAction;
  /** Crash the job at CRASH_AT and recover from the checkpoint at CHECKPOINT_AT. */
  crash: boolean;
};

export type StreamEvent = { id: number; eventTime: number; arrival: number };

/** Illustrative taps in arrival order, in bursts of activity. */
export const EVENTS: StreamEvent[] = [
  { id: 1, eventTime: 1, arrival: 2 },
  { id: 2, eventTime: 3, arrival: 4 },
  { id: 3, eventTime: 4, arrival: 6 },
  { id: 4, eventTime: 6, arrival: 7 },
  { id: 5, eventTime: 9, arrival: 10 },
  { id: 6, eventTime: 16, arrival: 17 },
  { id: 7, eventTime: 18, arrival: 19 },
  { id: 8, eventTime: 21, arrival: 22 },
  { id: 9, eventTime: 19, arrival: 23 },
  { id: 10, eventTime: 28, arrival: 29 },
  { id: 11, eventTime: 30, arrival: 31 },
  { id: 12, eventTime: 33, arrival: 34 },
  { id: 13, eventTime: 41, arrival: 42 },
  { id: 14, eventTime: 12, arrival: 43 },
  { id: 15, eventTime: 44, arrival: 45 },
  { id: 16, eventTime: 47, arrival: 48 },
  { id: 17, eventTime: 54, arrival: 55 },
  { id: 18, eventTime: 56, arrival: 57 },
  { id: 19, eventTime: 58, arrival: 59 },
  { id: 20, eventTime: 64, arrival: 65 },
  { id: 21, eventTime: 66, arrival: 67 },
  { id: 22, eventTime: 68, arrival: 69 },
];

/** The tap made on a phone that was offline for 31 s. */
export const PHONE_ID = 14;
/** End of the replay; the batch job runs here over everything that has landed. */
export const END = 72;
export const CHECKPOINT_EVERY = 10;
export const CRASH_AT = 35;
export const CHECKPOINT_AT = Math.floor(CRASH_AT / CHECKPOINT_EVERY) * CHECKPOINT_EVERY;

export const SIZES: Record<WindowType, readonly number[]> = {
  tumbling: [10, 20, 30],
  sliding: [10, 20, 30],
  session: [3, 5, 8],
};
export const DEFAULT_SIZE: Record<WindowType, number> = { tumbling: 20, sliding: 20, session: 5 };
export const DELAYS = [0, 5, 10, 20] as const;
export const LATENESSES = [0, 10, 30] as const;

export const initialSettings: StreamSettings = {
  windowType: "tumbling",
  size: 20,
  domain: "event",
  delay: 5,
  lateness: 0,
  lateAction: "drop",
  crash: false,
};

export type Firing = { at: number; count: number; late: boolean };
export type EventStatus = "onTime" | "late" | "dropped" | "side" | "misplaced";
export type EventOutcome = StreamEvent & { status: EventStatus; partial: boolean };
export type WindowView = {
  start: number;
  end: number;
  count: number;
  ids: number[];
  firings: Firing[];
  purged: boolean;
  /** How many earlier session windows this one absorbed (0 when none). */
  merged: number;
  /** The batch job's count for the same interval (tumbling and sliding only). */
  batch: number | null;
};
export type CrashReport = {
  checkpointAt: number;
  /** Source offset stored in the checkpoint: how many events had been read. */
  offset: number;
  /** Events read again after recovery. */
  replayed: number[];
  /** Results emitted between the checkpoint and the crash, which are emitted again. */
  reEmitted: (Firing & { start: number; end: number })[];
};
export type Snapshot = {
  now: number;
  /** Current watermark, null before the first event or in processing time. */
  watermark: number | null;
  /** Watermark after each arrival (event time only). */
  wmHistory: { at: number; wm: number }[];
  events: EventOutcome[];
  windows: WindowView[];
  dropped: number[];
  side: number[];
  crash: CrashReport | null;
};

/** The [start, end) windows an event at time `t` belongs to. Sliding windows slide by half their size. */
export function assignWindows(type: WindowType, size: number, t: number): [number, number][] {
  if (type === "session") return [[t, t + size]];
  if (type === "tumbling") {
    const start = Math.floor(t / size) * size;
    return [[start, start + size]];
  }
  const slide = size / 2;
  const out: [number, number][] = [];
  for (let start = Math.floor(t / slide) * slide; start > t - size; start -= slide) out.push([start, start + size]);
  return out;
}

/** Flink's TimeWindow.intersects: touching session windows merge too. */
const intersects = (a: { start: number; end: number }, b: { start: number; end: number }) =>
  a.start <= b.end && a.end >= b.start;

/** The batch job: every event, grouped by event time, with nothing late. */
export function batchWindows(type: WindowType, size: number): { start: number; end: number; count: number }[] {
  const sorted = [...EVENTS].sort((a, b) => a.eventTime - b.eventTime);
  if (type === "session") {
    const out: { start: number; end: number; count: number }[] = [];
    for (const e of sorted) {
      const last = out.at(-1);
      const w = { start: e.eventTime, end: e.eventTime + size };
      if (last && intersects(last, w)) {
        last.end = Math.max(last.end, w.end);
        last.count += 1;
      } else out.push({ ...w, count: 1 });
    }
    return out;
  }
  const counts = new Map<number, number>();
  for (const e of sorted) for (const [start] of assignWindows(type, size, e.eventTime)) counts.set(start, (counts.get(start) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => a[0] - b[0]).map(([start, count]) => ({ start, end: start + size, count }));
}

type Win = { start: number; end: number; ids: number[]; firings: Firing[]; purged: boolean; dirty: boolean; merged: number };

/** Replays the events that had arrived by `now` and returns the job's state at that moment. */
export function simulate(s: StreamSettings, now: number): Snapshot {
  const eventTime = s.domain === "event";
  const arrived = EVENTS.filter((e) => e.arrival <= now);
  const wins: Win[] = [];
  const outcomes: EventOutcome[] = [];
  const wmHistory: { at: number; wm: number }[] = [];
  let maxT = -Infinity;
  let wm = -Infinity;

  const fire = (w: Win, at: number, late: boolean) => {
    w.firings.push({ at, count: w.ids.length, late });
    w.dirty = false;
  };

  /** Processing-time timers: every window whose end the clock has reached fires and is purged. */
  const clock = (at: number) => {
    for (const w of [...wins].sort((a, b) => a.end - b.end)) {
      if (!w.purged && w.end <= at) {
        fire(w, w.end, false);
        w.purged = true;
      }
    }
  };

  /** Adds an event to one window; returns how it went. */
  const addTo = (start: number, end: number, id: number, at: number): "added" | "late" | "expired" => {
    if (s.windowType === "session") {
      const candidate = { start, end };
      const overlapping = wins.filter((w) => !w.purged && intersects(w, candidate));
      const mStart = Math.min(start, ...overlapping.map((w) => w.start));
      const mEnd = Math.max(end, ...overlapping.map((w) => w.end));
      if (eventTime && mEnd + s.lateness <= wm) return "expired";
      for (const w of overlapping) wins.splice(wins.indexOf(w), 1);
      const w: Win = {
        start: mStart,
        end: mEnd,
        ids: [...overlapping.flatMap((o) => o.ids), id].sort((a, b) => a - b),
        firings: overlapping.flatMap((o) => o.firings).sort((a, b) => a.at - b.at),
        purged: false,
        dirty: true,
        // Extending one session is not a merge; joining two or more is.
        merged: overlapping.length >= 2 ? overlapping.reduce((n, o) => n + Math.max(1, o.merged), 0) : (overlapping[0]?.merged ?? 0),
      };
      wins.push(w);
      if (eventTime && w.end <= wm) {
        fire(w, at, true);
        return "late";
      }
      return "added";
    }
    let w = wins.find((x) => x.start === start && x.end === end);
    if (w?.purged) return "expired";
    if (!w) {
      if (eventTime && end + s.lateness <= wm) return "expired";
      w = { start, end, ids: [], firings: [], purged: false, dirty: false, merged: 0 };
      wins.push(w);
    }
    w.ids.push(id);
    w.dirty = true;
    if (eventTime && w.end <= wm) {
      fire(w, at, true);
      return "late";
    }
    return "added";
  };

  for (const e of arrived) {
    if (!eventTime) clock(e.arrival);
    const key = eventTime ? e.eventTime : e.arrival;
    const results = assignWindows(s.windowType, s.size, key).map(([a, b]) => addTo(a, b, e.id, e.arrival));
    const expired = results.filter((r) => r === "expired").length;
    let status: EventStatus = "onTime";
    if (expired === results.length) status = s.lateAction === "side" ? "side" : "dropped";
    else if (results.includes("late") || expired > 0) status = "late";
    else if (!eventTime && s.windowType !== "session") {
      const byEvent = assignWindows(s.windowType, s.size, e.eventTime).map(([a]) => a).join();
      const byArrival = assignWindows(s.windowType, s.size, e.arrival).map(([a]) => a).join();
      if (byEvent !== byArrival) status = "misplaced";
    }
    outcomes.push({ ...e, status, partial: expired > 0 && expired < results.length });

    if (eventTime) {
      maxT = Math.max(maxT, e.eventTime);
      wm = Math.max(wm, maxT - s.delay);
      wmHistory.push({ at: e.arrival, wm });
      for (const w of [...wins].sort((a, b) => a.end - b.end)) if (!w.purged && w.dirty && w.end <= wm) fire(w, e.arrival, false);
      for (const w of wins) if (!w.purged && w.end + s.lateness <= wm) w.purged = true;
    }
  }
  if (!eventTime) clock(now);

  const batch = s.windowType === "session" ? null : new Map(batchWindows(s.windowType, s.size).map((b) => [b.start, b.count]));
  const windows: WindowView[] = wins
    .sort((a, b) => a.start - b.start || a.end - b.end)
    .map((w) => ({
      start: w.start,
      end: w.end,
      count: w.ids.length,
      ids: w.ids,
      firings: w.firings,
      purged: w.purged,
      merged: w.merged,
      batch: batch ? (batch.get(w.start) ?? 0) : null,
    }));

  let crash: CrashReport | null = null;
  if (s.crash && now >= CRASH_AT) {
    crash = {
      checkpointAt: CHECKPOINT_AT,
      offset: EVENTS.filter((e) => e.arrival <= CHECKPOINT_AT).length,
      replayed: EVENTS.filter((e) => e.arrival > CHECKPOINT_AT && e.arrival <= CRASH_AT).map((e) => e.id),
      reEmitted: windows.flatMap((w) =>
        w.firings.filter((f) => f.at > CHECKPOINT_AT && f.at <= CRASH_AT).map((f) => ({ ...f, start: w.start, end: w.end })),
      ),
    };
  }

  return {
    now,
    watermark: eventTime && wm > -Infinity ? wm : null,
    wmHistory,
    events: outcomes,
    windows,
    dropped: outcomes.filter((o) => o.status === "dropped").map((o) => o.id),
    side: outcomes.filter((o) => o.status === "side").map((o) => o.id),
    crash,
  };
}

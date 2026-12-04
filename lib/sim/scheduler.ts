/**
 * Scheduler internals: N timers with deadlines spread over 10 seconds, run three ways. Polling
 * every millisecond and scanning every pending timer; a min-heap that sleeps until each deadline;
 * and a hashed timer wheel that ticks every 10 ms. Counts wake-ups, operations and lateness. Plus
 * the frames of an 8-bucket wheel stepping tick by tick. Pure.
 */

export const STRATEGIES = ["poll", "heap", "wheel"] as const;
export type Strategy = (typeof STRATEGIES)[number];

export const TIMER_COUNTS = [10, 1_000, 100_000, 1_000_000] as const;

export const HORIZON_MS = 10_000;
export const POLL_MS = 1;
export const WHEEL_TICK_MS = 10;
/** Linux merges wake-ups this close together into one interrupt (timer slack). */
export const SLACK_MS = 0.05;

export type StrategyResult = {
  /** Times the scheduler thread wakes up over the 10 s. */
  wakeUps: number;
  /** Comparisons and heap or bucket operations, the scheduler’s CPU work. */
  operations: number;
  /** The latest a timer can fire after its deadline, in ms. */
  worstLateMs: number;
  /** Wake-ups that found nothing due. */
  emptyWakeUps: number;
  caption: string;
};

const log2 = (n: number) => Math.max(1, Math.ceil(Math.log2(n)));

export function runStrategy(strategy: Strategy, timers: number): StrategyResult {
  switch (strategy) {
    case "poll": {
      const wakeUps = HORIZON_MS / POLL_MS;
      // Every wake scans the pending list, which shrinks from N to 0: N/2 checks on average.
      const operations = Math.round((wakeUps * timers) / 2);
      const busy = Math.min(wakeUps, timers);
      return {
        wakeUps,
        operations,
        worstLateMs: POLL_MS,
        emptyWakeUps: wakeUps - busy,
        caption: `Wake every ${POLL_MS} ms and scan the whole list: ${wakeUps.toLocaleString("en-IN")} wake-ups however few timers there are, each checking every timer still pending. The scanning grows with the timer count.`,
      };
    }
    case "heap": {
      // One wake per deadline, except deadlines closer than the timer slack share an interrupt.
      const wakeUps = Math.min(timers, Math.floor(HORIZON_MS / SLACK_MS));
      const operations = timers * 2 * log2(timers);
      return {
        wakeUps,
        operations,
        worstLateMs: SLACK_MS,
        emptyWakeUps: 0,
        caption:
          timers <= 1_000
            ? "Sleep until the soonest deadline, fire it, re-peek: one wake-up per timer, none wasted, and each insert or pop costs a few comparisons."
            : `Still no wasted wake-ups, but ${timers.toLocaleString("en-IN")} timers means ${log2(timers)} comparisons per insert and pop, and a very busy heap. This is where wheels take over.`,
      };
    }
    case "wheel": {
      const wakeUps = HORIZON_MS / WHEEL_TICK_MS;
      const operations = timers * 2 + wakeUps;
      // Deadlines are spread evenly, so a tick is busy only while there are timers left to spread over ticks.
      const busy = Math.min(wakeUps, timers);
      return {
        wakeUps,
        operations,
        worstLateMs: WHEEL_TICK_MS,
        emptyWakeUps: wakeUps - busy,
        caption: `Drop each timer straight into the bucket for its tick, and visit one bucket every ${WHEEL_TICK_MS} ms: constant work per timer, however many there are. The price is precision: a timer can fire up to one tick late.`,
      };
    }
  }
}

/** Wake-up instants within the first `windowMs`, for drawing; at most `cap` of them. */
export function wakeTimes(strategy: Strategy, timers: number, windowMs: number, cap = 200): number[] {
  const step = strategy === "poll" ? POLL_MS : strategy === "wheel" ? WHEEL_TICK_MS : HORIZON_MS / timers;
  const out: number[] = [];
  for (let t = step; t <= windowMs + 1e-9 && out.length < cap; t += step) out.push(+t.toFixed(4));
  return out;
}

export function formatCount(n: number): string {
  if (n >= 1e9) return `${+(n / 1e9).toFixed(1)} B`;
  if (n >= 1e6) return `${+(n / 1e6).toFixed(1)} M`;
  if (n >= 1e3) return `${+(n / 1e3).toFixed(1)} K`;
  return `${Math.round(n)}`;
}

/* ------------------------------------------------------------------------------------------------
 * A hashed timer wheel, tick by tick
 * --------------------------------------------------------------------------------------------- */

export const BUCKETS = 8;
export const TICK_MS = 100;

export type WheelTimer = { name: string; delayMs: number };
export const WHEEL_TIMERS: WheelTimer[] = [
  { name: "A", delayMs: 300 },
  { name: "B", delayMs: 1_100 },
  { name: "C", delayMs: 250 },
  { name: "D", delayMs: 750 },
];

export type PlacedTimer = { name: string; delayMs: number; bucket: number; rounds: number; firedAtMs: number | null };

export type WheelFrame = {
  tick: number;
  /** The bucket the pointer is on. */
  pointer: number;
  timers: PlacedTimer[];
  /** Timers that fired on this tick. */
  fired: string[];
  caption: string;
};

/** Where a timer lands: its tick count, the bucket that tick maps to, and the laps to skip first. */
export function place(delayMs: number): { ticks: number; bucket: number; rounds: number } {
  const ticks = Math.ceil(delayMs / TICK_MS);
  return { ticks, bucket: ticks % BUCKETS, rounds: Math.floor((ticks - 1) / BUCKETS) };
}

export function wheelFrames(): WheelFrame[] {
  let timers: PlacedTimer[] = WHEEL_TIMERS.map((t) => ({ ...t, ...place(t.delayMs), firedAtMs: null }));
  const lastTick = Math.max(...timers.map((t) => place(t.delayMs).ticks));
  const frames: WheelFrame[] = [
    {
      tick: 0,
      pointer: 0,
      timers,
      fired: [],
      caption: `Each timer goes straight into bucket (delay ÷ ${TICK_MS} ms) mod ${BUCKETS}. B, due after more than one lap, also gets a rounds count. C’s 250 ms rounds up to 3 ticks.`,
    },
  ];
  for (let tick = 1; tick <= lastTick; tick++) {
    const pointer = tick % BUCKETS;
    const fired: string[] = [];
    const skipped: string[] = [];
    timers = timers.map((t) => {
      if (t.firedAtMs !== null || t.bucket !== pointer) return t;
      if (t.rounds > 0) {
        skipped.push(t.name);
        return { ...t, rounds: t.rounds - 1 };
      }
      fired.push(t.name);
      return { ...t, firedAtMs: tick * TICK_MS };
    });
    const late = timers.filter((t) => fired.includes(t.name) && t.firedAtMs! > t.delayMs);
    const parts: string[] = [];
    if (fired.length > 0) parts.push(`Bucket ${pointer}: ${fired.join(" and ")} fire${fired.length === 1 ? "s" : ""} at ${tick * TICK_MS} ms.`);
    if (late.length > 0) parts.push(late.map((t) => `${t.name} was due at ${t.delayMs} ms: ${t.firedAtMs! - t.delayMs} ms late, within one tick.`).join(" "));
    if (skipped.length > 0) parts.push(`${skipped.join(" and ")} still ha${skipped.length === 1 ? "s" : "ve"} a lap to go: its rounds count drops by one, and it stays.`);
    if (parts.length === 0) parts.push(`Bucket ${pointer} is empty: the tick costs one look and nothing more.`);
    frames.push({ tick, pointer, timers, fired, caption: parts.join(" ") });
  }
  return frames;
}

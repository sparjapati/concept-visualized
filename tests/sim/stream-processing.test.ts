import { describe, expect, it } from "vitest";
import {
  CHECKPOINT_AT,
  CRASH_AT,
  END,
  EVENTS,
  PHONE_ID,
  assignWindows,
  batchWindows,
  initialSettings,
  simulate,
  type StreamSettings,
} from "@/lib/sim/stream-processing";

const base: StreamSettings = initialSettings;
const win = (snap: ReturnType<typeof simulate>, start: number) => snap.windows.find((w) => w.start === start);

describe("window assignment", () => {
  it("puts an event in exactly one tumbling window, aligned to zero", () => {
    expect(assignWindows("tumbling", 20, 19)).toEqual([[0, 20]]);
    expect(assignWindows("tumbling", 20, 20)).toEqual([[20, 40]]);
  });
  it("puts an event in size / slide sliding windows (slide = half the size)", () => {
    expect(assignWindows("sliding", 20, 12)).toEqual([
      [10, 30],
      [0, 20],
    ]);
  });
  it("gives each event its own session window of length gap", () => {
    expect(assignWindows("session", 5, 12)).toEqual([[12, 17]]);
  });
});

describe("batch job", () => {
  it("counts every event in its event-time window", () => {
    expect(batchWindows("tumbling", 20).map((w) => [w.start, w.count])).toEqual([
      [0, 9],
      [20, 4],
      [40, 6],
      [60, 3],
    ]);
  });
  it("merges sessions that the offline phone's tap bridges", () => {
    const sessions = batchWindows("session", 5);
    expect(sessions[0]).toMatchObject({ start: 1, end: 26, count: 10 });
    expect(sessions).toHaveLength(5);
  });
});

describe("event-time tumbling windows with a 5 s watermark delay", () => {
  const snap = simulate(base, END);
  it("fires [0,20) once the watermark passes 20, without the offline phone", () => {
    expect(win(snap, 0)?.firings).toEqual([{ at: 29, count: 8, late: false }]);
  });
  it("drops the phone's tap because its window has already been purged", () => {
    expect(snap.events.find((e) => e.id === PHONE_ID)?.status).toBe("dropped");
    expect(snap.dropped).toEqual([PHONE_ID]);
  });
  it("leaves the newest window open while the watermark trails it", () => {
    expect(win(snap, 60)).toMatchObject({ count: 3, firings: [] });
    expect(snap.watermark).toBe(63);
  });
  it("sends the phone's tap to a side output when asked", () => {
    const side = simulate({ ...base, lateAction: "side" }, END);
    expect(side.side).toEqual([PHONE_ID]);
    expect(side.dropped).toEqual([]);
  });
  it("only shows what had arrived by the playhead", () => {
    const early = simulate(base, 25);
    expect(early.events).toHaveLength(9);
    expect(win(early, 0)?.firings).toEqual([]);
    expect(early.watermark).toBe(16);
  });
});

describe("the watermark delay trades latency for completeness", () => {
  it("with no delay fires sooner but drops the slightly late tap at 19", () => {
    const snap = simulate({ ...base, delay: 0 }, END);
    expect(win(snap, 0)?.firings).toEqual([{ at: 22, count: 7, late: false }]);
    expect(snap.dropped).toContain(9);
  });
  it("with allowed lateness updates the fired window when the phone reconnects", () => {
    const snap = simulate({ ...base, lateness: 30 }, END);
    expect(win(snap, 0)?.firings).toEqual([
      { at: 29, count: 8, late: false },
      { at: 43, count: 9, late: true },
    ]);
    expect(snap.events.find((e) => e.id === PHONE_ID)?.status).toBe("late");
  });
  it("ends every event-time window equal to the batch result once nothing is dropped", () => {
    const snap = simulate({ ...base, lateness: 30 }, END);
    const closed = snap.windows.filter((w) => w.firings.length > 0);
    for (const w of closed) expect(w.count).toBe(w.batch);
  });
});

describe("processing-time windows", () => {
  const snap = simulate({ ...base, domain: "processing" }, END);
  it("group by arrival and fire on the clock", () => {
    expect(win(snap, 0)?.firings).toEqual([{ at: 20, count: 7, late: false }]);
    expect(win(snap, 20)?.firings).toEqual([{ at: 40, count: 5, late: false }]);
    expect(win(snap, 40)?.count).toBe(7);
  });
  it("never drop anything but count the phone in the wrong window", () => {
    expect(snap.dropped).toEqual([]);
    expect(snap.events.find((e) => e.id === PHONE_ID)?.status).toBe("misplaced");
    expect(win(snap, 0)?.batch).toBe(9);
  });
  it("fire on the clock even when no event arrives", () => {
    expect(win(simulate({ ...base, domain: "processing" }, 20), 0)?.firings).toHaveLength(1);
  });
});

describe("event-time session windows", () => {
  it("keep two sessions and drop the bridging tap without lateness", () => {
    const snap = simulate({ ...base, windowType: "session", size: 5 }, END);
    expect(win(snap, 1)).toMatchObject({ end: 14, count: 5 });
    expect(win(snap, 16)).toMatchObject({ end: 26, count: 4 });
    expect(snap.dropped).toEqual([PHONE_ID]);
  });
  it("merge both sessions into one late result with allowed lateness", () => {
    const snap = simulate({ ...base, windowType: "session", size: 5, lateness: 30 }, END);
    const merged = win(snap, 1);
    expect(merged).toMatchObject({ end: 26, count: 10, merged: 2 });
    expect(merged?.firings.at(-1)).toEqual({ at: 43, count: 10, late: true });
    expect(win(snap, 16)).toBeUndefined();
  });
});

describe("sliding windows", () => {
  it("can count a late event in one window while another has expired", () => {
    const snap = simulate({ ...base, windowType: "sliding", lateness: 10 }, END);
    const phone = snap.events.find((e) => e.id === PHONE_ID);
    expect(phone).toMatchObject({ status: "late", partial: true });
  });
});

describe("checkpoint and crash", () => {
  it("replays from the last checkpoint offset and ends with the same counts", () => {
    const crashed = simulate({ ...base, delay: 10, crash: true }, END);
    const clean = simulate({ ...base, delay: 10 }, END);
    expect(crashed.crash).toMatchObject({
      checkpointAt: CHECKPOINT_AT,
      offset: EVENTS.filter((e) => e.arrival <= CHECKPOINT_AT).length,
      replayed: [11, 12],
    });
    expect(crashed.crash?.reEmitted.map((f) => [f.start, f.at])).toEqual([[0, 31]]);
    expect(crashed.windows.map((w) => w.count)).toEqual(clean.windows.map((w) => w.count));
  });
  it("only reports the crash once the playhead passes it", () => {
    expect(simulate({ ...base, crash: true }, CRASH_AT - 1).crash).toBeNull();
  });
});

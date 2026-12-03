import { describe, expect, it } from "vitest";
import {
  EXPECTED,
  JOB_AT_MS,
  RACES,
  SCAN_COUNT,
  START_VALUE,
  blocking,
  ioSchedule,
  raceFrames,
  walkMs,
} from "@/lib/sim/redis-single-threaded";

describe("raceFrames", () => {
  it("loses an increment with GET then SET, and keeps both otherwise", () => {
    expect(raceFrames("get-set").at(-1)!.counter).toBe(START_VALUE + 1);
    expect(raceFrames("get-set").at(-1)!.outcome?.tone).toBe("failure");
    for (const race of ["incr", "watch", "lua"] as const) {
      const f = raceFrames(race).at(-1)!;
      expect(f.counter).toBe(EXPECTED);
      expect(f.outcome?.tone).toBe("success");
    }
  });

  it("starts every run at the same value with an empty log", () => {
    for (const race of RACES) {
      const first = raceFrames(race)[0];
      expect(first.counter).toBe(START_VALUE);
      expect(first.log).toEqual([]);
    }
  });

  it("only ever appends to the log", () => {
    for (const race of RACES) {
      const frames = raceFrames(race);
      for (let i = 1; i < frames.length; i++) {
        expect(frames[i].log.slice(0, frames[i - 1].log.length)).toEqual(frames[i - 1].log);
      }
    }
  });

  it("aborts exactly one EXEC under WATCH, and B retries", () => {
    const log = raceFrames("watch").at(-1)!.log;
    expect(log.filter((e) => e.aborted)).toHaveLength(1);
    expect(log.filter((e) => e.aborted)[0].client).toBe("B");
    expect(log.at(-1)).toMatchObject({ client: "B", reply: "OK" });
  });

  it("queues B behind A while A’s single command runs", () => {
    for (const race of ["incr", "lua"] as const) {
      const running = raceFrames(race).find((f) => f.executing?.client === "A")!;
      expect(running.waiting.map((w) => w.client)).toEqual(["B"]);
    }
  });

  it("marks only log entries that exist", () => {
    for (const race of RACES) {
      for (const f of raceFrames(race)) {
        for (const c of f.changed.filter((c) => c.startsWith("log:"))) expect(Number(c.slice(4))).toBeLessThan(f.log.length);
      }
    }
  });
});

describe("blocking", () => {
  it("keeps GETs unblocked with no slow job", () => {
    const r = blocking("none", 1_000_000);
    expect(r.worstWaitMs).toBe(0);
    expect(r.delayed).toBe(0);
    expect(r.job).toBeNull();
  });

  it("stalls GETs behind KEYS * for up to its whole run", () => {
    const keys = 1_000_000;
    const r = blocking("keys", keys);
    expect(r.job!.to - r.job!.from).toBeCloseTo(walkMs(keys));
    expect(r.worstWaitMs).toBeGreaterThan(walkMs(keys) * 0.9);
    expect(r.worstWaitMs).toBeLessThanOrEqual(walkMs(keys));
    expect(r.delayed).toBeGreaterThan(0);
    // Nobody waits after the KEYS finishes.
    expect(r.gets.filter((g) => g.at > r.job!.to).every((g) => g.waitMs === 0)).toBe(true);
  });

  it("lets GETs through between SCAN batches, at the cost of a longer job", () => {
    const keys = 1_000_000;
    const scan = blocking("scan", keys);
    const all = blocking("keys", keys);
    expect(scan.job!.calls).toBe(keys / SCAN_COUNT);
    expect(scan.worstWaitMs).toBeLessThanOrEqual(walkMs(SCAN_COUNT) + 0.01);
    expect(scan.delayed).toBe(0);
    expect(scan.job!.to).toBeGreaterThan(all.job!.to);
  });

  it("uses one time axis for every job at a key count", () => {
    for (const keys of [500_000, 2_000_000, 5_000_000]) {
      const windows = (["none", "keys", "scan"] as const).map((j) => blocking(j, keys).windowMs);
      expect(new Set(windows).size).toBe(1);
      expect(blocking("scan", keys).job!.to).toBeLessThan(windows[0]);
    }
  });

  it("never runs two things on the thread at once", () => {
    for (const job of ["keys", "scan"] as const) {
      const busy = blocking(job, 2_000_000).busy.toSorted((a, b) => a.from - b.from);
      for (let i = 1; i < busy.length; i++) expect(busy[i].from).toBeGreaterThanOrEqual(busy[i - 1].to - 1e-9);
      expect(busy.find((b) => b.kind !== "get")!.from).toBeGreaterThanOrEqual(JOB_AT_MS);
    }
  });
});

describe("ioSchedule", () => {
  it("runs every execute on the main thread, one at a time, in order", () => {
    for (const threads of [1, 4]) {
      const exec = ioSchedule(threads).segments.filter((s) => s.phase === "exec");
      expect(exec.every((s) => s.lane === 0)).toBe(true);
      for (let i = 1; i < exec.length; i++) {
        expect(exec[i].request).toBe(i);
        expect(exec[i].from).toBeGreaterThanOrEqual(exec[i - 1].to);
      }
    }
  });

  it("never overlaps two segments on one lane", () => {
    for (const threads of [1, 2, 4]) {
      const s = ioSchedule(threads);
      for (let lane = 0; lane < s.lanes; lane++) {
        const own = s.segments.filter((x) => x.lane === lane).toSorted((a, b) => a.from - b.from);
        for (let i = 1; i < own.length; i++) expect(own[i].from).toBeGreaterThanOrEqual(own[i - 1].to);
      }
    }
  });

  it("answers sooner with I/O threads", () => {
    expect(ioSchedule(1).total).toBe(28);
    expect(ioSchedule(4).total).toBe(10);
    expect(Math.max(...ioSchedule(4).replyAt)).toBeLessThan(Math.min(...ioSchedule(1).replyAt));
  });
});

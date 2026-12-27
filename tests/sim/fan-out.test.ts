import { describe, expect, it } from "vitest";
import {
  ACTIVE_SHARE,
  ENTRY_BYTES,
  FEED_CAP,
  REPLICAS,
  WRITE_THROUGHPUT,
  fanOutReducer,
  followeeTiers,
  initialFanOut,
  isPulled,
  postCost,
  readCost,
  visibleAfterSeconds,
  type FanOutState,
} from "@/lib/sim/fan-out";

const at = (patch: Partial<FanOutState>): FanOutState => ({ ...initialFanOut, ...patch });

describe("which accounts are pushed and which are pulled", () => {
  it("pushes everything on write, pulls everything on read", () => {
    expect(isPulled("write", 50_000_000, 1_000)).toBe(false);
    expect(isPulled("read", 10, 1_000)).toBe(true);
  });
  it("pulls only accounts at or above the threshold in hybrid", () => {
    expect(isPulled("hybrid", 999_999, 1_000_000)).toBe(false);
    expect(isPulled("hybrid", 1_000_000, 1_000_000)).toBe(true);
  });
  it("labels each followee tier with its mode", () => {
    const tiers = followeeTiers(at({ strategy: "hybrid", threshold: 100_000, celebFollowers: 10_000_000 }));
    expect(tiers.map((t) => t.pulled)).toEqual([false, false, true, true]);
    expect(tiers.reduce((n, t) => n + t.count, 0)).toBe(200);
  });
});

describe("cost of one post", () => {
  it("writes one feed entry per follower on fan-out on write", () => {
    const c = postCost(at({ strategy: "write", poster: "celebrity", celebFollowers: 10_000_000, skipInactive: false }));
    expect(c.pushed).toBe(true);
    expect(c.feedWrites).toBe(10_000_000);
    expect(c.drainSeconds).toBe(10_000_000 / WRITE_THROUGHPUT);
    expect(c.storageBytes).toBe(10_000_000 * ENTRY_BYTES * REPLICAS);
  });
  it("skips inactive followers when asked", () => {
    const c = postCost(at({ strategy: "write", poster: "celebrity", celebFollowers: 1_000_000, skipInactive: true }));
    expect(c.feedWrites).toBe(1_000_000 * ACTIVE_SHARE);
  });
  it("writes nothing on fan-out on read", () => {
    const c = postCost(at({ strategy: "read", poster: "celebrity", celebFollowers: 50_000_000 }));
    expect(c).toMatchObject({ pushed: false, feedWrites: 0, drainSeconds: 0, storageBytes: 0 });
  });
  it("pushes an ordinary post but not a celebrity post in hybrid", () => {
    const s = at({ strategy: "hybrid", threshold: 1_000_000, celebFollowers: 10_000_000, skipInactive: false });
    expect(postCost({ ...s, poster: "ordinary" }).feedWrites).toBe(300);
    expect(postCost({ ...s, poster: "celebrity" }).feedWrites).toBe(0);
  });
});

describe("when a follower can see the post", () => {
  const s = at({ strategy: "write", poster: "celebrity", celebFollowers: 10_000_000, skipInactive: false });
  it("depends on the follower's place in the write queue", () => {
    expect(visibleAfterSeconds({ ...s, follower: "first" })).toBeCloseTo(1 / WRITE_THROUGHPUT);
    expect(visibleAfterSeconds({ ...s, follower: "middle" })).toBe(50);
    expect(visibleAfterSeconds({ ...s, follower: "last" })).toBe(100);
  });
  it("is immediate when the post is pulled at read time", () => {
    expect(visibleAfterSeconds({ ...s, strategy: "read", follower: "last" })).toBe(0);
  });
});

describe("cost of one timeline load", () => {
  it("reads a single precomputed list on fan-out on write", () => {
    expect(readCost(at({ strategy: "write" }))).toMatchObject({ lists: 1, comparisons: 0 });
  });
  it("fetches and merges every followee's list on fan-out on read", () => {
    const r = readCost(at({ strategy: "read" }));
    expect(r.lists).toBe(200);
    expect(r.comparisons).toBe(200 * 20 * 8);
    expect(r.latencyMs).toBeGreaterThan(readCost(at({ strategy: "write" })).latencyMs * 10);
  });
  it("adds one list per pulled account to the reader's own feed in hybrid", () => {
    const r = readCost(at({ strategy: "hybrid", threshold: 1_000_000, celebFollowers: 10_000_000 }));
    expect(r.lists).toBe(1 + 4 + 1);
    expect(r.pulledAccounts).toBe(5);
  });
  it("trades read cost for write cost as the threshold drops", () => {
    const high = at({ strategy: "hybrid", threshold: 10_000_000 });
    const low = at({ strategy: "hybrid", threshold: 1_000 });
    expect(readCost(low).lists).toBeGreaterThan(readCost(high).lists);
  });
  it("caps a feed at the configured length", () => {
    expect(FEED_CAP).toBe(800);
  });
});

describe("delivery playback", () => {
  it("animates a pushed post and stops once drained", () => {
    let s = fanOutReducer(at({ strategy: "write", poster: "celebrity" }), { type: "post" });
    expect(s).toMatchObject({ posted: true, playing: true, progress: 0 });
    s = fanOutReducer(s, { type: "advance", dtMs: 1e9 });
    expect(s).toMatchObject({ progress: 1, playing: false });
  });
  it("shows a pulled post at once", () => {
    const s = fanOutReducer(at({ strategy: "read" }), { type: "post" });
    expect(s).toMatchObject({ posted: true, playing: false, progress: 1 });
  });
  it("resets delivery when the configuration changes", () => {
    let s = fanOutReducer(at({}), { type: "post" });
    s = fanOutReducer(s, { type: "configure", patch: { strategy: "read" } });
    expect(s).toMatchObject({ strategy: "read", posted: false, progress: 0, playing: false });
  });
  it("pauses, resumes and settles", () => {
    let s = fanOutReducer(at({ strategy: "write", poster: "celebrity" }), { type: "post" });
    s = fanOutReducer(s, { type: "pause" });
    expect(s.playing).toBe(false);
    s = fanOutReducer(s, { type: "resume" });
    expect(s.playing).toBe(true);
    s = fanOutReducer(s, { type: "settle" });
    expect(s).toMatchObject({ progress: 1, playing: false });
  });
  it("applies a preset and can post straight away", () => {
    const s = fanOutReducer(initialFanOut, { type: "preset", patch: { strategy: "write", poster: "celebrity" }, post: true });
    expect(s).toMatchObject({ strategy: "write", poster: "celebrity", posted: true, playing: true });
  });
});

describe("formatting", () => {
  it("formats counts, durations and sizes", async () => {
    const { compact, duration, bytes } = await import("@/lib/sim/fan-out");
    expect(compact(10_000_000)).toBe("10M");
    expect(compact(2_500)).toBe("2.5k");
    expect(duration(100)).toBe("1 min 40 s");
    expect(duration(0.00001)).toBe("10 µs");
    expect(bytes(600_000_000)).toBe("600 MB");
  });
});

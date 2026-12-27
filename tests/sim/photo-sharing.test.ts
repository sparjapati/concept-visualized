import { describe, expect, it } from "vitest";
import {
  ACCOUNTS, EPOCH_MS, NOW_MS, PAGE_SIZE, decodeCursor, decodeId, encodeCursor, estimate, feedRun, initialFeed,
  packId, pickVariant, reduceFeed, score, variants, type FeedAction, type FeedState,
} from "@/lib/sim/photo-sharing";

const run = (actions: FeedAction[], from: FeedState = initialFeed) => actions.reduce(reduceFeed, from);
const ids = (items: { post: { id: string } }[]) => items.map((i) => i.post.id);

describe("Instagram-style 64-bit ids", () => {
  it("packs 41 bits of ms since the epoch, 13 bits of shard and 10 bits of sequence", () => {
    const id = packId(EPOCH_MS + 1, 5, 3);
    expect(id).toBe(String((1 << 23) + (5 << 10) + 3));
    expect(decodeId(id)).toEqual({ ok: true, ms: EPOCH_MS + 1, sinceEpochMs: 1, shard: 5, seq: 3 });
  });

  it("round-trips a realistic id that does not fit in a JS number", () => {
    const ms = Date.UTC(2026, 11, 20, 12, 0, 0);
    const id = packId(ms, 8191, 1023);
    expect(BigInt(id) > BigInt(Number.MAX_SAFE_INTEGER)).toBe(true);
    const d = decodeId(id);
    expect(d).toEqual({ ok: true, ms, sinceEpochMs: ms - EPOCH_MS, shard: 8191, seq: 1023 });
  });

  it("orders ids by time first", () => {
    expect(BigInt(packId(EPOCH_MS + 2, 0, 0)) > BigInt(packId(EPOCH_MS + 1, 8191, 1023))).toBe(true);
  });

  it("rejects out-of-range fields and bad input", () => {
    expect(() => packId(EPOCH_MS, 8192, 0)).toThrow(RangeError);
    expect(() => packId(EPOCH_MS, 0, 1024)).toThrow(RangeError);
    expect(() => packId(EPOCH_MS - 1, 0, 0)).toThrow(RangeError);
    expect(decodeId("12ab").ok).toBe(false);
    expect(decodeId("").ok).toBe(false);
    expect(decodeId("9223372036854775808").ok).toBe(false); // 2^63 does not fit a signed bigint
  });
});

describe("feed read path", () => {
  it("serves page 1 on load, newest first in chronological order", () => {
    const r = feedRun({ ...initialFeed, order: "chrono" });
    const p1 = r.cursor.pages[0];
    expect(p1).toHaveLength(PAGE_SIZE);
    const times = p1.map((i) => i.post.createdMs);
    expect([...times].sort((a, b) => b - a)).toEqual(times);
  });

  it("ranks by affinity × engagement × recency decay when ranked", () => {
    const r = feedRun({ ...initialFeed, order: "ranked" });
    const scores = r.cursor.pages[0].map((i) => i.score);
    expect([...scores].sort((a, b) => b - a)).toEqual(scores);
    const fresh = score(1, 0, 0);
    expect(score(1, 0, 6 * 60 * 60 * 1000)).toBeCloseTo(fresh / 2); // 6 h half-life
    expect(score(1, 990, 0)).toBeCloseTo(fresh * 3); // log10(10 + 990 likes per 1,000 followers) = 3
  });

  it("pulls only accounts at or above the celebrity threshold and counts lists merged", () => {
    const celebs = ACCOUNTS.filter((a) => a.followers >= 1_000_000).length;
    const r = feedRun({ ...initialFeed, threshold: 1_000_000 });
    expect(r.cost.pulledAccounts).toBe(celebs);
    expect(r.cost.listsMerged).toBe(1 + celebs);
    for (const i of r.cursor.pages.flat()) {
      const a = ACCOUNTS.find((x) => x.id === i.post.authorId)!;
      expect(i.source).toBe(a.followers >= 1_000_000 ? "pull" : "push");
    }
    const push = feedRun({ ...initialFeed, threshold: Infinity });
    expect(push.cost.listsMerged).toBe(1);
    expect(push.cost.fanOutWrites).toBeGreaterThan(r.cost.fanOutWrites);
  });

  it("gives the same feed whatever the threshold: only the cost moves", () => {
    const a = feedRun({ ...initialFeed, threshold: Infinity });
    const b = feedRun({ ...initialFeed, threshold: 0 });
    expect(ids(a.cursor.pages[0])).toEqual(ids(b.cursor.pages[0]));
    expect(b.cost.fanOutWrites).toBe(0);
  });

  it("offset paging repeats an item when a new post lands above it; the keyset cursor does not", () => {
    const s = run([{ type: "settings", patch: { order: "chrono" } }, { type: "newPost" }, { type: "page" }]);
    const r = feedRun(s);
    expect(r.offset.duplicates).toBe(1);
    expect(r.cursor.duplicates).toBe(0);
    expect(r.offset.pages[1][0].duplicate).toBe(true);
    expect(r.offset.pages[1][0].post.id).toBe(r.offset.pages[0][PAGE_SIZE - 1].post.id);
    // The new post sits above what the reader has scrolled past in both: it waits for a refresh.
    expect(r.cursor.newAbove).toBe(1);
    expect(r.cursor.skips).toBe(0);
  });

  it("offset paging skips an item when a seen post is deleted; the keyset cursor does not", () => {
    const s = run([{ type: "deleteSeen" }, { type: "page" }]);
    const r = feedRun(s);
    expect(r.offset.skips).toBe(1);
    expect(r.offset.duplicates).toBe(0);
    expect(r.cursor.skips).toBe(0);
    expect(r.cursor.duplicates).toBe(0);
  });

  it("cursor paging walks the whole feed exactly once", () => {
    let s: FeedState = initialFeed;
    for (let i = 0; i < 10; i++) s = reduceFeed(s, { type: "page" });
    const r = feedRun(s);
    const served = ids(r.cursor.pages.flat());
    expect(new Set(served).size).toBe(served.length);
    expect(served.length).toBe(r.total);
    expect(r.cursor.exhausted).toBe(true);
  });

  it("encodes the cursor as an opaque string that decodes back to (key, postId)", () => {
    const c = encodeCursor({ k: 1.25, id: "123456789012345678" });
    expect(c).not.toContain("123456789012345678");
    expect(decodeCursor(c)).toEqual({ k: 1.25, id: "123456789012345678" });
    expect(decodeCursor("not a cursor!")).toBeNull();
  });

  it("starts a fresh session when a setting changes", () => {
    const s = run([{ type: "page" }, { type: "newPost" }, { type: "settings", patch: { threshold: 100_000 } }]);
    expect(s.events).toEqual(["page"]);
    expect(s.threshold).toBe(100_000);
  });

  it("dates every post before the session's frozen now, except arrivals", () => {
    const r = feedRun(run([{ type: "newPost" }]));
    const arrived = r.posts.filter((p) => p.arrived);
    expect(arrived).toHaveLength(1);
    expect(arrived[0].createdMs).toBeGreaterThanOrEqual(NOW_MS);
    expect(r.posts.filter((p) => !p.arrived).every((p) => p.createdMs < NOW_MS)).toBe(true);
  });
});

describe("image variants", () => {
  it("keeps the aspect ratio and grows bytes with pixel count", () => {
    const v = variants(4032, 3024);
    const w1080 = v.find((x) => x.width === 1080)!;
    expect(w1080.height).toBe(810);
    expect(w1080.bytes).toBe(Math.round(1080 * 810 * 0.2));
  });

  it("picks the smallest variant at least display width × DPR, else the largest", () => {
    const v = variants(4032, 3024);
    expect(pickVariant(v, 390, 3).width).toBe(1440); // needs 1170 px
    expect(pickVariant(v, 320, 2).width).toBe(640);
    expect(pickVariant(v, 150, 1).width).toBe(150);
    expect(pickVariant(v, 1000, 3).width).toBe(1440);
  });
});

describe("estimate", () => {
  it("multiplies through the illustrative inputs", () => {
    const e = estimate({ dau: 100, uploadsPerUser: 0.5, bytesPerPhoto: 1000, replicas: 3, feedOpensPerUser: 10,
      pagesPerOpen: 2, peakFactor: 2, imagesViewedPerUser: 50, bytesPerView: 100 });
    expect(e.uploadsPerDay).toBe(50);
    expect(e.storagePerYear).toBe(50 * 1000 * 3 * 365);
    expect(e.feedReadsPerSecond).toBeCloseTo((100 * 10 * 2) / (24 * 60 * 60));
    expect(e.peakFeedReadsPerSecond).toBeCloseTo(e.feedReadsPerSecond * 2);
    expect(e.egressPerDay).toBe(100 * 50 * 100);
  });
});

describe("ranked feed with a new post mid-scroll", () => {
  it("a new post that scores above the reader's position makes offset paging repeat one item", () => {
    const r = feedRun(run([{ type: "newPost" }, { type: "page" }]));
    expect(r.offset.duplicates).toBe(1);
    expect(r.cursor.duplicates).toBe(0);
    expect(r.cursor.newAbove).toBe(1);
  });

  it("a new post that scores below the reader's position is served by both on a later page", () => {
    const r = feedRun(run([{ type: "newPost" }, { type: "newPost" }, { type: "page" }, { type: "page" }]));
    const arrivedServed = r.cursor.pages.flat().filter((i) => i.post.arrived);
    expect(arrivedServed).toHaveLength(1);
    expect(r.cursor.duplicates).toBe(0);
  });
});

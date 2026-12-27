/**
 * Photo sharing (Instagram-style) case study.
 *
 * Main model: one reader's home-feed read path.
 * - Accounts below the celebrity threshold were fanned out on write into the reader's precomputed
 *   feed list ("push"); accounts at or above it are read from their own timelines at request time
 *   ("pull"). The merged candidate set is the same either way; only the cost moves.
 * - Candidates are ordered chronologically (newest first) or by an illustrative score:
 *   affinity × log10(10 + likes per 1,000 followers) × 0.5^(age / 6 h). Scores use the session's
 *   frozen "now", so the order does not drift between pages.
 * - Pages of PAGE_SIZE are served twice from the same events: by offset and by a keyset cursor
 *   (sort key, postId). New posts and deletions between pages show where offsets repeat or skip.
 *
 * Side models: the 41/13/10-bit post id (BigInt; the tsconfig target is ES2017, so no bigint
 * literals), image variants with the variant a device should fetch, and the estimates table.
 */

// ---------- 64-bit ids: [41 bits ms since epoch][13 bits logical shard][10 bits sequence] ----------

/** The custom epoch in the PL/pgSQL next_id() on Instagram's 2012 slides (2011-08-24 21:07:01.721 UTC). */
export const EPOCH_MS = 1314220021721;
const TIME_BITS = 41;
const SHARD_BITS = 13;
const SEQ_BITS = 10;
/** Illustrative logical shard count (fits in 13 bits); the 2012 slides only say "thousands". */
export const LOGICAL_SHARDS = 2048;

const B = (n: number) => BigInt(n);
const MAX_SIGNED_64 = (B(1) << B(63)) - B(1);

export function shardOf(userId: number) {
  return userId % LOGICAL_SHARDS;
}

export function packId(ms: number, shard: number, seq: number): string {
  const since = ms - EPOCH_MS;
  const fields: [number, number][] = [[since, TIME_BITS], [shard, SHARD_BITS], [seq, SEQ_BITS]];
  for (const [value, bits] of fields) {
    if (!Number.isInteger(value) || value < 0 || value >= 2 ** bits) throw new RangeError("Field overflow");
  }
  return ((B(since) << B(SHARD_BITS + SEQ_BITS)) | (B(shard) << B(SEQ_BITS)) | B(seq)).toString();
}

export type DecodedId =
  | { ok: true; ms: number; sinceEpochMs: number; shard: number; seq: number }
  | { ok: false; error: string };

export function decodeId(text: string): DecodedId {
  const t = text.trim();
  if (!/^\d+$/.test(t)) return { ok: false, error: "Digits only" };
  const id = BigInt(t);
  if (id > MAX_SIGNED_64) return { ok: false, error: "Larger than a signed 64-bit integer" };
  const sinceEpochMs = Number(id >> B(SHARD_BITS + SEQ_BITS));
  const shard = Number((id >> B(SEQ_BITS)) & B(2 ** SHARD_BITS - 1));
  const seq = Number(id & B(2 ** SEQ_BITS - 1));
  return { ok: true, ms: EPOCH_MS + sinceEpochMs, sinceEpochMs, shard, seq };
}

/** Binary string of the id split into its three fields. */
export function idFields(text: string): { time: string; shard: string; seq: string } | null {
  const d = decodeId(text);
  if (!d.ok) return null;
  const bits = BigInt(text.trim()).toString(2).padStart(64, "0");
  // Bit 63 is the sign bit, always 0 here; the 41 time bits follow.
  return { time: bits.slice(1, 1 + TIME_BITS), shard: bits.slice(1 + TIME_BITS, 1 + TIME_BITS + SHARD_BITS), seq: bits.slice(64 - SEQ_BITS) };
}

// ---------- the feed ----------

export type Account = { id: number; handle: string; followers: number; affinity: number };
export type Post = { id: string; authorId: number; createdMs: number; likes: number; arrived: boolean };
export type Order = "chrono" | "ranked";
export type Paging = "offset" | "cursor";
export type FeedSettings = { order: Order; threshold: number; paging: Paging };
export type FeedEvent = "page" | "newPost" | "deleteSeen";
export type FeedState = FeedSettings & { events: FeedEvent[] };
export type FeedAction =
  | { type: "page" }
  | { type: "newPost" }
  | { type: "deleteSeen" }
  | { type: "settings"; patch: Partial<FeedSettings> }
  | { type: "reset" }
  | { type: "preset"; settings: Partial<FeedSettings>; events: FeedEvent[] };

/** The session's frozen "now" (illustrative date). */
export const NOW_MS = Date.UTC(2026, 11, 20, 12, 0, 0);
export const PAGE_SIZE = 4;
export const HALF_LIFE_MS = 6 * 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;
const MAX_EVENTS = 24;

/** Accounts the reader follows. Follower counts and affinities are illustrative. */
export const ACCOUNTS: Account[] = [
  { id: 1001, handle: "mia", followers: 320, affinity: 0.95 },
  { id: 1002, handle: "sam", followers: 1_200, affinity: 0.8 },
  { id: 1003, handle: "lena", followers: 850, affinity: 0.6 },
  { id: 1004, handle: "raj", followers: 4_500, affinity: 0.5 },
  { id: 1005, handle: "chef_ana", followers: 120_000, affinity: 0.4 },
  { id: 1006, handle: "wildlife_daily", followers: 2_100_000, affinity: 0.35 },
  { id: 1007, handle: "city_fc", followers: 12_000_000, affinity: 0.3 },
  { id: 1008, handle: "pop_star", followers: 48_000_000, affinity: 0.25 },
];
const accountById = new Map(ACCOUNTS.map((a) => [a.id, a]));
export const account = (id: number) => accountById.get(id)!;

/** [author, age in minutes, likes] of the recent posts the reader's feed can draw from. */
const BASE: [number, number, number][] = [
  [1001, 25, 12], [1007, 40, 180_000], [1003, 55, 30], [1008, 70, 2_400_000],
  [1002, 95, 45], [1006, 120, 52_000], [1004, 150, 80], [1005, 180, 3_100],
  [1001, 240, 60], [1007, 300, 410_000], [1002, 360, 20], [1008, 420, 1_900_000],
  [1003, 500, 15], [1006, 600, 61_000], [1004, 720, 40], [1005, 900, 2_600],
];
const ARRIVAL_AUTHORS = [1001, 1004, 1002];

const BASE_POSTS: Post[] = BASE.map(([authorId, ageMin, likes], i) => {
  const createdMs = NOW_MS - ageMin * MINUTE_MS;
  return { id: packId(createdMs, shardOf(authorId), i % 1024), authorId, createdMs, likes, arrived: false };
});

function arrival(k: number): Post {
  const authorId = ARRIVAL_AUTHORS[k % ARRIVAL_AUTHORS.length];
  const createdMs = NOW_MS + (k + 1) * MINUTE_MS;
  return { id: packId(createdMs, shardOf(authorId), (500 + k) % 1024), authorId, createdMs, likes: 0, arrived: true };
}

/** Illustrative ranking score: affinity × log10(10 + likes per 1,000 followers) × 0.5^(age / half-life). */
export function score(affinity: number, likesPerThousand: number, ageMs: number) {
  return affinity * Math.log10(10 + likesPerThousand) * 0.5 ** (Math.max(0, ageMs) / HALF_LIFE_MS);
}

export function postScore(p: Post) {
  const a = account(p.authorId);
  return score(a.affinity, (1000 * p.likes) / a.followers, NOW_MS - p.createdMs);
}

export const sortKey = (p: Post, order: Order) => (order === "chrono" ? p.createdMs : postScore(p));

/** Negative when (k1, id1) comes first in a descending feed. */
function compareKeys(k1: number, id1: string, k2: number, id2: string) {
  if (k1 !== k2) return k2 - k1;
  const a = BigInt(id1), b = BigInt(id2);
  return a === b ? 0 : a > b ? -1 : 1;
}

export type Source = "push" | "pull";
export type ServedItem = { post: Post; source: Source; score: number; key: number; page: number; duplicate: boolean };
export type ModeRun = {
  pages: ServedItem[][];
  duplicates: number;
  skips: number;
  /** Posts that arrived above the reader's position: they need a refresh, they are not lost. */
  newAbove: number;
  exhausted: boolean;
  /** What the next request would send: an offset, or the opaque cursor. */
  next: string;
};
export type FeedRun = {
  posts: Post[];
  total: number;
  offset: ModeRun;
  cursor: ModeRun;
  cost: { listsMerged: number; pulledAccounts: number; pushedAccounts: number; fanOutWrites: number };
};

export function encodeCursor(c: { k: number; id: string }) {
  return btoa(JSON.stringify(c)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function decodeCursor(text: string): { k: number; id: string } | null {
  try {
    const padded = text.replace(/-/g, "+").replace(/_/g, "/");
    const v: unknown = JSON.parse(atob(padded + "=".repeat((4 - (padded.length % 4)) % 4)));
    if (v && typeof v === "object" && typeof (v as { k: unknown }).k === "number" && typeof (v as { id: unknown }).id === "string"
      && /^\d+$/.test((v as { id: string }).id)) {
      return { k: (v as { k: number }).k, id: (v as { id: string }).id };
    }
    return null;
  } catch {
    return null;
  }
}

/** Replays the session's events, serving every page by offset and by keyset cursor side by side. */
export function feedRun(s: FeedState): FeedRun {
  const sourceOf = (p: Post): Source => (account(p.authorId).followers >= s.threshold ? "pull" : "push");
  let posts = [...BASE_POSTS];
  let arrivals = 0;
  const order = () =>
    [...posts].sort((a, b) => compareKeys(sortKey(a, s.order), a.id, sortKey(b, s.order), b.id));
  const item = (p: Post, page: number, seen: Set<string>): ServedItem =>
    ({ post: p, source: sourceOf(p), score: postScore(p), key: sortKey(p, s.order), page, duplicate: seen.has(p.id) });

  const off = { pages: [] as ServedItem[][], seen: new Set<string>(), offset: 0 };
  const cur = { pages: [] as ServedItem[][], seen: new Set<string>(), last: null as { k: number; id: string } | null };

  for (const e of s.events) {
    if (e === "newPost") {
      posts.push(arrival(arrivals++));
    } else if (e === "deleteSeen") {
      const served = cur.pages.flat().map((i) => i.post.id);
      const victim = served.find((id) => posts.some((p) => p.id === id));
      if (victim) posts = posts.filter((p) => p.id !== victim);
    } else {
      const list = order();
      const page = off.pages.length + 1;
      const offItems = list.slice(off.offset, off.offset + PAGE_SIZE).map((p) => item(p, page, off.seen));
      off.offset += PAGE_SIZE;
      offItems.forEach((i) => off.seen.add(i.post.id));
      if (offItems.length) off.pages.push(offItems);

      const after = cur.last;
      const curItems = list
        .filter((p) => !after || compareKeys(sortKey(p, s.order), p.id, after.k, after.id) > 0)
        .slice(0, PAGE_SIZE)
        .map((p) => item(p, cur.pages.length + 1, cur.seen));
      curItems.forEach((i) => cur.seen.add(i.post.id));
      if (curItems.length) {
        cur.pages.push(curItems);
        const lastItem = curItems[curItems.length - 1];
        cur.last = { k: lastItem.key, id: lastItem.post.id };
      }
    }
  }

  const finalOrder = order();
  const summarise = (pages: ServedItem[][], seen: Set<string>, exhausted: boolean, next: string): ModeRun => {
    const flat = pages.flat();
    const lastServed = flat[flat.length - 1];
    let skips = 0, newAbove = 0;
    if (lastServed) {
      for (const p of finalOrder) {
        if (seen.has(p.id)) continue;
        if (compareKeys(sortKey(p, s.order), p.id, lastServed.key, lastServed.post.id) >= 0) continue;
        if (p.arrived) newAbove++;
        else skips++;
      }
    }
    return { pages, duplicates: flat.filter((i) => i.duplicate).length, skips, newAbove, exhausted, next };
  };

  const curLast = cur.last;
  const curExhausted = !finalOrder.some((p) => !curLast || compareKeys(sortKey(p, s.order), p.id, curLast.k, curLast.id) > 0);
  const pulled = ACCOUNTS.filter((a) => a.followers >= s.threshold);
  const pushedAccounts = ACCOUNTS.length - pulled.length;
  return {
    posts,
    total: posts.length,
    offset: summarise(off.pages, off.seen, off.offset >= finalOrder.length, `offset=${off.offset}&limit=${PAGE_SIZE}`),
    cursor: summarise(cur.pages, cur.seen, curExhausted, curLast ? `cursor=${encodeCursor(curLast)}` : `limit=${PAGE_SIZE}`),
    cost: {
      listsMerged: (pushedAccounts > 0 ? 1 : 0) + pulled.length,
      pulledAccounts: pulled.length,
      pushedAccounts,
      fanOutWrites: posts.filter((p) => sourceOf(p) === "push").reduce((sum, p) => sum + account(p.authorId).followers, 0),
    },
  };
}

export const initialFeed: FeedState = { order: "ranked", threshold: 1_000_000, paging: "cursor", events: ["page"] };

export function reduceFeed(s: FeedState, a: FeedAction): FeedState {
  switch (a.type) {
    case "settings":
      // paging only changes which run is shown, so it keeps the session; the rest start a fresh one.
      if (Object.keys(a.patch).every((k) => k === "paging")) return { ...s, ...a.patch };
      return { ...s, ...a.patch, events: ["page"] };
    case "reset":
      return { ...s, events: ["page"] };
    case "preset":
      return { ...s, ...a.settings, events: a.events };
    case "page": {
      const r = feedRun(s);
      if ((r.offset.exhausted && r.cursor.exhausted) || s.events.length >= MAX_EVENTS) return s;
      return { ...s, events: [...s.events, "page"] };
    }
    case "newPost":
    case "deleteSeen":
      if (s.events.length >= MAX_EVENTS) return s;
      return { ...s, events: [...s.events, a.type] };
  }
}

// ---------- image variants ----------

/** Illustrative compressed size: about 0.2 bytes per pixel for a mid-quality JPEG or WebP photo. */
export const BYTES_PER_PIXEL = 0.2;
export const VARIANT_WIDTHS = [150, 320, 640, 1080, 1440];
export type Variant = { width: number; height: number; bytes: number };

export function variants(originalWidth: number, originalHeight: number): Variant[] {
  return VARIANT_WIDTHS.filter((w) => w <= originalWidth).map((width) => {
    const height = Math.round((width * originalHeight) / originalWidth);
    return { width, height, bytes: Math.round(width * height * BYTES_PER_PIXEL) };
  });
}

/** The smallest variant with at least displayWidth × DPR pixels across, or the largest one. */
export function pickVariant(vs: Variant[], displayCssWidth: number, dpr: number): Variant {
  const needed = displayCssWidth * dpr;
  return vs.find((v) => v.width >= needed) ?? vs[vs.length - 1];
}

// ---------- estimates ----------

export type EstimateInput = {
  dau: number;
  uploadsPerUser: number;
  bytesPerPhoto: number;
  replicas: number;
  feedOpensPerUser: number;
  pagesPerOpen: number;
  peakFactor: number;
  imagesViewedPerUser: number;
  bytesPerView: number;
};

export function estimate(i: EstimateInput) {
  const SECONDS_PER_DAY = 24 * 60 * 60;
  const uploadsPerDay = i.dau * i.uploadsPerUser;
  const feedReadsPerSecond = (i.dau * i.feedOpensPerUser * i.pagesPerOpen) / SECONDS_PER_DAY;
  return {
    uploadsPerDay,
    uploadsPerSecond: uploadsPerDay / SECONDS_PER_DAY,
    storagePerDay: uploadsPerDay * i.bytesPerPhoto * i.replicas,
    storagePerYear: uploadsPerDay * i.bytesPerPhoto * i.replicas * 365,
    feedReadsPerSecond,
    peakFeedReadsPerSecond: feedReadsPerSecond * i.peakFactor,
    egressPerDay: i.dau * i.imagesViewedPerUser * i.bytesPerView,
  };
}

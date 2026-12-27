/**
 * Fan-out on write vs fan-out on read vs hybrid, for one reader's home timeline.
 *
 * Fan-out on write copies each post's id into every follower's precomputed feed (a capped list),
 * so a timeline load reads one list. Fan-out on read writes nothing extra and, at load time,
 * fetches the newest entries of every followee and merges them. Hybrid pushes for accounts below
 * a follower threshold and pulls the ones at or above it.
 *
 * Entry size (tweet id + author id + 4 bytes of flags ≈ 20 bytes), 3 replicas and an 800-entry cap
 * follow Twitter's 2012 description of its Redis home timelines. Write throughput, active share,
 * page size and latency constants are illustrative.
 */

export type Strategy = "write" | "read" | "hybrid";
export type Poster = "ordinary" | "celebrity";
export type FollowerPick = "first" | "middle" | "last";

export type FanOutState = {
  strategy: Strategy;
  poster: Poster;
  /** Followers of the celebrity account. */
  celebFollowers: number;
  /** Hybrid only: accounts with at least this many followers are pulled at read time. */
  threshold: number;
  /** Skip writing into feeds of followers who have not been active recently. */
  skipInactive: boolean;
  /** Which follower's timeline the reader opens: position in the write queue. */
  follower: FollowerPick;
  posted: boolean;
  playing: boolean;
  /** 0…1 through the delivery playback. */
  progress: number;
};

/** Followers of an ordinary account. */
export const ORDINARY_FOLLOWERS = 300;
/** Feed inserts per second the fan-out workers sustain (illustrative; ~31M in 5 min ≈ 100k/s). */
export const WRITE_THROUGHPUT = 100_000;
/** Share of followers counted as recently active (illustrative). */
export const ACTIVE_SHARE = 0.5;
/** Bytes per feed entry: 8-byte post id + 8-byte author id + 4 bytes of flags. */
export const ENTRY_BYTES = 8 + 8 + 4;
/** Copies of every feed. */
export const REPLICAS = 3;
/** Maximum entries kept per feed; older ones are trimmed. */
export const FEED_CAP = 800;
/** Newest entries taken from each list for one timeline page (illustrative). */
export const PAGE = 20;
/** Lists fetched in parallel per round trip (illustrative). */
export const FETCH_PARALLEL = 20;
/** One round trip to the feed store (illustrative). */
export const ROUND_MS = 2;
/** CPU cost of one merge comparison (illustrative). */
export const COMPARE_MS = 0.0005;
/** Real milliseconds one delivery playback lasts, whatever the simulated drain time. */
export const PLAYBACK_MS = 4000;

export const CELEB_STEPS = [10_000, 100_000, 1_000_000, 10_000_000, 50_000_000] as const;
export const THRESHOLD_STEPS = [1_000, 10_000, 100_000, 1_000_000, 10_000_000] as const;

export const initialFanOut: FanOutState = {
  strategy: "write",
  poster: "celebrity",
  celebFollowers: 10_000_000,
  threshold: 1_000_000,
  skipInactive: false,
  follower: "last",
  posted: false,
  playing: false,
  progress: 0,
};

export type Tier = { id: string; label: string; count: number; followers: number; pulled: boolean };

export function isPulled(strategy: Strategy, followers: number, threshold: number): boolean {
  if (strategy === "write") return false;
  if (strategy === "read") return true;
  return followers >= threshold;
}

/** The 200 accounts the reader follows, grouped by size. */
export function followeeTiers(s: FanOutState): Tier[] {
  const tiers = [
    { id: "friends", label: "Friends", count: 180, followers: ORDINARY_FOLLOWERS },
    { id: "creators", label: "Creators", count: 15, followers: 50_000 },
    { id: "stars", label: "Stars", count: 4, followers: 2_000_000 },
    { id: "celebrity", label: "Celebrity", count: 1, followers: s.celebFollowers },
  ];
  return tiers.map((t) => ({ ...t, pulled: isPulled(s.strategy, t.followers, s.threshold) }));
}

export function posterFollowers(s: FanOutState): number {
  return s.poster === "celebrity" ? s.celebFollowers : ORDINARY_FOLLOWERS;
}

export type PostCost = {
  followers: number;
  pushed: boolean;
  /** Feeds the post is written into. */
  feedWrites: number;
  /** Seconds until the last feed write lands. */
  drainSeconds: number;
  /** Extra feed storage the post adds, across replicas. */
  storageBytes: number;
};

export function postCost(s: FanOutState): PostCost {
  const followers = posterFollowers(s);
  const pushed = !isPulled(s.strategy, followers, s.threshold);
  const recipients = s.skipInactive ? Math.round(followers * ACTIVE_SHARE) : followers;
  const feedWrites = pushed ? recipients : 0;
  return {
    followers,
    pushed,
    feedWrites,
    drainSeconds: feedWrites / WRITE_THROUGHPUT,
    storageBytes: feedWrites * ENTRY_BYTES * REPLICAS,
  };
}

/** Seconds after posting until the chosen follower's feed holds the post (0 when pulled). */
export function visibleAfterSeconds(s: FanOutState): number {
  const { pushed, feedWrites } = postCost(s);
  if (!pushed || feedWrites === 0) return 0;
  const position = s.follower === "first" ? 1 : s.follower === "middle" ? feedWrites / 2 : feedWrites;
  return position / WRITE_THROUGHPUT;
}

export type ReadCost = {
  /** Lists fetched for one timeline load: the reader's own feed and/or followees' post lists. */
  lists: number;
  /** Followees whose posts are pulled at read time. */
  pulledAccounts: number;
  /** Comparisons for a K-way merge of PAGE entries from each list. */
  comparisons: number;
  latencyMs: number;
};

export function readCost(s: FanOutState): ReadCost {
  const pulledAccounts = followeeTiers(s)
    .filter((t) => t.pulled)
    .reduce((n, t) => n + t.count, 0);
  const ownFeed = s.strategy === "read" ? 0 : 1;
  const lists = ownFeed + pulledAccounts;
  const comparisons = lists <= 1 ? 0 : lists * PAGE * Math.ceil(Math.log2(lists));
  const latencyMs = Math.ceil(lists / FETCH_PARALLEL) * ROUND_MS + comparisons * COMPARE_MS;
  return { lists, pulledAccounts, comparisons, latencyMs };
}

export type FanOutAction =
  | { type: "configure"; patch: Partial<FanOutState> }
  | { type: "preset"; patch: Partial<FanOutState>; post?: boolean }
  | { type: "post" }
  | { type: "advance"; dtMs: number }
  | { type: "pause" }
  | { type: "resume" }
  | { type: "settle" };

const idle = { posted: false, playing: false, progress: 0 };

function post(s: FanOutState): FanOutState {
  const instant = postCost(s).drainSeconds === 0;
  return { ...s, posted: true, progress: instant ? 1 : 0, playing: !instant };
}

export function fanOutReducer(s: FanOutState, a: FanOutAction): FanOutState {
  switch (a.type) {
    case "configure":
      return { ...s, ...a.patch, ...idle };
    case "preset": {
      const next = { ...initialFanOut, ...a.patch, ...idle };
      return a.post ? post(next) : next;
    }
    case "post":
      return post(s);
    case "advance": {
      if (!s.playing) return s;
      const progress = Math.min(1, s.progress + a.dtMs / PLAYBACK_MS);
      return { ...s, progress, playing: progress < 1 };
    }
    case "pause":
      return { ...s, playing: false };
    case "resume":
      return s.posted && s.progress < 1 ? { ...s, playing: true } : s;
    case "settle":
      return s.posted ? { ...s, progress: 1, playing: false } : s;
  }
}

/** "10M", "2.5k", "300". */
export function compact(n: number): string {
  if (n >= 1_000_000) return `${+(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${+(n / 1_000).toFixed(1)}k`;
  return String(Math.round(n));
}

/** "4.0 s", "2 min 30 s", "10 µs". */
export function duration(seconds: number): string {
  if (seconds === 0) return "0 s";
  if (seconds < 0.001) return `${Math.round(seconds * 1_000_000)} µs`;
  if (seconds < 1) return `${Math.round(seconds * 1000)} ms`;
  if (seconds < 60) return `${+seconds.toFixed(1)} s`;
  const m = Math.floor(seconds / 60);
  const rest = Math.round(seconds - m * 60);
  return rest ? `${m} min ${rest} s` : `${m} min`;
}

/** "1.2 GB", "600 MB", "18 KB". */
export function bytes(n: number): string {
  if (n >= 1e9) return `${+(n / 1e9).toFixed(1)} GB`;
  if (n >= 1e6) return `${+(n / 1e6).toFixed(1)} MB`;
  if (n >= 1e3) return `${+(n / 1e3).toFixed(1)} KB`;
  return `${n} B`;
}

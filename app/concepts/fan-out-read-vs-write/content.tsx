import type { AnalogyItem } from "@/components/concept/analogy";
import type { DataTableRow } from "@/components/concept/data-table";
import type { DecisionRow } from "@/components/concept/decision-table";
import type { Pitfall } from "@/components/concept/pitfall-list";

export const ANALOGY: AnalogyItem[] = [
  { analogy: "A newspaper prints a copy for every subscriber and drops it in each mailbox overnight", stands_for: "fan-out on write: one feed entry per follower" },
  { analogy: "In the morning you only open your own mailbox", stands_for: "a timeline load reads one precomputed list" },
  { analogy: "Without delivery, you would walk to every shop whose notices you follow and read their boards", stands_for: "fan-out on read: fetch and merge each followee's recent posts" },
  { analogy: "A national paper with millions of subscribers takes all night to deliver, so you grab it at the kiosk on your way instead", stands_for: "hybrid: a celebrity's posts are pulled at read time" },
  { analogy: "Houses whose owners have been away for months get no copies; they pick up a bundle when they return", stands_for: "skipping inactive followers and rebuilding their feed on return" },
];

export const ENTRY_ROWS: DataTableRow[] = [
  { key: "post", cells: ["Post id", "8 bytes", "Points at the post; text and media are fetched later (hydration)"] },
  { key: "author", cells: ["Author id", "8 bytes", "Lets the read path filter blocked, muted or unfollowed authors"] },
  { key: "flags", cells: ["Flags", "4 bytes", "Marks a retweet or reply; a retweet points at the original"] },
];

export const STRATEGY_OPTIONS = ["Fan-out on write", "Fan-out on read", "Hybrid"];

export const DECISIONS: DecisionRow[] = [
  {
    question: "Are timeline loads far more frequent than posts?",
    answers: {
      "Fan-out on write": "Yes, by orders of magnitude, so paying once per post is cheaper than paying on every load.",
      "Fan-out on read": "No: items are produced often and the merged view is opened rarely.",
      "Hybrid": "Yes, but a few authors' posts would each cost millions of writes.",
    },
    examples: {
      "Fan-out on write": "Twitter in 2012 served about 300K timeline reads a second against about 6K write requests a second.",
      "Fan-out on read": "A plant dashboard where each sensor reports every second and an engineer opens the combined view a few times a shift.",
      "Hybrid": "A microblog home timeline where ordinary users post rarely and are read constantly, but a pop star's post reaches tens of millions.",
    },
  },
  {
    question: "How skewed are follower counts?",
    answers: {
      "Fan-out on write": "Bounded: every audience is small.",
      "Fan-out on read": "Huge audiences are the norm, not the exception.",
      "Hybrid": "A long tail of small accounts plus a handful of giants.",
    },
    examples: {
      "Fan-out on write": "A family photo-sharing app whose albums are capped at a few hundred members.",
      "Fan-out on read": "A news site's 'Topics you follow' page, where the 'World' topic has millions of subscribers.",
      "Hybrid": "A social network where most people have hundreds of followers and a few artists have tens of millions.",
    },
  },
  {
    question: "How fresh must the timeline be?",
    answers: {
      "Fan-out on write": "Seconds of delivery delay are fine.",
      "Fan-out on read": "A post must show on the very next load.",
      "Hybrid": "Seconds for most posts; giant accounts' posts must not wait minutes.",
    },
    examples: {
      "Fan-out on write": "Twitter's stated 2012 goal was a tweet reaching followers within 5 seconds.",
      "Fan-out on read": "An internal announcements feed where a correction must appear the moment it is posted.",
      "Hybrid": "A breaking-news post from an account with 50M followers is merged in at read time instead of waiting for minutes of writes.",
    },
  },
  {
    question: "Does the ranking model change often?",
    answers: {
      "Fan-out on write": "Rarely: chronological, or a ranking that stored feeds can keep.",
      "Fan-out on read": "Constantly: scores are computed per request.",
      "Hybrid": "Rank after merging the pushed candidates with the pulled ones.",
    },
    examples: {
      "Fan-out on write": "A chronological 'Following' tab that just shows the newest ids first.",
      "Fan-out on read": "LinkedIn's FollowFeed (2016) chose pull so relevance A/B tests need no re-materialized feeds.",
      "Hybrid": "A ranked home feed that scores precomputed candidates plus pulled celebrity posts at read time.",
    },
  },
  {
    question: "Can you afford one stored copy per follower?",
    answers: {
      "Fan-out on write": "Yes, with ids only and a cap per feed.",
      "Fan-out on read": "No: keep one copy per post.",
      "Hybrid": "Only for small accounts; giants keep a single per-author list.",
    },
    examples: {
      "Fan-out on write": "Twitter (2012) kept each home timeline as an 800-entry Redis list of ids, replicated 3 times.",
      "Fan-out on read": "LinkedIn measured push-model data at 62 times the size of its pull model.",
      "Hybrid": "A 10M-follower account's posts sit once in its author list instead of 10M feed copies.",
    },
  },
];

export const PITFALLS: Pitfall[] = [
  {
    mistake: "Pushing a celebrity's post to every follower",
    consequence: "Millions of feed writes per post take minutes to drain and delay every post queued behind them.",
  },
  {
    mistake: "Fanning out inside the post request",
    consequence: "The author waits for every feed write and a worker crash loses the rest. Accept the post, then fan out from a durable queue.",
  },
  {
    mistake: "Copying full post bodies into every feed",
    consequence: "Storage grows with followers × post size, and an edit must rewrite every copy. Store ids and hydrate at read time.",
  },
  {
    mistake: "Precomputing feeds nobody opens",
    consequence: "Writes and memory go to dormant accounts. Skip inactive followers and rebuild their feed when they come back.",
  },
  {
    mistake: "Forgetting deletes and unfollows in pushed feeds",
    consequence: "A deleted post or an unfollowed author's posts keep appearing. Filter at hydration even if you also clean feeds up.",
  },
  {
    mistake: "Changing an account's mode without de-duplicating",
    consequence: "When an account crosses the threshold, its older posts sit in feeds and in its pulled list, so the merge shows them twice.",
  },
  {
    mistake: "Pulling straight from the post database on every load",
    consequence: "Each load fans out to hundreds of authors. Keep each author's recent post ids in a cache so a load is one batched fetch.",
  },
];

export const TAKEAWAYS = [
  "Fan-out decides when a timeline is assembled: once per post (write) or once per load (read).",
  "Fan-out on read keeps writes cheap but makes every load fetch and merge one list per followee.",
  "Fan-out on write makes a load one list read, at the cost of one write per follower: fine for hundreds, painful for millions.",
  "Hybrid pushes for ordinary accounts and pulls for accounts above a follower threshold; the threshold trades write amplification for read merges.",
  "Store ids in capped feeds, skip inactive followers, and filter deletes, blocks and unfollows at hydration.",
];

export const WORKER_CODE = `
const val PULL_THRESHOLD = 1_000_000L   // illustrative
const val FEED_CAP = 800

class FanOutWorker(
    private val graph: SocialGraph,
    private val feeds: FeedStore,        // e.g. one Redis list per user
    private val activity: ActivityIndex,
) {
    // Runs off a durable queue after the post is saved, never inside the request.
    fun onPostCreated(event: PostCreated) {
        if (graph.followerCount(event.authorId) >= PULL_THRESHOLD) return // merged at read time

        graph.followers(event.authorId)         // Sequence<Long>, paged from the graph store
            .filter { activity.isActive(it) }   // skip dormant accounts
            .chunked(1_000)
            .forEach { batch -> feeds.prepend(batch, event.postId, cap = FEED_CAP) }
    }
}

class TimelineService(private val graph: SocialGraph, private val feeds: FeedStore, private val posts: AuthorPosts) {
    fun home(userId: Long, limit: Int = 20): List<PostRef> {
        val pushed = feeds.newest(userId, limit)
        val pulled = graph.followees(userId)
            .filter { graph.followerCount(it) >= PULL_THRESHOLD }
            .flatMap { posts.newest(it, limit) }
        return (pushed + pulled)
            .distinctBy { it.postId }           // an account may have crossed the threshold
            .sortedByDescending { it.createdAt }
            .take(limit)
    }
}
`;

export const REDIS_CODE = `
LPUSH feed:42 1795000000000001
LTRIM feed:42 0 799
LRANGE feed:42 0 19
`;

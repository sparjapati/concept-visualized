/** Text and data for the photo sharing case study, kept apart from its layout in page.tsx. */
import type { AnalogyItem } from "@/components/concept/analogy";
import type { DataTableRow } from "@/components/concept/data-table";
import type { DecisionRow } from "@/components/concept/decision-table";
import type { Pitfall } from "@/components/concept/pitfall-list";
import type { FlowStep } from "@/components/viz/flow-chain";
import { BYTES_PER_PIXEL, estimate, variants, type EstimateInput } from "@/lib/sim/photo-sharing";

const rows = (table: React.ReactNode[][]): DataTableRow[] => table.map((cells, i) => ({ key: String(i), cells }));
const fmt = (n: number) => Math.round(n).toLocaleString("en-US");
const mb = (b: number) => `${(b / 1e6).toFixed(1)} MB`;
const tb = (b: number) => `${fmt(b / 1e12)} TB`;
const pb = (b: number) => `${fmt(b / 1e15)} PB`;

// ---------------------------------------------------------------- requirements

export const FUNCTIONAL: React.ReactNode[] = [
  <><strong>Upload</strong> a photo (or a few in one post) with a caption, from a phone on a mobile network.</>,
  <><strong>Home feed</strong>: recent posts from the accounts you follow, newest or most relevant first, with endless scrolling.</>,
  <><strong>Follow</strong> and unfollow accounts; view a profile’s grid of posts.</>,
  <><strong>Like</strong> and comment, with counts shown on every post.</>,
  <>Named and put out of scope until asked: stories, explore and search, direct messages, video, ads.</>,
];

export const NON_FUNCTIONAL: React.ReactNode[] = [
  <><strong>Read-heavy</strong>: each photo is uploaded once and viewed many times, so reads and image delivery dominate.</>,
  <><strong>Fast feed</strong>: the first page should render in a few hundred milliseconds, images included.</>,
  <><strong>Durable media</strong>: an accepted upload is never lost.</>,
  <><strong>Eventually consistent feed is fine</strong>: a new post may take seconds to reach followers; a like count may lag.</>,
  <><strong>Highly available</strong> reads; uploads may degrade (queue processing) during incidents.</>,
];

// ---------------------------------------------------------------- estimates

/** The stored set for one 12-megapixel photo: the original plus every variant (illustrative sizes). */
export const ORIGINAL = { width: 4032, height: 3024 };
const VARIANTS = variants(ORIGINAL.width, ORIGINAL.height);
const ORIGINAL_BYTES = Math.round(ORIGINAL.width * ORIGINAL.height * BYTES_PER_PIXEL);
const BYTES_PER_PHOTO = ORIGINAL_BYTES + VARIANTS.reduce((s, v) => s + v.bytes, 0);
const FEED_VARIANT = VARIANTS.find((v) => v.width === 1080)!;

export const ESTIMATE_INPUT: EstimateInput = {
  dau: 500e6,
  uploadsPerUser: 0.2,
  bytesPerPhoto: BYTES_PER_PHOTO,
  replicas: 3,
  feedOpensPerUser: 10,
  pagesPerOpen: 2,
  peakFactor: 3,
  imagesViewedPerUser: 100,
  bytesPerView: FEED_VARIANT.bytes,
};

const e = estimate(ESTIMATE_INPUT);

export const ESTIMATES = rows([
  ["Uploads per day", "500 M DAU × 0.2 posts", `${fmt(e.uploadsPerDay)} (${fmt(e.uploadsPerSecond)} / s)`],
  ["Bytes per photo, all variants", `original ${mb(ORIGINAL_BYTES)} + ${VARIANTS.length} variants (${VARIANTS.map((v) => v.width).join(", ")} px wide)`, mb(BYTES_PER_PHOTO)],
  ["New storage per day", "uploads × bytes per photo × 3 replicas", tb(e.storagePerDay)],
  ["New storage per year", "× 365", pb(e.storagePerYear)],
  ["Feed reads", "500 M × 10 opens × 2 pages ÷ 86,400 s", `${fmt(e.feedReadsPerSecond)} / s average, ${fmt(e.peakFeedReadsPerSecond)} / s at a 3× peak`],
  ["Image egress per day", `500 M × 100 images viewed × ${fmt(FEED_VARIANT.bytes / 1e3)} KB (the 1080 px variant)`, pb(e.egressPerDay)],
]);

// ---------------------------------------------------------------- API

export const API = {
  uploadInit: `POST /v1/uploads
Content-Type: application/json

{ "contentType": "image/jpeg", "bytes": 3412044, "sha256": "9f2c0e…" }

→ 201
{
  "uploadId": "up_8Hq2",
  "url": "https://upload.example.com/up_8Hq2?signature=…&expires=…",
  "expiresInSeconds": 900
}`,
  put: `PUT https://upload.example.com/up_8Hq2?signature=…&expires=…
Content-Type: image/jpeg

<the photo's bytes>`,
  createPost: `POST /v1/posts
Idempotency-Key: 4b1d7e0a-62c5-4f0e-9d3a-0c8e5f7a2b19
Content-Type: application/json

{ "uploadIds": ["up_8Hq2"], "caption": "Sunday market" }

→ 201
{ "postId": "4055890137612289031", "status": "processing" }`,
  feed: `GET /v1/feed?limit=4&cursor=eyJrIjoxLjM3LCJpZCI6IjQwNTU4Nzk0NDQyMzA5NTcxMjcifQ

→ 200
{
  "items": [
    { "postId": "4055879444230957127", "author": { "id": "1001", "handle": "mia" },
      "images": { "320": "https://img.example.com/9f2c0e…/320.jpg",
                  "1080": "https://img.example.com/9f2c0e…/1080.jpg" },
      "caption": "Sunday market", "likeCount": 12, "createdAt": "2026-12-20T11:35:00Z" }
  ],
  "nextCursor": "eyJrIjowLjg5LCJpZCI6IjQwNTU4NjY4NzMyMDU3NjgzMjMifQ"
}`,
};

// ---------------------------------------------------------------- data model

export const TABLES = rows([
  [<code key="t">users</code>, <code key="k">user_id</code>, "handle, name, avatar URL, follower_count, following_count", "Sharded by user_id"],
  [<code key="t">posts</code>, <><code>post_id</code> (time-sortable)</>, "author_id, caption, image keys (content hash), created_at, visibility, deleted", "Sharded by author_id, so a profile grid is one shard’s range scan by post_id descending"],
  [<code key="t">follows</code>, <><code>(follower_id, followee_id)</code> and the reverse</>, "created_at", "Two copies, one sharded by each side: “who do I follow” for reads and pulls, “who follows me” for fan-out"],
  [<code key="t">feed</code>, <code key="k">user_id</code>, "the most recent few hundred post_ids pushed to this reader", "An in-memory list (e.g. a Redis list or sorted set); rebuildable from follows + posts, so losing it is not data loss"],
  [<code key="t">likes</code>, <code key="k">(post_id, user_id)</code>, "created_at", "Who liked what: makes a like idempotent; the count lives in a separate counter"],
  [<code key="t">post_counters</code>, <code key="k">post_id</code>, "like_count, comment_count", "Incremented asynchronously, sharded for hot posts (see bottlenecks)"],
]);

// ---------------------------------------------------------------- high-level design

export const UPLOAD_PATH: FlowStep[] = [
  { label: "App", detail: "POST /uploads" },
  { label: "Upload service", detail: "presigned URL", tone: "primary" },
  { label: "Blob storage", detail: "original bytes", tone: "success" },
  { label: "POST /posts", detail: "idempotency key", tone: "primary" },
  { label: "Queue", detail: "post created", tone: "side" },
  { label: "Image workers", detail: "resize variants", tone: "side" },
  { label: "Fan-out workers", detail: "push to followers’ feeds", tone: "side" },
];

export const READ_PATH: FlowStep[] = [
  { label: "App", detail: "GET /feed?cursor" },
  { label: "Feed service", tone: "primary", detail: "merge + rank" },
  { label: "Feed cache", detail: "pushed post ids" },
  { label: "Celebrity timelines", detail: "pulled at read", tone: "side" },
  { label: "Post + counter cache", detail: "hydrate" },
  { label: "CDN", detail: "image variants", tone: "success" },
];

export const ANALOGY: AnalogyItem[] = [
  { analogy: "A photo lab takes your film once at the counter and prints it in several sizes", stands_for: "one upload, resized into variants by background workers" },
  { analogy: "Copies of each print go to kiosks across town, so nobody travels to the lab", stands_for: "the CDN serving variants from edge caches" },
  { analogy: "Your friends’ prints are slipped into your mailbox as soon as they are made", stands_for: "fan-out on write into each follower’s precomputed feed" },
  { analogy: "A famous photographer’s prints are not posted to millions of mailboxes; you pick them up from their shop when you check", stands_for: "celebrity posts pulled at read time" },
  { analogy: "A bookmark that says “after the print stamped 11:35, number 7” rather than “the 9th print”", stands_for: "a keyset cursor instead of an offset" },
];

// ---------------------------------------------------------------- bottlenecks

export const BOTTLENECKS = rows([
  ["Like counter on a viral post", "Thousands of increments per second on one row make it the hottest key on its shard", "Record the like (idempotent on post_id + user_id) and increment asynchronously: sum per-shard sub-counters, or batch increments in an in-memory counter and flush; show an approximate count"],
  ["Celebrity fan-out", "A post by an account with tens of millions of followers is tens of millions of feed writes", "Pull those accounts at read time (hybrid); the threshold is a tuning knob, as the sim shows"],
  ["Cache stampede on a viral post", "When its cache entry expires, every reader misses at once and hits the database", "Request coalescing (one loader, others wait), refresh ahead of expiry, jittered TTLs, keep hot keys in a local cache"],
  ["Feed cache memory", "Precomputed lists for hundreds of millions of readers", "Keep only a few hundred ids per reader; skip inactive users and rebuild their feed on their next login"],
  ["Image processing backlog", "A spike in uploads queues resizing work", "The queue absorbs the spike; autoscale workers on queue depth; produce small variants first so the post can go live"],
  ["Storage growth", `About ${pb(e.storagePerYear)} a year in this estimate`, "Tier originals to colder storage; generate rarely used sizes on demand at the edge; dedupe identical uploads by content hash"],
]);

// ---------------------------------------------------------------- how to decide

export const ORDER_OPTIONS = ["Chronological feed", "Ranked feed"];

export const ORDER_DECISIONS: DecisionRow[] = [
  {
    question: "Does a reader follow more than they can scroll through?",
    answers: {
      "Chronological feed": "No: few accounts, low volume, readers catch up on everything.",
      "Ranked feed": "Yes: hundreds of accounts, so most posts would scroll past unseen.",
    },
    examples: {
      "Chronological feed": "A family photo-sharing app where each user follows a dozen relatives.",
      "Ranked feed": "A large social app; Instagram reported that by 2016 people were missing 70% of the posts in their feed.",
    },
  },
  {
    question: "Must the reader be able to predict and audit the order?",
    answers: {
      "Chronological feed": "Yes: order is newest first, nothing else.",
      "Ranked feed": "No: relevance matters more than predictability.",
    },
    examples: {
      "Chronological feed": "An emergency-alerts or team-updates feed where the latest item must be on top.",
      "Ranked feed": "A friend’s wedding photos from yesterday shown above a brand’s post from five minutes ago.",
    },
  },
  {
    question: "Do you have the signals and the serving budget to score candidates?",
    answers: {
      "Chronological feed": "No: one sorted list, no model, cheapest to serve.",
      "Ranked feed": "Yes: interaction history, a model to predict engagement and time to score each candidate.",
    },
    examples: {
      "Chronological feed": "An early-stage product with no interaction history to learn from.",
      "Ranked feed": "A mature app scoring a few hundred candidates per feed request.",
    },
  },
  {
    question: "Does pagination need to be stable?",
    answers: {
      "Chronological feed": "Easy: the key (created time, post id) never changes.",
      "Ranked feed": "Needs care: freeze the ranked candidate list per session, or scores drift between pages.",
    },
    examples: {
      "Chronological feed": "A cursor of (created_at, post_id) works for weeks.",
      "Ranked feed": "The ranked list is computed at session start and paged by (score, post_id); a refresh re-ranks.",
    },
  },
];

export const PAGING_OPTIONS = ["Offset pagination", "Keyset cursor"];

export const PAGING_DECISIONS: DecisionRow[] = [
  {
    question: "Do items get inserted or removed above the reader while they page?",
    answers: {
      "Offset pagination": "No: the list is fixed while it is read.",
      "Keyset cursor": "Yes: new posts arrive and old ones are deleted constantly.",
    },
    examples: {
      "Offset pagination": "An admin report of last month’s orders.",
      "Keyset cursor": "A home feed or a comment thread under a viral post.",
    },
  },
  {
    question: "Does the reader need to jump to page N?",
    answers: {
      "Offset pagination": "Yes: offset = (N − 1) × page size.",
      "Keyset cursor": "No: only next (and maybe previous).",
    },
    examples: {
      "Offset pagination": "Search results with numbered pages at the bottom.",
      "Keyset cursor": "Infinite scroll on a phone.",
    },
  },
  {
    question: "How deep does paging go?",
    answers: {
      "Offset pagination": "Shallow: the database still reads and discards every skipped row.",
      "Keyset cursor": "Any depth: an index seek to the key, then read one page.",
    },
    examples: {
      "Offset pagination": "Page 3 of a settings list.",
      "Keyset cursor": "A profile with 10,000 posts scrolled to the bottom.",
    },
  },
];

// ---------------------------------------------------------------- code

export const KOTLIN_CURSOR = `import java.util.Base64

/** Position in a descending feed: the sort key of the last item served, then its id to break ties. */
data class FeedCursor(val key: Double, val postId: Long)
data class Post(val id: Long, val key: Double) // key = score, or created time for a chronological feed

private val enc = Base64.getUrlEncoder().withoutPadding()
private val dec = Base64.getUrlDecoder()

fun FeedCursor.encode(): String = enc.encodeToString("$key:$postId".toByteArray())

fun decodeCursor(token: String): FeedCursor? = runCatching {
    val (key, id) = String(dec.decode(token)).split(":", limit = 2)
    FeedCursor(key.toDouble(), id.toLong())
}.getOrNull() // a tampered or stale token is a 400, not a crash

/** The next page: everything strictly after the cursor in (key DESC, postId DESC) order. */
fun nextPage(ranked: List<Post>, cursor: FeedCursor?, limit: Int): List<Post> =
    ranked.asSequence()
        .filter { p -> cursor == null || p.key < cursor.key || (p.key == cursor.key && p.id < cursor.postId) }
        .take(limit)
        .toList()`;

export const KOTLIN_ID = `const val EPOCH_MS = 1_314_220_021_721L // custom epoch from Instagram's 2012 next_id()

fun packId(nowMs: Long, shard: Int, seq: Int): Long {
    require(shard in 0 until (1 shl 13) && seq in 0 until (1 shl 10))
    return ((nowMs - EPOCH_MS) shl 23) or (shard.toLong() shl 10) or seq.toLong()
}

fun createdAtMs(id: Long) = (id ushr 23) + EPOCH_MS
fun shardOf(id: Long) = ((id ushr 10) and 0x1FFF).toInt()`;

// ---------------------------------------------------------------- mistakes and takeaways

export const PITFALLS: Pitfall[] = [
  { mistake: "Uploading image bytes through the API servers", consequence: "App servers spend memory and bandwidth relaying megabytes. Hand out a presigned URL and let the client write straight to blob storage." },
  { mistake: "Creating the post without an idempotency key", consequence: "A retry after a timeout creates the same post twice on the reader’s profile." },
  { mistake: "Serving the original to every screen", consequence: "A phone downloads a 2.4 MB, 4032 px image to draw it 390 px wide. Store variants and pick by width × DPR." },
  { mistake: "Paging a live feed by offset", consequence: "A new post on top repeats an item; a deletion above skips one. Use a keyset cursor of (sort key, post id)." },
  { mistake: "Pushing every post to every follower", consequence: "One celebrity post becomes tens of millions of writes. Pull accounts above a follower threshold." },
  { mistake: "Re-ranking on every page request", consequence: "Scores decay with time, so the order shifts between pages and the cursor no longer means the same position. Freeze the ranked list per session." },
  { mistake: "A single like_count row updated synchronously", consequence: "A viral post turns one row into a lock hotspot. Record likes idempotently and aggregate counts asynchronously." },
  { mistake: "Ids from one global auto-increment", consequence: "A single sequence is a bottleneck and leaks volume. Generate time-sortable ids per shard." },
];

export const TAKEAWAYS: React.ReactNode[] = [
  "Uploads go straight to blob storage with a presigned URL; a separate “create post” call with an idempotency key makes the post.",
  "Resize once into a few widths, serve them from a CDN, and let each device fetch the smallest variant at least width × DPR wide.",
  "The feed is hybrid: push post ids into followers’ precomputed lists, pull celebrities at read time, then merge.",
  "Ranking (affinity × engagement × recency, in real systems a learned model) answers “which of too many posts first”; chronological is simpler and predictable.",
  "Page a live feed with a keyset cursor (sort key, post id), not an offset, and freeze a ranked list for the session.",
  "Time-sortable 64-bit ids (41 bits time, 13 shard, 10 sequence at Instagram) give sorting and shard routing in one number.",
];

/** Text and data for the back-of-the-envelope estimation page, kept apart from its layout in page.tsx. */
import type { AnalogyItem } from "@/components/concept/analogy";
import type { DataTableRow } from "@/components/concept/data-table";
import type { DecisionRow } from "@/components/concept/decision-table";
import type { Pitfall } from "@/components/concept/pitfall-list";
import type { Term } from "@/components/concept/term-list";
import type { FlowStep } from "@/components/viz/flow-chain";
import {
  AVAILABILITY_LEVELS,
  SECONDS_PER_DAY,
  SECONDS_PER_MONTH,
  SECONDS_PER_YEAR,
  downtimeSeconds,
  fmtDuration,
  fmtPercent,
} from "@/lib/sim/back-of-envelope-estimation";

const row = (key: string, ...cells: React.ReactNode[]): DataTableRow => ({ key, cells });

export const MOVING_ANALOGY: AnalogyItem[] = [
  {
    analogy: "Before booking a removal van you count rooms, not spoons: “three bedrooms, about 40 boxes”",
    stands_for: "estimating from a few big inputs (daily users, actions per user, object size), rounded hard",
  },
  {
    analogy: "40 boxes at roughly 0.1 m³ each is 4 m³, plus furniture: a small van won’t do, a 7.5-tonne truck will",
    stands_for: "the estimate exists to pick a size class (one database, replicas + cache, sharding), not to get the exact number",
  },
  {
    analogy: "You tell the company “assuming the piano stays”, so they know what the quote rests on",
    stands_for: "stating assumptions out loud, so the interviewer can correct an input instead of the conclusion",
  },
  {
    analogy: "Everything has to go down one narrow staircase, so the slowest step sets the pace of the whole move",
    stands_for: "the bottleneck: the one resource (writes, storage, egress) the estimate shows will run out first",
  },
  {
    analogy: "Two vans booked in case one breaks down, but both from the same depot that floods",
    stands_for: "redundancy improving availability, until a common cause (one zone, one bad deploy) takes out every copy",
  },
];

// ---------------------------------------------------------------- numbers

/** Columns: operation, Dean's LADIS 2009 slide, Colin Scott's extrapolation model at its 2020 setting, today's order of magnitude. */
export const LATENCY_ROWS: DataTableRow[] = [
  row("l1", "L1 cache reference", "0.5 ns", "1 ns", "~1 ns: a few CPU cycles"),
  row("mispredict", "Branch mispredict", "5 ns", "3 ns", "a few ns (~10–20 cycles)"),
  row("l2", "L2 cache reference", "7 ns", "4 ns", "a few ns"),
  row("mutex", "Mutex lock/unlock (uncontended)", "25 ns", "17 ns", "tens of ns; contention costs far more"),
  row("mem", "Main memory (DRAM) reference", "100 ns", "100 ns", "~100 ns: DRAM latency has barely moved since ~2000"),
  row("zippy", "Compress 1 KB (Zippy, now Snappy)", "3 µs", "2 µs", "µs: CPU work is cheap next to I/O"),
  row("net2k", "Send 2 KB over the network", "20 µs at 1 Gbit/s", "44 ns", "<1 µs on the wire at 25–100 Gbit/s; the round trip dominates"),
  row("ssd", "Random 4 KB read from an SSD", "not listed", "16 µs", "tens of µs: Micron 9550 (PCIe 5.0 NVMe) rates 60 µs typical at queue depth 1"),
  row("mem1mb", "Read 1 MB sequentially from memory", "250 µs", "3 µs", "µs: bandwidth grew, latency didn’t"),
  row("ssd1mb", "Read 1 MB sequentially from an SSD", "not listed", "49 µs", "~70 µs at a PCIe 5.0 drive’s ~14 GB/s"),
  row("dc", "Round trip within one datacenter", "500 µs", "500 µs (marked a guess)", "under a millisecond"),
  row("seek", "Disk seek (spinning HDD)", "10 ms", "2.5 ms", "ms: why random I/O on HDDs is avoided"),
  row("disk1mb", "Read 1 MB sequentially from an HDD", "20 ms", "0.8 ms", "ms"),
  row("wan", "Packet California → Netherlands → California", "150 ms", "150 ms", "~100–150 ms; the floor is the speed of light in fibre"),
];

export const RTT_FORMULA = `light in fibre ≈ c / 1.47 ≈ 204,000 km/s  ≈ 5 µs per km, one way

New York ↔ London   5,570 km great circle → ≥ 55 ms round trip
San Francisco ↔ Amsterdam 8,770 km        → ≥ 86 ms round trip
(real routes are longer than the great circle and add switching, so measured RTTs are higher)`;

export const POWERS_ROWS: DataTableRow[] = [
  row("kb", "2¹⁰", "1,024", "≈ 10³", "KB (kilo)", "a short text record"),
  row("mb", "2²⁰", "1,048,576", "≈ 10⁶", "MB (mega)", "a compressed photo, a minute of music"),
  row("gb", "2³⁰", "1,073,741,824", "≈ 10⁹", "GB (giga)", "a few minutes of HD video"),
  row("tb", "2⁴⁰", "≈ 1.10 × 10¹²", "≈ 10¹²", "TB (tera)", "one large disk"),
  row("pb", "2⁵⁰", "≈ 1.13 × 10¹⁵", "≈ 10¹⁵", "PB (peta)", "a large company’s photo archive"),
];

export const TIME_ROWS: DataTableRow[] = [
  row("day", "Seconds in a day", SECONDS_PER_DAY.toLocaleString("en-US"), "≈ 10⁵ (round down: you overestimate QPS by ~16%, the safe side)"),
  row("month", "Seconds in a month", Math.round(SECONDS_PER_MONTH).toLocaleString("en-US"), "≈ 2.5 × 10⁶"),
  row("year", "Seconds in a year", SECONDS_PER_YEAR.toLocaleString("en-US"), "≈ 3 × 10⁷ (π × 10⁷ is a famous mnemonic)"),
  row("1m", "1 million requests a day", "≈ 11.6 per second", "≈ 12/s"),
  row("100m", "100 million a day", "≈ 1,157 per second", "≈ 1k/s"),
  row("1b", "1 billion a day", "≈ 11,574 per second", "≈ 10k/s"),
];

export const SIZE_ROWS: DataTableRow[] = [
  row("id", "An id, timestamp or counter", "8 B", "a 64-bit integer"),
  row("uuid", "A UUID", "16 B (36 as text)", "128 bits"),
  row("tweet", "A short text post with metadata", "~300 B – 1 KB", "280 characters of UTF-8 plus ids, timestamps, counts"),
  row("url", "A short-link record", "~500 B", "the long URL (often ~100 B) plus code, owner, dates, index overhead"),
  row("thumb", "A thumbnail", "~10–50 KB", "depends on dimensions and format"),
  row("photo", "A phone photo, compressed for the web", "~200 KB – 2 MB", "originals from a modern phone are several MB"),
  row("video", "One minute of 1080p video", "~40–60 MB", "at ~5–8 Mbit/s; 4K is several times more"),
];

// ---------------------------------------------------------------- method

export const METHOD_STEPS: FlowStep[] = [
  { label: "Users", detail: "DAU × actions" },
  { label: "Per day", detail: "÷ 10⁵ s" },
  { label: "Avg QPS", detail: "× peak factor" },
  { label: "Peak QPS", detail: "÷ per-server" },
  { label: "Servers" },
];

export const METHOD_ROWS: DataTableRow[] = [
  row("qps", "QPS", "requests per day ÷ 86,400", "100M/day → ~1.2k/s"),
  row("peak", "Peak QPS", "average × peak factor (2–3 for a consumer app with a daily cycle; much more for launches, sales, live events)", "1.2k × 2 → 2.4k/s"),
  row("rw", "Read/write split", "write QPS × reads per write", "10:1 → 12k reads/s"),
  row("storage", "Storage", "writes per day × bytes per write × 365 × years × copies", "50 GB/day → 18 TB/yr → 548 TB in 10 yr × 3"),
  row("bw", "Bandwidth", "QPS × bytes per request (in for writes, out for reads)", "12k/s × 500 B → 6 MB/s out"),
  row("cache", "Cache", "20% of a day’s reads × object size (the 80/20 rule)", "0.2 × 10⁹ × 500 B → 100 GB"),
  row("servers", "Servers", "peak QPS ÷ what one server handles (measure it), plus spares", "25k ÷ 5k → 5, run 6–7"),
  row("conc", "Concurrency", "Little’s law: peak QPS × time per request", "25k/s × 10 ms → 250 in flight"),
];

export const URL_WORKED = `Assumptions (say them out loud)
  100M new short links a day, 10 redirects per link created, peak = 2 × average
  500 B per record, kept 10 years, 3 copies

Traffic
  writes  10⁸ / 10⁵ s        ≈ 1,000/s   (exact 1,157)   peak ≈ 2.3k/s
  reads   10 × writes        ≈ 10,000/s  (exact 11,574)  peak ≈ 23k/s

Storage
  per day   10⁸ × 500 B      = 50 GB
  per year  50 GB × 365      ≈ 18 TB
  10 years  × 10             ≈ 180 TB per copy, ≈ 550 TB with 3 copies

Bandwidth  23k/s × 500 B     ≈ 12 MB/s at peak   (tiny)
Cache      0.2 × 10⁹ × 500 B = 100 GB            (fits in RAM on a few nodes)
Key space  10⁸ × 365 × 10    ≈ 3.65 × 10¹¹ links
           62⁷ ≈ 3.5 × 10¹² → 7 base-62 characters are enough`;

export const PHOTO_WORKED = `Assumptions (illustrative)
  100M DAU, 1 in 5 users uploads a photo a day (20M uploads/day)
  each photo is viewed 100 times, peak = 3 × average
  500 KB per photo as served, metadata 1 KB, kept 5 years, 3 copies

Traffic
  uploads  2 × 10⁷ / 10⁵ s   ≈ 200/s      (exact 231)     peak ≈ 700/s
  views    100 × uploads     ≈ 20,000/s   (exact 23,148)  peak ≈ 70k/s

Storage
  photos    2 × 10⁷ × 500 KB = 10 TB/day → 3.65 PB/yr → ≈ 55 PB (5 yr × 3)
  metadata  2 × 10⁷ × 1 KB   = 20 GB/day → ≈ 36 TB per copy over 5 years

Bandwidth  70k/s × 500 KB    ≈ 35 GB/s ≈ 280 Gbit/s at peak
Cache      0.2 × 2 × 10⁹ × 500 KB = 200 TB  → not RAM: CDN edge caches`;

// ---------------------------------------------------------------- availability

export const NINES_ROWS: DataTableRow[] = AVAILABILITY_LEVELS.map((a) =>
  row(
    String(a),
    fmtPercent(a),
    fmtDuration(downtimeSeconds(a, SECONDS_PER_YEAR)),
    fmtDuration(downtimeSeconds(a, SECONDS_PER_MONTH)),
    fmtDuration(downtimeSeconds(a, 7 * SECONDS_PER_DAY)),
    fmtDuration(downtimeSeconds(a, SECONDS_PER_DAY)),
  ),
);

export const SLX_TERMS: Term[] = [
  {
    term: "SLI: service level indicator",
    detail: "“A carefully defined quantitative measure of some aspect of the level of service”: the share of requests that succeeded, the share answered within 300 ms.",
  },
  {
    term: "SLO: service level objective",
    detail: "“A target value or range of values for a service level that is measured by an SLI”: 99.9% of requests succeed over 30 days.",
  },
  {
    term: "SLA: service level agreement",
    detail: "A contract with users “that includes consequences of meeting (or missing) the SLOs”, such as service credits. No consequence, says the SRE book, means it is an SLO.",
  },
  {
    term: "Error budget",
    detail: "1 − SLO: the unreliability you are allowed. At 99.9% over 30 days that is 43 minutes, or 1 failed request in 1,000. While budget is left, ship; when it is spent, slow releases and fix reliability.",
  },
];

export const SERIES_PARALLEL = `Series (every component must be up):      A = A₁ × A₂ × … × Aₙ
  99.9% × 99.9%                     = 99.8%     (twice the downtime)
  five services at 99.9%            ≈ 99.5%     (≈ 44 h/yr)

Parallel (any one copy is enough):        A = 1 − (1 − A₁)(1 − A₂)…
  two copies at 99.9%               = 1 − 0.001² = 99.9999%
  ...only if their failures are independent and failover is instant`;

// ---------------------------------------------------------------- Little's law

export const LITTLE_ROWS: DataTableRow[] = [
  row("threads", "Request threads", "2,000 req/s × 200 ms", "400 requests in flight → 400 busy threads with blocking I/O"),
  row("db", "Database connections", "5,000 queries/s × 4 ms each", "20 connections busy on average; size the pool above that for bursts"),
  row("queue", "A queue’s backlog", "1,000 msg/s arriving, 30 s wait", "30,000 messages sitting in the queue"),
  row("backwards", "Solve for W", "200 in flight ÷ 1,000 req/s", "each request spends 200 ms in the system on average"),
];

export const POOL_KOTLIN = `// Little's law: average in flight = arrival rate × time in system.
fun inFlight(requestsPerSecond: Double, secondsPerRequest: Double): Double =
    requestsPerSecond * secondsPerRequest

fun main() {
    val peakQps = 5_000.0
    val queryTime = 0.004 // 4 ms per query, measured at p50
    val busy = inFlight(peakQps, queryTime) // 20.0 connections busy on average
    // Bursts and slow queries push it above the average: leave headroom, then load-test.
    println("average busy connections: $busy")
}`;

// ---------------------------------------------------------------- interviews

export const INTERVIEW_STEPS: FlowStep[] = [
  { label: "Assume", detail: "say the inputs" },
  { label: "Traffic", detail: "QPS, peak, r:w" },
  { label: "Storage", detail: "per day, total" },
  { label: "Bandwidth", detail: "in, out" },
  { label: "Decide", detail: "what it implies" },
];

export const INTERVIEW_ROWS: DataTableRow[] = [
  row("url", "URL shortener", "~1k writes/s, ~10k reads/s, ~180 TB over 10 years", "Requests fit one box; the data doesn’t: shard by short code, cache hot links"),
  row("photo", "Photo or video sharing", "Hundreds of uploads/s, tens of GB/s out", "Blob storage for bytes, CDN for reads, sharded metadata"),
  row("chat", "Chat / messaging", "Tens of thousands of writes/s", "Write-heavy: partitioned storage (by conversation), fan-out on delivery"),
  row("feed", "News feed", "Reads ≫ writes, hot celebrity posts", "Precompute feeds for most users, merge celebrity posts at read time, cache"),
  row("rate", "Rate limiter", "One counter check per request at full QPS", "In-memory counters (Redis), latency budget of ~1 ms"),
  row("search", "Typeahead / search", "Very high read QPS, small responses", "Cache popular prefixes; index sharded and replicated"),
];

// ---------------------------------------------------------------- decide

export const ONE_BOX = "One box";
export const REPLICAS = "Replicas + cache";
export const SHARD = "Sharding";
export const BLOB_CDN = "Blob store + CDN";
export const DECIDE_OPTIONS = [ONE_BOX, REPLICAS, SHARD, BLOB_CDN];

export const DECIDE_ROWS: DecisionRow[] = [
  {
    question: "What is peak write QPS?",
    answers: {
      [ONE_BOX]: "Up to a few thousand per second",
      [REPLICAS]: "Still a few thousand: replicas don’t add write capacity",
      [SHARD]: "Beyond what one primary takes (rule of thumb: ~5–10k/s of simple writes)",
      [BLOB_CDN]: "Uploads are few; the bytes go straight to object storage",
    },
    examples: {
      [ONE_BOX]: "A B2B invoicing app: 50 invoices a second at month-end",
      [REPLICAS]: "A news site: a few hundred article edits a minute",
      [SHARD]: "A chat app: 2 billion messages a day, ~46k writes/s at peak",
      [BLOB_CDN]: "A photo app: 700 uploads/s, each a presigned PUT to S3",
    },
  },
  {
    question: "What is peak read QPS and the read:write ratio?",
    answers: {
      [ONE_BOX]: "Hundreds to ~10k/s",
      [REPLICAS]: "Tens to hundreds of thousands per second, mostly reads (10:1 or more)",
      [SHARD]: "Reads that miss the cache still exceed what replicas of one dataset can serve",
      [BLOB_CDN]: "Most reads are for the same popular files",
    },
    examples: {
      [ONE_BOX]: "An internal admin tool: 35 reads/s",
      [REPLICAS]: "A URL shortener: 23k redirects/s, 10 reads per write",
      [SHARD]: "A social graph lookup service with no cacheable hot set",
      [BLOB_CDN]: "A viral video watched by millions in an hour",
    },
  },
  {
    question: "How big is the data (one copy, over its retention)?",
    answers: {
      [ONE_BOX]: "Up to a few TB: backups and restores take hours, not days",
      [REPLICAS]: "Same as one box: every replica holds all of it",
      [SHARD]: "Tens of TB and up, or growing past one node within the plan’s horizon",
      [BLOB_CDN]: "PBs of files; the database keeps only a metadata row each",
    },
    examples: {
      [ONE_BOX]: "A SaaS CRM: 91 GB after five years",
      [REPLICAS]: "A product catalogue of 2 TB read by every page view",
      [SHARD]: "A URL shortener: 180 TB of links over 10 years",
      [BLOB_CDN]: "A photo feed: 55 PB of images, 36 TB of metadata",
    },
  },
  {
    question: "How big is each object?",
    answers: {
      [ONE_BOX]: "Small rows (bytes to a few KB)",
      [REPLICAS]: "Small rows, read often",
      [SHARD]: "Small rows, but very many of them",
      [BLOB_CDN]: "Large files (≳ 100 KB): images, video, documents, backups",
    },
    examples: {
      [ONE_BOX]: "Orders, users, settings",
      [REPLICAS]: "Product pages and prices",
      [SHARD]: "Chat messages of ~200 B, billions a day",
      [BLOB_CDN]: "Profile photos, PDF invoices, video segments",
    },
  },
  {
    question: "What latency target, and where are the users?",
    answers: {
      [ONE_BOX]: "One region is fine; a DB call is well under a millisecond away",
      [REPLICAS]: "p99 needs cache hits (DRAM-speed) rather than disk reads",
      [SHARD]: "Each query should touch one shard; cross-shard queries cost a fan-out",
      [BLOB_CDN]: "Users worldwide: a cross-continent round trip is ≥ 55–86 ms, so serve from the edge",
    },
    examples: {
      [ONE_BOX]: "A back-office app used in one country",
      [REPLICAS]: "A storefront promising product pages under 100 ms",
      [SHARD]: "User data sharded by user id so a profile read hits one node",
      [BLOB_CDN]: "A streaming service whose viewers are on every continent",
    },
  },
];

// ---------------------------------------------------------------- mistakes, takeaways

export const PITFALLS: Pitfall[] = [
  {
    mistake: "Chasing precision",
    consequence: "Spending five minutes on 86,400 vs 100,000 or 1,000 vs 1,024 buys nothing: the inputs are guesses within 2×. Round to one significant figure and move on.",
  },
  {
    mistake: "Not stating assumptions",
    consequence: "The interviewer can’t tell a wrong input from a wrong method. Say “assume 100M DAU, 10:1 reads” before the arithmetic, and write it down.",
  },
  {
    mistake: "Sizing for the average",
    consequence: "Traffic has a daily peak and spikes. A system sized for average QPS falls over every evening. Multiply by a peak factor and leave headroom.",
  },
  {
    mistake: "Forgetting replication, indexes and growth",
    consequence: "Raw data × 3 copies, plus index and overhead, plus years of growth, is often 5–10× the first number. Storage estimates without them are too small.",
  },
  {
    mistake: "Mixing bits and bytes",
    consequence: "Network links are quoted in bits per second, storage in bytes: 1 Gbit/s is 125 MB/s. Off by 8× is a different architecture.",
  },
  {
    mistake: "Estimating and then not using it",
    consequence: "The number is only worth something if it changes the design: “23k reads/s, so a cache in front of the database”. An estimate with no conclusion is wasted interview time.",
  },
  {
    mistake: "Multiplying redundant availabilities as if failures were independent",
    consequence: "Two replicas in the same zone, on the same deploy, behind the same config share failures. 99.9999% on paper can be 99.9% in practice.",
  },
  {
    mistake: "Treating Dean’s numbers as exact or current",
    consequence: "They are 2009 orders of magnitude for spinning disks and 1 Gbit/s networks. Use the ratios (memory ≪ SSD ≪ network ≪ disk seek ≪ cross-continent), not the digits.",
  },
];

export const TAKEAWAYS: React.ReactNode[] = [
  "Estimate to choose an architecture, not to predict the future: round to one significant figure and say your assumptions first.",
  "A day is ~10⁵ seconds: 1M requests a day is ~12/s, 100M is ~1k/s, 1B is ~10k/s. Multiply by a peak factor.",
  "Storage = writes/day × size × 365 × years × copies; bandwidth = QPS × size; cache ≈ 20% of a day’s reads × size; servers = peak QPS ÷ per-server capacity.",
  "Know the ratios: memory ~100 ns, NVMe read tens of µs, datacenter round trip ~0.5 ms, disk seek ~ms, cross-continent ≥ 50–150 ms (the speed of light in fibre).",
  "Each extra nine is 10× less downtime: 99.9% is ~8.8 h a year, 99.99% ~53 min. Components in series multiply; redundancy helps only as far as failures are independent.",
  "Little’s law, L = λW, turns QPS and latency into threads, connections and queue depth.",
  "End every estimate with a decision: one box, replicas + cache, sharding, or blob store + CDN.",
];

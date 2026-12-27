import type { AnalogyItem } from "@/components/concept/analogy";
import type { DataTableRow } from "@/components/concept/data-table";
import type { DecisionRow } from "@/components/concept/decision-table";
import type { Pitfall } from "@/components/concept/pitfall-list";
import type { FlowStep } from "@/components/viz/flow-chain";
import { estimate, keySpace } from "@/lib/sim/url-shortener";

const rows = (table: React.ReactNode[][]): DataTableRow[] => table.map((cells, i) => ({ key: String(i), cells }));
const round = (x: number, digits = 1) => x.toLocaleString("en", { maximumFractionDigits: digits });

export const FUNCTIONAL = [
  "Shorten: given a long URL, return a short link such as s.example/aZ3kQ9x.",
  "Redirect: opening the short link sends the browser to the long URL.",
  "Custom alias: a user may ask for a readable code (s.example/spring-sale) if it is free.",
  "Expiry: a link can stop working after a date the creator chooses.",
  "Analytics: click counts per link, broken down by day, referrer and country.",
];

export const NON_FUNCTIONAL = [
  "Redirects are fast and highly available. A short link pasted into an email or printed on a poster breaks everywhere at once if the service is down.",
  "Reads dominate writes by orders of magnitude, so the read path gets the cache and the replicas.",
  "A code, once issued, keeps pointing at the same URL. Codes are never handed to someone else while old copies may still be in circulation.",
  "Codes are hard to guess when links may be private, so nobody can walk the code space and harvest URLs.",
  "Analytics may lag by seconds or minutes. The redirect must never wait for it.",
];

export const CLARIFY = [
  "How many new links a month, and how many clicks per link? (Sets the rates below.)",
  "Can a destination be edited after creation? (Decides 301 or 302.)",
  "Does the same long URL always get the same code, or one per request? (Decides hash or not.)",
  "How short must the code be, and must it be unguessable?",
];

// ---------------------------------------------------------------- estimates

export const ASSUMED = { newPerMonth: 100e6, readWrite: 100, recordBytes: 500, years: 5 } as const;
export const EST = estimate(ASSUMED);

export const ASSUMPTIONS = rows([
  ["New links", "100 million a month", "Illustrative interview figure; ask the interviewer."],
  ["Read : write", "100 : 1", "Each link is clicked about 100 times over its life (illustrative)."],
  ["Bytes per link", "500 B", "Code, long URL (often a few hundred characters), timestamps, owner and index overhead (illustrative)."],
  ["Retention", "5 years", "How long codes must stay unique and stored."],
]);

export const ESTIMATES = rows([
  ["Writes per second", `100M ÷ (30 × 86,400 s) ≈ ${round(EST.writesPerSec)}/s`, "Average; plan for a peak a few times higher."],
  ["Reads per second", `${round(EST.writesPerSec)} × 100 ≈ ${round(EST.readsPerSec, 0)}/s`, "The number the redirect path, cache and replicas are sized for."],
  ["Links in 5 years", `100M × 12 × 5 = ${round(EST.totalUrls / 1e9)} billion`, "The key space has to hold all of them."],
  ["Storage", `${round(EST.totalUrls / 1e9)}B × 500 B = ${round(EST.storageBytes / 1e12)} TB`, "One copy, before replication. Small enough for a few shards."],
  ["Code length", `62^5 = ${round(keySpace(5) / 1e6, 0)}M < 6B ≤ 62^6 = ${round(keySpace(6) / 1e9)}B`, `Six base62 characters fit. With random codes the table ends ${round(EST.loadAtMinK * 100)}% full, so about one insert in nine retries; seven characters cut that to ${round(EST.loadAtNextK * 100, 2)}%.`],
]);

// ---------------------------------------------------------------- API and data model

export const CREATE_REQUEST = `POST /api/v1/urls HTTP/1.1
Host: s.example
Content-Type: application/json
Authorization: Bearer <token>

{
  "longUrl": "https://example.com/articles/2026/how-caching-works?utm_source=newsletter",
  "customAlias": "caching-guide",
  "expiresAt": "2027-06-30T00:00:00Z"
}`;

export const CREATE_RESPONSE = `HTTP/1.1 201 Created
Location: https://s.example/caching-guide
Content-Type: application/json

{ "code": "caching-guide", "shortUrl": "https://s.example/caching-guide", "expiresAt": "2027-06-30T00:00:00Z" }`;

export const REDIRECT_RESPONSE = `GET /caching-guide HTTP/1.1
Host: s.example

HTTP/1.1 302 Found
Location: https://example.com/articles/2026/how-caching-works?utm_source=newsletter
Cache-Control: private, max-age=0`;

export const API_ERRORS = rows([
  ["400 Bad Request", "The long URL is malformed or uses a blocked scheme (javascript:, data:)."],
  ["409 Conflict", "The custom alias is already taken."],
  ["429 Too Many Requests", "The caller is creating links faster than its quota allows."],
  ["404 Not Found", "No such code on GET /{code}."],
  ["410 Gone", "The code existed but has expired. RFC 9110 defines 410 for a resource that is no longer available and likely won't return."],
]);

export const URL_TABLE = rows([
  ["code", "varchar(16), primary key", "Every redirect is a lookup by this key."],
  ["long_url", "text", "Up to a validated maximum length."],
  ["created_at", "timestamp", ""],
  ["expires_at", "timestamp, nullable", "Checked on every read; drives the cleanup job."],
  ["owner_id", "bigint, nullable", "Secondary index for a user's \"my links\" page."],
  ["is_custom", "boolean", "Custom aliases are never recycled."],
]);

export const CLICK_TABLE = rows([
  ["code, day", "composite key", "One row per link per day, not per click."],
  ["clicks", "counter", "Incremented by the aggregator in batches."],
  ["by_country, by_referrer", "map or child rows", "Top values only; raw events stay in the event log."],
]);

// ---------------------------------------------------------------- high-level design

export const WRITE_PATH: FlowStep[] = [
  { label: "Client", detail: "POST /api/v1/urls" },
  { label: "API service", detail: "validate, rate-limit", tone: "primary" },
  { label: "Code generator", detail: "range lease or hash", tone: "primary" },
  { label: "URL store", detail: "insert if code is free", tone: "success" },
];

export const READ_PATH: FlowStep[] = [
  { label: "Browser", detail: "GET /aZ3kQ9x" },
  { label: "Redirect service", detail: "stateless, many replicas", tone: "primary" },
  { label: "Cache", detail: "code → long URL", tone: "success" },
  { label: "URL store", detail: "only on a miss", tone: "side" },
];

export const ANALYTICS_PATH: FlowStep[] = [
  { label: "Redirect service", detail: "emit click event" },
  { label: "Event log / queue", detail: "buffered, async", tone: "side" },
  { label: "Aggregator", detail: "count per code per day", tone: "side" },
  { label: "Analytics store", detail: "dashboards", tone: "primary" },
];

export const ANALOGY: AnalogyItem[] = [
  { analogy: "You hand your coat to a cloakroom attendant", stands_for: "POST the long URL" },
  { analogy: "and get a small numbered ticket", stands_for: "the short code" },
  { analogy: "The attendant takes the next ticket off a roll, so no two coats share a number", stands_for: "a counter or leased range guarantees uniqueness" },
  { analogy: "Showing the ticket gets your coat back from its hook", stands_for: "GET /{code} → redirect to the long URL" },
  { analogy: "Coats of regulars hang by the counter, the rest at the back", stands_for: "hot codes in the cache, the rest in the database" },
  { analogy: "Torn-off ticket stubs in a box tell the manager how busy the night was", stands_for: "click events counted later by an aggregator" },
];

// ---------------------------------------------------------------- deciding

export const STRATEGIES = ["Hash", "Counter", "Ranges", "Random"];

export const DECISIONS: DecisionRow[] = [
  {
    question: "Must the same long URL always get the same code?",
    answers: {
      Hash: "Yes, for free: same input, same digest (until a collision forces a salt).",
      Counter: "No. Every request gets a new number; dedupe needs a separate lookup by URL.",
      Ranges: "No, same as a counter.",
      Random: "No. Each request draws a new code.",
    },
    examples: {
      Hash: "A link-preview bot shortens the same article URL thousands of times and should store it once.",
      Counter: "An internal tool where duplicate links are harmless.",
      Ranges: "A marketing platform where each campaign wants its own link (and its own click count) for the same landing page.",
      Random: "Per-recipient email links that must be counted separately.",
    },
  },
  {
    question: "Is it a problem if someone can guess other codes?",
    answers: {
      Hash: "Hard to guess without the URL, but anyone holding a URL can compute its code.",
      Counter: "Yes: code N means N − 1 and N + 1 exist. Avoid for private links.",
      Ranges: "Mostly guessable inside a block, since IDs run in order.",
      Random: "Unguessable, if drawn from a secure random source and the space is mostly empty.",
    },
    examples: {
      Hash: "Public links to public pages, where the URL is not secret anyway.",
      Counter: "Public links to public blog posts.",
      Ranges: "Public links where predictability is acceptable.",
      Random: "Links to shared documents or invoices that only the recipient should find.",
    },
  },
  {
    question: "Can every write reach a coordinator?",
    answers: {
      Hash: "Not needed; but every write must check the store for a clash.",
      Counter: "Yes, on every single write. The counter is the bottleneck and a single point of failure.",
      Ranges: "Only once per block, so the coordinator sees 1 call per thousands of writes.",
      Random: "Not needed; every write checks the store for a clash.",
    },
    examples: {
      Hash: "Several regions each insert into a store with a uniqueness constraint.",
      Counter: "A prototype on one PostgreSQL instance with a sequence.",
      Ranges: "Dozens of API servers across zones, each leasing blocks from ZooKeeper or a database row.",
      Random: "A serverless function per request, with a conditional insert into a key-value store.",
    },
  },
  {
    question: "How full will the key space get?",
    answers: {
      Hash: "Keep it sparse: retries grow as N / (N − n).",
      Counter: "Can fill it completely, since it never repeats.",
      Ranges: "Nearly full, minus blocks lost to restarts.",
      Random: "Keep it sparse, like hashing.",
    },
    examples: {
      Hash: "6 billion links in 7 characters: 0.17% full, almost no retries.",
      Counter: "6 billion links in 6 characters, nothing wasted.",
      Ranges: "A deploy that restarts 50 servers wastes up to 50 blocks; fine at 62^7, not at 62^5.",
      Random: "The same 6 billion in 6 characters would retry about one insert in nine.",
    },
  },
];

export const BOTTLENECKS = rows([
  ["Hot links (a viral post)", "Cache in the redirect tier and at a CDN edge; replicate hot keys.", "Cached redirects hide clicks unless the edge logs them."],
  ["Single counter", "Lease ranges per server, or pre-generate codes into a key pool.", "Restarts waste IDs; codes stop being strictly ordered."],
  ["Database reads", "Cache, read replicas, shard by hash of the code.", "Replica lag: a just-created link may 404 on a replica for a moment. Read the primary on a miss right after creation."],
  ["Click counting", "Emit events to a log and aggregate in batches.", "Counts lag; duplicates possible unless the aggregator is idempotent."],
  ["Collision checks", "Unique constraint plus conditional insert; longer codes keep retries rare.", "One extra round trip on a clash."],
  ["Abuse (spam, phishing)", "Rate limits on creation, scanning destinations, an interstitial warning page.", "Friction for honest users; scanning adds write latency."],
]);

export const FOLLOW_UPS = rows([
  ["How do you support custom aliases?", "Validate the characters and length, block reserved words (api, admin, login), then insert with a uniqueness constraint and return 409 on a clash. A Bloom filter can answer \"definitely free\" without a database read; a \"maybe taken\" still needs the real check. Keep aliases in the same table so a generated code can never equal an alias."],
  ["How does expiry work?", "Store expires_at, check it on every read and answer 410 or 404 once it has passed. Cap the cache TTL at the time left. Delete lazily on read plus a background sweep. Don't hand the code to a new URL straight away: old copies are still in emails and on posters."],
  ["Same long URL twice: same code?", "Only if the requirement says so. Hashing gives it naturally; otherwise keep an index on a hash of the long URL. Per-user or per-campaign links usually want separate codes and separate counts."],
  ["How do you count clicks accurately?", "Send 302 (or 301 with Cache-Control: no-store) so each click reaches you, log it as an event and aggregate asynchronously. Never block the redirect on the write."],
  ["How do you stop abuse?", "Rate-limit creation per account and IP, check destinations against malware and phishing lists, let users report links, and disable a code without deleting it."],
  ["How do you go multi-region?", "Serve redirects from every region with a local cache and replica. Writes need globally unique codes: give each region its own ranges (or a region character in the code) so regions never coordinate per write. Accept that a link created in one region may take replication lag to resolve in another."],
  ["Can a user change where a link points?", "Then cached 301s are a problem: browsers that stored the old redirect may keep using it. Use 302, or a 301 with a short max-age, for editable links."],
]);

export const PITFALLS: Pitfall[] = [
  { mistake: "Truncating a hash and skipping the collision check", consequence: "Two long URLs can share a code, and one of them silently redirects to the other's page. With 7 characters, a repeat is more likely than not after about 2.2 million links (birthday bound)." },
  { mistake: "Sizing the code length for today's link count", consequence: "Size it for every link you will ever keep (6 billion over 5 years here), and for random codes keep the table sparse so retries stay rare." },
  { mistake: "Sequential codes for private links", consequence: "Anyone can step through s.example/aZ3kQ9a, aZ3kQ9b… and harvest every shared document link." },
  { mistake: "Sending 301 and then promising exact click counts", consequence: "Browsers may reuse a stored 301 without asking the service, so repeat clicks never reach the counter." },
  { mistake: "Writing a database row per click on the redirect path", consequence: "Writes become as frequent as reads (about 3,900/s here), and a slow analytics store slows every redirect." },
  { mistake: "Recycling expired codes immediately", consequence: "Old printed or emailed links start sending people to someone else's page." },
  { mistake: "Treating a Bloom filter's \"maybe\" as \"taken\"", consequence: "False positives reject aliases that are actually free. Back it with the real uniqueness check." },
];

export const TAKEAWAYS = [
  "Start from the numbers: reads outnumber writes about 100 to 1, so the redirect path gets the cache, replicas and edge.",
  "62^k sets the code length. Size k for every link you will ever store; random and hash codes also need the table to stay sparse.",
  "Hash and random codes must check for clashes. The birthday bound says repeats appear long before the space looks full.",
  "A single counter is unique but guessable and a bottleneck. Leasing ranges removes the per-write coordination at the cost of wasted IDs on restart.",
  "301 lets browsers skip you (less load, lost clicks); 302 sends every click to you (exact counts, more load).",
  "Count clicks asynchronously, expire with 410 and a capped cache TTL, and never recycle codes that may still be in circulation.",
];

export const KOTLIN_BASE62 = `const val ALPHABET = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ"

fun encode(id: Long): String {
    require(id >= 0) { "id must not be negative" }
    if (id == 0L) return ALPHABET.take(1)
    val out = StringBuilder()
    var n = id
    while (n > 0) {
        out.append(ALPHABET[(n % 62).toInt()])
        n /= 62
    }
    return out.reverse().toString()
}

fun decode(code: String): Long = code.fold(0L) { acc, ch ->
    val digit = ALPHABET.indexOf(ch)
    require(digit >= 0) { "not a base62 character: $ch" }
    Math.addExact(Math.multiplyExact(acc, 62L), digit.toLong())
}

// encode(125) == "21", decode("21") == 125`;

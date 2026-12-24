/** Text and data for the CDN page, kept apart from its layout in page.tsx. */
import type { AnalogyItem } from "@/components/concept/analogy";
import type { DataTableRow } from "@/components/concept/data-table";
import type { DecisionRow } from "@/components/concept/decision-table";
import type { Pitfall } from "@/components/concept/pitfall-list";
import type { Term } from "@/components/concept/term-list";
import type { FlowStep } from "@/components/viz/flow-chain";

const row = (key: string, ...cells: React.ReactNode[]): DataTableRow => ({ key, cells });
const c = (s: string) => <code key={s}>{s}</code>;

export const WAREHOUSE_ANALOGY: AnalogyItem[] = [
  {
    analogy: "A publisher prints every book in one warehouse, and every reader in the world orders from it",
    stands_for: "a single origin: every request crosses the distance to it, and every request is its work",
  },
  {
    analogy: "The publisher opens bookshops in each city that keep the popular titles on the shelf",
    stands_for: "edge PoPs: caches near users that answer from a stored copy",
  },
  {
    analogy: "A shop that hasn’t got a title orders it from the warehouse once, then keeps a copy for the next customer",
    stands_for: "a pull CDN miss: the edge fetches from the origin and stores the response",
  },
  {
    analogy: "Each copy has a sell-by date; after it the shop checks with the warehouse whether a new edition is out",
    stands_for: "the TTL (max-age, s-maxage), then revalidation with If-None-Match and a 304 if nothing changed",
  },
  {
    analogy: "When a misprint is found, the publisher phones every shop to pull that title off the shelf",
    stands_for: "a purge (invalidation) by URL or by tag",
  },
  {
    analogy: "Better still, the corrected book gets a new ISBN, so no shop can confuse it with the old one",
    stands_for: "a versioned (fingerprinted) URL: new content, new cache key, nothing to purge",
  },
  {
    analogy: "Shops in one country restock from a regional depot instead of all calling the warehouse",
    stands_for: "tiered caching or an origin shield: one more cache between the edges and the origin",
  },
];

export const ORIGIN_LIMITS: Term[] = [
  {
    term: "Distance is latency",
    detail: (
      <>
        Light in optical fibre covers about 200 km per millisecond, so every 100 km adds about 1 ms of round trip before any
        router or queue. A new HTTPS connection costs a TCP round trip and a TLS 1.3 round trip before the request’s own: three
        round trips to a server 200 ms away is over half a second for the first byte.
      </>
    ),
  },
  {
    term: "Every request is the origin’s work",
    detail: "The same logo, script or video segment is served again for every user, using CPU, connections and disk on the one tier that is hardest to scale.",
  },
  {
    term: "Bandwidth is the bill",
    detail: "Data transfer out of a cloud region is usually charged per GB; serving every byte from the origin pays the full rate for every repeat.",
  },
  {
    term: "One place to overwhelm",
    detail: "A launch, a viral link or a DDoS lands on one data centre’s links and servers. There is nowhere to spread it.",
  },
];

export const MISS_PATH: FlowStep[] = [
  { label: "User → nearest PoP", detail: "a short round trip", tone: "primary" },
  { label: "Edge cache lookup", detail: "by the cache key", tone: "neutral" },
  { label: "Hit: answer from the copy", detail: "the origin never sees it", tone: "success" },
  { label: "Miss: fetch upstream", detail: "shield or origin, then store for the TTL", tone: "side" },
];

export const CDN_PROS = [
  "Far users get a nearby round trip for anything cached",
  "The origin serves each object once per TTL per cache, not once per user",
  "Spikes and floods spread across many PoPs",
  "TLS handshakes end close to the user; the CDN keeps warm connections to the origin",
];

export const CDN_CONS = [
  "Staleness: users can see old content until the TTL ends or a purge lands",
  "Invalidation becomes part of every deploy and every content change",
  "Another bill (requests, egress, features) and another vendor to learn",
  "Another dependency in the request path: its outage is your outage",
  "A cache-key or header mistake can serve one user’s private page to others",
];

export const ROUTING_ROWS: DataTableRow[] = [
  row(
    "how",
    "How the PoP is chosen",
    "The CDN’s authoritative DNS answers each lookup with the IP of a PoP it picks (latency, load, health)",
    "Every PoP announces the same IP prefixes over BGP; the internet’s routing delivers packets to a nearby one",
  ),
  row(
    "who",
    "Who uses it",
    "CloudFront (“DNS routes the request to the CloudFront POP … that can best serve the request”); Akamai’s mapping system",
    "Cloudflare (the same IPs announced from data centres worldwide). CloudFront also offers Anycast static IP lists for customers who need fixed IPs",
  ),
  row(
    "sees",
    "What it decides on",
    "The resolver’s address, not the user’s, unless the resolver passes the user’s subnet (EDNS Client Subnet, RFC 7871)",
    "Network paths as BGP sees them: usually near, not always the lowest latency",
  ),
  row(
    "shift",
    "Moving traffic away from a PoP",
    "Stop handing out its IP; clients move as cached DNS answers expire",
    "Withdraw its route; traffic moves within BGP convergence",
  ),
  row(
    "ddos",
    "Under a flood",
    "The CDN can hand out other PoPs, but attackers can aim at the IPs they already have",
    "Attack traffic lands on whichever PoPs are near the attacking machines, spread across the network",
  ),
];

export const TIER_ROWS: DataTableRow[] = [
  row("cf", "CloudFront", <>Regional edge caches between POPs and the origin (on by default); <strong>Origin Shield</strong> as an extra, paid layer in one AWS Region you choose</>),
  row("cl", "Cloudflare", <><strong>Tiered Cache</strong>: lower tiers ask an upper tier, and only upper tiers contact the origin. Smart Tiered Cache picks one upper tier per origin from latency data, on every plan</>),
  row("fa", "Fastly", <><strong>Shielding</strong>: a chosen POP acts as the only one that fetches from the origin</>),
];

export const PULL_PUSH_ROWS: DataTableRow[] = [
  row(
    "how",
    "How content gets there",
    "The edge fetches from your origin on the first miss and keeps it for the TTL",
    "You upload content to the CDN’s (or a cloud’s) storage ahead of time; the edge serves from that storage",
  ),
  row("origin", "Origin needed?", "Yes: a server or bucket answering HTTP", "No running server; the storage is the origin"),
  row(
    "fresh",
    "Freshness",
    "TTLs and purges decide when edges re-fetch",
    "You decide: upload a new file (ideally under a new name) and delete old ones",
  ),
  row(
    "fits",
    "Fits",
    "Most sites and APIs: content changes often, the catalogue is large, you want zero upload step",
    "Large, rarely changing files you know about in advance: video libraries, game patches, installers, a static site",
  ),
  row(
    "cost",
    "Main cost",
    "The first request per PoP per TTL is slow and hits the origin",
    "Storage for everything, including files nobody requests; an upload step in every release",
  ),
];

export const WHAT_TO_CACHE_ROWS: DataTableRow[] = [
  row("assets", "Scripts, styles, fonts", "Always", <>Fingerprinted names and {c("max-age=31536000, immutable")}</>),
  row("images", "Images", "Always", "Long TTL; resize and convert at the edge or ahead of time, and key on the size parameters only"),
  row("video", "Video (HLS/DASH segments)", "Always", "Segments never change: long TTL. A live playlist changes every few seconds, so its TTL stays below one segment’s length"),
  row("html", "Public HTML pages", "Usually", <>Short {c("s-maxage")} plus {c("stale-while-revalidate")}, or long TTL plus purge by tag on publish</>),
  row("api", "Public API GETs", "Often", <>Seconds of {c("s-maxage")} take most load off a hot endpoint; key on the query parameters that matter</>),
  row("personal", "Per-user pages and APIs", "Not in the shared cache", <>{c("private")} or {c("no-store")}; cache the public shell and fetch the personal part separately</>),
  row("writes", "POST, PUT, DELETE", "Never cached", "Proxied to the origin; CloudFront caches only GET and HEAD (and optionally OPTIONS)"),
  row("live", "WebSockets, SSE, long polls", "Pass through", <>{c("no-cache")} on streams; the CDN only proxies and terminates TLS</>),
];

export const STATIC_ASSET_HEAD = `GET /assets/app.3f9c2b1e.js HTTP/2
Host: www.example.com
Accept-Encoding: br, gzip

HTTP/2 200
Content-Type: text/javascript
Content-Encoding: br
Cache-Control: public, max-age=31536000, immutable
ETag: "3f9c2b1e"
Vary: Accept-Encoding
Age: 51234`;

export const HTML_HEAD = `GET /products/42 HTTP/2
Host: www.example.com

HTTP/2 200
Content-Type: text/html; charset=utf-8
Cache-Control: max-age=0, must-revalidate
CDN-Cache-Control: max-age=300, stale-while-revalidate=60, stale-if-error=86400
Cache-Tag: product-42, category-phones
ETag: "p42-v17"`;

export const REVALIDATE_HEAD = `# The edge's copy is stale, so it asks the origin whether it changed:
GET /products/42 HTTP/1.1
Host: origin.example.com
If-None-Match: "p42-v17"

HTTP/1.1 304 Not Modified
ETag: "p42-v17"
CDN-Cache-Control: max-age=300, stale-while-revalidate=60, stale-if-error=86400

# No body: the edge keeps its copy and starts a new 300 s of freshness.`;

export const PRIVATE_HEAD = `GET /account HTTP/2
Host: www.example.com
Cookie: session=7f3a9c

HTTP/2 200
Content-Type: text/html; charset=utf-8
Cache-Control: private, no-store`;

export const DIRECTIVE_ROWS: DataTableRow[] = [
  row("max", c("max-age=N"), "Fresh for N seconds in any cache: browser and CDN"),
  row("s", c("s-maxage=N"), <>Overrides {c("max-age")} in shared caches (CDNs, proxies) only. RFC 9111 §5.2.2.10</>),
  row("pub", c("public"), <>Explicitly cacheable, even for a request that carried {c("Authorization")} (which shared caches otherwise don’t reuse, §3.5)</>),
  row("priv", c("private"), "A shared cache must not store it; the browser may"),
  row("noc", c("no-cache"), "May be stored, but must be revalidated with the origin before every reuse. Not “don’t cache”"),
  row("nos", c("no-store"), "No cache may store any of the request or response"),
  row("mr", c("must-revalidate"), "Once stale, never serve it without revalidating (no serving stale on errors)"),
  row("swr", c("stale-while-revalidate=N"), "For N seconds after expiry, serve the stale copy at once and refresh it in the background (RFC 5861)"),
  row("sie", c("stale-if-error=N"), "For N seconds after expiry, serve the stale copy if the origin errors or can’t be reached (RFC 5861)"),
  row("imm", c("immutable"), "The content will never change while fresh, so clients skip revalidation, even on reload (RFC 8246)"),
];

export const TARGETED_ROWS: DataTableRow[] = [
  row(
    "cdncc",
    c("CDN-Cache-Control"),
    "RFC 9213 (June 2022), written by people from Akamai, Fastly and Cloudflare",
    <>A CDN that supports it uses it and ignores {c("Cache-Control")}; usually forwarded so a CDN further down applies it too. Cloudflare also reads {c("Cloudflare-CDN-Cache-Control")}, which it doesn’t forward</>,
  ),
  row(
    "sc",
    c("Surrogate-Control"),
    "Older (the 2001 W3C Edge Architecture note); used by Fastly",
    <>Fastly’s TTL order: {c("Surrogate-Control: max-age")}, then {c("s-maxage")}, then {c("max-age")}, then {c("Expires")}. Fastly strips it before the response reaches users</>,
  ),
];

export const VENDOR_DEFAULT_ROWS: DataTableRow[] = [
  row(
    "cf",
    "CloudFront",
    <>Honours {c("Cache-Control")}/{c("Expires")} within the cache policy’s minimum and maximum TTL; with no headers, the default TTL is <strong>24 hours</strong></>,
    "Collapses simultaneous misses with the same cache key; logs collapsed requests as hits",
  ),
  row(
    "cl",
    "Cloudflare",
    <>Caches by <strong>file extension</strong>, not MIME type: not HTML or JSON unless a Cache Rule says so. With no headers: 200/206/301 for 120 min, 302/303 for 20 min, 404/410 for 3 min. Won’t cache a response with {c("Set-Cookie")}</>,
    <>Collapses misses per data centre. Ignores {c("Vary")} by default, except {c("Vary: Accept-Encoding")}</>,
  ),
  row(
    "fa",
    "Fastly",
    <>With no freshness headers, <strong>2 minutes</strong> for cacheable statuses (or the service’s fallback TTL)</>,
    <>Supports {c("stale-while-revalidate")} and {c("stale-if-error")} (both default to 0)</>,
  ),
];

export const PURGE_ROWS: DataTableRow[] = [
  row(
    "cf",
    "CloudFront",
    <>Invalidation by path, with {c("*")} wildcards; by tag once a distribution has a {c("CacheTagConfig")} naming the response header that carries tags (comma-separated, up to 50 per object), then invalidate {c("#product:42")}</>,
    "First 1,000 paths a month free per account, then charged per path; a wildcard or a tag counts as one path however many files it removes. Quota: 150 paths or tags a second, 1 wildcard invalidation a second",
  ),
  row(
    "cl",
    "Cloudflare",
    <>By URL, by tag ({c("Cache-Tag")} header, comma-separated, stripped before visitors), by hostname, by prefix, or everything; all methods on every plan</>,
    "Rate limits per plan: tag, hostname, prefix and everything purges at 5 a minute (Free) to 50 a second (Enterprise); 100 tags per request",
  ),
  row(
    "fa",
    "Fastly",
    <>By URL, by surrogate key ({c("Surrogate-Key")} header, space-separated, 1 KB per key, 16 KB per header, stripped), or purge all. A <strong>soft purge</strong> marks objects stale instead of deleting them</>,
    "Soft purge works with stale-while-revalidate / stale-if-error: users get the old copy while the new one is fetched, so the origin sees no stampede",
  ),
];

export const PURGE_KOTLIN = `// After saving a product, purge every cached page tagged with it (Cloudflare's purge API).
// Kotlin with java.net.http; zoneId and token come from configuration.
fun purgeProduct(productId: Long) {
    val body = """{"tags":["product-$productId"]}"""
    val request = HttpRequest.newBuilder()
        .uri(URI.create("https://api.cloudflare.com/client/v4/zones/$zoneId/purge_cache"))
        .header("Authorization", "Bearer $token")
        .header("Content-Type", "application/json")
        .POST(HttpRequest.BodyPublishers.ofString(body))
        .build()
    val response = http.send(request, HttpResponse.BodyHandlers.ofString())
    check(response.statusCode() == 200) { "purge failed productId=$productId status=\${response.statusCode()}" }
}`;

export const HEADERS_KOTLIN = `// Spring MVC: the same controller sets different freshness for the CDN and the browser.
@GetMapping("/products/{id}")
fun product(@PathVariable id: Long): ResponseEntity<ProductView> {
    val product = products.find(id)
    return ResponseEntity.ok()
        .cacheControl(CacheControl.maxAge(Duration.ZERO).mustRevalidate())       // browser: always ask
        .header("CDN-Cache-Control", "max-age=300, stale-while-revalidate=60")   // edge: 5 minutes
        .header("Cache-Tag", "product-$id, category-\${product.categoryId}")
        .eTag("\\"p$id-v\${product.version}\\"")
        .body(product.toView())
}`;

export const CACHE_KEY_ROWS: DataTableRow[] = [
  row("default", "Default key", "Method and URL at minimum (RFC 9111 §2); CDNs use host + path + query string, plus the method"),
  row("query", "Query strings", <>{c("?utm_source=x")} or a random cache-buster makes a new key per value: the same page stored a thousand times, each a miss. Allow-list the parameters that change the response; sort them</>),
  row("cookies", "Cookies", "Keying on the whole Cookie header gives every user their own copy (no sharing); not keying on it while the origin varies on it serves one user’s page to another"),
  row("headers", "Headers and Vary", <>{c("Vary: Accept-Encoding")} is fine (a few values). {c("Vary: User-Agent")} or {c("Vary: Cookie")} shatters the cache; normalise to a small header (device type) instead</>),
  row("collapse", "Collapsing", "Requests only collapse when they share a cache key, so every extra key component also weakens stampede protection"),
];

export const EDGE_COMPUTE_ROWS: DataTableRow[] = [
  row("cw", "Cloudflare Workers", "JavaScript/WebAssembly in V8 isolates, in every Cloudflare data centre", "Routing, auth checks, A/B buckets, assembling responses, reading edge storage"),
  row("cff", "CloudFront Functions", "Lightweight JavaScript on viewer request/response; max 10 KB of code and 2 MB memory", "Header rewrites, redirects, URL normalisation, cache-key cleanup"),
  row("lae", "Lambda@Edge", "Node.js or Python Lambda functions on viewer or origin events, run in AWS Regions near the PoP", "Heavier logic, network calls, generating responses"),
];

export const INTERVIEW_ROWS: DataTableRow[] = [
  row("video", "Design YouTube / Netflix", "Video split into segments on a CDN; origin storage only fills caches", "Segments are immutable and huge in volume; Netflix runs its own CDN (Open Connect) with servers inside ISPs"),
  row("photos", "Design Instagram", "Images in object storage behind a CDN, URLs keyed by content hash and size", "Write once, read millions of times; hashes make URLs never need purging"),
  row("news", "A news site on election night", "Pages cached seconds to minutes with stale-while-revalidate; tag purge on publish", "Origin sees about one request per page per PoP per TTL however many readers arrive"),
  row("shop", "Product pages for a flash sale", "Shell and images on the CDN, price and stock from an uncached API", "Static parts absorb the spike; the part that must be exact stays at the origin"),
  row("api", "A read-heavy public API", "s-maxage of a few seconds, key on the meaningful parameters", "Turns N identical requests per second into about one per PoP per few seconds"),
  row("private", "Signed downloads", "Signed URLs or cookies with a short expiry checked at the edge", "Private files still cached and served near the user, without opening them to everyone"),
];

const NONE = "No CDN";
const PULL = "Pull CDN with TTLs";
const VERSIONED = "Pull + versioned URLs + tag purge";
const PUSH = "Push / storage as origin";
export const DECIDE_OPTIONS = [NONE, PULL, VERSIONED, PUSH];

export const DECIDE_ROWS: DecisionRow[] = [
  {
    question: "Where are the users?",
    answers: {
      [NONE]: "Near the origin, in one region",
      [PULL]: "Spread out, reading the same things",
      [VERSIONED]: "Spread out, and content changes must show up fast",
      [PUSH]: "Spread out, downloading big files",
    },
    examples: {
      [NONE]: "An internal HR tool used from one office",
      [PULL]: "A company blog read worldwide",
      [VERSIONED]: "A global e-commerce site with daily price edits",
      [PUSH]: "A game studio shipping 20 GB patches",
    },
  },
  {
    question: "How often does content change, and how stale may it be?",
    answers: {
      [NONE]: "Changes per request, or must never be stale",
      [PULL]: "Changes rarely; minutes of staleness are fine",
      [VERSIONED]: "Assets change every deploy; pages change any time and must update in seconds",
      [PUSH]: "Published once, rarely changed",
    },
    examples: {
      [NONE]: "A bank’s account balance page",
      [PULL]: "Documentation pages with a 10-minute TTL",
      [VERSIONED]: "A news site: fingerprinted JS, articles purged by tag when edited",
      [PUSH]: "A video-on-demand catalogue",
    },
  },
  {
    question: "Is the content the same for everyone?",
    answers: {
      [NONE]: "No: per user, every time",
      [PULL]: "Yes, or varies on a few headers",
      [VERSIONED]: "Public pages yes; personal parts fetched separately",
      [PUSH]: "Yes, or protected by signed URLs",
    },
    examples: {
      [NONE]: "A logged-in dashboard’s API",
      [PULL]: "Public product images",
      [VERSIONED]: "A product page shell plus a per-user cart call",
      [PUSH]: "Paid course videos behind signed cookies",
    },
  },
  {
    question: "What happens on a spike or an attack?",
    answers: {
      [NONE]: "The origin takes all of it",
      [PULL]: "Cached content is absorbed; misses still reach the origin",
      [VERSIONED]: "Absorbed; add a shield so purges don’t stampede",
      [PUSH]: "Absorbed; there is no origin server to overload",
    },
    examples: {
      [NONE]: "A small API with a rate limiter in front",
      [PULL]: "A marketing page linked from a TV ad",
      [VERSIONED]: "A ticket site’s event page at on-sale time",
      [PUSH]: "A launch-day download page",
    },
  },
  {
    question: "What does it cost to run?",
    answers: {
      [NONE]: "Nothing extra, until egress and origin capacity grow",
      [PULL]: "Pay per request/GB; set headers right",
      [VERSIONED]: "A build step that fingerprints, tags on responses, purge calls on writes",
      [PUSH]: "Storage for every file and an upload step per release",
    },
    examples: {
      [NONE]: "A prototype on one server",
      [PULL]: "A WordPress site behind a CDN",
      [VERSIONED]: "A Next.js app with hashed bundles and an on-publish purge hook",
      [PUSH]: "A static site deployed to object storage behind a CDN",
    },
  },
];

export const PITFALLS: Pitfall[] = [
  { mistake: "Caching a logged-in page in the shared cache (missing private, or a cache rule that caches everything)", consequence: "The CDN serves one user’s account page to others; Steam did this to about 34,000 users on Christmas Day 2015" },
  { mistake: "Reading no-cache as “don’t cache”", consequence: "no-cache means store but revalidate every time; use no-store for “never store”" },
  { mistake: "Long TTLs on files whose names never change (app.js, logo.png)", consequence: "Users keep the old file for the TTL, and a CDN purge can’t reach their browsers. Fingerprint the name instead" },
  { mistake: "Purging everything on every deploy", consequence: "Every PoP misses at once: a stampede on the origin and slow pages worldwide. Purge by tag, or use versioned URLs that need no purge" },
  { mistake: "Tracking or random query parameters in the cache key", consequence: "Each value is a new key: hit ratio collapses. Allow-list the parameters that change the response" },
  { mistake: "Vary: User-Agent or keying on all cookies", consequence: "Thousands of variants per URL, so almost every request misses and collapsing stops working" },
  { mistake: "Leaving the origin reachable from the internet", consequence: "Attackers skip the CDN’s DDoS protection and WAF; allow only the CDN (origin access control, a secret header, authenticated pulls)" },
  { mistake: "Assuming the CDN honours headers the same way everywhere", consequence: "Defaults differ: Cloudflare doesn’t cache HTML by default and ignores most Vary; CloudFront defaults to 24 h without headers. Read the vendor’s rules and test with its cache-status headers" },
  { mistake: "No stale-if-error", consequence: "An origin outage turns every expired copy into an error page, when the CDN could have kept serving the last good one" },
  { mistake: "Treating the CDN as infallible", consequence: "A CDN outage takes your site down (Fastly, 8 June 2021: about 85% of its network returned errors; 95% was back to normal within 49 minutes). Know your fallback" },
];

export const TAKEAWAYS = [
  <>
    <strong>A CDN fixes what one origin can’t:</strong> distance (round trips to far users), load (every request is origin work),
    bandwidth cost and having one place to overwhelm.
  </>,
  <>
    <strong>Users reach an edge by DNS or anycast.</strong> CloudFront and Akamai answer DNS with a chosen PoP; Cloudflare announces
    the same IPs everywhere and lets BGP pick.
  </>,
  <>
    <strong>Pull is the default:</strong> the edge fetches on a miss and keeps the copy for its TTL. Tiered caching or a shield, plus
    request collapsing, keep a burst of misses from becoming an origin stampede.
  </>,
  <>
    <strong>Headers drive it:</strong> <code>s-maxage</code> or <code>CDN-Cache-Control</code> for the edge, <code>max-age</code>{" "}
    for the browser, <code>private</code>/<code>no-store</code> for per-user responses, <code>stale-while-revalidate</code> and{" "}
    <code>stale-if-error</code> to hide refreshes and outages, ETags for cheap 304 revalidation.
  </>,
  <>
    <strong>Versioned URLs beat purges for assets:</strong> new content gets a new key, so nothing goes stale anywhere, browsers
    included. Purge by tag for pages and data that must update in place.
  </>,
  <>
    <strong>The cache key is a security boundary:</strong> keep it small for hit ratio, but never share a response that depended on
    who asked.
  </>,
  <>
    <strong>It costs something:</strong> staleness, an invalidation story, a bill, a dependency in your request path. Name them in
    the interview.
  </>,
];

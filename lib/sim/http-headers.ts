/**
 * HTTP headers: six exchanges between a browser, a CDN, a reverse proxy and an app, step by step,
 * showing which headers each hop sends, adds, strips or acts on. A cacheable asset, a conditional
 * request answered 304, a missing Vary, a personal page marked public, hop-by-hop headers at a proxy,
 * and a CORS preflight. Plus what a Cache-Control value lets each cache do. Pure.
 */

export const SCENARIOS = ["cache", "revalidate", "vary", "leak", "hop", "cors"] as const;
export type Scenario = (typeof SCENARIOS)[number];

export type NodeId = "browser" | "browser2" | "cdn" | "proxy" | "app";

/** sent: passes through as is. added: this hop wrote it. removed: this hop stripped it. read: the receiver acts on it. */
export type Mark = "sent" | "added" | "removed" | "read";
export type Header = { name: string; value: string; mark: Mark };

export type Step = {
  from: NodeId;
  to: NodeId;
  kind: "request" | "response";
  /** The request line, or the status line. */
  line: string;
  headers: Header[];
  /** Body bytes on this hop, if any. */
  bodyBytes?: number;
  caption: string;
  outcome?: { tone: "success" | "failure"; text: string };
};

export type ScenarioResult = { nodes: NodeId[]; steps: Step[] };

const h = (name: string, value: string, mark: Mark = "sent"): Header => ({ name, value, mark });
const KB = 1000;

export const ASSET_BYTES = 120 * KB;
export const ORDER_BYTES = 4.2 * KB;

export function runScenario(s: Scenario): ScenarioResult {
  switch (s) {
    case "cache":
      return {
        nodes: ["browser", "browser2", "cdn", "app"],
        steps: [
          {
            from: "browser",
            to: "cdn",
            kind: "request",
            line: "GET /app.3f9a1c.js",
            headers: [h("Host", "shop.example.com"), h("Accept-Encoding", "gzip, br")],
            caption: "First visit: the browser has nothing cached, so it asks the CDN.",
          },
          {
            from: "cdn",
            to: "app",
            kind: "request",
            line: "GET /app.3f9a1c.js",
            headers: [h("Host", "shop.example.com"), h("Accept-Encoding", "gzip, br"), h("X-Forwarded-For", "203.0.113.7", "added")],
            caption: "The CDN has no copy either (a miss), so it forwards the request to the origin, noting who asked.",
          },
          {
            from: "app",
            to: "cdn",
            kind: "response",
            line: "200 OK",
            headers: [
              h("Content-Type", "text/javascript"),
              h("Content-Encoding", "br"),
              h("Cache-Control", "public, max-age=31536000, immutable", "added"),
              h("ETag", '"3f9a1c"', "added"),
              h("Vary", "Accept-Encoding", "added"),
            ],
            bodyBytes: ASSET_BYTES,
            caption: "The file name carries a content hash, so this exact URL can never change: the app lets every cache keep it for a year.",
          },
          {
            from: "cdn",
            to: "browser",
            kind: "response",
            line: "200 OK",
            headers: [h("Cache-Control", "public, max-age=31536000, immutable", "read"), h("Vary", "Accept-Encoding", "read"), h("Age", "0", "added")],
            bodyBytes: ASSET_BYTES,
            caption: "The CDN reads Cache-Control and Vary, stores a copy keyed by URL and Accept-Encoding, and passes it on. The browser keeps one too.",
          },
          {
            from: "cdn",
            to: "browser2",
            kind: "response",
            line: "200 OK (from the CDN)",
            headers: [h("Cache-Control", "public, max-age=31536000, immutable"), h("Age", "3600", "added")],
            bodyBytes: ASSET_BYTES,
            caption: "An hour later another visitor asks. The CDN answers from its copy, with Age: 3600; the app is never asked.",
            outcome: { tone: "success", text: "The origin served it once; every later request is a cache hit until the URL changes." },
          },
        ],
      };
    case "revalidate":
      return {
        nodes: ["browser", "app"],
        steps: [
          {
            from: "browser",
            to: "app",
            kind: "request",
            line: "GET /api/orders/42",
            headers: [h("Host", "api.example.com"), h("Cookie", "session=…")],
            caption: "The browser asks for an order.",
          },
          {
            from: "app",
            to: "browser",
            kind: "response",
            line: "200 OK",
            headers: [h("Cache-Control", "private, no-cache", "added"), h("ETag", '"v7"', "added"), h("Content-Type", "application/json")],
            bodyBytes: ORDER_BYTES,
            caption: "no-cache doesn’t mean “don’t store”: it means “store it, but check with me before reusing it”. ETag names this version.",
          },
          {
            from: "browser",
            to: "app",
            kind: "request",
            line: "GET /api/orders/42",
            headers: [h("Host", "api.example.com"), h("If-None-Match", '"v7"', "added")],
            caption: "Next time, the browser sends the version it already holds.",
          },
          {
            from: "app",
            to: "browser",
            kind: "response",
            line: "304 Not Modified",
            headers: [h("ETag", '"v7"'), h("Cache-Control", "private, no-cache")],
            bodyBytes: 0,
            caption: "Nothing changed, so the app answers 304 with no body: one round trip, zero bytes, and the browser reuses its copy.",
          },
          {
            from: "app",
            to: "browser",
            kind: "response",
            line: "200 OK (after an edit)",
            headers: [h("ETag", '"v8"', "added"), h("Cache-Control", "private, no-cache")],
            bodyBytes: ORDER_BYTES,
            caption: "After the order is edited, the same check gets a fresh 200 with ETag \"v8\".",
            outcome: { tone: "success", text: "Checked every time, resent only when it changed." },
          },
        ],
      };
    case "vary":
      return {
        nodes: ["browser", "browser2", "cdn", "app"],
        steps: [
          {
            from: "browser",
            to: "cdn",
            kind: "request",
            line: "GET /report.json",
            headers: [h("Accept-Encoding", "br")],
            caption: "A modern browser asks for a report and says it can read Brotli.",
          },
          {
            from: "app",
            to: "cdn",
            kind: "response",
            line: "200 OK",
            headers: [h("Content-Encoding", "br"), h("Cache-Control", "public, max-age=600")],
            bodyBytes: 18 * KB,
            caption: "The app compresses with Brotli because that’s what was asked for, but sends no Vary header, so the CDN caches it under the URL alone.",
          },
          {
            from: "browser2",
            to: "cdn",
            kind: "request",
            line: "GET /report.json",
            headers: [h("Accept-Encoding", "gzip")],
            caption: "An older client that only understands gzip asks for the same URL.",
          },
          {
            from: "cdn",
            to: "browser2",
            kind: "response",
            line: "200 OK (from the CDN)",
            headers: [h("Content-Encoding", "br"), h("Age", "40", "added")],
            bodyBytes: 18 * KB,
            caption: "The CDN finds a copy under that URL and serves it: a Brotli body to a client that can’t decode it. The fix is Vary: Accept-Encoding, which puts the encoding into the cache key.",
            outcome: { tone: "failure", text: "Wrong variant served: without Vary, the cache can’t tell the versions apart." },
          },
        ],
      };
    case "leak":
      return {
        nodes: ["browser", "browser2", "cdn", "app"],
        steps: [
          {
            from: "browser",
            to: "cdn",
            kind: "request",
            line: "GET /account",
            headers: [h("Cookie", "session=asha")],
            caption: "Asha, logged in, opens her account page. The session is a cookie, sent automatically.",
          },
          {
            from: "app",
            to: "cdn",
            kind: "response",
            line: "200 OK",
            headers: [h("Cache-Control", "public, max-age=60", "added"), h("Content-Type", "text/html")],
            bodyBytes: 9 * KB,
            caption: "A copy-pasted config marks the page public. It contains Asha’s name and address, and the CDN is now allowed to keep it.",
          },
          {
            from: "browser2",
            to: "cdn",
            kind: "request",
            line: "GET /account",
            headers: [h("Cookie", "session=ravi")],
            caption: "Ravi opens his account page a few seconds later.",
          },
          {
            from: "cdn",
            to: "browser2",
            kind: "response",
            line: "200 OK (from the CDN)",
            headers: [h("Cache-Control", "public, max-age=60"), h("Age", "12", "added")],
            bodyBytes: 9 * KB,
            caption: "The CDN’s key is the URL, not the cookie, so Ravi gets Asha’s page. Shared caches won’t store a response to a request with an Authorization header unless told to, but cookies get no such protection. The fix is Cache-Control: private.",
            outcome: { tone: "failure", text: "One user’s personal page served to another: a real data leak." },
          },
        ],
      };
    case "hop":
      return {
        nodes: ["browser", "proxy", "app"],
        steps: [
          {
            from: "browser",
            to: "proxy",
            kind: "request",
            line: "GET /orders (HTTP/1.1, TLS)",
            headers: [
              h("Host", "shop.example.com"),
              h("Connection", "keep-alive"),
              h("Keep-Alive", "timeout=5"),
              h("X-Forwarded-For", "1.2.3.4"),
              h("Cookie", "session=…"),
            ],
            caption: "The browser’s request carries connection-level headers, and this client has also slipped in a forged X-Forwarded-For.",
          },
          {
            from: "proxy",
            to: "app",
            kind: "request",
            line: "GET /orders (HTTP/1.1, plain)",
            headers: [
              h("Host", "shop.example.com"),
              h("Connection", "keep-alive", "removed"),
              h("Keep-Alive", "timeout=5", "removed"),
              h("X-Forwarded-For", "203.0.113.7", "added"),
              h("X-Forwarded-Proto", "https", "added"),
              h("Cookie", "session=…"),
            ],
            caption: "The proxy consumes the hop-by-hop headers (they described the browser’s connection, not this one), overwrites X-Forwarded-For with the address it really saw, and records that the client used https.",
          },
          {
            from: "app",
            to: "proxy",
            kind: "response",
            line: "200 OK",
            headers: [h("Content-Type", "application/json"), h("Transfer-Encoding", "chunked")],
            bodyBytes: 3 * KB,
            caption: "The app streams its answer in chunks. Transfer-Encoding is hop-by-hop too.",
          },
          {
            from: "proxy",
            to: "browser",
            kind: "response",
            line: "200 OK (over HTTP/2)",
            headers: [
              h("content-type", "application/json"),
              h("Transfer-Encoding", "chunked", "removed"),
              h("strict-transport-security", "max-age=31536000", "added"),
            ],
            bodyBytes: 3 * KB,
            caption: "Towards the browser the proxy speaks HTTP/2: lowercase names, no hop-by-hop headers at all, and it adds HSTS at the edge.",
            outcome: { tone: "success", text: "End-to-end headers travel intact; each hop handles its own connection headers." },
          },
        ],
      };
    case "cors":
      return {
        nodes: ["browser", "app"],
        steps: [
          {
            from: "browser",
            to: "app",
            kind: "request",
            line: "OPTIONS /orders (preflight)",
            headers: [
              h("Origin", "https://shop.example.com", "added"),
              h("Access-Control-Request-Method", "POST", "added"),
              h("Access-Control-Request-Headers", "authorization, content-type", "added"),
            ],
            caption: "A page on shop.example.com wants to POST JSON with an Authorization header to api.example.com. That’s not a “simple” request, so the browser first asks permission.",
          },
          {
            from: "app",
            to: "browser",
            kind: "response",
            line: "204 No Content",
            headers: [
              h("Access-Control-Allow-Origin", "https://shop.example.com", "added"),
              h("Access-Control-Allow-Methods", "POST", "added"),
              h("Access-Control-Allow-Headers", "authorization, content-type", "added"),
              h("Access-Control-Max-Age", "600", "added"),
            ],
            caption: "The API names the origin, method and headers it allows, and lets the browser remember the answer for ten minutes.",
          },
          {
            from: "browser",
            to: "app",
            kind: "request",
            line: "POST /orders",
            headers: [h("Origin", "https://shop.example.com"), h("Authorization", "Bearer eyJ…"), h("Content-Type", "application/json")],
            bodyBytes: 0.2 * KB,
            caption: "Permission granted, so the browser sends the real request.",
          },
          {
            from: "app",
            to: "browser",
            kind: "response",
            line: "201 Created",
            headers: [h("Access-Control-Allow-Origin", "https://shop.example.com", "read"), h("Location", "/orders/43", "added")],
            bodyBytes: 0.3 * KB,
            caption: "The browser checks Access-Control-Allow-Origin before letting the page read the answer. curl would have skipped all of this: CORS is a browser rule, not server security.",
            outcome: { tone: "success", text: "Two round trips the first time; the preflight is cached for the next ten minutes." },
          },
        ],
      };
  }
}

/* ------------------------------------------------------------------------------------------------
 * What a Cache-Control value lets each cache do
 * --------------------------------------------------------------------------------------------- */

export const SCOPES = ["public", "private", "no-store"] as const;
export type CacheScope = (typeof SCOPES)[number];
export const FRESHNESS = ["max-age", "no-cache", "immutable"] as const;
export type Freshness = (typeof FRESHNESS)[number];

export type CachePolicy = {
  header: string;
  browserStores: boolean;
  cdnStores: boolean;
  /** What happens when the browser needs it again 10 minutes later. */
  tenMinutesLater: "from cache" | "revalidate (304 if unchanged)" | "full download";
};

export function cachePolicy(scope: CacheScope, freshness: Freshness): CachePolicy {
  if (scope === "no-store") return { header: "no-store", browserStores: false, cdnStores: false, tenMinutesLater: "full download" };
  const fresh = freshness === "max-age" ? "max-age=3600" : freshness === "no-cache" ? "no-cache" : "max-age=31536000, immutable";
  return {
    header: `${scope}, ${fresh}`,
    browserStores: true,
    cdnStores: scope === "public",
    tenMinutesLater: freshness === "no-cache" ? "revalidate (304 if unchanged)" : "from cache",
  };
}

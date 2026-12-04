/**
 * REST path vs query parameters: five things a client wants from a users API, each written with
 * the value in the path or in the query string, and what follows: the URL, the route template that
 * gateways and metrics see, what “no match” returns, how a cache keys it, and a verdict. Pure.
 */

export const INTENTS = ["one", "filter", "page", "nested", "email"] as const;
export type Intent = (typeof INTENTS)[number];

export const STYLES = ["path", "query"] as const;
export type Style = (typeof STYLES)[number];

/** fits: the convention. works: it functions but signals the wrong thing. avoid: it causes real problems. */
export type Verdict = "fits" | "works" | "avoid";

export type UrlResult = {
  url: string;
  /** What gateways, route matchers, per-route metrics and rate limits see. */
  template: string;
  /** What the URL says it is. */
  reads: "one resource" | "a filtered collection";
  /** The response when nothing matches. */
  noMatch: string;
  /** The cache key if the CDN keys on the full URL, and if it’s set to ignore query strings. */
  cacheKey: string;
  cacheKeyIgnoringQuery: string;
  /** Another client asking for something different that shares the ignore-query key. */
  collides: boolean;
  verdict: Verdict;
  /** What to write instead, when the verdict isn’t “fits”. */
  better?: string;
  caption: string;
};

const HOST = "https://api.example.com";

function result(url: string, rest: Omit<UrlResult, "url" | "cacheKey" | "cacheKeyIgnoringQuery" | "collides"> & { collides?: boolean }): UrlResult {
  const path = url.split("?")[0];
  return {
    url,
    cacheKey: `GET ${HOST}${url}`,
    cacheKeyIgnoringQuery: `GET ${HOST}${path}`,
    collides: rest.collides ?? url.includes("?"),
    ...rest,
  };
}

export function buildUrl(intent: Intent, style: Style): UrlResult {
  const path = style === "path";
  switch (intent) {
    case "one":
      return path
        ? result("/users/42", {
            template: "/users/{id}",
            reads: "one resource",
            noMatch: "404 Not Found: there is no user 42",
            verdict: "fits",
            caption: "The path names the resource. A missing user is a 404, the route template is /users/{id}, and the URL is safe under any cache setting.",
          })
        : result("/users?userId=42", {
            template: "/users",
            reads: "a filtered collection",
            noMatch: "200 [] or 404? The URL doesn’t say which to expect",
            verdict: "works",
            better: "/users/42",
            caption:
              "It works, but it reads as a search of the users collection. Every lookup shows up as the same /users route in metrics and rate limits, and a CDN set to ignore query strings would serve user 42’s page to everyone.",
          });
    case "filter":
      return path
        ? result("/users/city/Pune/role/admin", {
            template: "/users/city/{city}/role/{role}",
            reads: "one resource",
            noMatch: "404? But the collection exists; the filter just matched nobody",
            verdict: "avoid",
            better: "/users?city=Pune&role=admin",
            collides: false,
            caption:
              "Filters in the path force one fixed order and a route per combination: filtering by role alone needs another route, and an empty result looks like a missing resource.",
          })
        : result("/users?city=Pune&role=admin", {
            template: "/users",
            reads: "a filtered collection",
            noMatch: "200 OK with an empty list []",
            verdict: "fits",
            caption:
              "Optional, combinable, in any order. Note for caching: ?role=admin&city=Pune is a different cache key unless the CDN sorts the query string.",
          });
    case "page":
      return path
        ? result("/users/page/2/sort/newest", {
            template: "/users/page/{page}/sort/{sort}",
            reads: "one resource",
            noMatch: "404 past the last page? Clients expect an empty page",
            verdict: "avoid",
            better: "/users?page=2&sort=-createdAt",
            collides: false,
            caption: "Paging and sorting shape a result set; they aren’t a resource. In the path, every client must supply both, in this order, even to get the default.",
          })
        : result("/users?page=2&sort=-createdAt", {
            template: "/users",
            reads: "a filtered collection",
            noMatch: "200 OK with an empty page",
            verdict: "fits",
            caption: "Page and sort are optional modifiers with defaults, which is exactly what query parameters are for. Each page is its own cache entry.",
          });
    case "nested":
      return path
        ? result("/users/42/orders/7", {
            template: "/users/{id}/orders/{orderId}",
            reads: "one resource",
            noMatch: "404 Not Found: no such user, or no such order for that user",
            verdict: "fits",
            caption: "Ownership reads naturally: order 7 belongs to user 42. The server can also check, in one route, that the order really is that user’s.",
          })
        : result("/orders?userId=42&orderId=7", {
            template: "/orders",
            reads: "a filtered collection",
            noMatch: "200 [] or 404? Unclear",
            verdict: "works",
            better: "/users/42/orders/7",
            caption:
              "The hierarchy is gone: it reads as a search over all orders. Querying is right for listing across parents (/orders?userId=42), but one order deserves its own path.",
          });
    case "email":
      return path
        ? result("/users/by-email/asha@example.com", {
            template: "/users/by-email/{email}",
            reads: "one resource",
            noMatch: "404 Not Found",
            verdict: "avoid",
            better: 'POST /users/search with {"email": "asha@example.com"} in the body',
            collides: false,
            caption: "Personal data in the URL is written into access logs, proxy logs, browser history and Referer headers. Put it in the request body instead.",
          })
        : result("/users?email=asha@example.com", {
            template: "/users",
            reads: "a filtered collection",
            noMatch: "200 OK with an empty list",
            verdict: "avoid",
            better: 'POST /users/search with {"email": "asha@example.com"} in the body',
            caption: "Moving the email to the query string doesn’t help: the whole URL is logged. Personal data and secrets belong in the body or headers.",
          });
  }
}

/* ------------------------------------------------------------------------------------------------
 * How a CDN turns a URL into a cache key
 * --------------------------------------------------------------------------------------------- */

export type KeyPolicy = "full" | "normalised" | "ignore-query";
export const KEY_POLICIES: KeyPolicy[] = ["full", "normalised", "ignore-query"];

/** Requests that mean the same list, written three ways, plus one that asks for a different user. */
export const SAMPLE_URLS = [
  "/users?role=admin&page=2",
  "/users?page=2&role=admin",
  "/users?role=admin&page=2&utm_source=newsletter",
  "/users?userId=42",
  "/users?userId=43",
];

/**
 * The cache key for `url`: the full URL as sent, the query sorted with tracking parameters
 * (utm_*) dropped, or the path alone.
 */
export function cacheKeyFor(url: string, policy: KeyPolicy): string {
  const [path, query = ""] = url.split("?");
  if (policy === "ignore-query" || query === "") return path;
  if (policy === "full") return url;
  const params = query
    .split("&")
    .filter((p) => p && !p.startsWith("utm_"))
    .sort();
  return params.length > 0 ? `${path}?${params.join("&")}` : path;
}

/** Group the sample URLs by the key they share under `policy`. */
export function keyGroups(policy: KeyPolicy): { key: string; urls: string[] }[] {
  const groups = new Map<string, string[]>();
  for (const url of SAMPLE_URLS) {
    const key = cacheKeyFor(url, policy);
    groups.set(key, [...(groups.get(key) ?? []), url]);
  }
  return [...groups].map(([key, urls]) => ({ key, urls }));
}

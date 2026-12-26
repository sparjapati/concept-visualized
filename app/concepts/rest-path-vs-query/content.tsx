/** Text and data for the REST path vs query parameters page, kept apart from its layout in page.tsx. */
import type { AnalogyItem } from "@/components/concept/analogy";
import type { DecisionRow } from "@/components/concept/decision-table";
import type { Pitfall } from "@/components/concept/pitfall-list";

export const POSTAL_ANALOGY: AnalogyItem[] = [
  { analogy: "a street address, 123 Main St, Apt 4B, names one place", stands_for: "/users/42: the path names one resource" },
  { analogy: "there’s no half of Apt 4B: it’s there or it isn’t", stands_for: "the resource, or 404" },
  { analogy: "flats sit inside buildings on streets", stands_for: "nested resources: /users/42/orders/7" },
  { analogy: "“leave at doorstep”, “ring twice” written on the parcel", stands_for: "?sort=…&page=…: optional modifiers" },
  { analogy: "they can be combined in any order, and change how it’s delivered, not where", stands_for: "independent query parameters that shape the result" },
  { analogy: "“deliver to every flat on Main St with a red door” may find many, one or none", stands_for: "/users?city=Pune&role=admin: a filtered collection" },
];

export const PATH_REQUEST = `GET /users/42 HTTP/1.1
Host: api.example.com`;

export const QUERY_REQUEST = `GET /users?role=admin&status=active&page=2 HTTP/1.1
Host: api.example.com`;

export const KOTLIN_CODE = `@GetMapping("/users/{userId}")                 // path param: one resource, or 404
fun getUser(@PathVariable userId: Long): UserDetail =
    users.findById(userId) ?: throw ResponseStatusException(HttpStatus.NOT_FOUND)

@GetMapping("/users")                          // query params: a filtered collection, possibly empty
fun searchUsers(
    @RequestParam(required = false) role: String?,
    @RequestParam(required = false) status: String?,
    @RequestParam(defaultValue = "0") page: Int,
): Page<User> = users.search(role, status, PageRequest.of(page, 20))`;

export const PATH = "Path param";
export const QUERY = "Query param";
export const DECIDE_OPTIONS = [PATH, QUERY];

export const DECIDE_ROWS: DecisionRow[] = [
  {
    question: "Does this identify exactly one resource by its unique ID?",
    answers: { [PATH]: "Yes: use the path", [QUERY]: "No: a filter isn’t guaranteed to resolve to one item" },
    examples: {
      [PATH]: "GitHub: GET /users/{username} returns exactly one user",
      [QUERY]: "Stripe: GET /v1/charges?customer=cus_123 may return many charges for that customer",
    },
  },
  {
    question: "Could this value reasonably return 0, 1 or many results?",
    answers: { [PATH]: "No: one resource, or 404", [QUERY]: "Yes, and no match is 200 with an empty list" },
    examples: {
      [PATH]: "GET /orders/{orderId}: 404 if missing, never a list",
      [QUERY]: "GitHub: GET /search/issues?q=is:open+author:octocat returns 0 to many issues",
    },
  },
  {
    question: "Is the parameter optional?",
    answers: { [PATH]: "No: an optional segment is really a different route", [QUERY]: "Yes" },
    examples: {
      [PATH]: "/users and /users/{id} are two routes, not one route with an optional segment",
      [QUERY]: "GitHub: GET /repos/{owner}/{repo}/issues?state=open, where state has a default",
    },
  },
  {
    question: "Do several parameters combine in varying ways (filters, sort, pagination)?",
    answers: { [PATH]: "No: unwieldy and order-dependent", [QUERY]: "Yes" },
    examples: {
      [PATH]: "/users/admin/active/page/2 forces one fixed order and breaks when a filter is skipped",
      [QUERY]: "GET /users?role=admin&status=active&page=2&sort=createdAt,desc",
    },
  },
  {
    question: "Does the resource live inside a parent/child hierarchy?",
    answers: { [PATH]: "Yes", [QUERY]: "No: hierarchy doesn’t map to flat parameters" },
    examples: {
      [PATH]: "Stripe: GET /v1/customers/{id}/sources/{source_id}: a source belongs to a customer",
      [QUERY]: "Listing across parents instead: GET /v1/charges?customer=cus_123",
    },
  },
];

export const TAKEAWAYS = [
  <>
    <strong>Path answers “which resource”; query answers “how to filter, sort or shape the result set”.</strong>
  </>,
  <>
    <strong>A missing resource is a 404; a filter that matches nothing is a 200 with an empty list.</strong> Putting an ID in the
    query blurs which to expect.
  </>,
  <>
    <strong>Hierarchy belongs in the path:</strong> /users/42/orders/7.
  </>,
  <>
    <strong>Optional, combinable parameters belong in the query:</strong> filters, paging, sorting.
  </>,
  <>
    <strong>The query string is part of the cache key,</strong> so normalise its order, strip tracking parameters, and never let a CDN
    ignore a query that carries identity.
  </>,
  <>
    <strong>Neither is for secrets or personal data:</strong> the whole URL is logged. Use headers or the body.
  </>,
];

export const PITFALLS: Pitfall[] = [
  {
    mistake: "Putting the action in the path: GET /users/42/delete",
    consequence:
      "GET is defined as safe (RFC 9110), so browsers prefetch it, crawlers follow it and proxies may retry it: a link preview can delete a user. Let the method carry the action (DELETE /users/42) and keep paths as nouns.",
  },
  {
    mistake: "Silently ignoring query parameters you don’t recognise",
    consequence:
      "A typo like ?stauts=active returns the whole unfiltered collection with 200 OK, and the client believes it got only active users. Reject unknown parameters with 400, or at least list the ones you support in the docs and in errors.",
  },
  {
    mistake: "Paging a large, changing collection with ?page=500",
    consequence:
      "Offset paging makes the database walk past every skipped row, and rows inserted or deleted between requests shift the pages, so items are repeated or missed. For feeds and big tables, page with a cursor (?after=<last id>) on a stable sort.",
  },
  {
    mistake: "Building URLs by string concatenation",
    consequence:
      "A search for “R&D” sends ?q=R&D=, splitting into two parameters; a # cuts the rest off; and an id containing a slash changes the route (Spring Security’s StrictHttpFirewall rejects an encoded slash by default). Encode every value with a URL builder, and keep ids to URL-safe characters.",
  },
  {
    mistake: "Nesting every level of ownership in the path",
    consequence:
      "/users/42/orders/7/items/3 forces clients to know every parent id just to fetch an item, and moving an order between accounts changes its URL. When ids are unique on their own, expose /orders/7 and keep nesting to one level for listing children.",
  },
];

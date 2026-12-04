import { describe, expect, it } from "vitest";
import { INTENTS, SAMPLE_URLS, STYLES, buildUrl, cacheKeyFor, keyGroups } from "@/lib/sim/rest-params";

describe("buildUrl", () => {
  it("fits one resource in the path, and filters, paging and sorting in the query", () => {
    expect(buildUrl("one", "path").verdict).toBe("fits");
    expect(buildUrl("nested", "path").verdict).toBe("fits");
    expect(buildUrl("filter", "query").verdict).toBe("fits");
    expect(buildUrl("page", "query").verdict).toBe("fits");
  });

  it("returns 404 for a missing resource and 200 with an empty list for an unmatched filter", () => {
    expect(buildUrl("one", "path").noMatch).toMatch(/^404/);
    expect(buildUrl("filter", "query").noMatch).toMatch(/^200/);
  });

  it("collapses every query-style URL onto one key when a CDN ignores query strings", () => {
    const r = buildUrl("one", "query");
    expect(r.cacheKeyIgnoringQuery).toBe("GET https://api.example.com/users");
    expect(r.collides).toBe(true);
    expect(buildUrl("one", "path").collides).toBe(false);
  });

  it("shows every query-style lookup as the same route template", () => {
    expect(buildUrl("one", "query").template).toBe("/users");
    expect(buildUrl("one", "path").template).toBe("/users/{id}");
  });

  it("rejects personal data in the URL either way, and offers a better shape for every non-fitting case", () => {
    for (const s of STYLES) expect(buildUrl("email", s).verdict).toBe("avoid");
    for (const i of INTENTS)
      for (const s of STYLES) {
        const r = buildUrl(i, s);
        if (r.verdict !== "fits") expect(r.better, `${i} ${s}`).toBeTruthy();
        expect(r.caption.length).toBeGreaterThan(0);
      }
  });
});

describe("cache keys", () => {
  it("keeps every spelling separate as sent, merges the same list once normalised, and merges everything when the query is ignored", () => {
    expect(keyGroups("full")).toHaveLength(5);
    const normalised = keyGroups("normalised");
    expect(normalised).toHaveLength(3);
    expect(normalised[0].urls).toHaveLength(3);
    expect(keyGroups("ignore-query")).toEqual([{ key: "/users", urls: SAMPLE_URLS }]);
  });

  it("drops tracking parameters and sorts the rest", () => {
    expect(cacheKeyFor("/users?page=2&role=admin&utm_source=x", "normalised")).toBe("/users?page=2&role=admin");
    expect(cacheKeyFor("/users/42", "full")).toBe("/users/42");
  });
});

import { describe, expect, it } from "vitest";
import { PUBLISHED } from "@/lib/concepts";
import { search, searchEntries } from "@/lib/search";

const ids = (q: string) => search(q).map((e) => e.id);

describe("search", () => {
  it("returns every published concept plus Home and Roadmap for an empty query", () => {
    const all = search("  ");
    expect(all).toHaveLength(PUBLISHED.size + 2);
    expect(all).toEqual(searchEntries());
  });

  it("puts a title match first", () => {
    expect(ids("zookeeper")[0]).toBe("zookeeper");
    expect(ids("websocket")[0]).toBe("websockets");
    expect(ids("outbox")[0]).toBe("outbox-inbox");
  });

  it("matches case-insensitively and needs every word", () => {
    expect(ids("REDIS")).toEqual(expect.arrayContaining(["redis-persistence", "redis-single-threaded"]));
    expect(ids("redis persistence")[0]).toBe("redis-persistence");
    expect(ids("redis zzz")).toEqual([]);
  });

  it("finds a concept by its area or description, below title matches", () => {
    const caching = ids("caching");
    expect(caching[0]).toBe("caching-fundamentals");
    expect(caching).toContain("thundering-herd");
    expect(ids("fencing token")[0]).toBe("zookeeper");
  });

  it("finds the roadmap page", () => {
    expect(ids("roadmap")[0]).toBe("roadmap");
  });

  it("returns nothing for a query that matches nowhere", () => {
    expect(search("qwertyuiop")).toEqual([]);
  });
});

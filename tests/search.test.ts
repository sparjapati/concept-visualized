import { describe, expect, it } from "vitest";
import { PUBLISHED } from "@/lib/concepts";
import { actionEntries, groupedResults, search, searchEntries } from "@/lib/search";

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

describe("actions", () => {
  const entries = [...searchEntries(), ...actionEntries({ theme: "dark", resume: false })];
  const top = (q: string) => search(q, entries)[0].id;

  it("finds the theme and settings actions by name or synonym", () => {
    expect(top("dark")).toBe("theme-dark");
    expect(top("light")).toBe("theme-light");
    expect(top("night")).toBe("theme-dark");
    expect(top("system theme")).toBe("theme-system");
    expect(top("settings")).toBe("open-settings");
    expect(top("resume")).toBe("resume-toggle");
  });

  it("marks the active theme, and says what the resume toggle will do", () => {
    const actions = actionEntries({ theme: "light", resume: true });
    expect(actions.filter((a) => a.checked).map((a) => a.id)).toEqual(["theme-light"]);
    expect(actions.find((a) => a.id === "resume-toggle")!.subtitle).toContain("turn off");
  });

  it("keeps actions out of an empty concept-only search", () => {
    expect(search("", searchEntries()).some((e) => e.kind === "action")).toBe(false);
  });
});

describe("groupedResults", () => {
  const entries = [...searchEntries(), ...actionEntries({ theme: "light", resume: false })];
  const groups = (q: string, current?: string) => [...new Set(groupedResults(q, entries, current).map((o) => o.group))];

  it("orders an empty palette as settings, current page, concepts, then pages", () => {
    const ordered = groupedResults("", entries, "zookeeper");
    expect(groups("", "zookeeper")).toEqual(["actions", "current", "system-design", "java", "spring-boot", "pages"]);
    expect(ordered[5]).toMatchObject({ entry: { id: "zookeeper" }, group: "current" });
    expect(ordered.filter((o) => o.entry.id === "zookeeper")).toHaveLength(1);
    expect(ordered).toHaveLength(entries.length);
  });

  it("skips the current-page group off a concept page", () => {
    expect(groups("", undefined)).toEqual(["actions", "system-design", "java", "spring-boot", "pages"]);
    expect(groups("", "home")[1]).toBe("current");
  });

  it("groups a query’s results by kind, best group first, keeping rank inside each group", () => {
    expect(groups("dark")[0]).toBe("actions");
    expect(groups("redis")).toEqual(["system-design"]);
    const settings = groupedResults("settings", entries);
    expect(settings[0].entry.id).toBe("open-settings");
  });
});

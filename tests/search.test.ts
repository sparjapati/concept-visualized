import { describe, expect, it } from "vitest";
import { PUBLISHED } from "@/lib/concepts";
import { actionEntries, groupedResults, paletteTrackEntries, search, searchEntries, trackEntries } from "@/lib/search";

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
    expect(actions.filter((a) => a.checked).map((a) => a.id)).toEqual(["theme-light", "speed-1"]);
    expect(actions.find((a) => a.id === "resume-toggle")!.subtitle).toContain("turn off");
  });

  it("marks the current simulation speed and finds the speed actions by 'slow'", () => {
    const actions = actionEntries({ theme: "light", resume: false, speed: 0.5 });
    expect(actions.filter((a) => a.id.startsWith("speed-") && a.checked).map((a) => a.id)).toEqual(["speed-0.5"]);
    expect(search("slow", actions).map((a) => a.id)).toEqual(expect.arrayContaining(["speed-0.25", "speed-0.5"]));
  });

  it("keeps actions out of an empty concept-only search", () => {
    expect(search("", searchEntries()).some((e) => e.kind === "action")).toBe(false);
  });
});

describe("groupedResults", () => {
  const entries = [...searchEntries(), ...actionEntries({ theme: "light", resume: false }), ...paletteTrackEntries()];
  const groups = (q: string, current?: string) => [...new Set(groupedResults(q, entries, current).map((o) => o.group))];

  it("orders an empty palette as settings, current page, concepts, then pages", () => {
    const ordered = groupedResults("", entries, "zookeeper");
    expect(groups("", "zookeeper")).toEqual(["actions", "current", "tracks", "system-design", "java", "spring-boot", "general", "pages"]);
    expect(ordered[actionEntries({ theme: "light", resume: false }).length]).toMatchObject({ entry: { id: "zookeeper" }, group: "current" });
    expect(ordered.filter((o) => o.entry.id === "zookeeper")).toHaveLength(1);
    expect(ordered).toHaveLength(entries.length);
  });

  it("skips the current-page group off a concept page", () => {
    expect(groups("", undefined)).toEqual(["actions", "tracks", "system-design", "java", "spring-boot", "general", "pages"]);
    expect(groups("", "home")[1]).toBe("current");
  });

  it("groups a query’s results by kind, best group first, keeping rank inside each group", () => {
    expect(groups("dark")[0]).toBe("actions");
    expect(groups("redis")).toEqual(["system-design"]);
    expect(groups("java track")[0]).toBe("tracks");
    const settings = groupedResults("settings", entries);
    expect(settings[0].entry.id).toBe("open-settings");
  });
});

describe("trackEntries", () => {
  it("lists every track, opening its first concept in roadmap order", () => {
    const tracks = trackEntries();
    expect(tracks.map((t) => t.id)).toEqual(["track:system-design", "track:java", "track:spring-boot", "track:general"]);
    expect(tracks.find((t) => t.id === "track:java")!.href).toBe("/concepts/java-program-execution/");
    expect(tracks.find((t) => t.id === "track:spring-boot")!.href).toBe("/concepts/spring-request-lifecycle/");
  });

  it("finds a track by the title of a concept inside it", () => {
    expect(search("hashmap", trackEntries())[0].id).toBe("track:java");
  });
});

describe("paletteTrackEntries", () => {
  it("lists every track, each going to its section on the home page", () => {
    const tracks = paletteTrackEntries();
    expect(tracks.map((t) => t.href)).toEqual(["/#system-design", "/#java", "/#spring-boot", "/#general"]);
    expect(tracks.every((t) => t.kind === "track")).toBe(true);
  });

  it("finds a track by its name, but not by the title of a concept inside it", () => {
    expect(search("spring boot", paletteTrackEntries())[0].id).toBe("track:spring-boot");
    expect(search("hashmap", paletteTrackEntries())).toEqual([]);
  });
});

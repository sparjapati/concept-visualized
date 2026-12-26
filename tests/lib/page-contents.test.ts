import { describe, expect, it } from "vitest";
import { contentsCount, nestContents } from "@/lib/page-contents";

describe("nestContents", () => {
  it("keeps a page of level-2 sections flat, in order", () => {
    const entries = nestContents([
      { id: "a", title: "A", level: 2 },
      { id: "b", title: "B", level: 2 },
    ]);
    expect(entries).toEqual([
      { id: "a", title: "A", children: [] },
      { id: "b", title: "B", children: [] },
    ]);
  });

  it("nests level-3 sections under the chapter before them", () => {
    const entries = nestContents([
      { id: "chapter-1", title: "Chapter 1: Replication", level: 2 },
      { id: "x", title: "X", level: 3 },
      { id: "y", title: "Y", level: 3 },
      { id: "chapter-2", title: "Chapter 2: Sharding", level: 2 },
      { id: "z", title: "Z", level: 3 },
    ]);
    expect(entries.map((e) => [e.id, e.children.map((c) => c.id)])).toEqual([
      ["chapter-1", ["x", "y"]],
      ["chapter-2", ["z"]],
    ]);
    expect(contentsCount(entries)).toBe(5);
  });

  it("leaves level-3 sections before any level-2 heading at the top level", () => {
    const entries = nestContents([
      { id: "intro", title: "Intro", level: 3 },
      { id: "more", title: "More", level: 3 },
    ]);
    expect(entries.map((e) => e.id)).toEqual(["intro", "more"]);
  });
});

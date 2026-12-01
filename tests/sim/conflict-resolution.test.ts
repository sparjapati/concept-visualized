import { describe, expect, it } from "vitest";
import {
  counterValue,
  incrementCounter,
  lastWriteWins,
  mergeCounters,
  resolveScenario,
  unionMerge,
} from "@/lib/sim/conflict-resolution";

describe("conflict resolution", () => {
  it("last write wins compares clock stamps, so skew can pick the earlier write", () => {
    const a = { value: "A", realTimeMs: 1000, clockSkewMs: 0 };
    const b = { value: "B", realTimeMs: 2000, clockSkewMs: 0 };
    expect(lastWriteWins(a, b)).toEqual({ winner: "B", value: "B" });
    expect(lastWriteWins(a, { ...b, clockSkewMs: -1500 })).toEqual({ winner: "A", value: "A" });
    // A tie goes to the higher replica id, deterministically.
    expect(lastWriteWins(a, { ...b, clockSkewMs: -1000 }).winner).toBe("B");
  });

  it("union merge keeps every item once, in first-seen order", () => {
    expect(unionMerge(["mug", "book"], ["mug", "lamp"])).toEqual(["mug", "book", "lamp"]);
  });

  it("a grow-only counter merges by per-replica max: commutative and idempotent", () => {
    const base = { A: 5, B: 5 };
    const a = incrementCounter(base, "A", 3);
    const b = incrementCounter(base, "B", 2);
    expect(counterValue(mergeCounters(a, b))).toBe(15);
    expect(mergeCounters(a, b)).toEqual(mergeCounters(b, a));
    expect(mergeCounters(mergeCounters(a, b), b)).toEqual(mergeCounters(a, b));
    expect(base).toEqual({ A: 5, B: 5 });
    expect(() => incrementCounter(base, "A", -1)).toThrow(RangeError);
  });

  it("cart + LWW keeps one side's cart and silently drops the other's item", () => {
    expect(resolveScenario("cart", "lww", 0)).toEqual({ result: "mug, lamp", winner: "B", lost: ["book"] });
    // B's clock is 1.5 s behind: the later write (lamp) loses.
    expect(resolveScenario("cart", "lww", -1500)).toEqual({ result: "mug, book", winner: "A", lost: ["lamp"] });
  });

  it("cart + merge is the union, nothing lost", () => {
    expect(resolveScenario("cart", "merge", -1500)).toEqual({ result: "mug, book, lamp", winner: null, lost: [] });
  });

  it("likes + LWW loses the other side's increments; a CRDT counter keeps both", () => {
    expect(resolveScenario("likes", "lww", 0)).toEqual({ result: "12", winner: "B", lost: ["+3 likes"] });
    expect(resolveScenario("likes", "lww", -1500)).toEqual({ result: "13", winner: "A", lost: ["+2 likes"] });
    expect(resolveScenario("likes", "merge", 0)).toEqual({ result: "15", winner: null, lost: [] });
  });
});

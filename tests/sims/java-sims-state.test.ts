import { describe, expect, it } from "vitest";
import { counterReducer, initialCounterState, initialLocksState, initialPoolState, locksReducer, poolReducer } from "@/components/sims/java-concurrency/store";
import { initialJmmState, jmmReducer } from "@/components/sims/java-memory-model/store";

describe("counter sim state", () => {
  it("appends only steps a thread can take, and blocks on a held lock", () => {
    let s = counterReducer(initialCounterState(), { type: "set", mode: "synchronized" });
    s = counterReducer(s, { type: "step", thread: 0 });
    expect(s.schedule).toEqual([0]);
    expect(counterReducer(s, { type: "step", thread: 1 })).toBe(s); // B is blocked on A's lock
  });

  it("changing the tool restarts the schedule, and a random roll is reproducible", () => {
    const rolled = counterReducer(initialCounterState(), { type: "roll" });
    expect(rolled.schedule).toHaveLength(6);
    expect(counterReducer(initialCounterState(), { type: "roll" }).schedule).toEqual(rolled.schedule);
    expect(counterReducer(rolled, { type: "set", mode: "atomic" }).schedule).toEqual([]);
  });
});

describe("locks and pool state", () => {
  it("refuses a step for a blocked thread", () => {
    let s = locksReducer(initialLocksState(), { type: "step", thread: 0 });
    s = locksReducer(s, { type: "step", thread: 1 });
    s = locksReducer(s, { type: "step", thread: 0 }); // A takes Y? blocked: B holds it
    expect(s.schedule).toEqual([0, 1]);
  });

  it("merges a pool patch", () => {
    expect(poolReducer(initialPoolState(), { type: "set", patch: { kind: "virtual" } })).toMatchObject({ kind: "virtual", cores: 8 });
  });
});

describe("memory model sim state", () => {
  it("picks the first variant when the test changes, and clears the selected outcome", () => {
    const s = jmmReducer({ ...initialJmmState(), selected: "r1=1 r2=0" }, { type: "set", scenario: "object" });
    expect(s).toEqual({ scenario: "object", variant: "plain", selected: null });
    expect(jmmReducer(s, { type: "set", variant: "final" }).variant).toBe("final");
    expect(jmmReducer(s, { type: "set", variant: "nope" }).variant).toBe("plain");
  });
});

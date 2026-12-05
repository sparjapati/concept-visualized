import { describe, expect, it } from "vitest";
import {
  COLLECTORS,
  G1_PAUSE_GOAL_MS,
  MODES,
  OBJECTS,
  RELATIVE_THROUGHPUT,
  ZGC_PAUSE_MS,
  allocate,
  countIn,
  fullGc,
  graphReducer,
  initialGraph,
  isLive,
  lifetimeOf,
  minorGc,
  newHeap,
  reachable,
  refCounts,
  setTenuring,
  simulate,
  statuses,
  usage,
  worstPauseMs,
  type GraphAction,
  type GraphState,
  type Mode,
} from "@/lib/sim/garbage-collection";

const run = (mode: Mode, ...actions: GraphAction[]): GraphState => actions.reduce(graphReducer, initialGraph(mode));
const cut = (pointer: string): GraphAction => ({ type: "cut", pointer });
const freedIds = (s: GraphState) => [...s.freed].sort();

describe("reachability", () => {
  it("reaches everything from the three roots at the start", () => {
    expect([...reachable(initialGraph())].sort()).toEqual(OBJECTS.map((o) => o.id).sort());
  });

  it("keeps a shared object alive while another path still reaches it", () => {
    const s = run("tracing", cut("root:order"));
    const live = reachable(s);
    expect(live.has("order")).toBe(false);
    expect(live.has("items")).toBe(false);
    expect(live.has("item1")).toBe(false);
    expect(live.has("item2")).toBe(true); // report.lastItem still points at it
  });

  it("sees a two-object cycle as unreachable once the root is gone", () => {
    const live = reachable(run("tracing", cut("root:view")));
    expect(live.has("parent")).toBe(false);
    expect(live.has("child")).toBe(false);
  });
});

describe("tracing mode", () => {
  it("frees nothing when a pointer is dropped, and marks the unreachable objects as garbage", () => {
    const s = run("tracing", cut("root:order"));
    expect(s.freed).toEqual([]);
    const st = statuses(s);
    expect([st.order, st.items, st.item1]).toEqual(["garbage", "garbage", "garbage"]);
    expect(st.item2).toBe("live");
    expect(usage(s).garbageKb).toBe(2 + 1 + 1);
  });

  it("collects exactly the unreachable objects, including a cycle, and nothing else", () => {
    const s = run("tracing", cut("root:order"), cut("root:view"), { type: "collect" });
    expect(freedIds(s)).toEqual(["child", "item1", "items", "order", "parent"]);
    expect(usage(s)).toMatchObject({ garbageKb: 0, leakedKb: 0, danglingCount: 0 });
    expect(statuses(s).item2).toBe("live");
  });

  it("collects nothing when everything is reachable", () => {
    const s = run("tracing", { type: "collect" });
    expect(s.freed).toEqual([]);
  });

  it("ignores manual free", () => {
    expect(run("tracing", { type: "free", object: "order" }).freed).toEqual([]);
  });
});

describe("reference counting", () => {
  it("counts incoming pointers, and counts the cycle's own pointers", () => {
    const c = refCounts(initialGraph("refcount"));
    expect(c).toMatchObject({ order: 1, items: 1, item2: 2, parent: 2, child: 1, report: 1 });
  });

  it("frees a chain immediately and cascades, but spares a shared object", () => {
    const s = run("refcount", cut("root:order"));
    expect(freedIds(s)).toEqual(["item1", "items", "order"]);
    expect(statuses(s).item2).toBe("live");
    expect(refCounts(s).item2).toBe(1);
  });

  it("leaks a cycle: both objects keep each other's count above zero", () => {
    const s = run("refcount", cut("root:view"));
    expect(s.freed).toEqual([]);
    expect(refCounts(s)).toMatchObject({ parent: 1, child: 1 });
    expect(statuses(s)).toMatchObject({ parent: "leaked", child: "leaked" });
    expect(usage(s).leakedKb).toBe(4);
  });

  it("frees the cycle once one side is a weak reference (that pointer is dropped first)", () => {
    const s = run("refcount", cut("child>parent"), cut("root:view"));
    expect(freedIds(s)).toEqual(["child", "parent"]);
    expect(usage(s).leakedKb).toBe(0);
  });
});

describe("manual mode", () => {
  it("leaks an object when its last pointer is dropped without freeing it", () => {
    const s = run("manual", cut("root:cache"));
    expect(statuses(s)).toMatchObject({ cache: "leaked", report: "leaked" });
    expect(usage(s).leakedKb).toBe(1 + 8);
  });

  it("makes a use-after-free: freeing an object that a live pointer still references", () => {
    const s = run("manual", { type: "free", object: "order" });
    expect(statuses(s).order).toBe("dangling");
    expect(usage(s).danglingCount).toBe(1);
    // freeing the order also destroyed its fields, so the list is now unreachable and leaked
    expect(statuses(s).items).toBe("leaked");
  });

  it("stops dangling once the pointer is dropped, but the memory below it stays leaked", () => {
    const s = run("manual", { type: "free", object: "order" }, cut("root:order"));
    expect(statuses(s).order).toBe("freed");
    expect(usage(s).danglingCount).toBe(0);
    expect(statuses(s).item1).toBe("leaked");
  });

  it("counts a double free", () => {
    const s = run("manual", { type: "free", object: "report" }, { type: "free", object: "report" });
    expect(s.doubleFrees).toBe(1);
    expect(s.freed).toEqual(["report"]);
  });

  it("stops being dangling once the last pointer to the freed object is dropped", () => {
    const s = run(
      "manual",
      { type: "free", object: "item1" }, // still pointed at by items[0]: dangling until that pointer goes
      cut("items>item1"),
    );
    expect(statuses(s).item1).toBe("freed");
  });
});

describe("graph reducer", () => {
  it("resets, optionally into another mode", () => {
    const s = run("tracing", cut("root:order"), { type: "reset", mode: "manual" });
    expect(s).toEqual(initialGraph("manual"));
  });

  it("ignores dropping the same pointer twice", () => {
    const once = run("tracing", cut("root:order"));
    expect(graphReducer(once, cut("root:order"))).toBe(once);
  });

  it("covers every mode", () => {
    expect(MODES).toHaveLength(3);
  });
});

describe("generational heap", () => {
  it("assigns the same lifetimes every time, mostly short", () => {
    expect(lifetimeOf(7)).toBe(lifetimeOf(7));
    const lifetimes = Array.from({ length: 1000 }, (_, i) => lifetimeOf(i));
    const short = lifetimes.filter((l) => l <= 4).length;
    const long = lifetimes.filter((l) => l >= 150).length;
    expect(short).toBeGreaterThan(700);
    expect(long).toBeGreaterThan(20);
    expect(long).toBeLessThan(100);
  });

  it("fills Eden, then runs a minor GC on the next allocation", () => {
    let s = allocate(newHeap("medium"), 24);
    expect(countIn(s, "eden")).toBe(24);
    expect(s.stats.minor).toBe(0);
    s = allocate(s, 1);
    expect(s.stats.minor).toBe(1);
    expect(countIn(s, "eden")).toBe(1);
  });

  it("frees dead young objects for free and copies only the live ones", () => {
    const before = allocate(newHeap("medium"), 24);
    const live = before.objects.filter((o) => isLive(o, before.clock)).length;
    const after = minorGc(before);
    expect(after.stats.pauseWork).toBe(live);
    expect(after.objects).toHaveLength(live);
    expect(countIn(after, "eden")).toBe(0);
    expect(after.objects.every((o) => o.age === 1)).toBe(true);
  });

  it("never loses an object the program still uses", () => {
    let s = newHeap("small", 2);
    for (let i = 0; i < 300; i++) {
      s = allocate(s, 1);
      const liveIds = Array.from({ length: s.clock }, (_, id) => id).filter((id) => s.clock < id + lifetimeOf(id));
      const held = new Set(s.objects.map((o) => o.id));
      for (const id of liveIds) expect(held.has(id)).toBe(true);
    }
  });

  it("promotes an object when its age reaches the tenuring threshold", () => {
    const s = simulate("medium", 1, 200);
    expect(s.stats.promoted).toBeGreaterThan(0);
    expect(s.stats.prematurelyPromoted).toBe(0);
  });

  it("promotes less with a higher tenuring age, and with a bigger young generation", () => {
    const early = simulate("medium", 1, 2000).stats.promoted;
    const late = simulate("medium", 3, 2000).stats.promoted;
    expect(late).toBeLessThan(early);
    const small = simulate("small", 3, 2000).stats;
    const large = simulate("large", 3, 2000).stats;
    expect(large.promoted + large.prematurelyPromoted).toBeLessThan(small.promoted + small.prematurelyPromoted);
  });

  it("promotes early when the survivor space overflows", () => {
    const s = simulate("small", 6, 2000);
    expect(s.stats.prematurelyPromoted).toBeGreaterThan(0);
  });

  it("needs far more full GCs with a small young generation", () => {
    const small = simulate("small", 3, 2000).stats;
    const large = simulate("large", 3, 2000).stats;
    expect(small.full).toBeGreaterThan(large.full);
    expect(small.minor).toBeGreaterThan(large.minor);
  });

  it("makes a full GC cost more work than a minor one, since it touches the old generation", () => {
    const s = simulate("medium", 3, 600);
    const full = fullGc(s);
    expect(full.stats.worstPause).toBeGreaterThanOrEqual(s.stats.worstPause);
    expect(full.objects.every((o) => isLive(o, full.clock))).toBe(true);
    expect(full.stats.full).toBe(s.stats.full + 1);
  });

  it("stays within its old-generation size", () => {
    for (const size of ["small", "medium", "large"] as const) {
      const s = simulate(size, 2, 3000);
      expect(s.oom).toBe(false);
      expect(countIn(s, "old")).toBeLessThanOrEqual(s.config.oldSlots);
    }
  });

  it("changes the tenuring age without touching the objects", () => {
    const s = simulate("medium", 3, 100);
    expect(setTenuring(s, 5).config.tenuring).toBe(5);
    expect(setTenuring(s, 5).objects).toBe(s.objects);
  });
});

describe("collector profiles", () => {
  it("makes Serial's pause grow linearly with the live data", () => {
    expect(worstPauseMs("serial", 4, 8)).toBe(4 * worstPauseMs("serial", 1, 8));
  });

  it("makes Parallel faster than Serial with more than one core, and no worse with one", () => {
    expect(worstPauseMs("parallel", 16, 8)).toBeLessThan(worstPauseMs("serial", 16, 8));
    expect(worstPauseMs("parallel", 16, 1)).toBe(worstPauseMs("serial", 16, 1));
  });

  it("caps G1 at its pause goal on big heaps, and not above Parallel on small ones", () => {
    expect(worstPauseMs("g1", 256, 8)).toBe(G1_PAUSE_GOAL_MS);
    expect(worstPauseMs("g1", 0.25, 8)).toBe(worstPauseMs("parallel", 0.25, 8));
  });

  it("keeps ZGC's pause the same at any heap size", () => {
    expect(worstPauseMs("zgc", 0.25, 2)).toBe(ZGC_PAUSE_MS);
    expect(worstPauseMs("zgc", 256, 32)).toBe(ZGC_PAUSE_MS);
  });

  it("orders big-heap pauses ZGC < G1 < Parallel < Serial, and throughput the other way for ZGC", () => {
    const pause = Object.fromEntries(COLLECTORS.map((c) => [c, worstPauseMs(c, 64, 8)]));
    expect(pause.zgc).toBeLessThan(pause.g1);
    expect(pause.g1).toBeLessThan(pause.parallel);
    expect(pause.parallel).toBeLessThan(pause.serial);
    expect(RELATIVE_THROUGHPUT.zgc).toBeLessThan(RELATIVE_THROUGHPUT.g1);
    expect(RELATIVE_THROUGHPUT.parallel).toBe(100);
  });
});

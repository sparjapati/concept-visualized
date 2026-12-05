import { describe, expect, it } from "vitest";
import {
  SCENARIOS,
  analyse,
  dataRaces,
  focusOrdered,
  formatReg,
  hbEdges,
  happensBefore,
  legalOrders,
  mayReorder,
  nodeId,
  opText,
  scenarioById,
  tearingOutcomes,
  variantById,
  type Analysis,
  type Program,
} from "@/lib/sim/java-memory-model";

const program = (scenario: string, variant: string): Program => variantById(scenarioById(scenario), variant).program;
const analysis = (scenario: string, variant: string): Analysis => analyse(program(scenario, variant));
const keys = (a: Analysis) => a.outcomes.map((o) => o.key);
const surprising = (a: Analysis) => a.surprising.map((o) => o.key);

describe("reordering rules", () => {
  it("lets two plain accesses to different variables swap, but not to the same one", () => {
    const [w1, w2] = program("publication", "plain").threads[0];
    expect(mayReorder([w1, w2], 0, 1)).toBe(true);
    expect(legalOrders([w1, w2])).toEqual([
      [0, 1],
      [1, 0],
    ]);
    expect(mayReorder([w1, { ...w2, var: w1.var }], 0, 1)).toBe(false);
  });

  it("keeps a volatile write after the plain writes before it, and a volatile read before the reads after it", () => {
    const p = program("publication", "volatile-ready");
    expect(legalOrders(p.threads[0])).toEqual([[0, 1]]);
    expect(legalOrders(p.threads[1])).toEqual([[0, 1]]);
  });

  it("lets a plain access after a volatile write move up, which is why volatile on the wrong field fails", () => {
    const p = program("publication", "volatile-data");
    expect(legalOrders(p.threads[0])).toHaveLength(2);
    expect(legalOrders(p.threads[1])).toHaveLength(2);
  });

  it("never lets a volatile write and a following volatile read swap", () => {
    expect(legalOrders(program("store-buffering", "volatile").threads[0])).toEqual([[0, 1]]);
    expect(legalOrders(program("store-buffering", "plain").threads[0])).toHaveLength(2);
  });
});

describe("flag and data", () => {
  it("allows seeing the flag with stale data when nothing is synchronized", () => {
    const a = analysis("publication", "plain");
    expect(keys(a)).toEqual(expect.arrayContaining(["r1=1 r2=42", "r1=0 r2=-", "r1=1 r2=0"]));
    expect(surprising(a)).toEqual(["r1=1 r2=0"]);
    expect(a.correctlySynchronized).toBe(false);
    expect(a.totalExecutions).toBe(24); // 2 writer orders × 2 reader orders × C(4,2) interleavings
  });

  it("computes the stale outcome's witness: a thread ran its operations out of program order", () => {
    const bad = analysis("publication", "plain").surprising[0];
    expect(bad.reorderedThreads.length).toBeGreaterThan(0);
    expect(bad.witness.events.map((e) => e.value ?? null).includes(0)).toBe(true);
  });

  it("rules the stale outcome out with volatile on the flag", () => {
    const a = analysis("publication", "volatile-ready");
    expect(keys(a).sort()).toEqual(["r1=0 r2=-", "r1=1 r2=42"]);
    expect(a.surprising).toEqual([]);
    expect(a.correctlySynchronized).toBe(true);
  });

  it("does not rule it out with volatile on the data alone, or when only the data is synchronized", () => {
    expect(surprising(analysis("publication", "volatile-data"))).toEqual(["r1=1 r2=0"]);
    expect(analysis("publication", "volatile-data").correctlySynchronized).toBe(false);
  });

  it("rules it out with a shared lock, and the lock also serialises the sections", () => {
    const a = analysis("publication", "synchronized");
    expect(keys(a).sort()).toEqual(["r1=0 r2=-", "r1=1 r2=42"]);
    expect(a.correctlySynchronized).toBe(true);
    // the lock admits only two section orders; each thread has two inner orders
    expect(a.totalExecutions).toBe(8);
  });

  it("adds a happens-before chain from the data write to the data read only when the flag is volatile", () => {
    const p = program("publication", "volatile-ready");
    const good = analyse(p).outcomes.find((o) => o.key === "r1=1 r2=42");
    expect(good).toBeDefined();
    const edges = hbEdges(p, good!.witness);
    expect(edges.map((e) => e.kind)).toContain("volatile");
    expect(focusOrdered(p, good!.witness)).toBe(true);
    expect(happensBefore(edges, nodeId(0, 0), nodeId(1, 1))).toBe(true);

    const plain = program("publication", "plain");
    const w = analyse(plain).outcomes.find((o) => o.key === "r1=1 r2=42");
    expect(focusOrdered(plain, w!.witness)).toBe(false);
    expect(dataRaces(plain, w!.witness).map((r) => r.var).sort()).toEqual(["data", "ready"]);
  });

  it("uses monitor edges for synchronized code", () => {
    const p = program("publication", "synchronized");
    const o = analyse(p).outcomes.find((x) => x.key === "r1=1 r2=42");
    const kinds = hbEdges(p, o!.witness).map((e) => e.kind);
    expect(kinds).toContain("monitor");
    expect(dataRaces(p, o!.witness)).toEqual([]);
  });
});

describe("store buffering", () => {
  it("lets both reads return 0 for plain fields, which no interleaving can do", () => {
    const a = analysis("store-buffering", "plain");
    expect(surprising(a)).toEqual(["r1=0 r2=0"]);
    expect(a.outcomes.filter((o) => o.sequential)).toHaveLength(3);
  });

  it("removes that outcome with volatile or a lock, leaving exactly the sequential ones", () => {
    for (const v of ["volatile", "synchronized"]) {
      const a = analysis("store-buffering", v);
      expect(a.surprising).toEqual([]);
      expect(keys(a)).not.toContain("r1=0 r2=0");
      expect(a.correctlySynchronized).toBe(true);
    }
  });
});

describe("the data-race-free promise", () => {
  it("only sequentially consistent outcomes occur in every correctly synchronized variant", () => {
    for (const s of SCENARIOS) {
      for (const v of s.variants) {
        const a = analyse(v.program);
        if (a.correctlySynchronized) expect(a.surprising).toEqual([]);
      }
    }
  });

  it("finds a surprising outcome in the racy variants that can reorder freely", () => {
    for (const [s, v] of [["publication", "plain"], ["store-buffering", "plain"], ["object", "plain"]]) {
      expect(analysis(s, v).correctlySynchronized).toBe(false);
      expect(analysis(s, v).surprising.length).toBeGreaterThan(0);
    }
  });
});

describe("publishing an object", () => {
  it("lets a plain reader see the reference with an unset field", () => {
    expect(surprising(analysis("object", "plain"))).toEqual(["r1=1 r2=0"]);
  });

  it("guarantees a final field with no synchronization, though the program still has a data race", () => {
    const a = analysis("object", "final");
    expect(keys(a).sort()).toEqual(["r1=0 r2=-", "r1=1 r2=42"]);
    expect(a.correctlySynchronized).toBe(false);
    expect(a.surprising).toEqual([]);
  });

  it("loses the final guarantee when this escapes the constructor", () => {
    expect(keys(analysis("object", "escape"))).toContain("r1=1 r2=0");
  });

  it("is safe through a volatile reference or a lock", () => {
    for (const v of ["volatile-ref", "synchronized"]) expect(keys(analysis("object", v)).sort()).toEqual(["r1=0 r2=-", "r1=1 r2=42"]);
  });
});

describe("start and join", () => {
  it("guarantees both values when main writes before start() and joins before reading", () => {
    const a = analysis("start-join", "safe");
    expect(keys(a)).toEqual(["r1=1 r2=2"]);
    expect(a.correctlySynchronized).toBe(true);
    const p = program("start-join", "safe");
    const kinds = hbEdges(p, a.outcomes[0].witness).map((e) => e.kind);
    expect(kinds).toEqual(expect.arrayContaining(["start", "join", "program"]));
    expect(focusOrdered(p, a.outcomes[0].witness)).toBe(true);
  });

  it("lets the worker miss a write made after start()", () => {
    const a = analysis("start-join", "late-write");
    expect(keys(a).sort()).toEqual(["r1=0 r2=2", "r1=1 r2=2"]);
    expect(a.correctlySynchronized).toBe(false);
  });

  it("lets main read the result before the worker wrote it when there is no join()", () => {
    const a = analysis("start-join", "no-join");
    expect(keys(a).sort()).toEqual(["r1=1 r2=0", "r1=1 r2=2"]);
    const zero = a.outcomes.find((o) => o.key === "r1=1 r2=0");
    expect(focusOrdered(program("start-join", "no-join"), zero!.witness)).toBe(false);
  });
});

describe("tearing of a 64-bit value", () => {
  it("lets a plain long be read half old and half new", () => {
    const out = tearingOutcomes(false);
    expect(out.filter((o) => o.torn).map((o) => o.hex).sort()).toEqual(["0x00000000ffffffff", "0xffffffff00000000"]);
    expect(out).toHaveLength(4);
  });

  it("makes a volatile long all or nothing", () => {
    const out = tearingOutcomes(true);
    expect(out.map((o) => o.hex).sort()).toEqual(["0x0000000000000000", "0xffffffffffffffff"]);
    expect(out.every((o) => !o.torn)).toBe(true);
  });
});

describe("display helpers", () => {
  it("prints flags as true/false and skipped reads as a dash", () => {
    const p = program("publication", "plain");
    expect(formatReg(p, "r1", 1)).toBe("true");
    expect(formatReg(p, "r2", null)).toBe("-");
    expect(formatReg(p, "r2", 42)).toBe("42");
    expect(p.threads[0].map((op) => opText(op, p))).toEqual(["data = 42", "ready = true"]);
    expect(opText(p.threads[1][1], p)).toBe("if (r1) r2 = data");
  });
});

import { describe, expect, it } from "vitest";
import {
  CHUNK_BYTES,
  HEAP_CAPACITY,
  LIST_BYTES,
  MAX_DEPTH,
  ORDER_BYTES,
  SCENARIOS,
  STRING_BYTES,
  breakEvenHeapGb,
  compressedLimitGb,
  memoryFrames,
  objectsThatFit,
  oopsMode,
  sampleLayout,
  sampleObject,
} from "@/lib/sim/java-memory";

describe("call and return", () => {
  const frames = memoryFrames("call-return");
  const at = (pred: (f: (typeof frames)[number]) => boolean) => frames.find(pred)!;

  it("starts with only main on the stack, and the String class and main's class loaded", () => {
    expect(frames[0].stack.map((f) => f.method)).toEqual(["main"]);
    expect(frames[0].classes.map((c) => c.name)).toEqual(["String", "MainKt"]);
    expect(frames[0].heap).toEqual([]);
  });

  it("keeps a primitive in the frame and only a reference to the object, which sits on the heap", () => {
    const f = at((x) => x.stack.length === 2 && x.stack[1].method === "build" && x.heap.length === 2);
    const build = f.stack[1];
    expect(build.locals.find((l) => l.name === "q")?.value).toEqual({ kind: "int", value: 3 });
    const o = build.locals.find((l) => l.name === "o")!.value;
    expect(o.kind).toBe("ref");
    const order = f.heap.find((h) => h.label === "Order")!;
    expect(order.size).toBe(ORDER_BYTES);
    expect(o).toEqual({ kind: "ref", id: order.id });
    expect(order.fields.find((x) => x.name === "qty")?.value).toEqual({ kind: "int", value: 3 });
  });

  it("interns the literal once: the String sits in the pool and the Order's field points at it", () => {
    const f = at((x) => x.heap.some((h) => h.label === 'String "hello"'));
    const s = f.heap.find((h) => h.label === 'String "hello"')!;
    expect(s).toMatchObject({ pooled: true, size: STRING_BYTES });
    expect(f.heap.find((h) => h.label === "Order")?.fields.find((x) => x.name === "tag")?.value).toEqual({ kind: "ref", id: s.id });
  });

  it("drops the callee's frame on return but keeps the returned object, now held by main", () => {
    const f = at((x) => x.stack.length === 1 && x.stack[0].locals.some((l) => l.name === "kept"));
    expect(f.stack[0].locals.find((l) => l.name === "kept")?.value).toMatchObject({ kind: "ref" });
    expect(f.heap.filter((h) => h.label === "Order")).toHaveLength(1);
    expect(f.caption).toContain("popped");
  });

  it("leaves the discarded Order on the heap as garbage after its method returns, until the GC runs", () => {
    const afterDiscard = frames.filter((x) => x.stack.length === 1 && x.heap.filter((h) => h.label === "Order").length === 2).at(-1)!;
    const orders = afterDiscard.heap.filter((h) => h.label === "Order");
    expect(orders.filter((o) => o.garbage)).toHaveLength(1);
    expect(afterDiscard.heap.find((h) => h.pooled)?.garbage).toBe(false);
  });

  it("frees only the unreachable Order at the GC and ends with the kept one and the pooled String", () => {
    const last = frames.at(-1)!;
    expect(last.freed).toHaveLength(0); // the last snapshot is main ending
    const gc = frames.find((x) => x.freed.length > 0)!;
    expect(gc.freed).toHaveLength(1);
    expect(last.heap.map((h) => h.label).sort()).toEqual(['Order', 'String "hello"']);
    expect(last.heapUsed).toBe(ORDER_BYTES + STRING_BYTES);
    expect(last.stack).toHaveLength(0);
  });
});

describe("strings", () => {
  const last = memoryFrames("strings").at(-1)!;
  it("shares one pooled object between equal literals and allocates a second for new String", () => {
    expect(last.heap).toHaveLength(2);
    expect(last.heap.filter((h) => h.pooled)).toHaveLength(1);
  });
  it("prints identity true, then false, and equality true", () => {
    expect(last.output.map((l) => l.split("→")[1].trim())).toEqual(["true", "false", "true"]);
  });
});

describe("stack overflow", () => {
  const frames = memoryFrames("stack-overflow");
  const last = frames.at(-1)!;
  it("grows one frame per call until the stack is full, then throws", () => {
    expect(last.error).toBe("StackOverflowError");
    expect(last.stack).toHaveLength(MAX_DEPTH);
    expect(last.stack.at(-1)?.locals[0].value).toEqual({ kind: "int", value: MAX_DEPTH - 1 });
    expect(last.heap).toHaveLength(0); // the heap was never involved
  });
  it("loads the class once", () => {
    expect(last.classes.map((c) => c.name)).toEqual(["String", "MainKt"]);
  });
});

describe("heap out of memory", () => {
  const frames = memoryFrames("heap-oom");
  const last = frames.at(-1)!;
  it("keeps every chunk reachable through the static list, so GC frees nothing and the heap fills", () => {
    expect(last.error).toBe("OutOfMemoryError");
    expect(last.heap.every((h) => !h.garbage)).toBe(true);
    expect(last.heapUsed).toBe(LIST_BYTES + 5 * CHUNK_BYTES);
    expect(last.heapUsed + CHUNK_BYTES).toBeGreaterThan(HEAP_CAPACITY);
  });
  it("tries a GC before giving up", () => {
    const gc = frames.at(-2)!;
    expect(gc.error).toBeNull();
    expect(gc.caption).toContain("finds nothing to free");
  });
  it("registers the static reference on the Cache class", () => {
    expect(last.classes.find((c) => c.name === "Cache")?.statics).toHaveLength(1);
  });
});

describe("every scenario", () => {
  it("produces frames whose heap usage matches its objects and never exceeds the toy heap", () => {
    for (const s of SCENARIOS) {
      for (const f of memoryFrames(s)) {
        expect(f.heapUsed).toBe(f.heap.reduce((n, h) => n + h.size, 0));
        expect(f.heapUsed).toBeLessThanOrEqual(HEAP_CAPACITY);
      }
    }
  });
});

describe("compressed oops", () => {
  const base = { alignment: 8 as const, compactHeaders: false };
  it("shrinks references to 4 bytes under 32 GB and doubles them above", () => {
    expect(compressedLimitGb(8)).toBe(32);
    expect(compressedLimitGb(16)).toBe(64);
    expect(sampleObject({ heapGb: 31, ...base })).toEqual({ header: 12, refBytes: 4, size: 32 });
    expect(sampleObject({ heapGb: 33, ...base })).toEqual({ header: 16, refBytes: 8, size: 48 });
  });
  it("lets a 31 GB heap hold more objects than a 33 GB one", () => {
    expect(objectsThatFit({ heapGb: 31, ...base })).toBeGreaterThan(objectsThatFit({ heapGb: 33, ...base }));
  });
  it("needs about 46.5 GB to break even with 31 GB", () => {
    expect(breakEvenHeapGb(31, 8, false)).toBeCloseTo(46.5, 5);
    expect(objectsThatFit({ heapGb: 47, ...base })).toBeGreaterThan(objectsThatFit({ heapGb: 31, ...base }));
  });
  it("raises the ceiling to 64 GB with 16-byte alignment, at the cost of padding", () => {
    expect(oopsMode(40, 16)).not.toBe("off");
    expect(oopsMode(40, 8)).toBe("off");
    expect(sampleObject({ heapGb: 40, alignment: 16, compactHeaders: false }).size).toBe(32);
  });
  it("picks unscaled, zero-based or base+shift by heap size", () => {
    expect([oopsMode(2, 8), oopsMode(16, 8), oopsMode(30, 8), oopsMode(32, 8)]).toEqual(["unscaled", "zero-based", "base+shift", "off"]);
  });
  it("shrinks the header to 8 bytes with compact object headers", () => {
    expect(sampleObject({ heapGb: 31, alignment: 8, compactHeaders: true })).toEqual({ header: 8, refBytes: 4, size: 32 });
    expect(sampleObject({ heapGb: 33, alignment: 8, compactHeaders: true }).size).toBe(40);
  });
});

describe("sampleLayout", () => {
  it("adds up to the object size, with padding only when needed", () => {
    for (const heapGb of [31, 33]) {
      const layout = sampleLayout({ heapGb, alignment: 8, compactHeaders: false });
      expect(layout.reduce((n, p) => n + p.bytes, 0)).toBe(sampleObject({ heapGb, alignment: 8, compactHeaders: false }).size);
    }
    expect(sampleLayout({ heapGb: 31, alignment: 8, compactHeaders: false }).some((p) => p.label === "padding")).toBe(false);
    expect(sampleLayout({ heapGb: 33, alignment: 8, compactHeaders: false }).find((p) => p.label === "padding")?.bytes).toBe(4);
  });
});

import { describe, expect, it } from "vitest";
import {
  ADD_WORDS,
  CAPACITY,
  COUNT_KINDS,
  DEMOS,
  INITIAL_KEYS,
  ITER_KINDS,
  VOCAB,
  WORDS_PER_THREAD,
  binOf,
  countSummary,
  countTick,
  initialCount,
  initialIter,
  iterSummary,
  iterTick,
  runCount,
  runIter,
  workload,
} from "@/lib/sim/java-concurrent-collections";

describe("hashing", () => {
  it("places keys with Java's String.hashCode, spread and a 16-bin mask", () => {
    // "the".hashCode() = 114801; spread and masked to 16 bins it lands in bin 0.
    expect(binOf("the")).toBe(0);
    expect(binOf("cat")).toBe(7);
    expect(binOf("sat")).toBe(7); // shares cat's bin: a chain of two
    expect(binOf("on")).toBe(15);
    expect(binOf("mat")).toBe(1);
    for (const w of [...VOCAB, ...INITIAL_KEYS, ...ADD_WORDS]) {
      expect(binOf(w)).toBeGreaterThanOrEqual(0);
      expect(binOf(w)).toBeLessThan(CAPACITY);
    }
  });
});

describe("word-count workload", () => {
  it("gives every thread the same number of words from the vocabulary, the same for a seed", () => {
    const a = workload(4, 7);
    expect(a).toHaveLength(4);
    for (const words of a) {
      expect(words).toHaveLength(WORDS_PER_THREAD);
      for (const w of words) expect(VOCAB).toContain(w);
    }
    expect(workload(4, 7)).toEqual(a);
  });
});

describe("counting: correct maps", () => {
  for (const kind of ["syncLocked", "chmMerge"] as const) {
    it(`${kind} never loses an increment, for any seed and thread count`, () => {
      for (let seed = 1; seed <= 30; seed++) {
        for (const threads of [1, 3, 8]) {
          const s = countSummary(runCount(initialCount(kind, threads, seed)));
          expect(s.done).toBe(true);
          expect(s.actual).toBe(threads * WORDS_PER_THREAD);
          expect(s.lost).toBe(0);
          expect(s.lostKeys).toEqual([]);
          for (const w of VOCAB) expect(s.actualByWord[w]).toBe(s.expectedByWord[w]);
        }
      }
    });
  }

  it("with one thread every map is correct", () => {
    for (const kind of COUNT_KINDS) {
      const s = countSummary(runCount(initialCount(kind, 1, 3)));
      expect(s.lost).toBe(0);
    }
  });

  it("an external lock serialises: one locked operation per tick, so it takes far longer than merge", () => {
    const locked = countSummary(runCount(initialCount("syncLocked", 4, 5)));
    const merge = countSummary(runCount(initialCount("chmMerge", 4, 5)));
    // get + put under one lock, one thread at a time: 2 ticks per increment.
    expect(locked.ticks).toBe(4 * WORDS_PER_THREAD * 2);
    expect(locked.blockedTicks).toBeGreaterThan(0);
    expect(merge.ticks).toBeLessThan(locked.ticks / 2);
    expect(merge.opsPerTick).toBeGreaterThan(locked.opsPerTick);
  });

  it("the external lock is held across ticks between get and put", () => {
    let s = initialCount("syncLocked", 3, 2);
    s = countTick(s);
    expect(s.heldBy).not.toBeNull();
    const holder = s.heldBy;
    s = countTick(s);
    // the holder did its put and released; nobody else got in during its two ticks
    expect(s.threads.find((t) => t.id === holder)!.index).toBe(1);
    expect(s.threads.filter((t) => t.id !== holder).every((t) => t.index === 0 && t.phase === "get")).toBe(true);
  });
});

describe("counting: racy maps lose updates", () => {
  for (const kind of ["hashmap", "syncRacy", "chmRacy"] as const) {
    it(`${kind} loses increments for some seeds with 4 threads, and never invents any`, () => {
      let anyLost = false;
      for (let seed = 1; seed <= 20; seed++) {
        const s = countSummary(runCount(initialCount(kind, 4, seed)));
        expect(s.done).toBe(true);
        expect(s.actual).toBeLessThanOrEqual(s.expected);
        if (s.lost > 0) anyLost = true;
      }
      expect(anyLost).toBe(true);
    });
  }

  it("CHM get-then-put loses updates even though every single call is thread-safe", () => {
    const d = DEMOS.count.chmRacy;
    const s = countSummary(runCount(initialCount("chmRacy", d.threads, d.seed)));
    expect(s.lost).toBeGreaterThan(0);
    expect(s.lostKeys).toEqual([]);
  });

  it("synchronizedMap get-then-put loses updates despite the lock", () => {
    const d = DEMOS.count.syncRacy;
    const s = countSummary(runCount(initialCount("syncRacy", d.threads, d.seed)));
    expect(s.lost).toBeGreaterThan(0);
    expect(s.blockedTicks).toBeGreaterThan(0);
  });

  it("a plain HashMap can also lose whole keys when two puts race into an empty bin", () => {
    const d = DEMOS.count.hashmap;
    const s = countSummary(runCount(initialCount("hashmap", d.threads, d.seed)));
    expect(s.lost).toBeGreaterThan(0);
    expect(s.lostKeys.length).toBeGreaterThan(0);
  });

  it("CHM merge's demo shows bins working in parallel, with CAS failures or bin-lock waits", () => {
    const d = DEMOS.count.chmMerge;
    const s = countSummary(runCount(initialCount("chmMerge", d.threads, d.seed)));
    expect(s.lost).toBe(0);
    expect(s.casFailures + s.blockedTicks).toBeGreaterThan(0);
  });

  it("lost is always completed increments minus the map's total", () => {
    let s = initialCount("hashmap", 6, 9);
    while (!countSummary(s).done) {
      s = countTick(s);
      const sum = countSummary(s);
      expect(sum.lost).toBe(s.completed - sum.actual);
      expect(sum.lost).toBeGreaterThanOrEqual(0);
    }
  });
});

describe("iterating while writers add", () => {
  it("HashMap and synchronizedMap without the lock throw ConcurrentModificationException", () => {
    for (const kind of ["hashmap", "syncNoLock"] as const) {
      const d = DEMOS.iterate[kind];
      const s = iterSummary(runIter(initialIter(kind, d.threads, d.seed)));
      expect(s.outcome).toBe("cme");
      expect(s.seen.length).toBeLessThan(INITIAL_KEYS.length);
    }
  });

  it("holding the wrapper's lock makes iteration safe but blocks every writer meanwhile", () => {
    const d = DEMOS.iterate.syncLocked;
    const s = iterSummary(runIter(initialIter("syncLocked", d.threads, d.seed)));
    expect(s.outcome).toBe("done");
    expect([...s.seen].sort()).toEqual([...INITIAL_KEYS].sort());
    expect(s.writerBlockedTicks).toBeGreaterThan(0);
    expect(s.added).toEqual([]);
  });

  it("CHM is weakly consistent: every original key once, some added keys seen, some missed", () => {
    const d = DEMOS.iterate.chm;
    const s = iterSummary(runIter(initialIter("chm", d.threads, d.seed)));
    expect(s.outcome).toBe("done");
    for (const k of INITIAL_KEYS) expect(s.seen.filter((x) => x === k)).toHaveLength(1);
    expect(s.seenAdded.length).toBeGreaterThan(0);
    expect(s.missedAdded.length).toBeGreaterThan(0);
    // a missed key was added to a bin the reader had already passed
    expect(new Set(s.seen).size).toBe(s.seen.length);
  });

  it("CHM never throws, for any seed", () => {
    for (let seed = 1; seed <= 30; seed++) {
      expect(iterSummary(runIter(initialIter("chm", 4, seed))).outcome).toBe("done");
    }
  });

  it("CopyOnWriteArrayList iterates its snapshot: exactly the originals, while writers copy the array", () => {
    const d = DEMOS.iterate.cow;
    const s = iterSummary(runIter(initialIter("cow", d.threads, d.seed)));
    expect(s.outcome).toBe("done");
    expect(s.seen).toEqual([...INITIAL_KEYS]);
    expect(s.copies).toBeGreaterThan(0);
    expect(s.size).toBe(INITIAL_KEYS.length + s.copies);
    expect(s.copiedElements).toBeGreaterThan(s.copies);
  });

  it("every iteration kind runs for each seed without throwing", () => {
    for (const kind of ITER_KINDS) {
      for (let seed = 1; seed <= 10; seed++) {
        let s = initialIter(kind, 3, seed);
        for (let i = 0; i < 200 && s.outcome === "running"; i++) s = iterTick(s);
        expect(s.outcome).not.toBe("running");
      }
    }
  });
});

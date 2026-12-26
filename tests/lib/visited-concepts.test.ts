import { describe, expect, it, vi } from "vitest";
import { countVisited, createVisitedConcepts, NO_VISITS } from "@/lib/visited-concepts";

function fakeStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
    data,
  };
}

const throwing = {
  getItem: () => {
    throw new Error("blocked");
  },
  setItem: () => {
    throw new Error("blocked");
  },
  removeItem: () => {
    throw new Error("blocked");
  },
};

const KEY = createVisitedConcepts.KEY;

describe("createVisitedConcepts", () => {
  it("starts empty", () => {
    expect(createVisitedConcepts(() => fakeStorage()).get().size).toBe(0);
  });

  it("reads saved slugs and ignores anything that isn't a list of strings", () => {
    expect([...createVisitedConcepts(() => fakeStorage({ [KEY]: '["cdn","saga-pattern"]' })).get()]).toEqual(["cdn", "saga-pattern"]);
    expect(createVisitedConcepts(() => fakeStorage({ [KEY]: "not json" })).get().size).toBe(0);
    expect(createVisitedConcepts(() => fakeStorage({ [KEY]: '{"cdn":true}' })).get().size).toBe(0);
    expect([...createVisitedConcepts(() => fakeStorage({ [KEY]: '["cdn",4,null]' })).get()]).toEqual(["cdn"]);
  });

  it("records a visit once, saves it, and tells subscribers", () => {
    const storage = fakeStorage();
    const v = createVisitedConcepts(() => storage);
    const listener = vi.fn();
    v.subscribe(listener);
    v.add("cdn");
    v.add("cdn");
    expect([...v.get()]).toEqual(["cdn"]);
    expect(JSON.parse(storage.data.get(KEY)!)).toEqual(["cdn"]);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("keeps the same set between reads until something changes, as useSyncExternalStore needs", () => {
    const v = createVisitedConcepts(() => fakeStorage());
    const first = v.get();
    expect(v.get()).toBe(first);
    v.add("cdn");
    expect(v.get()).not.toBe(first);
  });

  it("forgets everything on clear", () => {
    const storage = fakeStorage({ [KEY]: '["cdn"]' });
    const v = createVisitedConcepts(() => storage);
    v.clear();
    expect(v.get().size).toBe(0);
    expect(storage.data.has(KEY)).toBe(false);
  });

  it("re-reads storage after another tab changed it", () => {
    const storage = fakeStorage();
    const v = createVisitedConcepts(() => storage);
    expect(v.get().size).toBe(0);
    storage.data.set(KEY, '["cdn"]');
    v.reload();
    expect(v.has("cdn")).toBe(true);
  });

  it("still works for the session when storage is blocked or missing", () => {
    for (const getStorage of [() => throwing, () => undefined]) {
      const v = createVisitedConcepts(getStorage);
      expect(v.get().size).toBe(0);
      v.add("cdn");
      expect(v.has("cdn")).toBe(true);
      v.clear();
      expect(v.get().size).toBe(0);
    }
  });

  it("has an empty server snapshot", () => {
    expect(NO_VISITS.size).toBe(0);
  });
});

describe("countVisited", () => {
  it("counts only the given slugs that were visited", () => {
    expect(countVisited(["cdn", "saga-pattern", "rate-limiters"], new Set(["cdn", "rate-limiters", "java-gc"]))).toBe(2);
    expect(countVisited([], new Set(["cdn"]))).toBe(0);
  });
});

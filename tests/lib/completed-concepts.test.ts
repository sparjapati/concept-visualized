import { describe, expect, it, vi } from "vitest";
import { BOOKMARK_KEY, createConceptSet, countCompleted, createCompletedConcepts, NONE_COMPLETED } from "@/lib/completed-concepts";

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

const KEY = createCompletedConcepts.KEY;

describe("createCompletedConcepts", () => {
  it("starts empty", () => {
    expect(createCompletedConcepts(() => fakeStorage()).get().size).toBe(0);
  });

  it("reads saved slugs and ignores anything that isn't a list of strings", () => {
    expect([...createCompletedConcepts(() => fakeStorage({ [KEY]: '["cdn","saga-pattern"]' })).get()]).toEqual(["cdn", "saga-pattern"]);
    expect(createCompletedConcepts(() => fakeStorage({ [KEY]: "not json" })).get().size).toBe(0);
    expect(createCompletedConcepts(() => fakeStorage({ [KEY]: '{"cdn":true}' })).get().size).toBe(0);
    expect([...createCompletedConcepts(() => fakeStorage({ [KEY]: '["cdn",4,null]' })).get()]).toEqual(["cdn"]);
  });

  it("unmarks a completion and saves the change", () => {
    const storage = fakeStorage({ [KEY]: '["cdn","mfa"]' });
    const store = createCompletedConcepts(() => storage);
    const listener = vi.fn();
    store.subscribe(listener);
    store.remove("cdn");
    expect([...store.get()]).toEqual(["mfa"]);
    expect(storage.data.get(KEY)).toBe('["mfa"]');
    store.remove("cdn");
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("drops pages that were only opened under the old automatic tracking", () => {
    const storage = fakeStorage({ [createCompletedConcepts.OLD_VISITED_KEY]: '["cdn"]' });
    expect(createCompletedConcepts(() => storage).get().size).toBe(0);
    expect(storage.data.has(createCompletedConcepts.OLD_VISITED_KEY)).toBe(false);
  });

  it("records a completion once, saves it, and tells subscribers", () => {
    const storage = fakeStorage();
    const v = createCompletedConcepts(() => storage);
    const listener = vi.fn();
    v.subscribe(listener);
    v.add("cdn");
    v.add("cdn");
    expect([...v.get()]).toEqual(["cdn"]);
    expect(JSON.parse(storage.data.get(KEY)!)).toEqual(["cdn"]);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("keeps the same set between reads until something changes, as useSyncExternalStore needs", () => {
    const v = createCompletedConcepts(() => fakeStorage());
    const first = v.get();
    expect(v.get()).toBe(first);
    v.add("cdn");
    expect(v.get()).not.toBe(first);
  });

  it("forgets everything on clear", () => {
    const storage = fakeStorage({ [KEY]: '["cdn"]' });
    const v = createCompletedConcepts(() => storage);
    v.clear();
    expect(v.get().size).toBe(0);
    expect(storage.data.has(KEY)).toBe(false);
  });

  it("re-reads storage after another tab changed it", () => {
    const storage = fakeStorage();
    const v = createCompletedConcepts(() => storage);
    expect(v.get().size).toBe(0);
    storage.data.set(KEY, '["cdn"]');
    v.reload();
    expect(v.has("cdn")).toBe(true);
  });

  it("still works for the session when storage is blocked or missing", () => {
    for (const getStorage of [() => throwing, () => undefined]) {
      const v = createCompletedConcepts(getStorage);
      expect(v.get().size).toBe(0);
      v.add("cdn");
      expect(v.has("cdn")).toBe(true);
      v.clear();
      expect(v.get().size).toBe(0);
    }
  });

  it("has an empty server snapshot", () => {
    expect(NONE_COMPLETED.size).toBe(0);
  });
});

describe("countCompleted", () => {
  it("counts only the given slugs that were completed", () => {
    expect(countCompleted(["cdn", "saga-pattern", "rate-limiters"], new Set(["cdn", "rate-limiters", "java-gc"]))).toBe(2);
    expect(countCompleted([], new Set(["cdn"]))).toBe(0);
  });
});

it("persists bookmarks independently of progress and reloads changes from another tab", () => {
  const storage = fakeStorage();
  const progress = createCompletedConcepts(() => storage);
  const saved = createConceptSet(() => storage, BOOKMARK_KEY);
  progress.add("cdn");
  saved.add("cdn");
  saved.add("dns");
  progress.clear();
  const other = createConceptSet(() => storage, BOOKMARK_KEY);
  expect([...other.get()]).toEqual(["cdn", "dns"]);
  other.remove("cdn");
  saved.reload();
  expect([...saved.get()]).toEqual(["dns"]);
  expect(progress.get().size).toBe(0);
});

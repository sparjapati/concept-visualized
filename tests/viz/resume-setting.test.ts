import { describe, expect, it, vi } from "vitest";
import { createResumeSetting } from "@/lib/resume-setting";

function fakeStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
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
};

describe("createResumeSetting", () => {
  it("is off by default", () => {
    expect(createResumeSetting(() => fakeStorage()).get()).toBe(false);
  });

  it("reads a saved value", () => {
    const s = createResumeSetting(() => fakeStorage({ [createResumeSetting.KEY]: "on" }));
    expect(s.get()).toBe(true);
  });

  it("treats anything unexpected in storage as off", () => {
    const s = createResumeSetting(() => fakeStorage({ [createResumeSetting.KEY]: "yes please" }));
    expect(s.get()).toBe(false);
  });

  it("saves a change and tells subscribers", () => {
    const storage = fakeStorage();
    const s = createResumeSetting(() => storage);
    const listener = vi.fn();
    const unsubscribe = s.subscribe(listener);
    s.set(true);
    expect(s.get()).toBe(true);
    expect(storage.data.get(createResumeSetting.KEY)).toBe("on");
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
    s.set(false);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("defaults to off and still works for the session when storage throws", () => {
    const s = createResumeSetting(() => throwing);
    expect(s.get()).toBe(false);
    s.set(true);
    expect(s.get()).toBe(true);
  });

  it("defaults to off when there is no storage at all (server rendering)", () => {
    expect(createResumeSetting(() => undefined).get()).toBe(false);
  });

  it("re-reads storage after another tab changes it", () => {
    const storage = fakeStorage();
    const s = createResumeSetting(() => storage);
    expect(s.get()).toBe(false);
    storage.data.set(createResumeSetting.KEY, "on");
    s.reload();
    expect(s.get()).toBe(true);
  });
});

import { describe, expect, it } from "vitest";
import {
  BUFFER_KB,
  DEFAULT_TL_CONFIG,
  REPORT_KB,
  TL_PRESETS,
  configKey,
  retainedKb,
  threadLocalFrames,
  type TlConfig,
  type TlFrame,
} from "@/lib/sim/java-threadlocal";

const cfg = (patch: Partial<TlConfig>): TlConfig => ({ ...DEFAULT_TL_CONFIG, ...patch });
const last = (frames: TlFrame[]) => frames[frames.length - 1];
const readOf = (frames: TlFrame[], id: number) => last(frames).outcomes.find((o) => o.id === id);

describe("ThreadLocal on a pool, no remove()", () => {
  const frames = threadLocalFrames(cfg({ mode: "threadlocal", remove: false }));

  it("leaks the previous user into anonymous requests on the same worker", () => {
    expect(readOf(frames, 3)).toMatchObject({ expected: null, read: "alice", ok: false });
    expect(readOf(frames, 5)).toMatchObject({ expected: null, read: "carol", ok: false });
    expect(last(frames).outcomes.filter((o) => !o.ok)).toHaveLength(2);
  });

  it("reads the right user when the request sets it", () => {
    for (const id of [1, 2, 4, 6]) expect(readOf(frames, id)?.ok).toBe(true);
  });

  it("flags the frame where the leaked value is read", () => {
    expect(frames.some((f) => f.leak)).toBe(true);
  });

  it("leaves the last user on each worker after the run", () => {
    const workers = last(frames).threads;
    expect(workers.map((t) => t.entries.map((e) => e.value))).toEqual([["dave"], ["carol"]]);
  });
});

describe("ThreadLocal on a pool, remove() in finally", () => {
  const frames = threadLocalFrames(cfg({ mode: "threadlocal", remove: true }));

  it("reads every request correctly", () => {
    expect(last(frames).outcomes.every((o) => o.ok)).toBe(true);
    expect(last(frames).outcomes).toHaveLength(6);
    expect(frames.some((f) => f.leak)).toBe(false);
  });

  it("leaves the maps empty between requests", () => {
    expect(last(frames).threads.every((t) => t.entries.length === 0)).toBe(true);
    expect(last(frames).retainedKb).toBe(0);
  });
});

describe("a per-thread buffer cache", () => {
  it("allocates once per pooled thread", () => {
    const frames = threadLocalFrames(cfg({ mode: "threadlocal", remove: true, buffer: true }));
    expect(last(frames).allocations).toBe(2);
    expect(last(frames).retainedKb).toBe(2 * BUFFER_KB);
  });

  it("allocates once per request on a virtual thread per task, and nothing stays behind", () => {
    const frames = threadLocalFrames(cfg({ mode: "threadlocal", threads: "virtual", remove: false, buffer: true }));
    expect(last(frames).allocations).toBe(6);
    expect(last(frames).threads).toHaveLength(0);
    expect(last(frames).endedThreads).toBe(6);
    expect(last(frames).retainedKb).toBe(0);
  });
});

describe("ThreadLocal on a virtual thread per task", () => {
  it("doesn't leak even without remove(): each request gets a fresh thread", () => {
    const frames = threadLocalFrames(cfg({ mode: "threadlocal", threads: "virtual", remove: false }));
    expect(last(frames).outcomes.every((o) => o.ok)).toBe(true);
  });
});

describe("InheritableThreadLocal", () => {
  it("reaches a new child thread created per task", () => {
    const frames = threadLocalFrames(cfg({ mode: "inheritable", handoff: "child" }));
    const out = last(frames).outcomes;
    expect(out.map((o) => o.read)).toEqual(["alice", "bob", "carol", "dave"]);
    expect(out.every((o) => o.ok)).toBe(true);
  });

  it("doesn't follow tasks into a pool: the worker keeps the value it inherited when it was created", () => {
    const frames = threadLocalFrames(cfg({ mode: "inheritable", handoff: "pool" }));
    const out = last(frames).outcomes;
    expect(out.map((o) => o.read)).toEqual(["alice", "alice", "alice", "alice"]);
    expect(out.filter((o) => !o.ok)).toHaveLength(3);
    const mail = last(frames).threads.find((t) => t.kind === "mail");
    expect(mail?.entries.map((e) => e.value)).toEqual(["alice"]);
  });

  it("remove() on the request thread doesn't reach the pool worker's copy", () => {
    const frames = threadLocalFrames(cfg({ mode: "inheritable", handoff: "pool", remove: true }));
    expect(last(frames).outcomes.filter((o) => !o.ok)).toHaveLength(3);
  });

  it("stores inherited values in inheritableThreadLocals", () => {
    const frames = threadLocalFrames(cfg({ mode: "inheritable", handoff: "child" }));
    const entries = frames.flatMap((f) => f.threads.flatMap((t) => t.entries));
    expect(entries.length).toBeGreaterThan(0);
    expect(entries.every((e) => e.map === "inheritableThreadLocals")).toBe(true);
  });
});

describe("ScopedValue", () => {
  const frames = threadLocalFrames(cfg({ mode: "scoped" }));

  it("reads every request correctly, anonymous ones as unbound", () => {
    const out = last(frames).outcomes;
    expect(out.every((o) => o.ok)).toBe(true);
    expect(out.find((o) => o.id === 3)?.read).toBeNull();
  });

  it("never puts anything in a ThreadLocalMap, and the binding ends with the scope", () => {
    expect(frames.every((f) => f.threads.every((t) => t.entries.length === 0))).toBe(true);
    expect(frames.some((f) => f.threads.some((t) => t.binding !== null))).toBe(true);
    expect(last(frames).threads.every((t) => t.binding === null)).toBe(true);
    expect(last(frames).retainedKb).toBe(0);
  });
});

describe("a dropped ThreadLocal on a live thread", () => {
  const frames = threadLocalFrames(cfg({ mode: "dropped" }));
  const gc = frames.findIndex((f) => f.phase === "gc");

  it("keeps the key until a GC, then leaves a stale entry whose value is still held", () => {
    expect(gc).toBeGreaterThan(0);
    expect(frames[gc - 1].threads.flatMap((t) => t.entries).every((e) => e.keyAlive)).toBe(true);
    const after = frames[gc].threads.flatMap((t) => t.entries);
    expect(after).toHaveLength(2);
    expect(after.every((e) => !e.keyAlive)).toBe(true);
    expect(frames[gc].retainedKb).toBe(2 * REPORT_KB);
  });

  it("cleans the stale entry on worker-1's next set(), while worker-2's stays", () => {
    const end = last(frames);
    const [w1, w2] = end.threads;
    expect(w1.entries.every((e) => e.keyAlive)).toBe(true);
    expect(w2.entries).toHaveLength(1);
    expect(w2.entries[0].keyAlive).toBe(false);
    expect(end.retainedKb).toBe(2 * REPORT_KB);
  });
});

describe("frames", () => {
  it("are deterministic", () => {
    for (const preset of Object.values(TL_PRESETS)) expect(threadLocalFrames(preset)).toEqual(threadLocalFrames(preset));
  });

  it("report retained memory as the sum of every live thread's entries", () => {
    for (const preset of Object.values(TL_PRESETS)) {
      for (const f of threadLocalFrames(preset)) expect(f.retainedKb).toBe(retainedKb(f.threads));
    }
  });

  it("start with empty maps and have a caption on every frame", () => {
    for (const preset of Object.values(TL_PRESETS)) {
      const frames = threadLocalFrames(preset);
      expect(frames[0].threads.every((t) => t.entries.length === 0)).toBe(true);
      expect(frames.every((f) => f.caption.length > 0)).toBe(true);
    }
  });

  it("give each config a distinct key", () => {
    const keys = new Set(Object.values(TL_PRESETS).map(configKey));
    expect(keys.size).toBe(Object.keys(TL_PRESETS).length);
  });
});

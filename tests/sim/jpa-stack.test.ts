import { describe, expect, it } from "vitest";
import { BATCH_SIZE, DEFAULT_CONFIG, LANES, MAX_AUTHORS, PRESETS, normalise, poolPressure, trace, traceOf, type Config } from "@/lib/sim/jpa-stack";

const run = (over: Partial<Config>) => trace({ ...DEFAULT_CONFIG, ...over });
const selects = (sql: string[], table: string) => sql.filter((s) => s.startsWith("select") && s.includes(`from ${table} `));

describe("findById", () => {
  it("runs one select by primary key and holds one connection for the transaction", () => {
    const t = run({ op: "find" });
    expect(t.sql).toEqual(["select u1_0.id,u1_0.email from users u1_0 where u1_0.id=?"]);
    expect(t.metrics.connectionBorrows).toBe(1);
    expect(t.outcome.title).toBe("One SELECT");
  });

  it("is answered by the first-level cache when the entity is already managed: no SQL", () => {
    const t = run(PRESETS.cacheHit);
    expect(t.sql).toEqual([]);
    expect(t.frames.some((f) => f.title === "First-level cache hit")).toBe(true);
    expect(t.frames.every((f) => f.lane !== "db")).toBe(true);
  });

  it("still borrows a connection inside @Transactional even on a cache hit", () => {
    expect(run(PRESETS.cacheHit).metrics.connectionBorrows).toBe(1);
  });

  it("gives its own short transaction to a repository call made outside @Transactional", () => {
    const t = run({ op: "find", transactional: false });
    expect(t.frames[1].title).toBe("Starts its own transaction");
    expect(t.metrics.connectionBorrows).toBe(1);
    const last = t.frames[t.frames.length - 1];
    expect(last.ctx[0].state).toBe("detached");
    expect(last.connHeld).toBe(false);
  });

  it("holds the connection for more frames when the transaction is wider", () => {
    expect(run({ op: "find" }).metrics.connectionHeldFrames).toBeGreaterThan(run({ op: "find", transactional: false }).metrics.connectionHeldFrames);
  });

  it("returns every connection by the end", () => {
    for (const p of Object.values(PRESETS)) expect(trace(p).frames.at(-1)?.connHeld, JSON.stringify(p)).toBe(false);
  });
});

describe("save", () => {
  it("IDENTITY runs the insert immediately, before commit", () => {
    const t = run(PRESETS.identity);
    expect(t.sql).toEqual(["insert into users (email) values (?)"]);
    const insertAt = t.frames.findIndex((f) => f.sql?.startsWith("insert"));
    const commitAt = t.frames.findIndex((f) => f.title === "Commits, returns the connection");
    expect(insertAt).toBeLessThan(commitAt);
    expect(t.frames[insertAt].connHeld).toBe(true);
  });

  it("SEQUENCE fetches the id first and defers the insert to the flush", () => {
    const t = run(PRESETS.sequence);
    expect(t.sql).toHaveLength(2);
    expect(t.sql[0]).toContain("users_seq");
    expect(t.sql[1]).toContain("insert into users");
    const flushAt = t.frames.findIndex((f) => f.title.startsWith("Flush"));
    expect(t.frames.findIndex((f) => f.sql?.startsWith("insert"))).toBeGreaterThan(flushAt);
  });

  it("drops the id strategy and cache settings that do not apply", () => {
    expect(normalise({ ...DEFAULT_CONFIG, op: "find", idStrategy: "sequence" }).config.idStrategy).toBe("identity");
    expect(normalise({ ...DEFAULT_CONFIG, op: "save", cached: true }).config.cached).toBe(false);
  });
});

describe("save of an object that already has an id (merge)", () => {
  it("selects first, then updates at the flush", () => {
    const t = run(PRESETS.merge);
    expect(t.sql).toEqual(["select u1_0.id,u1_0.email from users u1_0 where u1_0.id=?", "update users set email=? where id=?"]);
    expect(t.frames.at(-1)?.ctx[0]).toEqual({ label: "User#1", state: "detached" });
  });

  it("skips the select when the managed copy is already in the context", () => {
    expect(run({ ...PRESETS.merge, cached: true }).sql).toEqual(["update users set email=? where id=?"]);
  });
});

describe("dirty checking", () => {
  it("writes an UPDATE at commit with no save() call", () => {
    const t = run(PRESETS.dirtyTx);
    expect(t.sql).toHaveLength(2);
    expect(t.sql[1]).toBe("update users set email=? where id=?");
    expect(t.outcome.kind).toBe("ok");
  });

  it("silently loses the change outside a transaction", () => {
    const t = run(PRESETS.dirtyLost);
    expect(t.sql).toHaveLength(1);
    expect(t.outcome.kind).toBe("lost");
  });

  it("still loses it with open-in-view: an open session without a transaction never flushes", () => {
    const t = run({ ...PRESETS.dirtyLost, osiv: true });
    expect(t.sql).toHaveLength(1);
    expect(t.outcome.kind).toBe("lost");
  });

  it("writes nothing extra when the entity was already cached and only read", () => {
    expect(run({ op: "find", transactional: true, cached: true }).sql).toHaveLength(0);
  });
});

describe("lazy loading", () => {
  it("throws LazyInitializationException when the session closed with the repository call", () => {
    const t = run(PRESETS.lazyBoom);
    expect(t.outcome.kind).toBe("exception");
    expect(t.outcome.title).toBe("LazyInitializationException");
    expect(t.sql).toHaveLength(1);
    expect(t.frames.at(-1)?.tone).toBe("failure");
  });

  it("is N+1: one query for the authors plus one per author", () => {
    for (const n of [1, 3, 8]) {
      const t = run({ ...PRESETS.nPlusOne, authors: n });
      expect(t.sql).toHaveLength(n + 1);
      expect(selects(t.sql, "books")).toHaveLength(n);
    }
  });

  it("works outside a transaction when open-in-view keeps the session, but borrows a connection per statement", () => {
    const t = run({ ...PRESETS.lazyBoom, osiv: true, authors: 4 });
    expect(t.outcome.kind).toBe("ok");
    expect(t.sql).toHaveLength(5);
    expect(t.metrics.connectionBorrows).toBe(5);
  });

  it("borrows once for a whole @Transactional N+1", () => {
    expect(run({ ...PRESETS.nPlusOne, authors: 6 }).metrics.connectionBorrows).toBe(1);
  });

  it("join fetch is a single statement, and survives a closed session", () => {
    expect(run(PRESETS.joinFetch).sql).toHaveLength(1);
    const t = run({ ...PRESETS.joinFetch, transactional: false });
    expect(t.sql).toHaveLength(1);
    expect(t.outcome.kind).toBe("ok");
  });

  it("batch fetching issues ceil(n / batch size) extra queries", () => {
    for (const n of [1, 3, 4, 7, 8]) {
      const t = run({ ...PRESETS.nPlusOne, authors: n, fix: "batch" });
      expect(t.sql).toHaveLength(1 + Math.ceil(n / BATCH_SIZE));
    }
  });

  it("batch fetching still needs an open session", () => {
    expect(run({ ...PRESETS.lazyBoom, fix: "batch" }).outcome.title).toBe("LazyInitializationException");
  });

  it("findAll runs its SQL even when the entities are cached, but their collections load no more", () => {
    const t = run({ ...PRESETS.nPlusOne, cached: true });
    expect(t.sql).toHaveLength(1);
  });

  it("clamps the author count", () => {
    expect(normalise({ ...DEFAULT_CONFIG, op: "lazy", authors: 99 }).config.authors).toBe(MAX_AUTHORS);
    expect(normalise({ ...DEFAULT_CONFIG, op: "lazy", authors: 0 }).config.authors).toBe(1);
  });
});

describe("normalise", () => {
  it("ignores 'already in the context' when nothing keeps a context alive, and says so", () => {
    const r = normalise({ ...DEFAULT_CONFIG, transactional: false, osiv: false, cached: true });
    expect(r.config.cached).toBe(false);
    expect(r.notes).toHaveLength(1);
  });

  it("keeps it with open-in-view", () => {
    expect(normalise({ ...DEFAULT_CONFIG, transactional: false, osiv: true, cached: true }).config.cached).toBe(true);
  });
});

describe("trace shape", () => {
  it("only uses known lanes, and ends with no connection held", () => {
    const lanes = new Set(LANES.map((l) => l.id));
    for (const p of Object.values(PRESETS)) for (const f of trace(p).frames) expect(lanes.has(f.lane)).toBe(true);
  });

  it("memoises per config", () => {
    expect(traceOf({ ...DEFAULT_CONFIG })).toBe(traceOf({ ...DEFAULT_CONFIG }));
  });

  it("counts every SQL frame once", () => {
    for (const p of Object.values(PRESETS)) {
      const t = trace(p);
      expect(t.frames.filter((f) => f.sql).length).toBe(t.metrics.sqlCount);
    }
  });
});

describe("poolPressure", () => {
  it("caps throughput at pool size ÷ hold time", () => {
    expect(poolPressure(10, 100, 50).capacityPerSec).toBe(100);
    expect(poolPressure(10, 1000, 5).capacityPerSec).toBe(10);
  });

  it("is saturated once arrivals reach capacity", () => {
    expect(poolPressure(10, 100, 100).state).toBe("saturated");
    expect(poolPressure(10, 100, 50).state).toBe("healthy");
    expect(poolPressure(10, 100, 80).state).toBe("busy");
  });

  it("applies Little's law for connections in use, capped at the pool size", () => {
    expect(poolPressure(10, 200, 20).inUse).toBe(4);
    expect(poolPressure(10, 1000, 50).inUse).toBe(10);
  });

  it("a slow call inside the transaction is what kills throughput", () => {
    expect(poolPressure(10, 20, 100).state).toBe("healthy");
    expect(poolPressure(10, 220, 100).state).toBe("saturated");
  });
});

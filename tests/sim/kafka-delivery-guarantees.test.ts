import { describe, expect, it } from "vitest";
import {
  BATCH_SIZE,
  KEYS,
  TOTAL_RECORDS,
  addConsumer,
  createWorld,
  crashBroker,
  crashConsumer,
  isDone,
  murmur2,
  outcome,
  partitionForKey,
  removeConsumer,
  runScenario,
  step,
  type KafkaConfig,
  type World,
} from "@/lib/sim/kafka-delivery-guarantees";

const base: KafkaConfig = { partitions: 3, consumers: 2, commit: "after", acks: "all", keys: "keyed", seed: 1 };
const cfg = (patch: Partial<KafkaConfig> = {}): KafkaConfig => ({ ...base, ...patch });
const enc = (s: string) => new TextEncoder().encode(s);

function stepUntil(w: World, pred: (w: World) => boolean, max = 200): World {
  let n = w;
  for (let i = 0; i < max && !pred(n); i++) n = step(n);
  return n;
}

describe("partitioner", () => {
  it("matches Kafka's murmur2 test vectors (UtilsTest.testMurmur2)", () => {
    expect(murmur2(enc("21"))).toBe(-973932308);
    expect(murmur2(enc("foobar"))).toBe(-790332482);
    expect(murmur2(enc("a-little-bit-long-string"))).toBe(-985981536);
    expect(murmur2(enc("a-little-bit-longer-string"))).toBe(-1486304829);
    expect(murmur2(enc("lkjh234lh9fiuh90y23oiuhsafujhadof229phr9h19h89h8"))).toBe(-58897971);
    expect(murmur2(enc("abc"))).toBe(479470107);
  });

  it("sends every record of a key to the same partition", () => {
    const w = runScenario(cfg({ partitions: 4 }));
    for (const p of w.partitions) for (const r of p.log) expect(partitionForKey(r.key, 4)).toBe(p.index);
  });

  it("spreads the sim's six keys evenly over 3 partitions", () => {
    const counts = [0, 0, 0];
    for (const k of KEYS) counts[partitionForKey(k, 3)] += 1;
    expect(counts).toEqual([2, 2, 2]);
  });

  it("a hot partition: keys A–F on 3 partitions put four keys on one partition (the page's example)", () => {
    expect(["A", "B", "C", "D", "E", "F"].map((k) => partitionForKey(k, 3))).toEqual([1, 1, 1, 0, 1, 2]);
  });
});

describe("happy path", () => {
  it.each(["before", "after", "transactional"] as const)("with no failures, %s processes every record exactly once", (commit) => {
    const o = outcome(runScenario(cfg({ commit })));
    expect(o).toMatchObject({ done: true, produced: TOTAL_RECORDS, processed: TOTAL_RECORDS, lost: 0, duplicates: 0, orderBreaks: 0, lag: 0 });
  });

  it("is deterministic for a seed", () => {
    expect(runScenario(cfg({ seed: 7 })).partitions.map((p) => p.log.length)).toEqual(runScenario(cfg({ seed: 7 })).partitions.map((p) => p.log.length));
  });
});

describe("consumer crash mid-batch", () => {
  const crashAt = [{ at: 8, action: "crashConsumer" as const }];

  it("commit before processing (at most once) loses the rest of the batch", () => {
    const o = outcome(runScenario(cfg({ commit: "before" }), crashAt));
    expect(o.done).toBe(true);
    expect(o.lost).toBeGreaterThan(0);
    expect(o.lost).toBeLessThan(BATCH_SIZE);
    expect(o.skipped).toBe(o.lost);
    expect(o.duplicates).toBe(0);
    expect(o.processed).toBe(TOTAL_RECORDS - o.lost);
  });

  it("commit after processing (at least once) redelivers what was already processed", () => {
    const o = outcome(runScenario(cfg({ commit: "after" }), crashAt));
    expect(o.done).toBe(true);
    expect(o.lost).toBe(0);
    expect(o.duplicates).toBeGreaterThan(0);
    expect(o.processed).toBe(TOTAL_RECORDS);
  });

  it("a transaction (exactly once inside Kafka) aborts the partial batch: neither lost nor duplicated", () => {
    const o = outcome(runScenario(cfg({ commit: "transactional" }), crashAt));
    expect(o.done).toBe(true);
    expect(o).toMatchObject({ lost: 0, duplicates: 0, processed: TOTAL_RECORDS });
    expect(o.aborted).toBeGreaterThan(0);
  });

  it("rebalances twice: once when the session times out, once when the consumer restarts", () => {
    const o = outcome(runScenario(cfg(), crashAt));
    expect(o.rebalances).toBe(2);
  });

  it("waits for a consumer to be mid-batch before crashing it", () => {
    let w = crashConsumer(createWorld(cfg()));
    expect(w.pendingCrash).toBe(true);
    w = stepUntil(w, (x) => !x.pendingCrash);
    expect(w.consumers.some((c) => c.status === "crashed")).toBe(true);
  });

  it("with one consumer, nobody reads until it restarts, and lag builds", () => {
    let w = crashConsumer(stepUntil(createWorld(cfg({ consumers: 1 })), (x) => x.tick >= 6));
    w = stepUntil(w, (x) => !x.pendingCrash);
    const lagAtCrash = outcome(w).lag;
    w = step(step(step(w)));
    expect(outcome(w).lag).toBeGreaterThan(lagAtCrash);
    expect(outcome(runScenario(cfg({ consumers: 1 }), [{ at: 6, action: "crashConsumer" }])).done).toBe(true);
  });
});

describe("broker crash and acks", () => {
  const crashAt = [{ at: 10, action: "crashBroker" as const }];

  it("acks=1 loses records the leader acknowledged but had not replicated", () => {
    const o = outcome(runScenario(cfg({ acks: "1" }), crashAt));
    expect(o.done).toBe(true);
    expect(o.lostOnWrite).toBeGreaterThan(0);
    expect(o.processed).toBe(TOTAL_RECORDS - o.lostOnWrite);
  });

  it("acks=0 loses at least as much, and also what it sends during the failover", () => {
    const one = outcome(runScenario(cfg({ acks: "1" }), crashAt));
    const zero = outcome(runScenario(cfg({ acks: "0" }), crashAt));
    expect(zero.lostOnWrite).toBeGreaterThanOrEqual(one.lostOnWrite);
  });

  it("acks=all loses nothing: unacknowledged records are retried, and the idempotent producer adds no duplicates", () => {
    const o = outcome(runScenario(cfg({ acks: "all" }), crashAt));
    expect(o).toMatchObject({ done: true, lost: 0, duplicates: 0, processed: TOTAL_RECORDS });
  });

  it("acks=all drops a retry of a record the followers already had", () => {
    const outcomes = [6, 8, 10, 12, 14].map((at) => outcome(runScenario(cfg({ acks: "all" }), [{ at, action: "crashBroker" }])));
    expect(outcomes.some((o) => o.dedupedRetries > 0)).toBe(true);
    for (const o of outcomes) expect(o).toMatchObject({ lost: 0, duplicates: 0 });
  });

  it("only one broker crash is allowed", () => {
    const w = crashBroker(stepUntil(createWorld(cfg()), (x) => x.tick >= 5));
    expect(crashBroker(w)).toBe(w);
  });

  it("consumers never read records above the high watermark", () => {
    let w = createWorld(cfg({ acks: "1" }));
    for (let i = 0; i < 40 && !isDone(w); i++) {
      w = step(w);
      for (const p of w.partitions) expect(p.position).toBeLessThanOrEqual(p.hw);
    }
  });
});

describe("consumer group", () => {
  it("max parallelism is the partition count: extra consumers sit idle", () => {
    const w = createWorld(cfg({ partitions: 2, consumers: 4 }));
    expect(outcome(w).idleConsumers).toBe(2);
  });

  it("range assignment gives each partition to one consumer", () => {
    const w = createWorld(cfg({ partitions: 5, consumers: 2 }));
    expect(w.consumers.map((c) => c.partitions)).toEqual([
      [0, 1, 2],
      [3, 4],
    ]);
  });

  it("adding and removing consumers rebalances without losing or duplicating (graceful)", () => {
    let w = stepUntil(createWorld(cfg({ partitions: 4, consumers: 2 })), (x) => x.tick >= 5);
    w = addConsumer(w);
    w = stepUntil(w, (x) => x.tick >= 15);
    w = removeConsumer(w);
    w = stepUntil(w, isDone);
    const o = outcome(w);
    expect(o).toMatchObject({ done: true, lost: 0, duplicates: 0, processed: TOTAL_RECORDS });
    expect(o.rebalances).toBe(2);
  });

  it("keeps at least one consumer", () => {
    const w = createWorld(cfg({ consumers: 1 }));
    expect(removeConsumer(w)).toBe(w);
  });
});

describe("ordering", () => {
  it("keyed records stay in order per key", () => {
    expect(outcome(runScenario(cfg({ partitions: 6, consumers: 3 }))).orderBreaks).toBe(0);
  });

  it("keyless records (sticky partitioner) spread a key over partitions and break its order", () => {
    const o = outcome(runScenario(cfg({ keys: "none", partitions: 3, consumers: 3 })));
    expect(o.done).toBe(true);
    expect(o.orderBreaks).toBeGreaterThan(0);
  });
});

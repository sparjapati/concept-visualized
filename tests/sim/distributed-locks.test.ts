import { describe, expect, it } from "vitest";
import {
  FAULTS,
  LOCK_STYLES,
  PAUSE,
  TTL,
  WORKERS,
  laneAt,
  runFor,
  simulate,
  snapshotAt,
  type Fault,
  type LockStyle,
} from "@/lib/sim/distributed-locks";

const A = 0;
const B = 1;
const C = 2;

const run = (style: LockStyle, fault: Fault) => simulate({ style, fault });

describe("distributed locks: no fault", () => {
  it.each(LOCK_STYLES)("%s: one holder at a time, every write accepted, A then B then C", (style) => {
    const r = run(style, "none");
    expect(r.outcome.staleAccepted).toBe(0);
    expect(r.outcome.staleRejected).toBe(0);
    expect(r.outcome.maxBelievers).toBe(1);
    expect(r.writes.map((w) => WORKERS[w.from])).toEqual(["A", "B", "C"]);
    expect(r.writes.every((w) => w.accepted && !w.stale)).toBe(true);
    expect(r.outcome.verdict).toBe("safe");
  });

  it("Redis waiters poll, so a hand-off takes longer than ZooKeeper's watch notification", () => {
    const polled = run("ttl", "none");
    const watched = run("session", "none");
    expect(watched.acquiredAt[B]).toBeLessThan(polled.acquiredAt[B]);
    expect(watched.end).toBeLessThan(polled.end);
  });

  it("fenced locks hand out increasing tokens", () => {
    const r = run("fenced", "none");
    expect(r.writes.map((w) => w.token)).toEqual([1, 2, 3]);
    const z = run("session", "none");
    expect(z.writes.map((w) => w.token)).toEqual([1, 2, 3]);
  });
});

describe("distributed locks: a GC pause longer than the TTL", () => {
  it("the pause outlasts the lease", () => {
    expect(PAUSE).toBeGreaterThan(TTL);
  });

  it("without fencing, two writers get through and the stale write is accepted", () => {
    const r = run("ttl", "gc-pause");
    expect(r.outcome.maxBelievers).toBe(2);
    expect(r.outcome.staleAccepted).toBe(1);
    expect(r.outcome.verdict).toBe("corrupted");
    const stale = r.writes.find((w) => w.stale)!;
    expect(stale.from).toBe(A);
    expect(stale.accepted).toBe(true);
    // A's stale write lands last, over a newer holder's data.
    expect(r.writes[r.writes.length - 1].from).toBe(A);
  });

  it("with fencing tokens, storage rejects the stale write", () => {
    const r = run("fenced", "gc-pause");
    expect(r.outcome.maxBelievers).toBe(2); // fencing doesn't stop A believing; it stops the damage
    expect(r.outcome.staleAccepted).toBe(0);
    expect(r.outcome.staleRejected).toBe(1);
    expect(r.outcome.verdict).toBe("fenced");
    const stale = r.writes.find((w) => w.from === A)!;
    expect(stale.accepted).toBe(false);
    expect(stale.token).toBe(1);
    expect(stale.maxSeen).toBeGreaterThan(1);
  });

  it("a ZooKeeper session expires during the pause too; the czxid/sequence token fences A", () => {
    const r = run("session", "gc-pause");
    expect(r.outcome.maxBelievers).toBe(2);
    expect(r.outcome.staleRejected).toBe(1);
    expect(r.outcome.verdict).toBe("fenced");
    expect(r.events.some((e) => /session expired/i.test(e.text))).toBe(true);
  });

  it("the lease expires at acquire + TTL and B takes over afterwards", () => {
    const r = run("ttl", "gc-pause");
    expect(r.acquiredAt[B]).toBeGreaterThanOrEqual(r.acquiredAt[A] + TTL);
    // While A is paused past its lease it 'thinks it holds' and is shown as stale.
    const mid = r.acquiredAt[B] + 5;
    expect(laneAt(r, A, mid)).toBe("stale");
    expect(laneAt(r, B, mid)).toBe("holding");
    expect(r.paused[A][mid]).toBe(true);
  });

  it("A's compare-and-delete release does not delete another holder's key", () => {
    const r = run("ttl", "gc-pause");
    expect(r.events.some((e) => e.worker === A && /nothing deleted/i.test(e.text))).toBe(true);
  });
});

describe("distributed locks: a delayed write", () => {
  it("without fencing, the late packet overwrites a newer holder's write", () => {
    const r = run("ttl", "slow-write");
    expect(r.outcome.staleAccepted).toBe(1);
    expect(r.outcome.maxBelievers).toBe(1); // A had already given up: nobody believed twice
    expect(r.outcome.verdict).toBe("corrupted");
    expect(r.writes[r.writes.length - 1].from).toBe(A);
  });

  it.each(["fenced", "session"] as const)("%s: the late packet is rejected", (style) => {
    const r = run(style, "slow-write");
    expect(r.outcome.staleAccepted).toBe(0);
    expect(r.outcome.staleRejected).toBe(1);
    expect(r.outcome.verdict).toBe("fenced");
  });
});

describe("distributed locks: lock-server failover", () => {
  it("Redis async replication loses A's key: two holders at once", () => {
    const r = run("ttl", "failover");
    expect(r.outcome.maxBelievers).toBe(2);
    expect(r.outcome.staleAccepted).toBeGreaterThan(0);
    expect(r.outcome.verdict).toBe("corrupted");
  });

  it("a token counter on the same Redis is lost too and the same token is issued twice", () => {
    const r = run("fenced", "failover");
    expect(r.outcome.duplicateToken).toBe(true);
    expect(r.outcome.staleAccepted).toBeGreaterThan(0);
    expect(r.outcome.verdict).toBe("corrupted");
  });

  it("ZooKeeper keeps the quorum-committed lock node: A keeps the lock, B and C wait", () => {
    const r = run("session", "failover");
    expect(r.outcome.maxBelievers).toBe(1);
    expect(r.outcome.verdict).toBe("safe");
    expect(r.acquiredAt[B]).toBeGreaterThan(r.acquiredAt[A]);
    expect(r.acquiredAt[C]).toBeGreaterThan(r.acquiredAt[B]);
  });
});

describe("distributed locks: snapshots", () => {
  it("snapshot at 0 has A holding and the lease full", () => {
    const r = run("ttl", "none");
    const s = snapshotAt(r, 0);
    expect(s.lanes[A]).toBe("holding");
    expect(s.leaseLeft).toBe(TTL);
    expect(s.holder).toBe(A);
  });

  it("snapshot past the end is clamped to the last tick", () => {
    const r = run("ttl", "none");
    expect(snapshotAt(r, 1e6).tick).toBe(r.end);
  });

  it("every combination finishes and is memoised", () => {
    for (const style of LOCK_STYLES) {
      for (const fault of FAULTS) {
        const r = runFor(style, fault);
        expect(r.end).toBeGreaterThan(0);
        expect(runFor(style, fault)).toBe(r);
        expect(r.workers.every((w) => w.phase === "done")).toBe(true);
      }
    }
  });
});

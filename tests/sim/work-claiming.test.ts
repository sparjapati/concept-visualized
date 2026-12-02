import { describe, expect, it } from "vitest";
import {
  BATCH_SIZE,
  CLAIM_MODES,
  createClaiming,
  describeClaimLine,
  duplicateSends,
  isFinished,
  pendingCounts,
  simulate,
  tick,
  waitTicks,
  type ClaimMode,
  type ClaimingState,
} from "@/lib/sim/work-claiming";

function last(frames: ClaimingState[]): ClaimingState {
  return frames[frames.length - 1];
}

describe("createClaiming", () => {
  it("starts with six PENDING, unlocked rows and two idle workers, A a slow publisher", () => {
    const s = createClaiming("for-update");
    expect(s.rows.map((r) => r.id)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(s.rows.every((r) => r.status === "PENDING" && r.lockedBy === null && r.sends === 0)).toBe(true);
    expect(s.workers.map((w) => w.name)).toEqual(["A", "B"]);
    expect(s.workers[0].publishTicks).toBeGreaterThan(s.workers[1].publishTicks);
    expect(BATCH_SIZE).toBe(2);
    expect(s.tick).toBe(0);
    expect(s.log).toEqual([]);
  });
});

describe("FOR UPDATE, holding the transaction across the publish", () => {
  it("B's identical query blocks on A's first row instead of taking other rows", () => {
    const s = tick(createClaiming("for-update"));
    expect(s.rows.filter((r) => r.lockedBy === "A").map((r) => r.id)).toEqual([1, 2]);
    const b = s.workers[1];
    expect(b.phase).toBe("waiting");
    expect(b.waitingOn).toBe(1);
    expect(s.rows.some((r) => r.lockedBy === "B")).toBe(false);
  });

  it("keeps A's locks and transaction open while it publishes to Kafka", () => {
    const s = tick(tick(createClaiming("for-update")));
    const a = s.workers[0];
    expect(a.phase).toBe("publishing");
    expect(a.txnOpen).toBe(true);
    expect(s.rows.filter((r) => r.lockedBy === "A").map((r) => r.id)).toEqual([1, 2]);
  });

  it("once A commits, B re-evaluates, finds rows 1 and 2 no longer PENDING, and moves on to 3 and 4", () => {
    const frames = simulate("for-update");
    const handOver = frames.find((f) => f.rows.some((r) => r.lockedBy === "B"));
    expect(handOver).toBeDefined();
    expect(handOver!.rows.filter((r) => r.lockedBy === "B").map((r) => r.id)).toEqual([3, 4]);
    expect(handOver!.rows.filter((r) => r.id <= 2).every((r) => r.status === "PUBLISHED")).toBe(true);
  });

  it("never sends a row twice, but the workers spend many ticks queued behind each other", () => {
    const end = last(simulate("for-update"));
    expect(isFinished(end)).toBe(true);
    expect(end.rows.every((r) => r.status === "PUBLISHED" && r.sends === 1)).toBe(true);
    expect(duplicateSends(end)).toEqual([]);
    expect(waitTicks(end)).toBeGreaterThanOrEqual(6);
  });
});

describe("SKIP LOCKED alone (select, commit, then publish)", () => {
  it("B skips A's locked rows and takes the next ones without waiting", () => {
    const s = tick(createClaiming("skip-locked"));
    expect(s.rows.filter((r) => r.lockedBy === "A").map((r) => r.id)).toEqual([1, 2]);
    expect(s.rows.filter((r) => r.lockedBy === "B").map((r) => r.id)).toEqual([3, 4]);
    expect(s.workers.every((w) => w.phase !== "waiting")).toBe(true);
  });

  it("COMMIT releases the locks while the rows are still PENDING", () => {
    const s = tick(tick(createClaiming("skip-locked")));
    expect(s.rows.every((r) => r.lockedBy === null)).toBe(true);
    expect(s.rows.slice(0, 4).every((r) => r.status === "PENDING")).toBe(true);
  });

  it("B's next poll takes rows A is still publishing, so they reach Kafka twice", () => {
    const end = last(simulate("skip-locked"));
    expect(isFinished(end)).toBe(true);
    expect(duplicateSends(end)).toContain(1);
    expect(duplicateSends(end)).toContain(2);
    expect(waitTicks(end)).toBe(0);
  });
});

describe("atomic claiming (UPDATE … SET status = 'PROCESSING' … RETURNING)", () => {
  it("claims in one short transaction: rows become PROCESSING with an owner, and no lock outlives the tick", () => {
    const s = tick(createClaiming("atomic"));
    expect(s.rows.filter((r) => r.claimedBy === "A").map((r) => r.id)).toEqual([1, 2]);
    expect(s.rows.filter((r) => r.claimedBy === "B").map((r) => r.id)).toEqual([3, 4]);
    expect(s.rows.slice(0, 4).every((r) => r.status === "PROCESSING")).toBe(true);
    expect(s.rows.every((r) => r.lockedBy === null)).toBe(true);
    expect(s.workers.every((w) => !w.txnOpen)).toBe(true);
  });

  it("publishes every row exactly once, with no waiting, in fewer ticks than FOR UPDATE", () => {
    const frames = simulate("atomic");
    const end = last(frames);
    expect(isFinished(end)).toBe(true);
    expect(end.rows.every((r) => r.status === "PUBLISHED" && r.sends === 1)).toBe(true);
    expect(duplicateSends(end)).toEqual([]);
    expect(waitTicks(end)).toBe(0);
    expect(frames.length).toBeLessThan(simulate("for-update").length);
  });
});

describe("tick and simulate", () => {
  it("returns the same object once every worker is done", () => {
    for (const mode of CLAIM_MODES) {
      const end = last(simulate(mode));
      expect(tick(end)).toBe(end);
    }
  });

  it("simulate starts with the initial state and advances one tick per frame", () => {
    const frames = simulate("atomic");
    expect(frames[0]).toEqual(createClaiming("atomic"));
    frames.forEach((f, i) => expect(f.tick).toBe(i));
  });

  it("never lets two workers lock the same row", () => {
    for (const mode of CLAIM_MODES) {
      for (const f of simulate(mode)) {
        const locked = f.rows.filter((r) => r.lockedBy !== null).map((r) => r.id);
        expect(new Set(locked).size).toBe(locked.length);
      }
    }
  });
});

describe("pendingCounts", () => {
  it("a SKIP LOCKED count silently omits rows that are locked right now", () => {
    const s = tick(createClaiming("for-update"));
    expect(pendingCounts(s)).toEqual({ all: 6, skipLocked: 4 });
    expect(pendingCounts(createClaiming("for-update"))).toEqual({ all: 6, skipLocked: 6 });
  });
});

describe("log lines", () => {
  it("every line fits one row of the sim's log (48 characters) in every mode", () => {
    for (const mode of CLAIM_MODES as ClaimMode[]) {
      for (const line of last(simulate(mode)).log) {
        const text = describeClaimLine(line);
        expect(text.length, `${mode}: ${text}`).toBeLessThanOrEqual(48);
        expect(text.startsWith(`${line.worker}: `)).toBe(true);
      }
    }
  });

  it("marks a duplicate send as a failure", () => {
    const dup = last(simulate("skip-locked")).log.filter((l) => l.tone === "failure");
    expect(dup.length).toBeGreaterThan(0);
    expect(dup.every((l) => /DUPLICATE/.test(l.text))).toBe(true);
  });
});

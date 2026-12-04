import { describe, expect, it } from "vitest";
import { CRASH_POINTS, RUNS, consumerCrash, dwFrames } from "@/lib/sim/dual-write";

const end = (run: (typeof RUNS)[number]) => dwFrames(run).at(-1)!;

describe("dwFrames", () => {
  it("ends publish-first with a phantom: stock reserved, order rolled back", () => {
    expect(end("publish-first")).toMatchObject({ order: "rolled-back", reserved: 1, outcome: { tone: "failure" } });
  });

  it("ends commit-first with a lost event: order committed, nothing published", () => {
    expect(end("commit-first")).toMatchObject({ order: "committed", topic: [], reserved: 0, outcome: { tone: "failure" } });
  });

  it("publishes the outbox row twice after the relay crash, and only the inbox keeps the effect at one", () => {
    expect(end("outbox")).toMatchObject({ topic: ["evt-1", "evt-1"], reserved: 2, outcome: { tone: "failure" } });
    expect(end("outbox-inbox")).toMatchObject({ topic: ["evt-1", "evt-1"], reserved: 1, inbox: ["evt-1"], outcome: { tone: "success" } });
  });

  it("commits the order and its outbox row in the same step", () => {
    for (const run of ["outbox", "outbox-inbox"] as const) {
      const f = dwFrames(run).find((x) => x.order === "committed")!;
      expect(f.outbox).toEqual([{ id: "evt-1", status: "pending" }]);
    }
  });

  it("gives only the last frame of each run an outcome", () => {
    for (const run of RUNS) {
      const frames = dwFrames(run);
      expect(frames.filter((f) => f.outcome)).toEqual([frames.at(-1)]);
    }
  });
});

describe("consumerCrash", () => {
  const at = (crashAfter: (typeof CRASH_POINTS)[number], offsetFirst = false, inbox = true) => consumerCrash({ crashAfter, offsetFirst, inbox });

  it("processes once wherever it crashes, with an inbox and the offset committed last", () => {
    for (const p of CRASH_POINTS) expect(at(p).verdict, p).toBe("once");
  });

  it("applies twice without an inbox when it crashes between the DB commit and the offset commit", () => {
    expect(at("commit", false, false)).toMatchObject({ dbCommitted: true, offsetCommitted: false, redelivered: true, verdict: "twice" });
  });

  it("loses the message when the offset is committed before a crash mid-transaction", () => {
    expect(at("work", true)).toMatchObject({ dbCommitted: false, offsetCommitted: true, redelivered: false, verdict: "lost" });
    expect(at("inbox", true, false).verdict).toBe("lost");
  });

  it("drops the inbox step from the sequence when there is no inbox", () => {
    expect(at("none", false, false).sequence.map((s) => s.step)).toEqual(["receive", "begin", "work", "commit", "offset"]);
  });
});

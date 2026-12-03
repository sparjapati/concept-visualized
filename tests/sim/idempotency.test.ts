import { describe, expect, it } from "vitest";
import {
  CLIENT_SCENARIOS,
  SERVER_MODES,
  dedupCharges,
  idempotencyFrames,
  replayCancel,
  type ClientScenario,
  type ServerMode,
} from "@/lib/sim/idempotency";

const last = (m: ServerMode, s: ClientScenario) => idempotencyFrames(m, s).at(-1)!;

describe("every server and scenario", () => {
  for (const m of SERVER_MODES) {
    for (const s of CLIENT_SCENARIOS) {
      it(`${m} / ${s}: setup first, outcome last, orders never disappear`, () => {
        const frames = idempotencyFrames(m, s);
        expect(frames.length).toBeGreaterThanOrEqual(3);
        expect(frames[0].orders).toEqual([]);
        expect(frames.at(-1)!.outcome).not.toBeNull();
        for (const f of frames.slice(0, -1)) expect(f.outcome).toBeNull();
        for (let i = 1; i < frames.length; i++) expect(frames[i].orders.length).toBeGreaterThanOrEqual(frames[i - 1].orders.length);
        expect(frames.at(-1)!.outcome!.tone).toBe(frames.at(-1)!.orders.length === 1 ? "success" : "failure");
      });
    }
  }
});

describe("the outcomes the page describes", () => {
  it("only three outcomes with a stored response survives a lost response and a double-click", () => {
    for (const s of ["lost-response", "double-click"] as const) {
      expect(last("three-outcomes", s).orders).toHaveLength(1);
      for (const m of ["no-key", "exists-process", "delete-after-use"] as const) expect(last(m, s).orders, `${m} ${s}`).toHaveLength(2);
    }
  });

  it("three outcomes replays the original order to the retry", () => {
    const f = last("three-outcomes", "lost-response");
    expect(f.client).toBe("got order #1");
    expect(f.keys).toEqual([{ key: "k-1", status: "CONSUMED", response: "#1" }]);
  });

  it("deleting the key makes the retry look like a failure, and the user places a second order", () => {
    const frames = idempotencyFrames("delete-after-use", "lost-response");
    expect(frames.some((f) => f.client === "thinks the order failed")).toBe(true);
    expect(frames.at(-1)!.keys).toEqual([]); // both keys deleted after use
  });

  it("a retry under a fresh key is a new operation, whatever the server does", () => {
    for (const m of SERVER_MODES) expect(last(m, "new-key-retry").orders).toHaveLength(2);
  });
});

describe("set to X vs change by X", () => {
  it("an absolute write converges; a delta drifts with every delivery", () => {
    expect(replayCancel(1)).toEqual({ status: "CANCELLED", stock: 10, blindRefunds: 1, guardedRefunds: 1 });
    expect(replayCancel(4)).toEqual({ status: "CANCELLED", stock: 13, blindRefunds: 4, guardedRefunds: 1 });
  });
});

describe("message-level vs business-level dedup", () => {
  const charges = (m: Parameters<typeof dedupCharges>[0]) => dedupCharges(m).filter((r) => r.outcome === "charged").length;

  it("the event ID alone misses the re-emitted event and charges twice", () => {
    expect(charges("event-id")).toBe(2);
    expect(dedupCharges("event-id")[1].outcome).toBe("skipped by inbox");
  });

  it("the business key alone charges once; both together use the inbox as a cheap first filter", () => {
    expect(charges("business-key")).toBe(1);
    expect(charges("both")).toBe(1);
    expect(dedupCharges("both").map((r) => r.outcome)).toEqual(["charged", "skipped by inbox", "blocked by UNIQUE (order_id)"]);
  });
});

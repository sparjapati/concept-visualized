import { describe, expect, it } from "vitest";
import { BOOKING_STEPS, ORCHESTRATOR, createSaga, next, runToEnd, type SagaMode } from "@/lib/sim/saga";

const modes: SagaMode[] = ["orchestration", "choreography"];

describe("saga", () => {
  it("defines the booking steps", () => {
    expect(BOOKING_STEPS.map((s) => s.id)).toEqual(["flight", "hotel", "car", "payment"]);
    expect(BOOKING_STEPS[3]).toMatchObject({ service: "Payment Service", action: "Charge card", compensation: "Refund card" });
  });

  it("commits when nothing fails", () => {
    for (const mode of modes) {
      const s = runToEnd(createSaga(mode, BOOKING_STEPS, null));
      expect(s.phase).toBe("committed");
      expect(Object.values(s.status).every((v) => v === "done")).toBe(true);
    }
  });

  it("compensates completed steps in reverse when car fails", () => {
    for (const mode of modes) {
      const s = runToEnd(createSaga(mode, BOOKING_STEPS, "car"));
      expect(s.status).toEqual({ flight: "compensated", hotel: "compensated", car: "failed", payment: "pending" });
      expect(s.phase).toBe("aborted");
      const text = s.log.map((m) => `${m.label}`).join("|");
      expect(text.indexOf("Cancel room")).toBeGreaterThan(-1);
      expect(text.indexOf("Cancel room")).toBeLessThan(text.indexOf("Release seat"));
    }
  });

  it("aborts without compensation when the first step fails", () => {
    const s = runToEnd(createSaga("orchestration", BOOKING_STEPS, "flight"));
    expect(s.phase).toBe("aborted");
    expect(s.status.flight).toBe("failed");
    expect(Object.values(s.status)).not.toContain("compensated");
  });

  it("next is a no-op on finished sagas", () => {
    for (const failAt of [null, "car"]) {
      const s = runToEnd(createSaga("orchestration", BOOKING_STEPS, failAt));
      expect(next(s)).toEqual(s);
    }
  });

  it("orchestration routes every message through the orchestrator", () => {
    const s = runToEnd(createSaga("orchestration", BOOKING_STEPS, "car"));
    expect(s.log.length).toBeGreaterThan(0);
    expect(s.log.every((m) => m.from === ORCHESTRATOR || m.to === ORCHESTRATOR)).toBe(true);
  });

  it("choreography never mentions the orchestrator and uses events going forward", () => {
    const ok = runToEnd(createSaga("choreography", BOOKING_STEPS, null));
    expect(ok.log.every((m) => m.from !== ORCHESTRATOR && m.to !== ORCHESTRATOR)).toBe(true);
    expect(ok.log.every((m) => m.kind === "event")).toBe(true);
    const bad = runToEnd(createSaga("choreography", BOOKING_STEPS, "car"));
    expect(bad.log.every((m) => m.from !== ORCHESTRATOR && m.to !== ORCHESTRATOR)).toBe(true);
  });

  it("stepping reaches the same state as runToEnd and does not mutate", () => {
    for (const mode of modes) {
      for (const failAt of [null, "flight", "hotel", "car", "payment"]) {
        const start = createSaga(mode, BOOKING_STEPS, failAt);
        const snapshot = structuredClone(start);
        let s = start;
        for (let i = 0; i < 50 && s.phase !== "committed" && s.phase !== "aborted"; i++) s = next(s);
        expect(s).toEqual(runToEnd(start));
        expect(start).toEqual(snapshot);
      }
    }
  });
});

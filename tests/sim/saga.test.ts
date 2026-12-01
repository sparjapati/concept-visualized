import { describe, expect, it } from "vitest";
import {
  BOOKING_STEPS,
  CHECKOUT_STEPS,
  ESCALATE_AFTER,
  ORCHESTRATOR,
  RESERVE_UNITS,
  TIMEOUT_REALITIES,
  TRANSIENT_FAILURES,
  applyInventory,
  crash,
  createSaga,
  emptyInventory,
  next,
  recover,
  resolveTimeout,
  runToEnd,
  type SagaMode,
} from "@/lib/sim/saga";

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

describe("saga: step kinds, retries and validation", () => {
  it("defines the checkout steps with their kinds", () => {
    expect(CHECKOUT_STEPS.map((s) => [s.id, s.kind])).toEqual([
      ["order", "compensatable"],
      ["inventory", "compensatable"],
      ["payment", "pivot"],
      ["shipping", "retriable"],
    ]);
  });

  it("compensates car, hotel then flight in that order when payment fails", () => {
    for (const mode of modes) {
      const s = runToEnd(createSaga(mode, BOOKING_STEPS, "payment"));
      expect(s.status).toEqual({ flight: "compensated", hotel: "compensated", car: "compensated", payment: "failed" });
      const labels = s.log.map((m) => m.label);
      const car = labels.indexOf("Cancel car");
      const room = labels.indexOf("Cancel room");
      const seat = labels.indexOf("Release seat");
      expect(car).toBeGreaterThan(-1);
      expect(car).toBeLessThan(room);
      expect(room).toBeLessThan(seat);
    }
  });

  it("an empty saga has nothing to do and is already committed", () => {
    const s = createSaga("orchestration", [], null);
    expect(s.phase).toBe("committed");
    expect(next(s)).toEqual(s);
    expect(runToEnd(s)).toEqual(s);
  });

  it("rejects invalid sagas", () => {
    expect(() => createSaga("orchestration", BOOKING_STEPS, "boat")).toThrow(/unknown step/);
    const twoPivots = CHECKOUT_STEPS.map((s) => (s.id === "inventory" ? { ...s, kind: "pivot" as const } : s));
    expect(() => createSaga("orchestration", twoPivots, null)).toThrow(/one pivot/);
    const compensatableAfterPivot = CHECKOUT_STEPS.map((s) =>
      s.id === "shipping" ? { ...s, kind: "compensatable" as const, compensation: "Cancel shipment" } : s,
    );
    expect(() => createSaga("orchestration", compensatableAfterPivot, null)).toThrow(/retriable/);
    const noUndo = [{ id: "a", service: "A", action: "Do a" }];
    expect(() => createSaga("orchestration", noUndo, null)).toThrow(/compensation/);
  });

  it("a failing retriable step is retried until it succeeds, never compensated", () => {
    for (const mode of modes) {
      const s = runToEnd(createSaga(mode, CHECKOUT_STEPS, "shipping"));
      expect(s.phase).toBe("committed");
      expect(Object.values(s.status).every((v) => v === "done")).toBe(true);
      expect(s.attempts.shipping).toBe(TRANSIENT_FAILURES + 1);
      expect(s.log.filter((m) => m.label.includes("503")).length).toBe(TRANSIENT_FAILURES);
    }
  });

  it("a declined payment (the pivot) releases stock, then cancels the order; shipping never runs", () => {
    for (const mode of modes) {
      const s = runToEnd(createSaga(mode, CHECKOUT_STEPS, "payment"));
      expect(s.phase).toBe("aborted");
      expect(s.status).toEqual({ order: "compensated", inventory: "compensated", payment: "failed", shipping: "pending" });
      const labels = s.log.map((m) => m.label);
      expect(labels.some((l) => l.includes("CARD_DECLINED"))).toBe(true);
      expect(labels.indexOf("Release stock")).toBeLessThan(labels.indexOf("Cancel order"));
      expect(s.attempts.payment).toBe(1);
    }
  });

  it("orchestration sends the command and receives the reply as separate steps", () => {
    let s = createSaga("orchestration", CHECKOUT_STEPS, null);
    s = next(s);
    expect(s.log).toEqual([{ from: ORCHESTRATOR, to: "Order Service", kind: "command", label: "Create order" }]);
    expect(s.inFlight).toEqual({ stepId: "order", direction: "forward", resent: false });
    expect(s.status.order).toBe("running");
    s = next(s);
    expect(s.log).toHaveLength(2);
    expect(s.log[1]).toMatchObject({ from: "Order Service", to: ORCHESTRATOR, kind: "reply" });
    expect(s.inFlight).toBeNull();
    expect(s.status.order).toBe("done");
  });
});

describe("saga: when compensations fail", () => {
  it("retries a compensation that fails for a while, then finishes compensating", () => {
    for (const mode of modes) {
      const s = runToEnd(
        createSaga(mode, CHECKOUT_STEPS, "payment", { compensationFault: { stepId: "inventory", persistent: false } }),
      );
      expect(s.phase).toBe("aborted");
      expect(s.status.inventory).toBe("compensated");
      expect(s.status.order).toBe("compensated");
      expect(s.compensationAttempts.inventory).toBe(TRANSIENT_FAILURES + 1);
    }
  });

  it("escalates to compensation-failed when a compensation keeps failing", () => {
    for (const mode of modes) {
      const s = runToEnd(
        createSaga(mode, CHECKOUT_STEPS, "payment", { compensationFault: { stepId: "inventory", persistent: true } }),
      );
      expect(s.phase).toBe("compensation-failed");
      expect(s.status.inventory).toBe("stuck");
      expect(s.status.order).toBe("done");
      expect(s.compensationAttempts.inventory).toBe(ESCALATE_AFTER);
      expect(next(s)).toEqual(s);
    }
  });

  it("rejects a compensation fault on a step that has no compensation", () => {
    expect(() =>
      createSaga("orchestration", CHECKOUT_STEPS, "payment", { compensationFault: { stepId: "payment", persistent: true } }),
    ).toThrow(/compensation/);
  });
});

describe("saga: choreography failure is an event every participant reacts to", () => {
  it("publishes the failure to every completed participant at once, then each compensates locally", () => {
    let s = createSaga("choreography", CHECKOUT_STEPS, "payment");
    s = next(next(s)); // order placed, stock reserved
    const before = s.log.length;
    s = next(s); // payment fails
    const failure = s.log.slice(before);
    expect(failure.map((m) => m.to).sort()).toEqual(["Inventory Service", "Order Service"]);
    expect(failure.every((m) => m.from === "Payment Service" && m.kind === "event")).toBe(true);
    s = runToEnd(s);
    const reactions = s.log.slice(before + failure.length);
    expect(reactions.every((m) => m.kind === "local" && m.from === m.to)).toBe(true);
  });
});

describe("saga: orchestrator crash and recovery", () => {
  function untilInFlight(stepId: string) {
    let s = createSaga("orchestration", CHECKOUT_STEPS, null);
    while (s.inFlight?.stepId !== stepId) s = next(s);
    return s;
  }

  it("does nothing while crashed, then resumes from persisted state by re-sending the in-flight command", () => {
    const crashed = crash(untilInFlight("payment"));
    expect(crashed.crashed).toBe(true);
    expect(next(crashed)).toEqual(crashed);
    const restarted = recover(crashed);
    expect(restarted.crashed).toBe(false);
    expect(restarted.log.at(-1)).toMatchObject({ kind: "command", to: "Payment Service", label: "Charge card (re-sent)" });
    const done = runToEnd(restarted);
    expect(done.phase).toBe("committed");
    expect(done.deliveries.payment).toBe(2);
    expect(done.effects.payment).toBe(1);
    expect(done.log.some((m) => m.kind === "reply" && m.label.includes("original result"))).toBe(true);
  });

  it("reaches the same outcome as a saga that never crashed", () => {
    for (const failAt of [null, "inventory", "payment", "shipping"]) {
      let s = createSaga("orchestration", CHECKOUT_STEPS, failAt);
      for (let i = 0; i < 5; i++) s = next(s);
      const viaCrash = runToEnd(recover(crash(s)));
      const direct = runToEnd(s);
      expect(viaCrash.phase).toBe(direct.phase);
      expect(viaCrash.status).toEqual(direct.status);
      expect(Object.values(viaCrash.effects).every((n) => n <= 1)).toBe(true);
    }
  });

  it("crash is a no-op in choreography and on finished sagas", () => {
    const chor = next(createSaga("choreography", CHECKOUT_STEPS, null));
    expect(crash(chor)).toEqual(chor);
    const finished = runToEnd(createSaga("orchestration", CHECKOUT_STEPS, null));
    expect(crash(finished)).toEqual(finished);
  });
});

describe("timeout ambiguity", () => {
  it("treating a timeout as failure charges a customer with a cancelled order when the charge did happen", () => {
    expect(resolveTimeout("never-arrived", "treat-as-failed")).toMatchObject({ charges: 0, order: "CANCELLED", bad: false });
    expect(resolveTimeout("reply-lost", "treat-as-failed")).toMatchObject({ charges: 1, order: "CANCELLED", bad: true });
    expect(resolveTimeout("still-processing", "treat-as-failed")).toMatchObject({ charges: 1, order: "CANCELLED", bad: true });
  });

  it("an idempotent retry with the same paymentId charges exactly once in every reality", () => {
    for (const reality of TIMEOUT_REALITIES) {
      expect(resolveTimeout(reality, "retry-same-key")).toMatchObject({ charges: 1, bad: false });
    }
  });

  it("asking for the status resolves what it can and hands the rest to reconciliation", () => {
    expect(resolveTimeout("reply-lost", "query-status")).toMatchObject({ charges: 1, order: "CONFIRMED", bad: false });
    expect(resolveTimeout("still-processing", "query-status")).toMatchObject({ order: "PAYMENT_UNKNOWN", bad: false });
    expect(resolveTimeout("never-arrived", "query-status").bad).toBe(false);
  });
});

describe("idempotent inventory compensation", () => {
  it("a duplicate release is a successful no-op", () => {
    let l = applyInventory(emptyInventory(), { type: "reserve", orderId: "42" }).ledger;
    expect(l.held).toBe(RESERVE_UNITS);
    const first = applyInventory(l, { type: "release", orderId: "42" });
    const second = applyInventory(first.ledger, { type: "release", orderId: "42" });
    expect(first.ledger.held).toBe(0);
    expect(second.ok).toBe(true);
    expect(second.ledger.held).toBe(0);
    l = second.ledger;
    expect(l.reservations["42"]).toBe("RELEASED");
  });

  it("a duplicate reserve does not hold stock twice", () => {
    const once = applyInventory(emptyInventory(), { type: "reserve", orderId: "42" }).ledger;
    const twice = applyInventory(once, { type: "reserve", orderId: "42" });
    expect(twice.ok).toBe(true);
    expect(twice.ledger.held).toBe(RESERVE_UNITS);
  });

  it("a release with nothing to undo succeeds and leaves a tombstone that refuses the late reserve", () => {
    const release = applyInventory(emptyInventory(), { type: "release", orderId: "42" });
    expect(release.ok).toBe(true);
    expect(release.ledger.tombstones).toEqual(["42"]);
    const late = applyInventory(release.ledger, { type: "reserve", orderId: "42" });
    expect(late.ok).toBe(false);
    expect(late.ledger.held).toBe(0);
  });
});

import { describe, expect, it } from "vitest";
import {
  OUTBOX_SCENARIOS,
  apply,
  initialPipeline,
  outboxScenario,
  type PipelineState,
} from "@/lib/sim/outbox-inbox";

const end = (scenario: (typeof OUTBOX_SCENARIOS)[number]): PipelineState => {
  const frames = outboxScenario(scenario);
  return frames[frames.length - 1].state;
};

describe("events", () => {
  it("placing an order writes the order and its outbox row together", () => {
    const s = apply(initialPipeline(), { type: "placeOrder" });
    expect(s.order).toBe("PENDING");
    expect(s.outbox.status).toBe("PENDING");
    expect(s.kafka).toEqual([]);
  });

  it("claiming marks the outbox row PROCESSING with an owner", () => {
    const s = apply(apply(initialPipeline(), { type: "placeOrder" }), { type: "claim", by: "publisher-1" });
    expect(s.outbox).toMatchObject({ status: "PROCESSING", claimedBy: "publisher-1" });
  });

  it("only marks PUBLISHED for the publisher that holds the claim", () => {
    let s = apply(initialPipeline(), { type: "placeOrder" });
    s = apply(s, { type: "claim", by: "publisher-2" });
    s = apply(s, { type: "produce" });
    expect(apply(s, { type: "markPublished", by: "publisher-1" }).outbox.status).toBe("PROCESSING");
    expect(apply(s, { type: "markPublished", by: "publisher-2" }).outbox.status).toBe("PUBLISHED");
  });

  it("a consumer that crashes before COMMIT persists nothing and leaves the offset uncommitted", () => {
    let s = apply(initialPipeline(), { type: "placeOrder" });
    s = apply(s, { type: "claim", by: "publisher-1" });
    s = apply(s, { type: "produce" });
    s = apply(s, { type: "consume", outcome: "crash" });
    expect(s.inbox).toEqual([]);
    expect(s.reserved).toBe(0);
    expect(s.offsetCommitted).toBe(0);
  });

  it("a redelivered event conflicts in the inbox and skips the work", () => {
    let s = apply(initialPipeline(), { type: "placeOrder" });
    s = apply(s, { type: "claim", by: "publisher-1" });
    s = apply(s, { type: "produce" });
    s = apply(s, { type: "consume", outcome: "commit" });
    const before = s.reserved;
    s = apply(s, { type: "consume", outcome: "commit" });
    expect(s.reserved).toBe(before);
    expect(s.inbox).toEqual(["e-77"]);
    expect(s.lastInboxInsert).toBe(0);
  });
});

describe("scenarios", () => {
  it("every scenario ends with the order's stock reserved exactly once and the offset committed", () => {
    for (const scenario of OUTBOX_SCENARIOS) {
      const s = end(scenario);
      expect(s.reserved, scenario).toBe(2);
      expect(s.inbox, scenario).toEqual(["e-77"]);
      expect(s.outbox.status, scenario).toBe("PUBLISHED");
      expect(s.offsetCommitted, scenario).toBe(s.deliveries);
    }
  });

  it("the happy path publishes once and delivers once", () => {
    const s = end("happy");
    expect(s.kafka).toHaveLength(1);
    expect(s.deliveries).toBe(1);
  });

  it("a publisher crash after the Kafka ack publishes the event twice; the inbox absorbs it", () => {
    const frames = outboxScenario("relay-crash");
    expect(frames.some((f) => f.state.publisherDown)).toBe(true);
    const s = frames[frames.length - 1].state;
    expect(s.kafka).toHaveLength(2);
    expect(s.deliveries).toBe(2);
  });

  it("a failed offset commit makes Kafka redeliver; the second delivery is skipped", () => {
    const s = end("offset-fail");
    expect(s.kafka).toHaveLength(1);
    expect(s.deliveries).toBe(2);
  });

  it("a consumer crash before COMMIT leads to a redelivery that is processed for real", () => {
    const frames = outboxScenario("consumer-crash");
    const crashed = frames.find((f) => f.event?.type === "consume" && f.event.outcome === "crash");
    expect(crashed?.state.reserved).toBe(0);
    expect(end("consumer-crash").deliveries).toBe(2);
  });

  it("every frame after the first names the lane it happens in and has a caption", () => {
    for (const scenario of OUTBOX_SCENARIOS) {
      const frames = outboxScenario(scenario);
      expect(frames[0].lane).toBeNull();
      for (const f of frames) expect(f.caption.length).toBeGreaterThan(0);
      for (const f of frames.slice(1)) expect(f.lane).not.toBeNull();
    }
  });
});

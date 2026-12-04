import { describe, expect, it } from "vitest";
import { BURST_RATE, BURST_SECONDS, MESSAGES, MODES, WORKER_COUNTS, burst, mqFrames } from "@/lib/sim/message-queue-vs-pubsub";

const last = (mode: (typeof MODES)[number]) => mqFrames(mode).at(-1)!;
const all = Array.from({ length: MESSAGES }, (_, i) => i + 1);

describe("queue", () => {
  it("finishes every order exactly once across the workers, and empties the queue", () => {
    const f = last("queue");
    expect(f.consumers.flatMap((c) => c.done).sort((a, b) => a - b)).toEqual(all);
    expect(f.broker).toEqual([]);
  });

  it("redelivers the crashed worker’s order to another worker", () => {
    const frames = mqFrames("queue");
    const crash = frames.find((f) => f.consumers.some((c) => c.status === "crashed"))!;
    const lost = crash.consumers.find((c) => c.status === "crashed")!.holding!;
    const finisher = last("queue").consumers.find((c) => c.done.includes(lost))!;
    expect(finisher.id).not.toBe("W2");
    expect(frames.some((f) => f.caption.includes(`#${lost}’s timeout ran out`))).toBe(true);
  });

  it("keeps an order in flight, not deleted, until it’s acked", () => {
    const f = mqFrames("queue")[1];
    expect(f.broker).toEqual([{ id: 1, state: "in-flight", by: "W1" }]);
  });
});

describe("pub/sub", () => {
  it("copies every order to every online subscriber, and loses what Analytics missed", () => {
    const f = last("pubsub");
    const by = Object.fromEntries(f.consumers.map((c) => [c.id, c]));
    expect(by.email.done).toEqual(all);
    expect(by.cache.done).toEqual(all);
    expect(by.analytics.done).toEqual([1, 2, 5, 6]);
    expect(by.analytics.missed).toEqual([3, 4]);
  });

  it("stores nothing beyond the order passing through", () => {
    for (const f of mqFrames("pubsub")) expect(f.broker.length).toBeLessThanOrEqual(1);
  });
});

describe("log", () => {
  it("splits orders inside the workers group and gives Analytics all of them, in order, after catching up", () => {
    const f = last("log");
    const by = Object.fromEntries(f.consumers.map((c) => [c.id, c]));
    expect(by.A.done).toEqual([1, 3, 5]);
    expect(by.B.done).toEqual([2, 4, 6]);
    expect(by.analytics.done).toEqual(all);
    expect(f.broker).toHaveLength(MESSAGES);
    expect(f.offsets).toEqual([
      { group: "workers", read: MESSAGES },
      { group: "analytics", read: MESSAGES },
    ]);
  });

  it("holds Analytics’ offset while it’s offline", () => {
    const offline = mqFrames("log").filter((f) => f.consumers.find((c) => c.id === "analytics")!.status === "offline");
    expect(offline.map((f) => f.offsets![1].read)).toEqual([2, 2]);
  });
});

describe("burst", () => {
  it("peaks at 7,000 and drains by second 38 with three workers", () => {
    const r = burst(3);
    expect([r.capacity, r.peak, r.drainedAt]).toEqual([300, 7000, 38]);
    expect(r.worstWaitSeconds).toBeCloseTo(23.3, 1);
  });

  it("never backs up once capacity covers the burst, and doesn’t drain in time with one worker", () => {
    expect(burst(BURST_RATE / 100).peak).toBe(0);
    expect(burst(1).drainedAt).toBeNull();
  });

  it("only shrinks the peak as workers are added", () => {
    const peaks = WORKER_COUNTS.map((w) => burst(w).peak);
    for (let i = 1; i < peaks.length; i++) expect(peaks[i]).toBeLessThanOrEqual(peaks[i - 1]);
    expect(burst(1).depth[BURST_SECONDS - 1]).toBe(9000);
  });
});

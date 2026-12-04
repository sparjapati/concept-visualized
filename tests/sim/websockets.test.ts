import { describe, expect, it } from "vitest";
import {
  CLIENTS,
  HTTP_EXCHANGE_BYTES,
  INCOMING,
  OUTGOING,
  RTT,
  TRANSPORTS,
  reconnect,
  runTransport,
} from "@/lib/sim/websockets";

describe("runTransport", () => {
  it("delivers every message, both ways, with every transport", () => {
    for (const t of TRANSPORTS) {
      const r = runTransport(t);
      expect(r.deliveries.filter((d) => d.direction === "in").map((d) => d.arrivedAt).sort((a, b) => a - b), t).toEqual(INCOMING);
      expect(r.deliveries.filter((d) => d.direction === "out"), t).toHaveLength(OUTGOING.length);
      for (const d of r.deliveries) expect(d.deliveredAt, t).toBeGreaterThanOrEqual(d.arrivedAt);
    }
  });

  it("makes polling late by up to its interval, and polling faster costs requests", () => {
    const slow = runTransport("poll-10");
    const fast = runTransport("poll-2");
    expect(slow.maxDelay).toBeLessThanOrEqual(10 + RTT);
    expect(slow.maxDelay).toBeGreaterThan(fast.maxDelay);
    expect(fast.httpRequests).toBeGreaterThan(slow.httpRequests * 3);
    expect(fast.exchanges.filter((e) => !e.carried).length).toBe(26);
  });

  it("holds long-poll delay near one-way latency, except a message landing mid re-request", () => {
    const r = runTransport("long-poll");
    expect(r.avgDelay).toBeLessThan(0.1);
    expect(r.maxDelay).toBeGreaterThan(RTT / 2);
  });

  it("uses one HTTP request for a WebSocket and the fewest bytes of overhead", () => {
    const ws = runTransport("websocket");
    expect(ws.httpRequests).toBe(1);
    expect(ws.overheadBytes).toBe(HTTP_EXCHANGE_BYTES + INCOMING.length * 2 + OUTGOING.length * 6);
    for (const t of TRANSPORTS) if (t !== "websocket") expect(runTransport(t).overheadBytes, t).toBeGreaterThan(ws.overheadBytes);
  });

  it("sends the client’s messages as POSTs over SSE, since it’s one-way", () => {
    expect(runTransport("sse").httpRequests).toBe(1 + OUTGOING.length);
  });
});

describe("reconnect", () => {
  it("brings everyone back when retrying immediately, but hammers the servers", () => {
    const r = reconnect("immediate");
    expect(r.allBackAt).toBe(9.9);
    expect(r.peakAttemptsPerSec).toBe(CLIENTS * 10);
    expect(r.turnedAway).toBeGreaterThan(CLIENTS * 20);
  });

  it("leaves most clients out after 30 s with backoff but no jitter", () => {
    expect(reconnect("backoff").backByEnd).toBe(1_000);
  });

  it("gets everyone back with jitter, turning away a fraction of the attempts", () => {
    const r = reconnect("jitter");
    expect(r.backByEnd).toBe(CLIENTS);
    expect(r.turnedAway).toBeLessThan(reconnect("immediate").turnedAway / 10);
    expect(r.peakAttemptsPerSec).toBeLessThan(reconnect("immediate").peakAttemptsPerSec / 4);
  });

  it("is deterministic", () => {
    expect(reconnect("jitter")).toEqual(reconnect("jitter"));
  });
});

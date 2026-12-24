import { describe, expect, it } from "vitest";
import {
  BYTES,
  HTTP1_CONNECTIONS_PER_DOMAIN,
  LANE_COUNT,
  ONE_WAY_MS,
  PROXY_IDLE_TIMEOUT_MS,
  RUN_MS,
  SSE_HEARTBEAT_LINE,
  WS_PING_PONG_BYTES,
  buildTrace,
  countUpTo,
  eventTimes,
  sseFramingBytes,
  sseTabs,
  statsAt,
  wsFrameHeaderBytes,
  type RtConfig,
} from "@/lib/sim/real-time-updates";

const base: RtConfig = { technique: "short-poll", pattern: "steady", pollIntervalMs: 5000, longPollTimeoutMs: 30 * 1000, clients: 1 };
const run = (patch: Partial<RtConfig>, now = RUN_MS) => {
  const trace = buildTrace({ ...base, ...patch });
  return { trace, s: statsAt(trace, now) };
};

describe("event schedules", () => {
  it("steady publishes every 2 s, bursty in bursts of 6, rare three times with a gap over the proxy timeout", () => {
    expect(eventTimes("steady")).toHaveLength(60);
    expect(eventTimes("bursty")).toHaveLength(36);
    const rare = eventTimes("rare");
    expect(rare).toEqual([9000, 74000, 101000]);
    expect(rare[1] - rare[0]).toBeGreaterThan(PROXY_IDLE_TIMEOUT_MS);
  });

  it("are sorted", () => {
    for (const p of ["steady", "bursty", "rare"] as const) {
      const e = eventTimes(p);
      expect([...e].sort((a, b) => a - b)).toEqual(e);
    }
  });
});

describe("countUpTo", () => {
  it("counts entries <= t", () => {
    expect(countUpTo([1, 2, 2, 5], 2)).toBe(3);
    expect(countUpTo([1, 2, 2, 5], 0)).toBe(0);
    expect(countUpTo([1, 2, 2, 5], 9)).toBe(4);
  });
});

describe("framing sizes", () => {
  it("SSE counts the id line, the data prefix and the two newlines", () => {
    expect(sseFramingBytes(1)).toBe("id: 1\ndata: \n\n".length);
    expect(sseFramingBytes(42)).toBe(15);
  });

  it("WebSocket headers follow RFC 6455's length encoding and client masking", () => {
    expect(wsFrameHeaderBytes(100, false)).toBe(2);
    expect(wsFrameHeaderBytes(100, true)).toBe(6);
    expect(wsFrameHeaderBytes(126, false)).toBe(4);
    expect(wsFrameHeaderBytes(70000, false)).toBe(10);
    expect(WS_PING_PONG_BYTES).toBe(8);
  });
});

describe("short polling", () => {
  it("sends on a fixed interval whether or not anything happened", () => {
    const steady = run({ pattern: "steady" }).s;
    const rare = run({ pattern: "rare" }).s;
    expect(steady.requests).toBe(24);
    expect(rare.requests).toBe(24);
    expect(rare.empty).toBe(21);
    expect(steady.empty).toBe(1);
  });

  it("delivers each event at the next poll, so latency averages about half the interval", () => {
    const { s } = run({ pattern: "steady" });
    // The last poll goes out at 115 s, so the events at 117 s and 119 s wait for a poll after the run.
    expect(s.delivered).toBe(58);
    expect(s.avgLatencyMs!).toBeGreaterThan(1500);
    expect(s.avgLatencyMs!).toBeLessThan(3500);
    expect(s.maxLatencyMs!).toBeLessThanOrEqual(5000 + 2 * ONE_WAY_MS);
  });

  it("a faster poll cuts latency but multiplies requests and header bytes", () => {
    const fast = run({ pattern: "rare", pollIntervalMs: 1000 }).s;
    expect(fast.requests).toBe(120);
    expect(fast.empty).toBe(117);
    expect(fast.maxLatencyMs!).toBeLessThanOrEqual(1000 + 2 * ONE_WAY_MS);
    expect(fast.overheadBytes).toBe(120 * (BYTES.requestHeaders + BYTES.responseHeaders));
  });

  it("holds nothing open on the server", () => {
    expect(run({ clients: 10 }, 30 * 1000).s.heldOpen).toBe(0);
  });

  it("scales requests with the number of clients", () => {
    expect(run({ clients: 10 }).s.requests).toBe(240);
  });
});

describe("long polling", () => {
  it("answers when an event happens, so steady events arrive one transit after publishing", () => {
    const { s } = run({ technique: "long-poll", pattern: "steady" });
    expect(s.delivered).toBe(60);
    expect(s.avgLatencyMs).toBe(ONE_WAY_MS);
    expect(s.requests).toBe(61);
    expect(s.empty).toBe(0);
  });

  it("in a burst, events published while no request waits are batched and wait up to three transits", () => {
    const { s } = run({ technique: "long-poll", pattern: "bursty" });
    expect(s.delivered).toBe(36);
    expect(s.requests).toBeLessThan(36);
    expect(s.maxLatencyMs!).toBeGreaterThan(ONE_WAY_MS);
    expect(s.maxLatencyMs!).toBeLessThanOrEqual(3 * ONE_WAY_MS);
  });

  it("answers empty at the timeout when nothing happens", () => {
    const { s, trace } = run({ technique: "long-poll", pattern: "rare", longPollTimeoutMs: 30 * 1000 });
    expect(s.empty).toBe(2);
    expect(s.proxyTimeouts).toBe(0);
    expect(trace.lanes[0].requests.filter((r) => r.kind === "empty" && r.respondedAt <= RUN_MS).map((r) => r.respondedAt)).toEqual([39100, 69200]);
  });

  it("a timeout longer than the proxy's idle timeout gets cut by the proxy instead", () => {
    const { s, trace } = run({ technique: "long-poll", pattern: "rare", longPollTimeoutMs: 90 * 1000 });
    expect(s.proxyTimeouts).toBe(1);
    const cut = trace.lanes[0].requests.find((r) => r.kind === "proxy-timeout")!;
    expect(cut.respondedAt - (cut.sentAt + ONE_WAY_MS)).toBe(PROXY_IDLE_TIMEOUT_MS);
    expect(s.delivered).toBe(3);
  });

  it("holds one request per client open on the server", () => {
    expect(run({ technique: "long-poll", clients: 10 }, 30 * 1000 + 500).s.heldOpen).toBe(10);
  });
});

describe("server-sent events", () => {
  it("sends one request, then pushes every event one transit later", () => {
    const { s } = run({ technique: "sse", pattern: "steady" });
    expect(s.requests).toBe(1);
    expect(s.empty).toBe(0);
    expect(s.delivered).toBe(60);
    expect(s.avgLatencyMs).toBe(ONE_WAY_MS);
    expect(s.maxLatencyMs).toBe(ONE_WAY_MS);
  });

  it("counts headers once, then per-event framing and 15 s heartbeat comments", () => {
    const { s } = run({ technique: "sse", pattern: "steady" });
    const framing = Array.from({ length: 60 }, (_, i) => sseFramingBytes(i + 1)).reduce((a, b) => a + b, 0);
    expect(s.overheadBytes).toBe(BYTES.requestHeaders + BYTES.responseHeaders + framing + 7 * SSE_HEARTBEAT_LINE.length);
    expect(s.payloadBytes).toBe(60 * BYTES.payload);
  });

  it("holds every client's stream open", () => {
    expect(run({ technique: "sse", clients: 1000 }, 10 * 1000).s.heldOpen).toBe(1000);
  });
});

describe("WebSockets", () => {
  it("pushes like SSE with 2-byte frame headers and pings", () => {
    const { s } = run({ technique: "websocket", pattern: "steady" });
    expect(s.requests).toBe(1);
    expect(s.avgLatencyMs).toBe(ONE_WAY_MS);
    expect(s.overheadBytes).toBe(BYTES.wsUpgradeRequest + BYTES.wsUpgradeResponse + 60 * 2 + 3 * WS_PING_PONG_BYTES);
  });
});

describe("webhooks", () => {
  it("sends one POST per event per endpoint and holds nothing open", () => {
    const { s } = run({ technique: "webhook", pattern: "steady", clients: 10 });
    expect(s.requests).toBe(600);
    expect(s.delivered).toBe(600);
    expect(s.avgLatencyMs).toBe(ONE_WAY_MS);
    expect(s.heldOpen).toBe(0);
    expect(s.empty).toBe(0);
  });
});

describe("statsAt and lanes", () => {
  it("is zero at the start and only grows", () => {
    const { trace } = run({ technique: "long-poll", pattern: "bursty", clients: 10 });
    const a = statsAt(trace, 0);
    expect(a.delivered).toBe(0);
    expect(a.avgLatencyMs).toBeNull();
    const b = statsAt(trace, 60 * 1000);
    const c = statsAt(trace, RUN_MS);
    expect(c.requests).toBeGreaterThanOrEqual(b.requests);
    expect(c.overheadBytes).toBeGreaterThanOrEqual(b.overheadBytes);
  });

  it("keeps detail for at most LANE_COUNT clients", () => {
    expect(run({ clients: 1000 }).trace.lanes).toHaveLength(LANE_COUNT);
    expect(run({ clients: 1 }).trace.lanes).toHaveLength(1);
  });

  it("spreads clients' polls so they aren't in lock-step", () => {
    const { trace } = run({ clients: 10 });
    expect(trace.lanes[1].requests[0].sentAt).toBe(500);
  });
});

describe("SSE in several tabs", () => {
  it("over HTTP/1.1 the seventh tab stalls and other requests to the origin are blocked", () => {
    expect(sseTabs(7, "http1")).toEqual({ streaming: HTTP1_CONNECTIONS_PER_DOMAIN, stalled: 1, connections: 6, otherRequestsBlocked: true });
    expect(sseTabs(3, "http1")).toEqual({ streaming: 3, stalled: 0, connections: 3, otherRequestsBlocked: false });
  });

  it("over HTTP/2 every tab is a stream on one connection", () => {
    expect(sseTabs(10, "http2")).toEqual({ streaming: 10, stalled: 0, connections: 1, otherRequestsBlocked: false });
    expect(sseTabs(5, "http2", 4)).toMatchObject({ streaming: 4, stalled: 1 });
  });
});

describe("the sim's reducer", () => {
  it("advances at SIM_RATE, stops at the end of the run, and replays from zero", async () => {
    const { updatesReducer, initialUpdatesState, SIM_RATE } = await import("@/components/sims/real-time-updates/state");
    let s = updatesReducer(initialUpdatesState(), { type: "setRunning", on: true });
    s = updatesReducer(s, { type: "tick", dtMs: 50 });
    expect(s.now).toBe(50 * SIM_RATE);
    s = { ...s, now: RUN_MS - 10 };
    s = updatesReducer(s, { type: "tick", dtMs: 50 });
    expect(s.now).toBe(RUN_MS);
    expect(s.running).toBe(false);
    s = updatesReducer(s, { type: "setRunning", on: true });
    expect(s.now).toBe(0);
  });

  it("a changed setting rebuilds the run from zero", async () => {
    const { updatesReducer, initialUpdatesState } = await import("@/components/sims/real-time-updates/state");
    let s = { ...initialUpdatesState(), now: 5000 };
    s = updatesReducer(s, { type: "set", patch: { technique: "sse" } });
    expect(s.now).toBe(0);
    expect(s.trace.config.technique).toBe("sse");
  });
});

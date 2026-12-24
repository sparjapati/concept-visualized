import { describe, expect, it } from "vitest";
import {
  AXIS_MS,
  ITEM_COUNT,
  NET,
  PROBLEM_BYTES,
  USED_BYTES,
  allConfigs,
  callsFor,
  explain,
  overFetchShare,
  segmentProgress,
  simulate,
  type ApiConfig,
} from "@/lib/sim/api-gateway-and-api-styles";

const cfg = (patch: Partial<ApiConfig> = {}): ApiConfig => ({ path: "direct", style: "rest", request: "ok", ...patch });

describe("calls per style", () => {
  it("REST fetches one resource per URL: one call per product", () => {
    const calls = callsFor("rest");
    expect(calls).toHaveLength(3 + ITEM_COUNT);
    expect(calls.filter((c) => c.service === "catalog")).toHaveLength(ITEM_COUNT);
  });

  it("GraphQL and gRPC fetch the products in one call", () => {
    for (const style of ["graphql", "grpc"] as const) {
      const calls = callsFor(style);
      expect(calls).toHaveLength(4);
      expect(calls.filter((c) => c.service === "catalog")).toHaveLength(1);
    }
  });

  it("GraphQL returns close to the bytes used; REST returns whole resources; gRPC sits between", () => {
    const bytes = (s: "rest" | "graphql" | "grpc") => callsFor(s).reduce((n, c) => n + c.bytes, 0);
    expect(bytes("rest")).toBe(10500);
    expect(bytes("grpc")).toBe(5250);
    expect(bytes("graphql")).toBeLessThan(USED_BYTES + 200);
    expect(bytes("graphql")).toBeGreaterThanOrEqual(USED_BYTES);
  });
});

describe("direct calls from the phone", () => {
  const r = simulate(cfg());

  it("needs two waves: the items and shipment need the order id", () => {
    expect(r.clientWaves).toBe(2);
    expect(r.clientRequests).toBe(6);
    const orderEnd = r.rows.find((row) => row.service === "orders")!.end;
    for (const row of r.rows.filter((x) => x.wave === 2)) expect(row.start).toBe(orderEnd);
  });

  it("costs at least two mobile round trips", () => {
    expect(r.totalMs).toBeGreaterThan(2 * NET.mobileRttMs);
    expect(Math.round(r.totalMs)).toBe(290);
  });

  it("over-fetches: the screen uses under a tenth of the REST bytes", () => {
    expect(r.mobileBytes).toBe(10500);
    expect(r.usedBytes).toBe(USED_BYTES);
    expect(overFetchShare(r)).toBeGreaterThan(0.9);
  });

  it("every service checks the token itself", () => {
    expect(r.tokenCheckedBy).toBe("services");
    expect(r.tokenChecks).toBe(6);
  });

  it("a bad token is rejected by each service after it has been hit", () => {
    const bad = simulate(cfg({ request: "badToken" }));
    expect(bad.status).toBe(401);
    expect(bad.rejectedAt).toBe("service");
    expect(bad.backendCalls).toBe(2);
    expect(bad.rows.every((row) => row.wave === 1)).toBe(true);
  });

  it("an over-limit client gets through: nothing shared counts its calls", () => {
    const over = simulate(cfg({ request: "overLimit" }));
    expect(over.status).toBe(200);
    expect(over.limitEnforced).toBe(false);
    expect(over.backendCalls).toBe(6);
    expect(explain(over).tone).toBe("failure");
  });
});

describe("routing gateway", () => {
  it("keeps the round trips and adds a little latency per call", () => {
    const direct = simulate(cfg());
    const gw = simulate(cfg({ path: "gateway" }));
    expect(gw.clientRequests).toBe(direct.clientRequests);
    expect(gw.clientWaves).toBe(2);
    expect(gw.totalMs).toBeGreaterThan(direct.totalMs);
    expect(gw.tokenCheckedBy).toBe("gateway");
  });

  it.each(["badToken", "overLimit"] as const)("rejects %s at the edge before any service is hit", (request) => {
    const r = simulate(cfg({ path: "gateway", request }));
    expect(r.rejectedAt).toBe("edge");
    expect(r.backendCalls).toBe(0);
    expect(r.status).toBe(request === "badToken" ? 401 : 429);
    expect(r.mobileBytes).toBe(r.clientRequests * PROBLEM_BYTES);
  });
});

describe("BFF aggregation", () => {
  it.each(["rest", "graphql", "grpc"] as const)("with %s, the phone makes one round trip and gets only what it uses", (style) => {
    const r = simulate(cfg({ path: "bff", style }));
    expect(r.clientRequests).toBe(1);
    expect(r.clientWaves).toBe(1);
    expect(r.usedBytes).toBe(USED_BYTES);
    expect(overFetchShare(r)).toBeLessThan(0.05);
    expect(r.tokenChecks).toBe(1);
    expect(r.totalMs).toBeLessThan(simulate(cfg({ style })).totalMs);
  });

  it("fans out in two waves inside the data centre; REST still makes one call per product there", () => {
    const r = simulate(cfg({ path: "bff" }));
    const internal = r.rows.filter((row) => row.caller === "bff");
    expect(internal).toHaveLength(6);
    expect(r.internalBytes).toBe(10500);
    const orderEnd = internal.find((row) => row.service === "orders")!.end;
    for (const row of internal.filter((x) => x.wave === 2)) expect(row.start).toBe(orderEnd);
    expect(Math.round(r.totalMs)).toBe(184);
  });

  it("gRPC halves the internal bytes, GraphQL trims them", () => {
    expect(simulate(cfg({ path: "bff", style: "grpc" })).internalBytes).toBe(5250);
    expect(simulate(cfg({ path: "bff", style: "graphql" })).internalBytes).toBeLessThan(1200);
  });

  it("rejects a bad token at the edge in one short round trip", () => {
    const r = simulate(cfg({ path: "bff", request: "badToken" }));
    expect(r.rows).toHaveLength(1);
    expect(r.backendCalls).toBe(0);
    expect(r.totalMs).toBeLessThan(NET.mobileRttMs + 10);
    expect(explain(r).tone).toBe("success");
  });
});

describe("timeline", () => {
  it("segments are contiguous and in order for every configuration", () => {
    for (const c of allConfigs()) {
      for (const row of simulate(c).rows) {
        expect(row.segments[0].start).toBe(row.start);
        expect(row.segments.at(-1)!.end).toBeCloseTo(row.end, 5);
        for (let i = 1; i < row.segments.length; i++) expect(row.segments[i].start).toBeCloseTo(row.segments[i - 1].end, 5);
      }
    }
  });

  it("the axis fits the slowest configuration", () => {
    for (const c of allConfigs()) expect(simulate(c).totalMs).toBeLessThanOrEqual(AXIS_MS);
    expect(AXIS_MS).toBe(300);
  });

  it("segmentProgress clamps to 0..1", () => {
    const s = { kind: "net" as const, start: 10, end: 20 };
    expect(segmentProgress(s, 5)).toBe(0);
    expect(segmentProgress(s, 15)).toBe(0.5);
    expect(segmentProgress(s, 25)).toBe(1);
  });
});

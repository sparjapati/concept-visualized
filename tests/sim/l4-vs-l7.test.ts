import { describe, expect, it } from "vitest";
import {
  BROKEN_APP_REQUESTS,
  GRPC_CALLS,
  LAYERS,
  OFFICE_USERS,
  SCENARIOS,
  SCENARIO_SPECS,
  STICKY_USERS,
  brokenAppPlacement,
  grpcPlacement,
  hashPick,
  phoneAfterSwitch,
  scenarioFrames,
  stickyAssignment,
  stickyCounts,
  type Frame,
  type Layer,
  type Scenario,
} from "@/lib/sim/l4-vs-l7";

const last = (layer: Layer, scenario: Scenario): Frame => scenarioFrames(layer, scenario).at(-1)!;
const counts = (placement: string[]) =>
  Object.values(placement.reduce<Record<string, number>>((acc, b) => ({ ...acc, [b]: (acc[b] ?? 0) + 1 }), {}));

describe("every scenario", () => {
  for (const scenario of SCENARIOS) {
    for (const layer of LAYERS) {
      const all = scenarioFrames(layer, scenario);

      it(`${layer} ${scenario}: starts with nothing read and ends with an outcome`, () => {
        expect(all.length).toBeGreaterThanOrEqual(3);
        expect(all[0].visibility).toBe("nothing");
        expect(all[0].deliveries).toEqual([]);
        expect(all[0].outcome).toBeNull();
        expect(all.at(-1)!.outcome).not.toBeNull();
        for (const f of all.slice(0, -1)) expect(f.outcome).toBeNull();
      });

      it(`${layer} ${scenario}: only delivers to backends it shows`, () => {
        for (const f of all) {
          const shown = new Set(f.backends.map((b) => b.name));
          for (const d of f.deliveries) expect(shown.has(d.backend), d.backend).toBe(true);
        }
      });

      if (layer === "l4") {
        it(`l4 ${scenario}: never reads the request or terminates TLS`, () => {
          for (const f of all) {
            expect(f.visibility).not.toBe("request");
            expect(f.tlsEndsAt).not.toBe("balancer");
          }
        });
      }
    }
  }
});

describe("the outcomes the page describes", () => {
  it("only L7 can route by path", () => {
    expect(last("l4", "path-routing").outcome!.tone).toBe("failure");
    expect(last("l4", "path-routing").deliveries[0].backend).toMatch(/^api-/);
    expect(last("l7", "path-routing").outcome!.tone).toBe("success");
    expect(last("l7", "path-routing").deliveries[0].backend).toBe("static-1");
  });

  it("L4 pins every gRPC call to one backend; L7 spreads them evenly", () => {
    expect(new Set(grpcPlacement("l4")).size).toBe(1);
    expect(grpcPlacement("l4")).toHaveLength(GRPC_CALLS);
    expect(counts(grpcPlacement("l7"))).toEqual([2, 2, 2, 2]);
  });

  it("only L7 replays the request when a backend dies", () => {
    const l4 = last("l4", "backend-dies");
    expect(l4.outcome!.tone).toBe("failure");
    expect(l4.deliveries.every((d) => d.result === "error")).toBe(true);
    const l7 = last("l7", "backend-dies");
    expect(l7.outcome!.tone).toBe("success");
    expect(l7.deliveries.map((d) => d.result)).toEqual(["replayed", "ok"]);
    expect(l7.deliveries[0].backend).not.toBe(l7.deliveries[1].backend);
  });

  it("an L4 health check passes the broken app; an L7 one takes it out", () => {
    const l4 = last("l4", "broken-app");
    expect(l4.backends.find((b) => b.name === "api-2")!.check!.passed).toBe(true);
    expect(brokenAppPlacement("l4").filter((b) => b === "api-2")).toHaveLength(BROKEN_APP_REQUESTS / 3);
    expect(l4.deliveries.filter((d) => d.result === "error")).toHaveLength(BROKEN_APP_REQUESTS / 3);
    const l7 = last("l7", "broken-app");
    expect(l7.backends.find((b) => b.name === "api-2")!.check!.passed).toBe(false);
    expect(brokenAppPlacement("l7")).not.toContain("api-2");
    expect(l7.deliveries.every((d) => d.result === "ok")).toBe(true);
  });

  it("L4 carries MySQL; an HTTP balancer can't", () => {
    expect(last("l4", "mysql").outcome!.tone).toBe("success");
    expect(last("l7", "mysql").outcome!.tone).toBe("failure");
    expect(last("l7", "mysql").visibility).not.toBe("request");
  });

  it("L4 keeps TLS end to end via SNI; L7 terminates it", () => {
    const l4 = scenarioFrames("l4", "end-to-end-tls");
    expect(l4.some((f) => f.visibility === "sni")).toBe(true);
    expect(l4.at(-1)!.tlsEndsAt).toBe("backend");
    expect(last("l7", "end-to-end-tls").tlsEndsAt).toBe("balancer");
    expect(last("l7", "end-to-end-tls").outcome!.tone).toBe("side");
  });

  it("an L4 hash pick is stable for the same connection", () => {
    const packet = SCENARIO_SPECS.grpc.packet;
    expect(hashPick(packet, ["a", "b", "c"])).toBe(hashPick(packet, ["a", "b", "c"]));
  });
});

describe("sticky sessions", () => {
  it("source-IP hash puts the whole office on one backend", () => {
    const assignment = stickyAssignment("source-ip");
    const office = STICKY_USERS.filter((u) => u.group === "office").map((u) => assignment[u.id]);
    expect(new Set(office).size).toBe(1);
    expect(Math.max(...stickyCounts("source-ip"))).toBeGreaterThanOrEqual(OFFICE_USERS);
  });

  it("cookies spread users evenly", () => {
    const c = stickyCounts("cookie");
    expect(c.reduce((a, b) => a + b, 0)).toBe(STICKY_USERS.length);
    expect(Math.max(...c) - Math.min(...c)).toBeLessThanOrEqual(1);
  });

  it("the phone loses its backend under source-IP hash but keeps it with a cookie", () => {
    const ip = phoneAfterSwitch("source-ip");
    expect(ip.after).not.toBe(ip.before);
    const cookie = phoneAfterSwitch("cookie");
    expect(cookie.after).toBe(cookie.before);
  });
});

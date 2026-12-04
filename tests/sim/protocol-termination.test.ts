import { describe, expect, it } from "vitest";
import { BACKENDS, BROWSERS, EDGES, POOL, REQUESTS, appView, terminate } from "@/lib/sim/protocol-termination";

describe("terminate", () => {
  it("opens six times the connections and handshakes at an HTTP/1.1 edge", () => {
    expect(terminate("h1", "keepalive").edgeConnections).toBe(BROWSERS * 6);
    expect(terminate("h2", "keepalive").edgeConnections).toBe(BROWSERS);
    expect(terminate("h1", "keepalive").edgeSetupSeconds).toBe(terminate("h2", "keepalive").edgeSetupSeconds * 6);
  });

  it("leaves the backend hop unaffected by the edge protocol", () => {
    for (const b of BACKENDS) expect(terminate("h1", b).backendConnections).toBe(terminate("h2", b).backendConnections);
  });

  it("reuses the keep-alive pool, and opens a connection per request on HTTP/1.0", () => {
    expect(terminate("h2", "keepalive").backendConnections).toBe(POOL);
    expect(terminate("h2", "http10").backendConnections).toBe(REQUESTS);
  });

  it("spreads evenly over HTTP/1.1, and hot-spots one instance with HTTP/2 behind an L4 balancer", () => {
    expect(terminate("h2", "keepalive").perInstance).toEqual([10_000, 10_000, 10_000]);
    const h2 = terminate("h2", "h2");
    expect(h2.perInstance).toEqual([15_000, 7_500, 7_500]);
    expect(h2.hottestShare).toBe(0.5);
  });

  it("serves every request in every combination", () => {
    for (const e of EDGES) for (const b of BACKENDS) expect(terminate(e, b).perInstance.reduce((x, y) => x + y, 0)).toBe(REQUESTS);
  });
});

describe("appView", () => {
  it("gets every field wrong without forwarded-header handling, and right with it", () => {
    expect(appView("none").every((f) => !f.ok)).toBe(true);
    expect(appView("framework").every((f) => f.ok)).toBe(true);
  });
});

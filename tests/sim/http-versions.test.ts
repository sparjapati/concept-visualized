import { describe, expect, it } from "vitest";
import { CONNECTIONS_PER_ORIGIN, LOST_ASSET, PROTOCOLS, SUBRESOURCES, loadPage, type Protocol } from "@/lib/sim/http-versions";

const total = (p: Protocol, lossy = false) => loadPage(p, lossy).totalMs;

describe("every protocol", () => {
  for (const p of PROTOCOLS) {
    for (const lossy of [false, true]) {
      it(`${p}${lossy ? " lossy" : ""}: loads every asset exactly once, never before its connection is open`, () => {
        const r = loadPage(p, lossy);
        const requests = r.rows.flatMap((row) => row.segments.filter((s) => s.kind === "request"));
        expect(requests.map((s) => s.asset).sort()).toEqual(["index.html", ...SUBRESOURCES.map((a) => a.name)].sort());
        for (const row of r.rows) {
          const hs = row.segments.find((s) => s.kind === "handshake")!;
          for (const s of row.segments.filter((s) => s.kind === "request")) expect(s.start).toBeGreaterThanOrEqual(hs.end);
        }
      });
    }
  }
});

describe("clean network", () => {
  it("each version is faster than the one before: 1.0 > 1.1 > 1.1 sharded > 2 > 3", () => {
    expect(total("h1.0")).toBeGreaterThan(total("h1.1"));
    expect(total("h1.1")).toBeGreaterThan(total("h1.1-sharded"));
    expect(total("h1.1-sharded")).toBeGreaterThan(total("h2"));
    expect(total("h2")).toBeGreaterThan(total("h3"));
  });

  it("1.0 pays a handshake per request; 1.1 at most six per origin; 2 and 3 one", () => {
    expect(loadPage("h1.0", false).handshakes).toBe(SUBRESOURCES.length + 1);
    expect(loadPage("h1.1", false).connections).toBe(CONNECTIONS_PER_ORIGIN);
    expect(loadPage("h1.1-sharded", false).connections).toBe(2 * CONNECTIONS_PER_ORIGIN);
    expect(loadPage("h2", false).connections).toBe(1);
    expect(loadPage("h3", false).connections).toBe(1);
  });

  it("an HTTP/1.1 connection carries one request at a time", () => {
    for (const row of loadPage("h1.1", false).rows) {
      const reqs = row.segments.filter((s) => s.kind === "request").sort((a, b) => a.start - b.start);
      for (let i = 1; i < reqs.length; i++) expect(reqs[i].start).toBeGreaterThanOrEqual(reqs[i - 1].end);
    }
  });
});

describe("one lost packet", () => {
  it("HTTP/2 stalls every stream in flight; HTTP/3 only the one that lost it", () => {
    expect(loadPage("h2", true).stalled.length).toBeGreaterThan(3);
    expect(loadPage("h3", true).stalled).toEqual([LOST_ASSET]);
  });

  it("on a lossy network HTTP/2 can lose to HTTP/1.1’s many connections", () => {
    expect(total("h2", true)).toBeGreaterThan(total("h1.1-sharded", true));
    expect(total("h3", true)).toBeLessThan(total("h2", true));
  });
});

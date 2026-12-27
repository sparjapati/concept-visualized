import { describe, expect, it } from "vitest";
import {
  CRUISE_KMH,
  ETA_KMH,
  OFFER_TIMEOUT_S,
  RESPOND_S,
  buildIndex,
  cellOf,
  estimate,
  etaMin,
  fleetLoad,
  initialRide,
  rideReducer,
  ringCells,
  searchRing,
  staleness,
  type Config,
  type RideSimState,
  type SimDriver,
} from "@/lib/sim/ride-hailing";

const W = 4;
const H = 2.5;

/** Advance by `seconds` of sim time in small frames (the reducer scales real ms by TIME_SCALE). */
function run(s: RideSimState, simSeconds: number): RideSimState {
  let out = s;
  const frames = Math.ceil(simSeconds * 10);
  for (let i = 0; i < frames; i++) out = rideReducer(out, { type: "advance", seconds: 0.1 });
  return out;
}

const withConfig = (patch: Partial<Config>) => rideReducer(initialRide(), { type: "config", patch });

const driver = (id: number, x: number, y: number): SimDriver => ({
  id, x, y, tx: x, ty: y, rx: x, ry: y, nextReport: 0, status: "available", rideId: null, offers: [],
});

describe("grid cells and rings", () => {
  it("puts a point in floor(x / size), floor(y / size)", () => {
    expect(cellOf({ x: 1.2, y: 0.4 }, 0.5)).toEqual({ cx: 2, cy: 0 });
    expect(cellOf({ x: 0.99, y: 2.99 }, 1)).toEqual({ cx: 0, cy: 2 });
  });

  it("has 1 cell in ring 0, 8 in ring 1 and 16 in ring 2 away from the edges", () => {
    const at = { cx: 4, cy: 3 };
    expect(ringCells(at, 0, 8, 6)).toHaveLength(1);
    expect(ringCells(at, 1, 8, 6)).toHaveLength(8);
    expect(ringCells(at, 2, 8, 6)).toHaveLength(16);
  });

  it("clips rings at the map edge", () => {
    expect(ringCells({ cx: 0, cy: 0 }, 1, 8, 6)).toHaveLength(3);
  });
});

describe("ring search", () => {
  const drivers = [
    driver(0, 0.05, 0.5), driver(1, 0.1, 0.9), driver(2, 0.1, 0.1), // same 1 km cell as the rider, ~0.9 km away
    driver(3, 1.05, 0.5), // next cell east, 0.1 km away
    driver(4, 3.5, 2.5), // far away
  ];
  const index = buildIndex(drivers, 1, W, H);
  const rider = { x: 0.95, y: 0.5 };

  it("indexes available drivers by their reported cell", () => {
    expect(index.get("0:0")).toEqual([0, 1, 2]);
    expect(index.get("1:0")).toEqual([3]);
    const busy = [{ ...driver(9, 0.5, 0.5), status: "offered" as const }];
    expect(buildIndex(busy, 1, W, H).size).toBe(0);
  });

  it("keeps expanding past the first ring with K drivers while a nearer cell is unscanned", () => {
    const r = searchRing(index, drivers, rider, 1, 3, [], W, H);
    expect(r.candidates.map((c) => c.id)[0]).toBe(3);
    expect(r.rings).toBeGreaterThanOrEqual(2);
    expect(r.candidates).toHaveLength(3);
  });

  it("ranks by ETA = straight-line distance / ETA speed", () => {
    const r = searchRing(index, drivers, rider, 1, 3, [], W, H);
    const first = r.candidates[0];
    expect(first.distKm).toBeCloseTo(0.1, 5);
    expect(first.etaMin).toBeCloseTo((0.1 / ETA_KMH) * 60, 5);
    expect(etaMin(2)).toBeCloseTo((2 / ETA_KMH) * 60, 5);
  });

  it("counts cells scanned and drivers checked", () => {
    const r = searchRing(index, drivers, rider, 1, 3, [], W, H);
    expect(r.cells.length).toBeGreaterThan(1);
    expect(r.checked).toBeGreaterThanOrEqual(4);
    expect(r.cells[0]).toEqual({ cx: 0, cy: 0, ring: 0 });
  });

  it("skips excluded drivers (declined or already tried)", () => {
    const r = searchRing(index, drivers, rider, 1, 3, [3], W, H);
    expect(r.candidates.map((c) => c.id)).not.toContain(3);
  });

  it("returns fewer than K when the whole map has fewer drivers", () => {
    const r = searchRing(buildIndex([driver(0, 1, 1)], 0.5, W, H), [driver(0, 1, 1)], { x: 3, y: 2 }, 0.5, 3, [], W, H);
    expect(r.candidates).toHaveLength(1);
  });
});

describe("staleness, fleet load and estimates", () => {
  it("a driver moves up to speed × interval between reports, half that on average", () => {
    const s = staleness(4, 36);
    expect(s.maxM).toBeCloseTo(40, 5);
    expect(s.avgM).toBeCloseTo(20, 5);
  });

  it("writes per second = drivers / interval", () => {
    const f = fleetLoad(1_000_000, 4, 100);
    expect(f.writesPerSec).toBe(250_000);
    expect(f.bytesPerDay).toBe(250_000 * 100 * 24 * 60 * 60);
  });

  it("computes the page's estimates", () => {
    const e = estimate({
      drivers: 1e6, reportS: 4, updateBytes: 100, ridersOnline: 2e6, connsPerGateway: 100e3, ridesPerDay: 20e6,
      peakFactor: 3, indexEntryBytes: 64,
    });
    expect(e.writesPerSec).toBe(250_000);
    expect(e.connections).toBe(3e6);
    expect(e.gateways).toBe(30);
    expect(e.peakRidesPerSec).toBeCloseTo((20e6 / (24 * 60 * 60)) * 3, 5);
    expect(e.indexMB).toBeCloseTo(64, 5);
  });
});

describe("the dispatch sim", () => {
  it("starts deterministic", () => {
    expect(initialRide()).toEqual(initialRide());
    expect(initialRide().drivers.length).toBeGreaterThan(20);
  });

  it("requests a ride and offers it to the best candidate, which leaves the index", () => {
    const s = rideReducer(initialRide(), { type: "request", rival: false });
    const ride = s.rides[0];
    expect(ride.state).toBe("offered");
    const best = ride.search!.candidates[0].id;
    expect(ride.offer!.driverId).toBe(best);
    expect(s.drivers[best].status).toBe("offered");
    const idx = buildIndex(s.drivers, s.config.cellKm, W, H);
    expect([...idx.values()].flat()).not.toContain(best);
  });

  it("accepts after the response delay, then the driver heads to the rider", () => {
    let s = rideReducer(initialRide(), { type: "request", rival: false });
    s = run(s, RESPOND_S + 0.5);
    const ride = s.rides[0];
    expect(["accepted", "arriving"]).toContain(ride.state);
    expect(ride.matchedAt).not.toBeNull();
    expect(s.drivers[ride.driverId!].status).toBe("arriving");
    expect(ride.visited).toEqual(expect.arrayContaining(["requested", "offered", "accepted"]));
  });

  it("a decline sends the offer to the next candidate", () => {
    let s = rideReducer(withConfig({ firstReply: "decline" }), { type: "request", rival: false });
    const [first, second] = s.rides[0].search!.candidates.map((c) => c.id);
    s = run(s, RESPOND_S + 0.2);
    const ride = s.rides[0];
    expect(ride.declines).toBe(1);
    expect(ride.offer!.driverId).toBe(second);
    expect(s.drivers[first].status).toBe("available");
    expect(ride.offers).toBe(2);
  });

  it("an ignored offer times out after the acceptance window", () => {
    let s = rideReducer(withConfig({ firstReply: "ignore" }), { type: "request", rival: false });
    s = run(s, OFFER_TIMEOUT_S - 1);
    expect(s.rides[0].timeouts).toBe(0);
    s = run(s, 1.5);
    expect(s.rides[0].timeouts).toBe(1);
    expect(s.rides[0].offers).toBe(2);
  });

  it("with an atomic claim, a second rider never gets an offer to the same driver", () => {
    const s = rideReducer(initialRide(), { type: "request", rival: true });
    const [a, b] = s.rides;
    expect(a.search!.candidates[0].id).toBe(b.search!.candidates[0].id);
    expect(b.claimFails).toBe(1);
    expect(b.offer!.driverId).not.toBe(a.offer!.driverId);
  });

  it("without a claim, both riders offer the same driver and one bounces after the accept", () => {
    let s = rideReducer(withConfig({ claim: "none" }), { type: "request", rival: true });
    const [a, b] = s.rides;
    expect(a.offer!.driverId).toBe(b.offer!.driverId);
    expect(s.drivers[a.offer!.driverId].offers).toEqual([a.id, b.id]);
    s = run(s, RESPOND_S + 0.2);
    const [a2, b2] = s.rides;
    expect(a2.matchedAt).not.toBeNull();
    expect(b2.conflicts).toBe(1);
    expect(b2.offer!.driverId).not.toBe(a2.driverId);
  });

  it("drivers report on their interval, so the index lags by at most speed × interval", () => {
    let s = withConfig({ reportS: 10 });
    s = run(s, 25);
    const maxKm = (CRUISE_KMH / 3600) * 10 + 1e-9;
    for (const d of s.drivers) expect(Math.hypot(d.x - d.rx, d.y - d.ry)).toBeLessThanOrEqual(maxKm);
    expect(s.reports).toBeGreaterThan(s.drivers.length);
  });

  it("runs a trip to completion and frees the driver", () => {
    let s = rideReducer(initialRide(), { type: "request", rival: false });
    s = run(s, 600);
    const ride = s.rides[0];
    expect(ride.state).toBe("completed");
    expect(ride.visited).toEqual(["requested", "offered", "accepted", "arriving", "onTrip", "completed"]);
    expect(s.drivers[ride.driverId!].status).toBe("available");
  });

  it("cancelling releases the offered driver", () => {
    let s = rideReducer(initialRide(), { type: "request", rival: false });
    const d = s.rides[0].offer!.driverId;
    s = rideReducer(s, { type: "cancel", rideId: s.rides[0].id });
    expect(s.rides[0].state).toBe("cancelled");
    expect(s.drivers[d].status).toBe("available");
  });

  it("smaller cells scan more cells for the same rider", () => {
    const small = rideReducer(withConfig({ cellKm: 0.25 }), { type: "request", rival: false });
    const big = rideReducer(withConfig({ cellKm: 1 }), { type: "request", rival: false });
    expect(small.rides[0].search!.cells.length).toBeGreaterThan(big.rides[0].search!.cells.length);
    expect(small.rides[0].search!.checked).toBeLessThan(big.rides[0].search!.checked);
  });
});

describe("presets", () => {
  it("every request preset starts a running sim with an offer out", () => {
    for (const name of ["basic", "decline", "timeout", "rival", "noClaim", "smallCells", "bigCells"] as const) {
      const s = rideReducer(initialRide(), { type: "preset", name });
      expect(s.running).toBe(true);
      expect(s.rides[0].offer).not.toBeNull();
    }
  });

  it("the suburb presets show small cells scanning more rings than big ones", () => {
    const small = rideReducer(initialRide(), { type: "preset", name: "smallCells" }).rides[0].search!;
    const big = rideReducer(initialRide(), { type: "preset", name: "bigCells" }).rides[0].search!;
    expect(small.rings).toBeGreaterThan(big.rings);
  });
});

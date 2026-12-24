import { describe, expect, it } from "vitest";
import {
  DEFAULT_CONFIG,
  DOWNTOWN,
  DRIVERS,
  EDGE_CASE,
  MAP_H,
  MAP_W,
  PRESETS,
  buildQuadtree,
  equirectangularKm,
  geohashBlock,
  geohashBounds,
  geohashCellDeg,
  geohashEncode,
  geohashSteps,
  haversineKm,
  naiveDegreesKm,
  quadLeaves,
  search,
  toLatLng,
  toXY,
  type SearchConfig,
  type XY,
} from "@/lib/sim/proximity-search";

const cfg = (patch: Partial<SearchConfig> = {}): SearchConfig => ({ ...DEFAULT_CONFIG, ...patch });

function mulberry(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const randomRiders = (n: number): XY[] => {
  const r = mulberry(7);
  return Array.from({ length: n }, () => ({ x: r() * MAP_W, y: r() * MAP_H }));
};

describe("geohash", () => {
  it("encodes the reference points", () => {
    expect(geohashEncode(42.6, -5.6, 5)).toBe("ezs42");
    expect(geohashEncode(57.64911, 10.40744, 11)).toBe("u4pruydqqvj");
  });

  it("decodes to a cell containing the point, sized by precision", () => {
    const b = geohashBounds("ezs42");
    expect(b.latMin).toBeLessThanOrEqual(42.6);
    expect(b.latMax).toBeGreaterThan(42.6);
    expect(b.lngMin).toBeLessThanOrEqual(-5.6);
    expect(b.lngMax).toBeGreaterThan(-5.6);
    const { dLat, dLng } = geohashCellDeg(5);
    expect(b.latMax - b.latMin).toBeCloseTo(dLat, 12);
    expect(b.lngMax - b.lngMin).toBeCloseTo(dLng, 12);
    // precision 5 = 25 bits: 13 for longitude, 12 for latitude
    expect(dLng).toBeCloseTo(360 / 2 ** 13, 12);
    expect(dLat).toBeCloseTo(180 / 2 ** 12, 12);
  });

  it("a longer hash is a cell inside the shorter one (shared prefix)", () => {
    const h = geohashEncode(DOWNTOWN.y, DOWNTOWN.x, 9);
    for (let p = 1; p < 9; p++) expect(h.startsWith(geohashEncode(DOWNTOWN.y, DOWNTOWN.x, p))).toBe(true);
  });

  it("the 3×3 block is the cell plus 8 distinct neighbours that touch it", () => {
    const block = geohashBlock("ezs42");
    expect(block).toHaveLength(9);
    expect(new Set(block).size).toBe(9);
    expect(block[4]).toBe("ezs42");
    const c = geohashBounds("ezs42");
    const eps = 1e-9;
    for (const h of block) {
      const b = geohashBounds(h);
      expect(b.latMin <= c.latMax + eps && b.latMax >= c.latMin - eps).toBe(true);
      expect(b.lngMin <= c.lngMax + eps && b.lngMax >= c.lngMin - eps).toBe(true);
    }
  });

  it("lists the bits of each character, alternating longitude and latitude", () => {
    const steps = geohashSteps("ezs42");
    expect(steps[0]).toEqual({ char: "e", bits: "01101", kinds: "xyxyx" });
    expect(steps[1].kinds).toBe("yxyxy");
  });
});

describe("distance", () => {
  it("haversine gives the known length of a degree", () => {
    expect(haversineKm({ lat: 0, lng: 0 }, { lat: 1, lng: 0 })).toBeCloseTo(111.195, 2);
    expect(haversineKm({ lat: 60, lng: 0 }, { lat: 60, lng: 1 })).toBeCloseTo(55.6, 1);
  });

  it("Pythagoras on raw degrees doubles an east-west distance at 60°; scaling by cos(lat) fixes it locally", () => {
    const a = { lat: 60, lng: 0 };
    const b = { lat: 60, lng: 0.1 };
    const real = haversineKm(a, b);
    expect(naiveDegreesKm(a, b) / real).toBeCloseTo(2, 2);
    expect(Math.abs(equirectangularKm(a, b) - real) / real).toBeLessThan(1e-4);
  });

  it("the map projection round-trips", () => {
    const p = { x: 3.3, y: 6.1 };
    const q = toXY(toLatLng(p));
    expect(q.x).toBeCloseTo(p.x, 9);
    expect(q.y).toBeCloseTo(p.y, 9);
  });
});

describe("drivers", () => {
  it("has 300 drivers, all on the map, denser downtown", () => {
    expect(DRIVERS).toHaveLength(300);
    for (const d of DRIVERS) {
      expect(d.x).toBeGreaterThan(0);
      expect(d.x).toBeLessThan(MAP_W);
      expect(d.y).toBeGreaterThan(0);
      expect(d.y).toBeLessThan(MAP_H);
    }
    const near = (c: XY) => DRIVERS.filter((d) => Math.hypot(d.x - c.x, d.y - c.y) < 1).length;
    expect(near(DOWNTOWN)).toBeGreaterThan(5 * near(PRESETS.suburb.rider));
  });
});

describe("search", () => {
  it("the scan checks every driver and finds exactly the truth", () => {
    const r = search(DRIVERS, DOWNTOWN, cfg({ index: "scan" }));
    expect(r.checked.size).toBe(300);
    expect(r.found).toEqual(r.truth);
    expect(r.missed.size).toBe(0);
  });

  it("the B-tree box reads one whole band, far more than the matches", () => {
    const r = search(DRIVERS, DOWNTOWN, cfg({ index: "btree" }));
    expect(r.found).toEqual(r.truth);
    expect(r.box!.bothRows).toBeLessThan(Math.min(r.box!.latRows, r.box!.lngRows));
    expect(r.checked.size).toBe(Math.min(r.box!.latRows, r.box!.lngRows));
    expect(r.checked.size).toBeGreaterThan(2 * r.truth.size);
  });

  it("geohash 3×3 finds every true match whenever the cell is at least the radius", () => {
    for (const rider of randomRiders(150)) {
      for (const [precision, radiusKm] of [
        [5, 2],
        [6, 0.5],
        [7, 0.1],
      ]) {
        const r = search(DRIVERS, rider, cfg({ precision, radiusKm }));
        expect(r.cellTooSmall).toBe(false);
        expect(r.missed.size).toBe(0);
        expect(r.found).toEqual(r.truth);
      }
    }
  });

  it("searching only the rider's own cell misses the driver just across the edge", () => {
    const own = search(DRIVERS, EDGE_CASE.rider, cfg(PRESETS.edge.cfg as Partial<SearchConfig>));
    expect(haversineKm(toLatLng(EDGE_CASE.rider), toLatLng(EDGE_CASE.driver))).toBeLessThan(0.2);
    expect(own.truth.has(0)).toBe(true);
    expect(own.missed.has(0)).toBe(true);
    const block = search(DRIVERS, EDGE_CASE.rider, cfg({ ...PRESETS.edge.cfg, scope: "block" } as Partial<SearchConfig>));
    expect(block.missed.size).toBe(0);
  });

  it("cells smaller than the radius make even the 3×3 block miss", () => {
    const r = search(DRIVERS, DOWNTOWN, cfg({ precision: 7, radiusKm: 1 }));
    expect(r.cellTooSmall).toBe(true);
    expect(r.missed.size).toBeGreaterThan(0);
  });

  it("the quadtree returns exactly the brute-force matches", () => {
    for (const capacity of [1, 4, 8, 32]) {
      for (const rider of randomRiders(80)) {
        for (const radiusKm of [0.2, 0.8, 2.5]) {
          const r = search(DRIVERS, rider, cfg({ index: "quadtree", capacity, radiusKm }));
          expect(r.found).toEqual(r.truth);
        }
      }
    }
  });

  it("quadtree leaves hold at most `capacity` points and are smaller downtown", () => {
    const tree = buildQuadtree(DRIVERS, 8);
    const leaves = quadLeaves(tree);
    expect(leaves.reduce((n, l) => n + l.ids!.length, 0)).toBe(300);
    for (const l of leaves) expect(l.ids!.length).toBeLessThanOrEqual(8);
    const leafAt = (p: XY) => leaves.find((l) => p.x >= l.x0 && p.x < l.x1 && p.y >= l.y0 && p.y < l.y1)!;
    expect(leafAt(DOWNTOWN).depth).toBeGreaterThan(leafAt(PRESETS.suburb.rider).depth + 1);
  });

  it("indexes check far fewer drivers than the scan downtown", () => {
    const g = search(DRIVERS, DOWNTOWN, cfg());
    const q = search(DRIVERS, DOWNTOWN, cfg({ index: "quadtree" }));
    expect(g.checked.size).toBeLessThan(150);
    expect(q.checked.size).toBeLessThan(150);
  });
});

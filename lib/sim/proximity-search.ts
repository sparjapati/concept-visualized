/**
 * Proximity search over an illustrative city: real geohash encoding (Niemeyer's interleaved
 * bits + base32), haversine distance, a lat/lng bounding box as two B-tree ranges would read
 * it, and a point-region quadtree that splits a cell once it holds more than `capacity` points.
 *
 * The map is a W × H km rectangle around (LAT0, LNG0), projected equirectangularly
 * (x = east km, y = north km). Points live in km on the map; their lat/lng come from the
 * projection, and every "is it within r?" check uses haversine on lat/lng.
 */

// ---------------------------------------------------------------- geometry

/** Mean Earth radius in km (the IUGG mean radius R1). */
export const EARTH_RADIUS_KM = 6371.0088;
const RAD = Math.PI / 180;
export const KM_PER_DEG_LAT = EARTH_RADIUS_KM * RAD;

/** Illustrative map: a 10 × 8 km city centred at about 40° N. */
export const MAP_W = 10;
export const MAP_H = 8;
export const LAT0 = 40.4168;
export const LNG0 = -3.7038;
const KM_PER_DEG_LNG = KM_PER_DEG_LAT * Math.cos(LAT0 * RAD);

export type LatLng = { lat: number; lng: number };
export type XY = { x: number; y: number };

export const toLatLng = ({ x, y }: XY): LatLng => ({
  lat: LAT0 + (y - MAP_H / 2) / KM_PER_DEG_LAT,
  lng: LNG0 + (x - MAP_W / 2) / KM_PER_DEG_LNG,
});
export const toXY = ({ lat, lng }: LatLng): XY => ({
  x: MAP_W / 2 + (lng - LNG0) * KM_PER_DEG_LNG,
  y: MAP_H / 2 + (lat - LAT0) * KM_PER_DEG_LAT,
});

/** Great-circle distance on a sphere (haversine), in km. */
export function haversineKm(a: LatLng, b: LatLng): number {
  const dLat = (b.lat - a.lat) * RAD;
  const dLng = (b.lng - a.lng) * RAD;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** The naive mistake: Pythagoras on raw degrees, as if a degree of longitude were as long as a degree of latitude. */
export function naiveDegreesKm(a: LatLng, b: LatLng): number {
  return Math.hypot(b.lat - a.lat, b.lng - a.lng) * KM_PER_DEG_LAT;
}

/** Pythagoras after scaling longitude by cos(latitude): the equirectangular approximation. */
export function equirectangularKm(a: LatLng, b: LatLng): number {
  const x = (b.lng - a.lng) * Math.cos(((a.lat + b.lat) / 2) * RAD);
  return Math.hypot(b.lat - a.lat, x) * KM_PER_DEG_LAT;
}

// ---------------------------------------------------------------- geohash

export const BASE32 = "0123456789bcdefghjkmnpqrstuvwxyz";

export type Bounds = { latMin: number; latMax: number; lngMin: number; lngMax: number };

/** Encodes a point as a geohash: bits alternate longitude, latitude, …, five bits per base32 character. */
export function geohashEncode(lat: number, lng: number, precision: number): string {
  let latLo = -90;
  let latHi = 90;
  let lngLo = -180;
  let lngHi = 180;
  let hash = "";
  let bits = 0;
  let ch = 0;
  let even = true; // even bit positions are longitude
  while (hash.length < precision) {
    if (even) {
      const mid = (lngLo + lngHi) / 2;
      if (lng >= mid) {
        ch = (ch << 1) | 1;
        lngLo = mid;
      } else {
        ch <<= 1;
        lngHi = mid;
      }
    } else {
      const mid = (latLo + latHi) / 2;
      if (lat >= mid) {
        ch = (ch << 1) | 1;
        latLo = mid;
      } else {
        ch <<= 1;
        latHi = mid;
      }
    }
    even = !even;
    if (++bits === 5) {
      hash += BASE32[ch];
      bits = 0;
      ch = 0;
    }
  }
  return hash;
}

/** The cell a geohash names. */
export function geohashBounds(hash: string): Bounds {
  let latLo = -90;
  let latHi = 90;
  let lngLo = -180;
  let lngHi = 180;
  let even = true;
  for (const c of hash) {
    const v = BASE32.indexOf(c);
    if (v < 0) throw new Error(`not a geohash character: ${c}`);
    for (let bit = 4; bit >= 0; bit--) {
      const on = (v >> bit) & 1;
      if (even) {
        const mid = (lngLo + lngHi) / 2;
        if (on) lngLo = mid;
        else lngHi = mid;
      } else {
        const mid = (latLo + latHi) / 2;
        if (on) latLo = mid;
        else latHi = mid;
      }
      even = !even;
    }
  }
  return { latMin: latLo, latMax: latHi, lngMin: lngLo, lngMax: lngHi };
}

/** Cell size in degrees at a precision: 5·p bits, ⌈5p/2⌉ for longitude and ⌊5p/2⌋ for latitude. */
export function geohashCellDeg(precision: number): { dLat: number; dLng: number } {
  const bits = 5 * precision;
  return { dLng: 360 / 2 ** Math.ceil(bits / 2), dLat: 180 / 2 ** Math.floor(bits / 2) };
}

const wrapLng = (lng: number) => ((((lng + 180) % 360) + 360) % 360) - 180;

/** The cell itself plus its 8 neighbours, in reading order (NW, N, NE, W, self, E, SW, S, SE). Not valid at the poles. */
export function geohashBlock(hash: string): string[] {
  const b = geohashBounds(hash);
  const { dLat, dLng } = geohashCellDeg(hash.length);
  const cLat = (b.latMin + b.latMax) / 2;
  const cLng = (b.lngMin + b.lngMax) / 2;
  const out: string[] = [];
  for (const dy of [1, 0, -1]) {
    for (const dx of [-1, 0, 1]) {
      out.push(geohashEncode(cLat + dy * dLat, wrapLng(cLng + dx * dLng), hash.length));
    }
  }
  return out;
}

/** One step of the encoding, for the "how a geohash is built" table. */
export type GeohashBitStep = { char: string; bits: string; kinds: string };

/** The bits of a geohash, five per character, with which coordinate each bit halves (x = longitude, y = latitude). */
export function geohashSteps(hash: string): GeohashBitStep[] {
  return [...hash].map((char, i) => {
    const v = BASE32.indexOf(char);
    const bits = v.toString(2).padStart(5, "0");
    const kinds = [0, 1, 2, 3, 4].map((j) => ((i * 5 + j) % 2 === 0 ? "x" : "y")).join("");
    return { char, bits, kinds };
  });
}

// ---------------------------------------------------------------- drivers

export type Driver = { id: number } & XY;

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Downtown centre and a smaller second hub, in map km. */
export const DOWNTOWN: XY = { x: 6.4, y: 4.3 };
const HUB: XY = { x: 2.4, y: 6.3 };

/**
 * The edge case, built from real geohash cells: a rider 60 m west of the east edge of their
 * precision-6 cell, and a driver 90 m east of it, in the next cell over.
 */
function edgeCase(): { rider: XY; driver: XY } {
  const here = toLatLng({ x: DOWNTOWN.x + 1.6, y: DOWNTOWN.y - 1.6 });
  const b = geohashBounds(geohashEncode(here.lat, here.lng, 6));
  const edge = toXY({ lat: (b.latMin + b.latMax) / 2, lng: b.lngMax });
  return { rider: { x: edge.x - 0.06, y: edge.y }, driver: { x: edge.x + 0.09, y: edge.y } };
}
export const EDGE_CASE = edgeCase();

/** Box-Muller normal, clamped to the map. */
function generateDrivers(): Driver[] {
  const rnd = mulberry32(20261224);
  const gauss = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());
  const pts: XY[] = [EDGE_CASE.driver];
  const add = (p: XY) => {
    if (p.x > 0.05 && p.x < MAP_W - 0.05 && p.y > 0.05 && p.y < MAP_H - 0.05) pts.push(p);
  };
  while (pts.length < 171) add({ x: DOWNTOWN.x + gauss() * 0.75, y: DOWNTOWN.y + gauss() * 0.6 });
  while (pts.length < 221) add({ x: HUB.x + gauss() * 0.45, y: HUB.y + gauss() * 0.45 });
  while (pts.length < 300) add({ x: rnd() * MAP_W, y: rnd() * MAP_H });
  return pts.map((p, id) => ({ id, ...p }));
}

/** 300 illustrative drivers: a dense downtown, a second hub, and sparse suburbs. */
export const DRIVERS: readonly Driver[] = generateDrivers();

// ---------------------------------------------------------------- the four indexes

export type IndexKind = "scan" | "btree" | "geohash" | "quadtree";
export type GeohashScope = "block" | "own";

export type SearchConfig = {
  index: IndexKind;
  radiusKm: number;
  precision: number;
  scope: GeohashScope;
  capacity: number;
};

export const DEFAULT_CONFIG: SearchConfig = { index: "geohash", radiusKm: 0.5, precision: 6, scope: "block", capacity: 8 };

export type QuadNode = {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  depth: number;
  /** Point ids, on a leaf. */
  ids?: number[];
  children?: QuadNode[];
};

export type SearchResult = {
  /** Every driver within the radius (brute force, haversine): the ground truth. */
  truth: Set<number>;
  /** Drivers whose distance the index made us compute. */
  checked: Set<number>;
  /** Checked and within the radius. */
  found: Set<number>;
  /** True matches the index never handed us. */
  missed: Set<number>;
  /** Cells (geohash) or nodes (quadtree) the query touched; 0 for the scan and the B-tree box. */
  cellsVisited: number;
  /** Geohash: the cells searched. */
  cells?: string[];
  /** Geohash: whether the cell is narrower or shorter than the radius, so even 3×3 can't cover the circle. */
  cellTooSmall?: boolean;
  /** B-tree box: rows in each single-column range, and in both. */
  box?: { latRows: number; lngRows: number; bothRows: number; bounds: Bounds };
  /** Quadtree: the tree and the nodes the query visited. */
  tree?: QuadNode;
  visited?: QuadNode[];
};

// Quadtree

const MAX_DEPTH = 10;

function insert(node: QuadNode, id: number, pts: readonly Driver[], capacity: number) {
  if (node.children) {
    insert(childFor(node, pts[id]), id, pts, capacity);
    return;
  }
  node.ids!.push(id);
  if (node.ids!.length > capacity && node.depth < MAX_DEPTH) {
    const mx = (node.x0 + node.x1) / 2;
    const my = (node.y0 + node.y1) / 2;
    const d = node.depth + 1;
    node.children = [
      { x0: node.x0, y0: my, x1: mx, y1: node.y1, depth: d, ids: [] }, // NW
      { x0: mx, y0: my, x1: node.x1, y1: node.y1, depth: d, ids: [] }, // NE
      { x0: node.x0, y0: node.y0, x1: mx, y1: my, depth: d, ids: [] }, // SW
      { x0: mx, y0: node.y0, x1: node.x1, y1: my, depth: d, ids: [] }, // SE
    ];
    const ids = node.ids!;
    delete node.ids;
    for (const i of ids) insert(childFor(node, pts[i]), i, pts, capacity);
  }
}

function childFor(node: QuadNode, p: XY): QuadNode {
  const mx = (node.x0 + node.x1) / 2;
  const my = (node.y0 + node.y1) / 2;
  const east = p.x >= mx ? 1 : 0;
  const south = p.y < my ? 2 : 0;
  return node.children![south + east];
}

/** A point-region (PR) quadtree: a leaf holds up to `capacity` points, then splits into four equal quadrants. */
export function buildQuadtree(pts: readonly Driver[], capacity: number): QuadNode {
  const root: QuadNode = { x0: 0, y0: 0, x1: MAP_W, y1: MAP_H, depth: 0, ids: [] };
  for (const p of pts) insert(root, p.id, pts, Math.max(1, capacity));
  return root;
}

export function quadLeaves(node: QuadNode): QuadNode[] {
  return node.children ? node.children.flatMap(quadLeaves) : [node];
}

/** Distance in map km from a point to the nearest point of a rectangle (0 inside it). */
function rectDistance(n: QuadNode, p: XY): number {
  const dx = Math.max(n.x0 - p.x, 0, p.x - n.x1);
  const dy = Math.max(n.y0 - p.y, 0, p.y - n.y1);
  return Math.hypot(dx, dy);
}

/**
 * Prune with map km and a 1% slack: the equirectangular map and haversine differ by far less than
 * that across 10 km, so no node holding a true match is ever skipped.
 */
const PRUNE_SLACK = 1.01;

export function quadQuery(root: QuadNode, pts: readonly Driver[], rider: XY, r: number) {
  const visited: QuadNode[] = [];
  const checked: number[] = [];
  const walk = (n: QuadNode) => {
    if (rectDistance(n, rider) > r * PRUNE_SLACK) return;
    visited.push(n);
    if (n.children) n.children.forEach(walk);
    else checked.push(...n.ids!);
  };
  walk(root);
  const here = toLatLng(rider);
  const found = checked.filter((id) => haversineKm(here, toLatLng(pts[id])) <= r);
  return { visited, checked, found };
}

// Geohash

export function geohashQuery(pts: readonly Driver[], rider: XY, r: number, precision: number, scope: GeohashScope) {
  const here = toLatLng(rider);
  const own = geohashEncode(here.lat, here.lng, precision);
  const cells = scope === "own" ? [own] : geohashBlock(own);
  const set = new Set(cells);
  const checked = pts.filter((p) => {
    const ll = toLatLng(p);
    return set.has(geohashEncode(ll.lat, ll.lng, precision));
  });
  const found = checked.filter((p) => haversineKm(here, toLatLng(p)) <= r).map((p) => p.id);
  const { dLat, dLng } = geohashCellDeg(precision);
  const cellW = dLng * KM_PER_DEG_LAT * Math.cos(here.lat * RAD);
  const cellH = dLat * KM_PER_DEG_LAT;
  return { own, cells, checked: checked.map((p) => p.id), found, cellTooSmall: Math.min(cellW, cellH) < r };
}

/** Cell width × height in km at the map's latitude. */
export function geohashCellKm(precision: number): { w: number; h: number } {
  const { dLat, dLng } = geohashCellDeg(precision);
  return { w: dLng * KM_PER_DEG_LNG, h: dLat * KM_PER_DEG_LAT };
}

// B-tree box

/** The lat/lng box around a circle of radius r: what `WHERE lat BETWEEN … AND lng BETWEEN …` asks for. */
export function boundingBox(center: LatLng, r: number): Bounds {
  const dLat = r / KM_PER_DEG_LAT;
  const dLng = r / (KM_PER_DEG_LAT * Math.cos(center.lat * RAD));
  return { latMin: center.lat - dLat, latMax: center.lat + dLat, lngMin: center.lng - dLng, lngMax: center.lng + dLng };
}

export function search(pts: readonly Driver[], rider: XY, cfg: SearchConfig): SearchResult {
  const here = toLatLng(rider);
  const r = cfg.radiusKm;
  const truth = new Set(pts.filter((p) => haversineKm(here, toLatLng(p)) <= r).map((p) => p.id));
  const finish = (checked: number[], found: number[], extra: Partial<SearchResult>): SearchResult => {
    const f = new Set(found);
    return {
      truth,
      checked: new Set(checked),
      found: f,
      missed: new Set([...truth].filter((id) => !f.has(id))),
      cellsVisited: 0,
      ...extra,
    };
  };

  switch (cfg.index) {
    case "scan":
      return finish(
        pts.map((p) => p.id),
        [...truth],
        {},
      );
    case "btree": {
      const b = boundingBox(here, r);
      let latRows = 0;
      let lngRows = 0;
      const both: number[] = [];
      for (const p of pts) {
        const ll = toLatLng(p);
        const inLat = ll.lat >= b.latMin && ll.lat <= b.latMax;
        const inLng = ll.lng >= b.lngMin && ll.lng <= b.lngMax;
        if (inLat) latRows++;
        if (inLng) lngRows++;
        if (inLat && inLng) both.push(p.id);
      }
      // One index range scan (the narrower band) reads its rows; the other condition and the
      // circle are filters on those rows.
      const band = latRows <= lngRows ? "lat" : "lng";
      const read = pts
        .filter((p) => {
          const ll = toLatLng(p);
          return band === "lat" ? ll.lat >= b.latMin && ll.lat <= b.latMax : ll.lng >= b.lngMin && ll.lng <= b.lngMax;
        })
        .map((p) => p.id);
      const found = both.filter((id) => truth.has(id));
      return finish(read, found, { box: { latRows, lngRows, bothRows: both.length, bounds: b } });
    }
    case "geohash": {
      const g = geohashQuery(pts, rider, r, cfg.precision, cfg.scope);
      return finish(g.checked, g.found, { cells: g.cells, cellsVisited: g.cells.length, cellTooSmall: g.cellTooSmall });
    }
    case "quadtree": {
      const tree = buildQuadtree(pts, cfg.capacity);
      const q = quadQuery(tree, pts, rider, r);
      return finish(q.checked, q.found, { tree, visited: q.visited, cellsVisited: q.visited.length });
    }
  }
}

/** Presets the prose's "show me" buttons put the sim into. */
export const PRESETS = {
  downtown: { rider: { x: DOWNTOWN.x, y: DOWNTOWN.y }, cfg: {} },
  suburb: { rider: { x: 8.8, y: 1.2 }, cfg: {} },
  edge: { rider: EDGE_CASE.rider, cfg: { index: "geohash", precision: 6, scope: "own", radiusKm: 0.5 } },
} satisfies Record<string, { rider: XY; cfg: Partial<SearchConfig> }>;

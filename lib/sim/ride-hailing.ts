/**
 * Ride-hailing dispatch on a small planar city: drivers report their location on an interval into
 * an in-memory index of square grid cells (geohash-like, but on a flat km map rather than real
 * lat/lng geohash cells), a rider's request searches their cell and expanding rings of neighbours
 * until K candidates are found and no unscanned cell could hold a nearer one, ranks them by a
 * straight-line ETA, and offers the ride to one driver at a time behind a claim.
 *
 * Speeds, timeouts, fleet size and the map are illustrative.
 */

export const MAP_W = 4; // km
export const MAP_H = 2.5; // km
export const DOWNTOWN = { x: 2.6, y: 1.3 };

export const CRUISE_KMH = 30; // illustrative driving speed in the sim
export const ETA_KMH = 20; // illustrative average city speed for the straight-line ETA
export const K = 3; // candidates to collect before ranking
export const MAX_RING = 8;
export const OFFER_TIMEOUT_S = 15; // illustrative acceptance window
export const RESPOND_S = 4; // illustrative time a driver takes to tap accept or decline
export const RETRY_S = 3; // re-search delay when no driver was found
export const TIME_SCALE = 5; // sim seconds per real second at 1× speed
export const PICKUP_KM = 0.02;
export const DRIVER_COUNT = 30;

export const CELL_SIZES = [0.25, 0.5, 1] as const;
export const REPORT_INTERVALS = [1, 4, 10] as const;

const CRUISE_KM_S = CRUISE_KMH / (60 * 60);

export type XY = { x: number; y: number };
export type Cell = { cx: number; cy: number };

// ---------------------------------------------------------------- pure geometry

export const cellOf = (p: XY, size: number): Cell => ({ cx: Math.floor(p.x / size), cy: Math.floor(p.y / size) });
export const cellKey = (c: Cell) => `${c.cx}:${c.cy}`;
const cols = (size: number, w: number) => Math.ceil(w / size - 1e-9);

/** Cells at Chebyshev distance `r` from `at` (the ring), clipped to a `nx` × `ny` grid. */
export function ringCells(at: Cell, r: number, nx: number, ny: number): Cell[] {
  const out: Cell[] = [];
  for (let cy = at.cy - r; cy <= at.cy + r; cy++) {
    for (let cx = at.cx - r; cx <= at.cx + r; cx++) {
      if (Math.max(Math.abs(cx - at.cx), Math.abs(cy - at.cy)) !== r) continue;
      if (cx < 0 || cy < 0 || cx >= nx || cy >= ny) continue;
      out.push({ cx, cy });
    }
  }
  return out;
}

export const etaMin = (distKm: number) => (distKm / ETA_KMH) * 60;

// ---------------------------------------------------------------- drivers and the index

export type DriverStatus = "available" | "offered" | "arriving" | "onTrip";

export type SimDriver = {
  id: number;
  /** True position. */
  x: number;
  y: number;
  /** Where it is driving to. */
  tx: number;
  ty: number;
  /** Last reported position: what the index knows. */
  rx: number;
  ry: number;
  nextReport: number;
  status: DriverStatus;
  /** The ride it is assigned to (arriving or on trip). */
  rideId: number | null;
  /** Rides with an offer pending on this driver. */
  offers: number[];
};

export type SpatialIndex = Map<string, number[]>;

/** Available drivers by the cell of their last reported position. */
export function buildIndex(drivers: readonly SimDriver[], size: number, w = MAP_W, h = MAP_H): SpatialIndex {
  const idx: SpatialIndex = new Map();
  const nx = cols(size, w);
  const ny = cols(size, h);
  for (const d of drivers) {
    if (d.status !== "available") continue;
    const c = cellOf({ x: d.rx, y: d.ry }, size);
    const key = cellKey({ cx: Math.min(c.cx, nx - 1), cy: Math.min(c.cy, ny - 1) });
    const list = idx.get(key);
    if (list) list.push(d.id);
    else idx.set(key, [d.id]);
  }
  return idx;
}

export type Candidate = { id: number; distKm: number; etaMin: number };
export type SearchResult = {
  cells: (Cell & { ring: number })[];
  rings: number;
  /** Drivers whose distance was computed. */
  checked: number;
  candidates: Candidate[];
};

/**
 * Ring search: scan the rider's cell, then ring 1, ring 2… Stop once there are `k` candidates
 * and the k-th is no farther than the nearest edge of the scanned block, because nothing in an
 * unscanned cell can then be closer (stopping at the first ring with k drivers can miss a driver
 * just across the cell border).
 */
export function searchRing(
  index: SpatialIndex, drivers: readonly SimDriver[], rider: XY, size: number, k: number,
  exclude: readonly number[], w = MAP_W, h = MAP_H,
): SearchResult {
  const nx = cols(size, w);
  const ny = cols(size, h);
  const at = cellOf(rider, size);
  at.cx = Math.min(at.cx, nx - 1);
  at.cy = Math.min(at.cy, ny - 1);
  const found: Candidate[] = [];
  const cells: SearchResult["cells"] = [];
  let checked = 0;
  let rings = 0;
  const maxR = Math.max(nx, ny);
  for (let r = 0; r <= maxR; r++) {
    const ring = ringCells(at, r, nx, ny);
    rings = r + 1;
    for (const c of ring) {
      cells.push({ ...c, ring: r });
      for (const id of index.get(cellKey(c)) ?? []) {
        if (exclude.includes(id)) continue;
        const d = drivers[id];
        const distKm = Math.hypot(d.rx - rider.x, d.ry - rider.y);
        checked++;
        found.push({ id, distKm, etaMin: etaMin(distKm) });
      }
    }
    found.sort((a, b) => a.distKm - b.distKm || a.id - b.id);
    // nearest point outside the scanned block, ignoring sides that are already the map edge
    const x0 = (at.cx - r) * size;
    const x1 = (at.cx + r + 1) * size;
    const y0 = (at.cy - r) * size;
    const y1 = (at.cy + r + 1) * size;
    const gaps = [
      x0 > 0 ? rider.x - x0 : Infinity,
      x1 < w ? x1 - rider.x : Infinity,
      y0 > 0 ? rider.y - y0 : Infinity,
      y1 < h ? y1 - rider.y : Infinity,
    ];
    const outside = Math.min(...gaps);
    if (outside === Infinity) break;
    if (found.length >= k && found[k - 1].distKm <= outside) break;
    if (r >= MAX_RING) break;
  }
  return { cells, rings, checked, candidates: found.slice(0, k) };
}

// ---------------------------------------------------------------- formulas for the page

/** How far a driver may be from its last report: up to speed × interval, half that on average. */
export function staleness(reportS: number, kmh = CRUISE_KMH) {
  const mPerS = (kmh * 1000) / (60 * 60);
  return { maxM: mPerS * reportS, avgM: (mPerS * reportS) / 2 };
}

export function fleetLoad(drivers: number, reportS: number, updateBytes: number) {
  const writesPerSec = drivers / reportS;
  return { writesPerSec, bytesPerDay: writesPerSec * updateBytes * 24 * 60 * 60 };
}

export type EstimateInput = {
  drivers: number;
  reportS: number;
  updateBytes: number;
  ridersOnline: number;
  connsPerGateway: number;
  ridesPerDay: number;
  peakFactor: number;
  indexEntryBytes: number;
};

export function estimate(i: EstimateInput) {
  const { writesPerSec, bytesPerDay } = fleetLoad(i.drivers, i.reportS, i.updateBytes);
  const connections = i.drivers + i.ridersOnline;
  const avgRidesPerSec = i.ridesPerDay / (24 * 60 * 60);
  return {
    writesPerSec,
    bytesPerDay,
    ingressMBs: (writesPerSec * i.updateBytes) / 1e6,
    connections,
    gateways: Math.ceil(connections / i.connsPerGateway),
    avgRidesPerSec,
    peakRidesPerSec: avgRidesPerSec * i.peakFactor,
    indexMB: (i.drivers * i.indexEntryBytes) / 1e6,
  };
}

// ---------------------------------------------------------------- the dispatch state machine

export type RideState = "requested" | "offered" | "accepted" | "arriving" | "onTrip" | "completed" | "cancelled";
export const RIDE_STATES: RideState[] = ["requested", "offered", "accepted", "arriving", "onTrip", "completed"];
export type Reply = "accept" | "decline" | "ignore";
export type ClaimMode = "atomic" | "none";

export type Ride = {
  id: number;
  label: "A" | "B";
  rider: XY;
  dest: XY;
  state: RideState;
  visited: RideState[];
  requestedAt: number;
  matchedAt: number | null;
  search: SearchResult | null;
  /** Candidates still to try, best first. */
  queue: number[];
  tried: number[];
  offer: { driverId: number; sentAt: number; respondAt: number; reply: Reply } | null;
  driverId: number | null;
  offers: number;
  declines: number;
  timeouts: number;
  claimFails: number;
  conflicts: number;
  firstReplyUsed: boolean;
  retryAt: number | null;
};

export type Config = { cellKm: number; reportS: number; claim: ClaimMode; firstReply: Reply };
export const DEFAULT_CONFIG: Config = { cellKm: 0.5, reportS: 4, claim: "atomic", firstReply: "accept" };

export type RideSimState = {
  config: Config;
  t: number;
  seed: number;
  drivers: SimDriver[];
  rides: Ride[];
  pin: XY;
  running: boolean;
  log: string[];
  reports: number;
  cellMoves: number;
};

export type PresetName = "basic" | "decline" | "timeout" | "rival" | "noClaim" | "smallCells" | "bigCells" | "stale";

export type RideAction =
  | { type: "tick"; dtMs: number }
  | { type: "advance"; seconds: number }
  | { type: "run"; on: boolean }
  | { type: "config"; patch: Partial<Config> }
  | { type: "pin"; at: XY }
  | { type: "request"; rival: boolean }
  | { type: "cancel"; rideId: number }
  | { type: "reset" }
  | { type: "preset"; name: PresetName };

const SEED = 20261227;
const MAX_LOG = 2;

/** mulberry32 step: returns a number in [0, 1) and the next seed, so the reducer stays pure. */
function rand(seed: number): [number, number] {
  const a = (seed + 0x6d2b79f5) >>> 0;
  let t = a;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return [((t ^ (t >>> 14)) >>> 0) / 4294967296, a];
}

const clampX = (x: number) => Math.min(MAP_W - 0.05, Math.max(0.05, x));
const clampY = (y: number) => Math.min(MAP_H - 0.05, Math.max(0.05, y));

/** A waypoint: 60% near downtown, the rest anywhere. */
function waypoint(seed: number): [XY, number] {
  const [u, s1] = rand(seed);
  const [a, s2] = rand(s1);
  const [b, s] = rand(s2);
  if (u < 0.6) return [{ x: clampX(DOWNTOWN.x + (a - 0.5) * 1.6), y: clampY(DOWNTOWN.y + (b - 0.5) * 1.2) }, s];
  return [{ x: clampX(a * MAP_W), y: clampY(b * MAP_H) }, s];
}

function makeDrivers(reportS: number, seed: number): [SimDriver[], number] {
  let s = seed;
  const out: SimDriver[] = [];
  for (let id = 0; id < DRIVER_COUNT; id++) {
    let p: XY;
    let t: XY;
    [p, s] = waypoint(s);
    [t, s] = waypoint(s);
    out.push({
      id, x: p.x, y: p.y, tx: t.x, ty: t.y, rx: p.x, ry: p.y,
      nextReport: ((id % 10) / 10) * reportS, status: "available", rideId: null, offers: [],
    });
  }
  return [out, s];
}

function build(config: Config, pin: XY = DOWNTOWN): RideSimState {
  const [drivers, seed] = makeDrivers(config.reportS, SEED);
  return { config, t: 0, seed, drivers, rides: [], pin, running: false, log: [], reports: 0, cellMoves: 0 };
}

export const initialRide = (): RideSimState => build(DEFAULT_CONFIG);

const fmtS = (s: number) => `${s.toFixed(1)} s`;
const isActive = (r: Ride) => r.state !== "completed" && r.state !== "cancelled";

/** Mutable working copy for one reducer step. */
type Work = { s: RideSimState; drivers: SimDriver[]; rides: Ride[]; log: string[] };

function say(w: Work, line: string) {
  w.log = [...w.log, `${fmtS(w.s.t)} ${line}`].slice(-MAX_LOG);
}

function setState(ride: Ride, state: RideState) {
  ride.state = state;
  if (!ride.visited.includes(state)) ride.visited = [...ride.visited, state];
}

function releaseOffer(w: Work, ride: Ride, driverId: number) {
  const d = (w.drivers[driverId] = { ...w.drivers[driverId] });
  d.offers = d.offers.filter((id) => id !== ride.id);
  if (d.status === "offered" && d.offers.length === 0) d.status = "available";
}

function runSearch(w: Work, ride: Ride) {
  const idx = buildIndex(w.drivers, w.s.config.cellKm);
  ride.search = searchRing(idx, w.drivers, ride.rider, w.s.config.cellKm, K, ride.tried);
  ride.queue = ride.search.candidates.map((c) => c.id);
}

/** Offer the ride to the next candidate that can be claimed; re-search when the list runs out. */
function offerNext(w: Work, ride: Ride, searched = false) {
  const { claim } = w.s.config;
  while (ride.queue.length > 0) {
    const id = ride.queue[0];
    ride.queue = ride.queue.slice(1);
    const d = w.drivers[id];
    if (claim === "atomic" && d.status !== "available") {
      // compare-and-set available → offered(ride) failed: someone else holds this driver
      ride.claimFails++;
      ride.tried = [...ride.tried, id];
      const holder = w.rides.find((r) => d.offers.includes(r.id) || d.rideId === r.id);
      say(w, `ride ${ride.label}: claim on D${id} failed (held by ride ${holder?.label ?? "?"})`);
      continue;
    }
    let reply: Reply = "accept";
    if (!ride.firstReplyUsed) {
      reply = w.s.config.firstReply;
      ride.firstReplyUsed = true;
    }
    w.drivers[id] = { ...d, status: "offered", offers: [...d.offers, ride.id] };
    ride.offer = { driverId: id, sentAt: w.s.t, respondAt: w.s.t + (reply === "ignore" ? OFFER_TIMEOUT_S : RESPOND_S), reply };
    ride.offers++;
    setState(ride, "offered");
    say(w, `ride ${ride.label}: offer → D${id}`);
    return;
  }
  ride.offer = null;
  if (!searched) {
    runSearch(w, ride);
    offerNext(w, ride, true);
    return;
  }
  ride.state = "requested";
  ride.retryAt = w.s.t + RETRY_S;
  say(w, `ride ${ride.label}: no driver free nearby, retry in ${RETRY_S} s`);
}

function newRide(w: Work, id: number, label: "A" | "B", rider: XY): Ride {
  let dest: XY;
  [dest, w.s.seed] = waypoint(w.s.seed);
  // keep trips short so a whole one fits in a demo: pull the destination to within ~1 km
  const dx = dest.x - rider.x;
  const dy = dest.y - rider.y;
  const len = Math.hypot(dx, dy) || 1;
  const go = Math.min(len, 1);
  const far = { x: clampX(rider.x + (dx / len) * Math.max(go, 0.5)), y: clampY(rider.y + (dy / len) * Math.max(go, 0.5)) };
  return {
    id, label, rider, dest: far, state: "requested", visited: ["requested"], requestedAt: w.s.t, matchedAt: null,
    search: null, queue: [], tried: [], offer: null, driverId: null, offers: 0, declines: 0, timeouts: 0,
    claimFails: 0, conflicts: 0, firstReplyUsed: false, retryAt: null,
  };
}

/** A second rider just beyond the first rider's best driver, so both dispatchers want the same car. */
function rivalSpot(pin: XY, best: Candidate | undefined, drivers: readonly SimDriver[]): XY {
  if (!best) return { x: clampX(pin.x + 0.15), y: clampY(pin.y) };
  const d = drivers[best.id];
  const len = best.distKm || 1;
  const reach = Math.max(0.08, 0.5 * best.distKm);
  return { x: clampX(d.rx + ((d.rx - pin.x) / len) * reach), y: clampY(d.ry + ((d.ry - pin.y) / len) * reach) };
}

function request(s: RideSimState, rival: boolean): RideSimState {
  if (s.rides.some(isActive)) return s;
  const w: Work = { s: { ...s }, drivers: [...s.drivers], rides: [], log: [] };
  const nextId = s.rides.reduce((m, r) => Math.max(m, r.id), 0) + 1;
  const a = newRide(w, nextId, "A", s.pin);
  w.rides.push(a);
  // every search reads the same index snapshot first, as two dispatchers handling requests at once would
  runSearch(w, a);
  if (rival) {
    const b = newRide(w, nextId + 1, "B", rivalSpot(s.pin, a.search!.candidates[0], w.drivers));
    w.rides.push(b);
    runSearch(w, b);
  }
  for (const r of w.rides) {
    say(w, `ride ${r.label}: ${r.search!.cells.length} cells, ${r.search!.candidates.length} candidates`);
    offerNext(w, r, true);
  }
  return { ...w.s, drivers: w.drivers, rides: w.rides, log: w.log };
}

function assign(w: Work, ride: Ride, id: number) {
  const d = w.drivers[id];
  w.drivers[id] = { ...d, status: "arriving", rideId: ride.id, offers: d.offers.filter((r) => r !== ride.id), tx: ride.rider.x, ty: ride.rider.y };
  ride.driverId = id;
  ride.offer = null;
  ride.matchedAt = w.s.t;
  setState(ride, "accepted");
  say(w, `ride ${ride.label}: D${id} accepted after ${fmtS(w.s.t - ride.requestedAt)}`);
}

function resolveOffer(w: Work, ride: Ride) {
  const offer = ride.offer!;
  const id = offer.driverId;
  const d = w.drivers[id];
  if (offer.reply === "accept") {
    if (d.status === "arriving" || d.status === "onTrip") {
      // no claim: the driver already took another ride, so this accept bounces
      ride.conflicts++;
      ride.tried = [...ride.tried, id];
      ride.offer = null;
      say(w, `ride ${ride.label}: D${id} already took ride ${w.rides.find((r) => r.id === d.rideId)?.label ?? "?"}; back to matching`);
      offerNext(w, ride);
      return;
    }
    assign(w, ride, id);
    return;
  }
  if (offer.reply === "decline") ride.declines++;
  else ride.timeouts++;
  say(w, `ride ${ride.label}: D${id} ${offer.reply === "decline" ? "declined" : "timed out"}`);
  releaseOffer(w, ride, id);
  ride.tried = [...ride.tried, id];
  ride.offer = null;
  offerNext(w, ride);
}

function moveToward(d: SimDriver, dt: number): SimDriver {
  const dx = d.tx - d.x;
  const dy = d.ty - d.y;
  const dist = Math.hypot(dx, dy);
  const step = CRUISE_KM_S * dt;
  if (dist <= step) return { ...d, x: d.tx, y: d.ty };
  return { ...d, x: d.x + (dx / dist) * step, y: d.y + (dy / dist) * step };
}

/** One small step of sim time. */
function step(s: RideSimState, dt: number): RideSimState {
  const w: Work = { s: { ...s, t: s.t + dt }, drivers: [...s.drivers], rides: s.rides.map((r) => ({ ...r })), log: s.log };
  const { cellKm, reportS } = w.s.config;
  let reports = s.reports;
  let cellMoves = s.cellMoves;

  // drivers move and report
  for (let i = 0; i < w.drivers.length; i++) {
    let d = moveToward(w.drivers[i], dt);
    if ((d.status === "available" || d.status === "offered") && d.x === d.tx && d.y === d.ty) {
      let t: XY;
      [t, w.s.seed] = waypoint(w.s.seed);
      d = { ...d, tx: t.x, ty: t.y };
    }
    while (w.s.t >= d.nextReport) {
      const before = cellKey(cellOf({ x: d.rx, y: d.ry }, cellKm));
      const after = cellKey(cellOf(d, cellKm));
      if (before !== after) cellMoves++;
      d = { ...d, rx: d.x, ry: d.y, nextReport: d.nextReport + reportS };
      reports++;
    }
    w.drivers[i] = d;
  }

  for (const ride of w.rides) {
    if (ride.state === "accepted") setState(ride, "arriving");
    if (ride.offer && w.s.t >= ride.offer.respondAt) resolveOffer(w, ride);
    else if (ride.state === "requested" && ride.retryAt !== null && w.s.t >= ride.retryAt) {
      ride.retryAt = null;
      offerNext(w, ride);
    }
    if (ride.driverId === null) continue;
    const d = w.drivers[ride.driverId];
    if (ride.state === "arriving" && Math.hypot(d.x - ride.rider.x, d.y - ride.rider.y) <= PICKUP_KM) {
      w.drivers[d.id] = { ...d, status: "onTrip", tx: ride.dest.x, ty: ride.dest.y };
      setState(ride, "onTrip");
      say(w, `ride ${ride.label}: picked up`);
    } else if (ride.state === "onTrip" && d.x === ride.dest.x && d.y === ride.dest.y) {
      w.drivers[d.id] = { ...d, status: "available", rideId: null, rx: d.x, ry: d.y };
      setState(ride, "completed");
      say(w, `ride ${ride.label}: completed`);
    }
  }
  return { ...w.s, drivers: w.drivers, rides: w.rides, log: w.log, reports, cellMoves };
}

const MAX_STEP_S = 0.25;

function advance(s: RideSimState, seconds: number): RideSimState {
  let out = s;
  let left = seconds;
  while (left > 1e-9) {
    const dt = Math.min(MAX_STEP_S, left);
    out = step(out, dt);
    left -= dt;
  }
  return out;
}

function cancel(s: RideSimState, rideId: number): RideSimState {
  const w: Work = { s: { ...s }, drivers: [...s.drivers], rides: s.rides.map((r) => ({ ...r })), log: s.log };
  const ride = w.rides.find((r) => r.id === rideId);
  if (!ride || !isActive(ride) || ride.state === "onTrip") return s;
  if (ride.offer) releaseOffer(w, ride, ride.offer.driverId);
  if (ride.driverId !== null) {
    const d = w.drivers[ride.driverId];
    w.drivers[d.id] = { ...d, status: d.offers.length ? "offered" : "available", rideId: null };
  }
  ride.offer = null;
  setState(ride, "cancelled");
  say(w, `ride ${ride.label}: cancelled by the rider`);
  return { ...w.s, drivers: w.drivers, rides: w.rides, log: w.log };
}

const SUBURB = { x: 0.6, y: 0.5 };

function preset(name: PresetName): RideSimState {
  const go = (patch: Partial<Config>, rival = false, pin: XY = DOWNTOWN) =>
    ({ ...request(build({ ...DEFAULT_CONFIG, ...patch }, pin), rival), running: true });
  switch (name) {
    case "basic": return go({});
    case "decline": return go({ firstReply: "decline" });
    case "timeout": return go({ firstReply: "ignore" });
    case "rival": return go({}, true);
    case "noClaim": return go({ claim: "none" }, true);
    case "smallCells": return go({ cellKm: 0.25 }, false, SUBURB);
    case "bigCells": return go({ cellKm: 1 }, false, SUBURB);
    case "stale": return { ...build({ ...DEFAULT_CONFIG, reportS: 10 }), running: true };
  }
}

export function rideReducer(s: RideSimState, a: RideAction): RideSimState {
  switch (a.type) {
    case "tick": return s.running ? advance(s, (Math.min(a.dtMs, 100) / 1000) * TIME_SCALE) : s;
    case "advance": return advance(s, a.seconds);
    case "run": return { ...s, running: a.on };
    case "config": {
      const config = { ...s.config, ...a.patch };
      // a new cell size or claim mode starts a fresh city; a new report interval keeps the drivers
      if (a.patch.reportS !== undefined && Object.keys(a.patch).length === 1) {
        return { ...s, config, drivers: s.drivers.map((d) => ({ ...d, nextReport: s.t + ((d.id % 10) / 10) * config.reportS })) };
      }
      if (a.patch.firstReply !== undefined && Object.keys(a.patch).length === 1) return { ...s, config };
      return { ...build(config, s.pin), running: s.running };
    }
    case "pin": {
      if (s.rides.some(isActive)) return s;
      return { ...s, pin: { x: clampX(a.at.x), y: clampY(a.at.y) } };
    }
    case "request": return { ...request(s, a.rival), running: true };
    case "cancel": return cancel(s, a.rideId);
    case "reset": return { ...build(s.config), running: false };
    case "preset": return preset(a.name);
  }
}

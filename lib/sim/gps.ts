/**
 * The arithmetic behind a GPS fix, flattened to 2D: pseudoranges (true range plus the receiver's
 * clock error times c), an iterative least-squares (Gauss-Newton) solve for position and clock
 * bias, dilution of precision from the geometry matrix, and the relativistic rate offset of the
 * satellite clocks. Distances are in km, times in µs; the speed of light is the real one.
 */

/** Speed of light in km per µs (exact by definition of the metre). */
export const C_KM_PER_US = 0.299792458;

export type Point = { x: number; y: number };
export type Satellite = Point & { id: string };

/** The map the sim draws, in km (illustrative scale). */
export const MAP_WIDTH = 100;
export const MAP_HEIGHT = 80;
const CENTRE: Point = { x: MAP_WIDTH / 2, y: MAP_HEIGHT / 2 };
/** Satellites sit on an ellipse just inside the map's edge. */
const SKY_RX = 46;
const SKY_RY = 36;

function onSky(id: string, degrees: number): Satellite {
  const a = (degrees * Math.PI) / 180;
  return { id, x: round3(CENTRE.x + SKY_RX * Math.cos(a)), y: round3(CENTRE.y - SKY_RY * Math.sin(a)) };
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

/**
 * Six satellites around the map. G1 to G3 are spread around it; G4 to G6 sit close together on
 * one side, so picking only those gives bunched geometry. Positions are illustrative.
 */
export const SATELLITES: Satellite[] = [
  onSky("G1", 150),
  onSky("G2", 270),
  onSky("G3", 30),
  onSky("G4", 60),
  onSky("G5", 78),
  onSky("G6", 96),
];

export function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/** Range error caused by a receiver clock bias: c·Δt. */
export function rangeErrorKm(biasUs: number): number {
  return C_KM_PER_US * biasUs;
}

/**
 * What the receiver measures for each satellite: (its receive time − the send time) × c. Its own
 * clock is off by `biasUs`, so every range carries the same c·Δt, plus any per-satellite noise (km).
 */
export function pseudoranges(sats: readonly Satellite[], receiver: Point, biasUs: number, noiseKm: readonly number[] = []): number[] {
  return sats.map((s, i) => distance(s, receiver) + rangeErrorKm(biasUs) + (noiseKm[i] ?? 0));
}

export type Solution =
  | { status: "ok"; position: Point; biasUs: number; residuals: number[]; iterations: number }
  | { status: "underdetermined"; have: number; need: number }
  | { status: "singular" }
  | { status: "diverged" };

/** Unknowns in 2D: x, y and the clock bias. */
const UNKNOWNS = 3;
const MAX_ITERATIONS = 30;
const CONVERGED_KM = 1e-10;
/** Below this determinant (relative to the matrix scale) the normal equations have no unique answer. */
const SINGULAR = 1e-9;

/**
 * Solves for position and clock bias from pseudoranges by Gauss-Newton: linearise the range
 * equations around the current guess (the geometry matrix H, one row per satellite:
 * [−unit vector to the satellite, 1]), solve the normal equations HᵀH·δ = Hᵀ·residual, step, repeat.
 * The same method real receivers use, with one more coordinate.
 */
export function solvePosition(sats: readonly Satellite[], rho: readonly number[], initial: Point = CENTRE): Solution {
  if (rho.length !== sats.length) throw new Error(`need one range per satellite: ${sats.length} satellites, ${rho.length} ranges`);
  if (sats.length < UNKNOWNS) return { status: "underdetermined", have: sats.length, need: UNKNOWNS };

  let x = initial.x;
  let y = initial.y;
  let cb = 0; // clock bias as a range, km
  for (let iteration = 1; iteration <= MAX_ITERATIONS; iteration++) {
    const rows = geometryRows(sats, { x, y });
    if (!rows) return { status: "singular" };
    const residual = sats.map((s, i) => rho[i] - (distance(s, { x, y }) + cb));
    const step = solveNormal(rows, residual);
    if (!step) return { status: "singular" };
    x += step[0];
    y += step[1];
    cb += step[2];
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(cb)) return { status: "diverged" };
    if (Math.hypot(step[0], step[1], step[2]) < CONVERGED_KM) {
      const residuals = sats.map((s, i) => rho[i] - (distance(s, { x, y }) + cb));
      return { status: "ok", position: { x, y }, biasUs: cb / C_KM_PER_US, residuals, iterations: iteration };
    }
  }
  return { status: "diverged" };
}

/** Rows of H at a point: the derivative of each pseudorange with respect to (x, y, c·Δt). */
function geometryRows(sats: readonly Satellite[], at: Point): number[][] | null {
  const rows: number[][] = [];
  for (const s of sats) {
    const d = distance(s, at);
    if (d === 0) return null;
    rows.push([(at.x - s.x) / d, (at.y - s.y) / d, 1]);
  }
  return rows;
}

function normalMatrix(rows: number[][]): number[][] {
  const n = rows[0].length;
  const m = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  for (const r of rows) for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) m[i][j] += r[i] * r[j];
  return m;
}

function inverse3(m: number[][]): number[][] | null {
  const [[a, b, c], [d, e, f], [g, h, k]] = m;
  const A = e * k - f * h;
  const B = -(d * k - f * g);
  const C = d * h - e * g;
  const det = a * A + b * B + c * C;
  const scale = Math.max(...m.flat().map(Math.abs), 1);
  if (Math.abs(det) < SINGULAR * scale ** 3) return null;
  return [
    [A / det, -(b * k - c * h) / det, (b * f - c * e) / det],
    [B / det, (a * k - c * g) / det, -(a * f - c * d) / det],
    [C / det, -(a * h - b * g) / det, (a * e - b * d) / det],
  ];
}

function solveNormal(rows: number[][], residual: number[]): number[] | null {
  const inv = inverse3(normalMatrix(rows));
  if (!inv) return null;
  const hty = [0, 0, 0];
  rows.forEach((r, k) => r.forEach((v, i) => (hty[i] += v * residual[k])));
  return inv.map((row) => row.reduce((sum, v, j) => sum + v * hty[j], 0));
}

export type Dop = {
  /** Geometric: position and time together. */
  gdop: number;
  /** Horizontal: the two map coordinates (PDOP in 3D adds the vertical). */
  hdop: number;
  /** Time: how much range noise turns into clock-bias error. */
  tdop: number;
};

/**
 * Dilution of precision: the square roots of the diagonal of (HᵀH)⁻¹, with H built at `at`.
 * Multiply by the range error (σ) for the expected position or time error. Null when there are
 * fewer satellites than unknowns, or the geometry has no unique answer.
 */
export function dilutionOfPrecision(sats: readonly Satellite[], at: Point): Dop | null {
  if (sats.length < UNKNOWNS) return null;
  const rows = geometryRows(sats, at);
  if (!rows) return null;
  const q = inverse3(normalMatrix(rows));
  if (!q) return null;
  const hdop = Math.sqrt(q[0][0] + q[1][1]);
  const tdop = Math.sqrt(q[2][2]);
  return { gdop: Math.sqrt(q[0][0] + q[1][1] + q[2][2]), hdop, tdop };
}

/** The points where two circles cross: two, one (touching) or none. */
export function circleIntersections(c1: Point, r1: number, c2: Point, r2: number): Point[] {
  const d = distance(c1, c2);
  if (d === 0 || d > r1 + r2 + 1e-12 || d < Math.abs(r1 - r2) - 1e-12) return [];
  const a = (r1 * r1 - r2 * r2 + d * d) / (2 * d);
  const h2 = r1 * r1 - a * a;
  const mx = c1.x + (a * (c2.x - c1.x)) / d;
  const my = c1.y + (a * (c2.y - c1.y)) / d;
  if (h2 <= 1e-12) return [{ x: mx, y: my }];
  const h = Math.sqrt(h2);
  const ox = (-(c2.y - c1.y) * h) / d;
  const oy = ((c2.x - c1.x) * h) / d;
  return [
    { x: mx + ox, y: my + oy },
    { x: mx - ox, y: my - oy },
  ];
}

/** Repeatable Gaussian noise (km): mulberry32 for uniforms, Box-Muller for the bell curve. */
export function gaussianNoise(count: number, sigmaKm: number, seed: number): number[] {
  if (sigmaKm === 0) return new Array<number>(count).fill(0);
  let t = seed >>> 0;
  const uniform = () => {
    t = (t + 0x6d2b79f5) >>> 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
  return Array.from({ length: count }, () => {
    const u = Math.max(uniform(), Number.EPSILON);
    const v = uniform();
    return sigmaKm * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  });
}

/* ---------- Relativity (Ashby, Living Reviews in Relativity 6, 2003; IS-GPS-200 §3.3.1.1) ---------- */

/** Earth's gravitational constant μ, m³/s² (the WGS 84 value IS-GPS-200 uses). */
const GM = 3.986005e14;
const C_M_PER_S = 299_792_458;
/** Nominal semi-major axis of a GPS orbit, m (Ashby). */
const ORBIT_A_M = 26_561_750;
/** Earth's potential on the geoid, gravity plus rotation, divided by c² (Ashby). */
const GEOID_POTENTIAL_OVER_C2 = -6.96927e-10;
const SECONDS_PER_DAY = 24 * 60 * 60;
/** The satellites' fundamental clock frequency before the relativistic offset, MHz. */
export const GPS_FUNDAMENTAL_MHZ = 10.23;
/** IS-GPS-200's specified clock rate offset Δf/f. */
export const RELATIVISTIC_OFFSET = -4.4647e-10;

export type RelativityPerDay = {
  /** Time dilation from orbital speed (v² = GM/a): the satellite clock runs slow. */
  specialUs: number;
  /** Weaker gravity up there, against the geoid potential (which includes the ground clock's own rotation): runs fast. */
  generalUs: number;
  netUs: number;
  /** Net rate as a fraction: how much faster than a ground clock. */
  fractional: number;
  /** The range error that rate would add per day if nobody corrected it. */
  rangeKmPerDay: number;
};

/** How far a GPS satellite clock would drift from a ground clock in one day, uncorrected (circular orbit). */
export function relativityPerDay(): RelativityPerDay {
  const c2 = C_M_PER_S * C_M_PER_S;
  const special = -GM / (2 * ORBIT_A_M * c2);
  const general = -GM / (ORBIT_A_M * c2) - GEOID_POTENTIAL_OVER_C2;
  const fractional = special + general;
  const toUs = (f: number) => f * SECONDS_PER_DAY * 1e6;
  return {
    specialUs: toUs(special),
    generalUs: toUs(general),
    netUs: toUs(fractional),
    fractional,
    rangeKmPerDay: rangeErrorKm(toUs(fractional)),
  };
}

/** The frequency the satellite clock is set to on the ground so it ticks at 10.23 MHz in orbit. */
export function factoryFrequencyMhz(): number {
  return GPS_FUNDAMENTAL_MHZ * (1 + RELATIVISTIC_OFFSET);
}

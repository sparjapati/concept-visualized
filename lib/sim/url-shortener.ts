/**
 * URL shortener: base62 codes, four ways to generate them (hash, global counter, leased ID
 * ranges, random), the collision maths behind the hash and random ones, the redirect read path
 * with a cache under Zipf popularity, and the back-of-the-envelope estimate.
 *
 * Everything here is pure and synchronous: SHA-256 is implemented below (FIPS 180-4) so the sim
 * can hash in a render without Web Crypto's async API.
 */

// ---------------------------------------------------------------- base62

/** Digits, then lowercase, then uppercase: 62 characters that are safe in a URL path. */
export const ALPHABET = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";
const BASE = BigInt(62);

export function encodeBase62(n: bigint): string {
  if (n < BigInt(0)) throw new Error("negative");
  if (n === BigInt(0)) return ALPHABET[0];
  let out = "";
  while (n > BigInt(0)) {
    out = ALPHABET[Number(n % BASE)] + out;
    n /= BASE;
  }
  return out;
}

export function decodeBase62(s: string): bigint {
  let n = BigInt(0);
  for (const ch of s) {
    const d = ALPHABET.indexOf(ch);
    if (d < 0) throw new Error(`not a base62 character: ${ch}`);
    n = n * BASE + BigInt(d);
  }
  return n;
}

/** Number of distinct k-character codes: 62^k (exact up to k = 8, a close float beyond). */
export function keySpace(k: number): number {
  return 62 ** k;
}

/** Shortest code length whose key space holds `total` codes. */
export function codeLengthFor(total: number): number {
  let k = 1;
  while (keySpace(k) < total) k++;
  return k;
}

/** Birthday bound: chance that n random codes drawn from N contain at least one repeat, 1 − e^(−n²/2N). */
export function birthdayCollision(n: number, N: number): number {
  return -Math.expm1(-(n * n) / (2 * N));
}

/** Expected tries to find a free code when n of N are taken: a geometric distribution, N / (N − n). */
export function expectedAttempts(n: number, N: number): number {
  return n >= N ? Infinity : N / (N - n);
}

// ---------------------------------------------------------------- SHA-256 (FIPS 180-4)

const K256 = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

export function sha256(message: string): Uint8Array {
  const data = new TextEncoder().encode(message);
  const bitLength = data.length * 8;
  const padded = new Uint8Array(Math.ceil((data.length + 9) / 64) * 64);
  padded.set(data);
  padded[data.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(padded.length - 8, Math.floor(bitLength / 2 ** 32));
  view.setUint32(padded.length - 4, bitLength >>> 0);

  const h = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
  const w = new Uint32Array(64);
  const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));
  for (let off = 0; off < padded.length; off += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(off + i * 4);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, hh] = h;
    for (let i = 0; i < 64; i++) {
      const t1 = (hh + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + K256[i] + w[i]) >>> 0;
      const t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
      hh = g;
      g = f;
      f = e;
      e = (d + t1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (t1 + t2) >>> 0;
    }
    h[0] += a; h[1] += b; h[2] += c; h[3] += d; h[4] += e; h[5] += f; h[6] += g; h[7] += hh;
  }
  const out = new Uint8Array(32);
  const outView = new DataView(out.buffer);
  h.forEach((v, i) => outView.setUint32(i * 4, v));
  return out;
}

export function sha256Hex(message: string): string {
  return Array.from(sha256(message), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** The first 8 bytes of SHA-256 as an unsigned 64-bit integer. */
function hash64(message: string): bigint {
  const bytes = sha256(message);
  let n = BigInt(0);
  for (let i = 0; i < 8; i++) n = (n << BigInt(8)) | BigInt(bytes[i]);
  return n;
}

/**
 * Hash strategy: SHA-256 of the URL (plus a retry salt after a collision), first 64 bits reduced
 * modulo 62^k and written as k base62 characters.
 */
export function hashCode(url: string, k: number, salt: number): string {
  const n = hash64(salt === 0 ? url : `${url}#${salt}`) % BASE ** BigInt(k);
  return encodeBase62(n).padStart(k, ALPHABET[0]);
}

// ---------------------------------------------------------------- generation sim

export type Strategy = "hash" | "counter" | "range" | "random";

/** IDs a server leases from the coordinator at a time (illustrative; real systems pick thousands to millions). */
export const BLOCK_SIZE = 1000;
export const SERVERS = 3;
/** Retries before the generator reports the key space as too full. */
export const MAX_ATTEMPTS = 100;
const ISSUED_SHOWN = 6;

export type Issued = {
  code: string;
  attempts: number;
  /** Which app server issued it (range strategy). */
  server?: number;
  /** The integer the code encodes (counter and range strategies). */
  id?: number;
  /** The code is longer than k: the counter has outgrown the key space at that length. */
  overflow?: boolean;
  failed?: boolean;
  /** The demo URL that was shortened (hash and random strategies). */
  url?: string;
};

export type Lease = { next: number; end: number } | null;

export type CodesState = {
  strategy: Strategy;
  k: number;
  /** log10 of the URLs already stored, so one slider spans hundreds to a trillion. */
  logN: number;
  /** Newest first. */
  issued: Issued[];
  /** Generate presses since the inputs last changed (drives the demo URL and round-robin). */
  turn: number;
  totalAttempts: number;
  rng: number;
  servers: Lease[];
  leases: number;
  wasted: number;
};

export const initialCodes: CodesState = {
  strategy: "hash",
  k: 4,
  logN: 6.5,
  issued: [],
  turn: 0,
  totalAttempts: 0,
  rng: 42,
  servers: Array<Lease>(SERVERS).fill(null),
  leases: 0,
  wasted: 0,
};

export type CodesAction =
  | { type: "set"; strategy?: Strategy; k?: number; logN?: number }
  | { type: "generate" }
  | { type: "restart"; server: number }
  | { type: "reset" };

export function storedCount(s: Pick<CodesState, "logN">): number {
  return Math.round(10 ** s.logN);
}

/**
 * Whether a code is already taken by one of the n stored URLs. The stored set is modelled, not
 * kept: each code counts as taken with probability n / N, decided by hashing the code, so the same
 * code always gets the same answer and the retry rate matches a real table at that fill level.
 */
export function isTaken(code: string, n: number, N: number): boolean {
  const u = Number(hash64(`taken:${code}`) >> BigInt(11)) / 2 ** 53;
  return u < n / N;
}

/** mulberry32: a small seeded PRNG so random codes are reproducible in tests. */
function nextRandom(state: number): [number, number] {
  const s = (state + 0x6d2b79f5) >>> 0;
  let t = s;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return [((t ^ (t >>> 14)) >>> 0) / 2 ** 32, s];
}

export function demoUrl(turn: number): string {
  return `https://example.com/articles/${1000 + turn * 37}`;
}

function idCode(id: number, k: number): Pick<Issued, "code" | "overflow"> {
  const code = encodeBase62(BigInt(id)).padStart(k, ALPHABET[0]);
  return { code, overflow: code.length > k };
}

function push(s: CodesState, item: Issued, attempts: number, patch: Partial<CodesState> = {}): CodesState {
  return {
    ...s,
    ...patch,
    issued: [item, ...s.issued].slice(0, ISSUED_SHOWN),
    turn: s.turn + 1,
    totalAttempts: s.totalAttempts + attempts,
  };
}

export function generate(s: CodesState): CodesState {
  const n = storedCount(s);
  const N = keySpace(s.k);

  if (s.strategy === "counter") {
    // One shared counter: the next code is simply the next integer after the stored ones.
    return push(s, { ...idCode(n + s.turn, s.k), id: n + s.turn, attempts: 1 }, 1);
  }

  if (s.strategy === "range") {
    // A load balancer sends writes round-robin; each server spends its leased block locally.
    const server = s.turn % SERVERS;
    const servers = [...s.servers];
    let leases = s.leases;
    let lease = servers[server];
    if (!lease || lease.next >= lease.end) {
      const start = n + leases * BLOCK_SIZE;
      lease = { next: start, end: start + BLOCK_SIZE };
      leases++;
    }
    const id = lease.next;
    servers[server] = { ...lease, next: id + 1 };
    return push(s, { ...idCode(id, s.k), id, server, attempts: 1 }, 1, { servers, leases });
  }

  const url = demoUrl(s.turn);
  if (n >= N) return push(s, { code: "", url, attempts: 0, failed: true }, 0);
  let rng = s.rng;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    let code: string;
    if (s.strategy === "hash") {
      code = hashCode(url, s.k, attempt - 1);
    } else {
      code = "";
      for (let i = 0; i < s.k; i++) {
        const [u, next] = nextRandom(rng);
        rng = next;
        code += ALPHABET[Math.floor(u * 62)];
      }
    }
    if (!isTaken(code, n, N)) return push(s, { code, url, attempts: attempt }, attempt, { rng });
  }
  return push(s, { code: "", url, attempts: MAX_ATTEMPTS, failed: true }, MAX_ATTEMPTS, { rng });
}

function fresh(s: CodesState): CodesState {
  return { ...s, issued: [], turn: 0, totalAttempts: 0, servers: initialCodes.servers, leases: 0, wasted: 0 };
}

export function reduceCodes(s: CodesState, a: CodesAction): CodesState {
  switch (a.type) {
    case "generate":
      return generate(s);
    case "restart": {
      const lease = s.servers[a.server];
      if (!lease) return s;
      const servers = [...s.servers];
      servers[a.server] = null;
      return { ...s, servers, wasted: s.wasted + (lease.end - lease.next) };
    }
    case "set": {
      return fresh({
        ...s,
        strategy: a.strategy ?? s.strategy,
        k: a.k ?? s.k,
        logN: a.logN ?? s.logN,
      });
    }
    case "reset":
      return initialCodes;
  }
}

// ---------------------------------------------------------------- read path

/** Active links in the read-path model (illustrative). */
export const CATALOGUE = 100_000;

const harmonicCache = new Map<string, number>();
/** Generalized harmonic number H(m, s) = Σ_{i=1..m} 1 / i^s. */
export function harmonic(m: number, s: number): number {
  const key = `${m}:${s}`;
  const hit = harmonicCache.get(key);
  if (hit !== undefined) return hit;
  let sum = 0;
  for (let i = 1; i <= m; i++) sum += 1 / i ** s;
  harmonicCache.set(key, sum);
  return sum;
}

/** Share of requests that hit a cache holding the `cached` most popular of `total` links when popularity follows Zipf(s). */
export function zipfHitRatio(cached: number, total: number, s: number): number {
  return harmonic(Math.min(cached, total), s) / harmonic(total, s);
}

export type RedirectStatus = "302" | "301" | "301-no-store";

export type RedirectInput = {
  visitors: number;
  clicksPerVisitor: number;
  status: RedirectStatus;
  /** Cache size as a percentage of CATALOGUE. */
  cachedPct: number;
  /** Zipf exponent. */
  skew: number;
};

/**
 * Where a day's clicks go. A 302 (and a 301 sent with Cache-Control: no-store) sends every click
 * to the service. A 301 without cache headers is heuristically cacheable (RFC 9110 §15.4.2), so the
 * model assumes each browser reuses it for the rest of the period: only its first click arrives.
 */
export function redirectTraffic(input: RedirectInput) {
  const clicks = input.visitors * input.clicksPerVisitor;
  const reachServer = input.status === "301" ? input.visitors : clicks;
  const hitRatio = zipfHitRatio(Math.round((CATALOGUE * input.cachedPct) / 100), CATALOGUE, input.skew);
  const cacheHits = Math.round(reachServer * hitRatio);
  return {
    clicks,
    reachServer,
    hitRatio,
    cacheHits,
    dbReads: reachServer - cacheHits,
    /** Clicks the click counter never sees. */
    uncounted: clicks - reachServer,
  };
}

// ---------------------------------------------------------------- estimate

const SECONDS_PER_MONTH = 30 * 24 * 60 * 60;

export type EstimateInput = { newPerMonth: number; readWrite: number; recordBytes: number; years: number };

export function estimate(input: EstimateInput) {
  const writesPerSec = input.newPerMonth / SECONDS_PER_MONTH;
  const totalUrls = input.newPerMonth * 12 * input.years;
  const minK = codeLengthFor(totalUrls);
  return {
    writesPerSec,
    readsPerSec: writesPerSec * input.readWrite,
    totalUrls,
    storageBytes: totalUrls * input.recordBytes,
    minK,
    loadAtMinK: totalUrls / keySpace(minK),
    loadAtNextK: totalUrls / keySpace(minK + 1),
  };
}

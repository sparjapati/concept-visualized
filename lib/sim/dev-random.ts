/**
 * Pure model of the Linux random-number story: entropy sources credit a pool, the kernel CSPRNG
 * is seeded once the pool is ready, and the three front doors (getrandom, /dev/random,
 * /dev/urandom) differ only in what they do BEFORE that moment. Rates are illustrative, not
 * measurements of any real machine.
 */

export type Era = "legacy" | "modern";
export type Profile = "busy" | "idle" | "embedded";
export type Api = "getrandom" | "dev-random" | "dev-urandom";

export const ERAS: Era[] = ["legacy", "modern"];
export const PROFILES: Profile[] = ["busy", "idle", "embedded"];
export const APIS: Api[] = ["getrandom", "dev-random", "dev-urandom"];

/** Bits the pool must be credited with before the CSPRNG is seeded: 128 before the 5.18 rework, 256 after. */
export const READY_BITS: Record<Era, number> = { legacy: 128, modern: 256 };
/** Illustrative bits credited per second by interrupt timing and by disk/network timing. */
export const PROFILE_RATES: Record<Profile, { interrupts: number; storageNet: number }> = {
  busy: { interrupts: 60, storageNet: 40 },
  idle: { interrupts: 6, storageNet: 2 },
  embedded: { interrupts: 1, storageNet: 0 },
};
/** The CPU timing-jitter fallback modern kernels can fall back on (illustrative bits/s). */
export const JITTER_RATE = 100;
/** What a trusted RDSEED/RDRAND credits at boot. */
export const CPU_RNG_BITS = 256;

export type BootConfig = { era: Era; profile: Profile; cpuRng: boolean };

export function creditRate(c: BootConfig): number {
  const p = PROFILE_RATES[c.profile];
  return p.interrupts + p.storageNet + (c.era === "modern" ? JITTER_RATE : 0);
}

/** Bits credited to the pool `t` seconds after boot. */
export function creditedBits(c: BootConfig, t: number): number {
  return (c.cpuRng ? CPU_RNG_BITS : 0) + creditRate(c) * t;
}

/** Seconds after boot when the CSPRNG is seeded (Infinity if nothing ever credits the pool). */
export function readyAt(c: BootConfig): number {
  const need = READY_BITS[c.era] - (c.cpuRng ? CPU_RNG_BITS : 0);
  if (need <= 0) return 0;
  const rate = creditRate(c);
  return rate > 0 ? need / rate : Infinity;
}

export type ReadState = "ok" | "blocked" | "predictable";
export type ReadResult = { state: ReadState; waitsUntil: number | null };

/** What a read at time `t` sees. Only the pre-seeding behaviour differs between the three APIs. */
export function read(c: BootConfig, api: Api, t: number): ReadResult {
  const ready = readyAt(c);
  if (t >= ready) return { state: "ok", waitsUntil: null };
  if (api === "dev-urandom") return { state: "predictable", waitsUntil: null };
  return { state: "blocked", waitsUntil: ready };
}

/** 32-bit mixing hash (mulberry32 step), enough to give each state a stable, repeatable byte stream. */
export function mix32(x: number): number {
  let t = (x + 0x6d2b79f5) | 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return (t ^ (t >>> 14)) >>> 0;
}

/** `n` hex bytes from a deterministic stream seeded with `seed` (a stand-in for the CSPRNG's output). */
export function hexStream(seed: number, n: number): string {
  let s = seed >>> 0;
  let out = "";
  for (let i = 0; i < n; i++) {
    s = mix32(s);
    out += (s & 0xff).toString(16).padStart(2, "0");
  }
  return out;
}

/** The seed a not-yet-initialised generator effectively has: only what is knowable at that second of boot. */
export function unseededSeed(t: number): number {
  return mix32(Math.floor(t));
}

// ---- The depletion myth -------------------------------------------------------------------

export type Pool = { bits: number; served: number; blockedReads: number };

/**
 * Read `bytes` from /dev/random. Legacy kernels (<5.6) debit the entropy estimate by 8 bits per
 * byte and block when it can't cover the request; modern kernels never debit it once seeded.
 */
export function readDevRandom(era: Era, pool: Pool, bytes: number): { pool: Pool; blocked: boolean } {
  const cost = bytes * 8;
  if (era === "modern") return { pool: { ...pool, served: pool.served + bytes }, blocked: false };
  if (pool.bits < cost) return { pool: { ...pool, blockedReads: pool.blockedReads + 1 }, blocked: true };
  return { pool: { bits: pool.bits - cost, served: pool.served + bytes, blockedReads: pool.blockedReads }, blocked: false };
}

export const DEPLETION_START_BITS = 512;
export const DEPLETION_REFILL_BITS = 100;

// ---- A non-cryptographic PRNG: java.util.Random ------------------------------------------

// BigInt() calls rather than 123n literals: the project's TS target predates ES2020 literals.
const B = BigInt;
const MASK48 = B(2) ** B(48) - B(1);
const MULT = B("0x5deece66d");
const INC = B(11);
const SIXTEEN = B(16);

const step = (s: bigint): bigint => (s * MULT + INC) & MASK48;
const toInt = (s: bigint): number => Number(BigInt.asIntN(32, s >> SIXTEEN));

/** The first `n` outputs of `new java.util.Random(seed).nextInt()`. */
export function javaRandomInts(seed: number, n: number): number[] {
  let s = (BigInt(seed) ^ MULT) & MASK48;
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    s = step(s);
    out.push(toInt(s));
  }
  return out;
}

/**
 * Every internal 48-bit state consistent with having observed `outputs`. Each output reveals the
 * state's top 32 bits, so the first leaves only 2^16 candidates, and the second almost always
 * leaves exactly one.
 */
export function consistentStates(outputs: readonly number[]): bigint[] {
  if (outputs.length === 0) return [];
  const high = BigInt.asUintN(32, BigInt(outputs[0])) << SIXTEEN;
  const found: bigint[] = [];
  for (let lowN = 0; lowN < 65536; lowN++) {
    const low = B(lowN);
    let s = high | low;
    let ok = true;
    for (let i = 1; i < outputs.length; i++) {
      s = step(s);
      if (toInt(s) !== outputs[i]) {
        ok = false;
        break;
      }
    }
    if (ok) found.push(high | low);
  }
  return found;
}

/** Predict the next `n` outputs after `outputs`, from the first surviving candidate state (null if none). */
export function predictNext(outputs: readonly number[], n: number): number[] | null {
  const [state] = consistentStates(outputs);
  if (state === undefined) return null;
  let s = state;
  for (let i = 1; i < outputs.length; i++) s = step(s);
  const next: number[] = [];
  for (let i = 0; i < n; i++) {
    s = step(s);
    next.push(toInt(s));
  }
  return next;
}

// ---- Cloned VM, same RNG state -------------------------------------------------------------

/** Tokens a VM produces from RNG state `state`: the same state always yields the same tokens. */
export function tokens(state: number, n: number): string[] {
  return Array.from({ length: n }, (_, i) => hexStream(mix32(state + i + 1), 4));
}

/** A clone starts with its source's state; `reseeded` mixes in fresh entropy (vmgenid, virtio-rng) before it hands out anything. */
export function cloneState(sourceState: number, reseeded: boolean, freshEntropy: number): number {
  return reseeded ? mix32(sourceState ^ freshEntropy) : sourceState;
}

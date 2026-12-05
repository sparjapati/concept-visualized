import { describe, expect, it } from "vitest";
import {
  DEPLETION_START_BITS,
  READY_BITS,
  cloneState,
  consistentStates,
  creditedBits,
  javaRandomInts,
  predictNext,
  read,
  readDevRandom,
  readyAt,
  tokens,
  type BootConfig,
} from "@/lib/sim/dev-random";

const cfg = (over: Partial<BootConfig>): BootConfig => ({ era: "modern", profile: "busy", cpuRng: false, ...over });

describe("readyAt", () => {
  it("is instant when a trusted CPU RNG covers the threshold", () => {
    expect(readyAt(cfg({ cpuRng: true }))).toBe(0);
    expect(readyAt(cfg({ cpuRng: true, era: "legacy" }))).toBe(0);
  });

  it("scales with the credit rate: modern busy = 256 bits / 200 bits/s", () => {
    expect(readyAt(cfg({}))).toBeCloseTo(256 / 200);
    expect(creditedBits(cfg({}), 1)).toBe(200);
  });

  it("makes an embedded first boot on a legacy kernel wait 128 s, and a modern one about 2.5 s", () => {
    expect(readyAt(cfg({ profile: "embedded", era: "legacy" }))).toBe(128);
    expect(readyAt(cfg({ profile: "embedded", era: "modern" }))).toBeCloseTo(256 / 101);
  });

  it("uses the 128-bit threshold on legacy kernels", () => {
    expect(READY_BITS.legacy).toBe(128);
  });
});

describe("read", () => {
  const slow = cfg({ profile: "embedded", era: "legacy" });
  it("blocks getrandom and /dev/random before seeding but lets /dev/urandom answer with predictable bytes", () => {
    expect(read(slow, "getrandom", 5)).toEqual({ state: "blocked", waitsUntil: 128 });
    expect(read(slow, "dev-random", 5).state).toBe("blocked");
    expect(read(slow, "dev-urandom", 5)).toEqual({ state: "predictable", waitsUntil: null });
  });

  it("behaves identically for all three after seeding", () => {
    for (const api of ["getrandom", "dev-random", "dev-urandom"] as const) expect(read(slow, api, 128).state).toBe("ok");
  });
});

describe("readDevRandom", () => {
  const pool = { bits: DEPLETION_START_BITS, served: 0, blockedReads: 0 };
  it("debits 8 bits per byte on legacy kernels and then blocks", () => {
    let p = pool;
    const results = [];
    for (let i = 0; i < 3; i++) {
      const r = readDevRandom("legacy", p, 32);
      results.push(r.blocked);
      p = r.pool;
    }
    expect(results).toEqual([false, false, true]);
    expect(p.bits).toBe(0);
    expect(p.blockedReads).toBe(1);
  });

  it("never debits or blocks on modern kernels", () => {
    let p = pool;
    for (let i = 0; i < 100; i++) p = readDevRandom("modern", p, 32).pool;
    expect(p.bits).toBe(DEPLETION_START_BITS);
    expect(p.served).toBe(3200);
    expect(p.blockedReads).toBe(0);
  });
});

describe("java.util.Random", () => {
  it("matches the JDK for seed 42", () => {
    expect(javaRandomInts(42, 2)).toEqual([-1170105035, 234785527]);
  });

  it("leaves 65536 candidate states after one output and one after two", () => {
    const outs = javaRandomInts(42, 6);
    expect(consistentStates(outs.slice(0, 1))).toHaveLength(65536);
    expect(consistentStates(outs.slice(0, 2))).toHaveLength(1);
  });

  it("predicts every later output from just two observed ones", () => {
    const outs = javaRandomInts(31337, 8);
    expect(predictNext(outs.slice(0, 2), 6)).toEqual(outs.slice(2));
  });
});

describe("cloned VM", () => {
  it("hands out identical tokens from identical state, and diverges once reseeded", () => {
    expect(tokens(cloneState(7, false, 99), 3)).toEqual(tokens(7, 3));
    expect(tokens(cloneState(7, true, 99), 3)).not.toEqual(tokens(7, 3));
  });
});

import { describe, expect, it } from "vitest";
import {
  CHAIN_PRESETS,
  GB,
  MB,
  PRESETS,
  SECONDS_PER_DAY,
  SECONDS_PER_MONTH,
  SECONDS_PER_YEAR,
  STEPS,
  TB,
  approxPow10,
  chainAvailability,
  downtimeSeconds,
  estimate,
  fmtBytes,
  fmtDuration,
  fmtNum,
  fmtPercent,
  fmtRate,
  littlesLaw,
  nearestPow10,
  nearestStep,
  nines,
  roundSig1,
  sci,
  parallelAvailability,
  redundantAvailability,
  seriesAvailability,
} from "@/lib/sim/back-of-envelope-estimation";

describe("time constants", () => {
  it("a day is 86,400 s, about 10^5", () => {
    expect(SECONDS_PER_DAY).toBe(86_400);
    expect(approxPow10(SECONDS_PER_DAY)).toBe("10⁵");
  });

  it("a year is 365.25 days", () => {
    expect(SECONDS_PER_YEAR).toBe(31_557_600);
    expect(SECONDS_PER_MONTH).toBe(SECONDS_PER_YEAR / 12);
  });
});

describe("downtime per availability", () => {
  it("99.9% allows about 8.77 hours a year", () => {
    expect(downtimeSeconds(0.999) / 3600).toBeCloseTo(8.77, 2);
    expect(fmtDuration(downtimeSeconds(0.999))).toBe("8.77 h");
  });

  it("matches the usual table", () => {
    expect(fmtDuration(downtimeSeconds(0.99))).toBe("3.65 days");
    expect(fmtDuration(downtimeSeconds(0.9999))).toBe("52.6 min");
    expect(fmtDuration(downtimeSeconds(0.99999))).toBe("5.26 min");
    expect(fmtDuration(downtimeSeconds(0.999, SECONDS_PER_MONTH))).toBe("43.8 min");
    expect(fmtDuration(downtimeSeconds(0.99999, SECONDS_PER_MONTH))).toBe("26.3 s");
  });

  it("the SRE book's 52.56 minutes for 99.99% uses a 365-day year", () => {
    expect(downtimeSeconds(0.9999, 365 * SECONDS_PER_DAY) / 60).toBeCloseTo(52.56, 2);
  });
});

describe("availability formulas", () => {
  it("series multiplies: the chain is worse than its weakest link", () => {
    expect(seriesAvailability([0.999, 0.999])).toBeCloseTo(0.998001, 9);
    expect(seriesAvailability([0.999, 0.999, 0.999, 0.999, 0.999])).toBeCloseTo(0.995, 3);
    expect(seriesAvailability([])).toBe(1);
  });

  it("parallel: down only when every copy is down", () => {
    expect(parallelAvailability([0.999, 0.999])).toBeCloseTo(0.999999, 9);
    expect(parallelAvailability([0.99, 0.9])).toBeCloseTo(1 - 0.01 * 0.1, 9);
    expect(redundantAvailability(0.999, 2)).toBeCloseTo(parallelAvailability([0.999, 0.999]), 12);
    expect(redundantAvailability(0.999, 1)).toBe(0.999);
  });

  it("a common cause (beta factor) caps what redundancy buys", () => {
    // u = 0.001, β = 0.1: 0.1·0.001 + (0.9·0.001)² = 1.0081e-4
    expect(1 - redundantAvailability(0.999, 2, 0.1)).toBeCloseTo(1.0081e-4, 9);
    // More copies barely help once the common cause dominates.
    expect(1 - redundantAvailability(0.999, 5, 0.1)).toBeCloseTo(1e-4, 7);
  });

  it("counts nines", () => {
    expect(nines(0.999)).toBeCloseTo(3, 9);
    expect(nines(0.9995)).toBeCloseTo(3.3, 1);
    expect(nines(1)).toBe(Infinity);
  });

  it("a redundant stack beats a single one", () => {
    const stack = chainAvailability(CHAIN_PRESETS.stack.chain);
    const redundant = chainAvailability(CHAIN_PRESETS.redundant.chain);
    expect(stack.availability).toBeCloseTo(0.9999 * 0.999 ** 3, 12);
    expect(redundant.availability).toBeGreaterThan(0.9998);
    // The single load balancer now dominates: about 53 minutes a year.
    expect(redundant.downtimeYear / 60).toBeCloseTo(53.6, 0);
  });
});

describe("estimate", () => {
  it("URL shortener: 100M writes a day is about 1.2k writes/s and 12k reads/s", () => {
    const e = estimate(PRESETS.url.input);
    expect(e.writesPerDay).toBe(1e8);
    expect(e.avgWriteQps).toBeCloseTo(1157.4, 1);
    expect(e.avgReadQps).toBeCloseTo(11_574, 0);
    expect(e.peakReadQps).toBeCloseTo(23_148, 0);
    expect(approxPow10(e.avgReadQps)).toBe("10⁴");
    expect(e.storagePerDay).toBe(50 * GB);
    expect(e.storagePerYear / TB).toBeCloseTo(18.26, 2);
    expect(e.storageTotal / TB).toBeCloseTo(547.9, 1);
    expect(e.cacheBytes).toBe(100 * GB);
    expect(e.servers).toBe(6);
    expect(e.inFlight).toBeCloseTo(254.6, 1);
    expect(e.blob).toBe(false);
    // Writes and reads fit; ten years of rows don't fit one node.
    expect(e.flags.find((f) => f.key === "writes")!.severity).toBe("ok");
    expect(e.flags.find((f) => f.key === "reads")!.severity).toBe("scale");
    expect(e.flags.find((f) => f.key === "data")!.severity).toBe("shard");
    expect(e.severity).toBe("shard");
  });

  it("photo feed: blob storage, a CDN and sharded metadata", () => {
    const e = estimate(PRESETS.photo.input);
    expect(e.blob).toBe(true);
    expect(e.storagePerDay).toBe(10 * TB);
    expect(e.peakEgress / GB).toBeCloseTo(34.7, 1);
    expect(e.dbBytes / TB).toBeCloseTo(36.5, 1);
    const keys = e.flags.filter((f) => f.severity !== "ok").map((f) => f.key);
    expect(keys).toEqual(["reads", "data", "blob", "cdn"]);
  });

  it("chat: writes alone force sharding", () => {
    const e = estimate(PRESETS.chat.input);
    expect(e.peakWriteQps).toBeCloseTo(46_296, 0);
    expect(e.flags.find((f) => f.key === "writes")!.severity).toBe("shard");
  });

  it("small app fits one box", () => {
    const e = estimate(PRESETS.small.input);
    expect(e.severity).toBe("ok");
    expect(e.servers).toBe(1);
    expect(e.verdict).toMatch(/single Postgres primary/);
  });

  it("every preset value sits exactly on a slider step", () => {
    for (const p of Object.values(PRESETS)) {
      for (const [k, steps] of Object.entries(STEPS)) {
        const v = p.input[k as keyof typeof STEPS];
        expect(steps[nearestStep(steps, v)]).toBe(v);
      }
    }
  });
});

describe("Little's law", () => {
  it("L = λW", () => {
    expect(littlesLaw(2_000, 0.2)).toBe(400);
    expect(littlesLaw(5_000, 0.004)).toBeCloseTo(20, 9);
  });
});

describe("formatting", () => {
  it("rounds to powers of ten on a log scale", () => {
    expect(nearestPow10(11_574)).toBe(4);
    expect(nearestPow10(40_000)).toBe(5);
    expect(nearestPow10(1)).toBe(0);
    expect(approxPow10(1e9)).toBe("10⁹");
  });

  it("rounds to one significant figure, the way you do in your head", () => {
    expect(roundSig1(1_157)).toBe(1_000);
    expect(roundSig1(23_148)).toBe(20_000);
    expect(roundSig1(96)).toBe(100);
    expect(sci(1e8)).toBe("10⁸");
    expect(sci(5.2e7)).toBe("5×10⁷");
    expect(sci(500)).toBe("500");
  });

  it("formats counts, bytes, rates and percents", () => {
    expect(fmtNum(11_574)).toBe("11.6k");
    expect(fmtNum(950)).toBe("950");
    expect(fmtNum(1.5)).toBe("1.5");
    expect(fmtNum(2e9)).toBe("2B");
    expect(fmtBytes(500)).toBe("500 B");
    expect(fmtBytes(50 * GB)).toBe("50 GB");
    expect(fmtBytes(2.5 * MB)).toBe("2.5 MB");
    expect(fmtRate(125 * MB)).toBe("125 MB/s (1 Gbit/s)");
    expect(fmtPercent(0.9995)).toBe("99.95%");
    expect(fmtPercent(0.99)).toBe("99%");
  });
});

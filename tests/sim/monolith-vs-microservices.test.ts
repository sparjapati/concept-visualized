import { describe, expect, it } from "vitest";
import {
  ARCHS,
  HOP_MS,
  PAYMENT_TIMEOUT_MS,
  PARTS,
  SITUATIONS,
  SLOW_PROVIDER_MS,
  WORK_MS,
  chainAvailability,
  formatMinutes,
  runCheckout,
} from "@/lib/sim/monolith-vs-microservices";

const work = Object.values(WORK_MS).reduce((a, b) => a + b, 0);

describe("runCheckout", () => {
  it("adds one hop per service call on a normal day", () => {
    expect(runCheckout("monolith", "normal").checkoutMs).toBe(work);
    expect(runCheckout("microservices", "normal").checkoutMs).toBe(work + 3 * HOP_MS);
  });

  it("waits out a slow provider in the monolith, and fails fast at the timeout in microservices", () => {
    expect(runCheckout("monolith", "payment-slow").checkoutMs).toBe(work - WORK_MS.payment + SLOW_PROVIDER_MS);
    const micro = runCheckout("microservices", "payment-slow");
    expect(micro.checkoutMs).toBe(WORK_MS.order + WORK_MS.inventory + HOP_MS + PAYMENT_TIMEOUT_MS + HOP_MS);
    expect(micro.calls.find((c) => c.part === "notify")!.status).toBe("skipped");
  });

  it("takes every part down with a monolith leak, and only Payment with a service leak", () => {
    expect(runCheckout("monolith", "payment-leak")).toMatchObject({ checkoutMs: null, down: [...PARTS] });
    expect(runCheckout("microservices", "payment-leak").down).toEqual(["payment"]);
  });

  it("redeploys everything for a monolith fix, and only Payment for a service fix", () => {
    expect(runCheckout("monolith", "ship-fix").affected).toEqual([...PARTS]);
    expect(runCheckout("microservices", "ship-fix").affected).toEqual(["payment"]);
  });

  it("gives every case three effects and a caption", () => {
    for (const a of ARCHS)
      for (const s of SITUATIONS) {
        const r = runCheckout(a, s);
        expect(r.effects, `${a} ${s}`).toHaveLength(3);
        expect(r.caption.length).toBeGreaterThan(0);
      }
  });
});

describe("chainAvailability", () => {
  it("compounds five 99.9% services to about 99.5%, 3.6 hours a month", () => {
    const r = chainAvailability(5, 0.999);
    expect(r.availability).toBeCloseTo(0.995, 3);
    expect(formatMinutes(r.downtimeMinutes)).toBe("3.6 h");
    expect(formatMinutes(r.singleDowntimeMinutes)).toBe("43 min");
  });

  it("only gets worse as the chain grows", () => {
    for (let n = 2; n <= 10; n++) expect(chainAvailability(n, 0.99).availability).toBeLessThan(chainAvailability(n - 1, 0.99).availability);
  });

  it("formats days for long outages", () => {
    expect(formatMinutes(chainAvailability(10, 0.99).downtimeMinutes)).toBe("2.9 days");
  });
});

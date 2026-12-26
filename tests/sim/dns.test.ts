import { expect, it } from "vitest";
import { initialDns, dnsReducer, remainingOld } from "@/lib/sim/dns";

it("uses cached referrals after the address expires, then starts at the root again", () => {
  const cold = initialDns();
  expect(cold.hops).toEqual(["Root", ".com", "example.com"]);
  const warm = dnsReducer(cold, { type: "query", after: 10 });
  expect(warm.hops).toEqual([]);
  expect(warm.cache.US?.expires).toBe(60);
  const refresh = dnsReducer(warm, { type: "query", after: 50 });
  expect(refresh.hops).toEqual(["example.com"]);
  expect(dnsReducer(refresh, { type: "query", after: 600 }).hops).toEqual(cold.hops);
});

it("preserves an existing TTL through a record change and an outage", () => {
  const changed = dnsReducer(initialDns(), { type: "ttl", ttl: 10 });
  const down = dnsReducer(changed, { type: "toggle" });
  expect(down.answer).toBe("US");
  expect(down.cache.US?.expires).toBe(60);
  const next = dnsReducer(down, { type: "query", after: 60 });
  expect(next.answer).toBe("EU");
  expect(next.cache.US?.expires).toBe(70);
  expect(dnsReducer(next, { type: "toggle" }).answer).toBe("EU");
});

it("keeps independent resolver caches", () => {
  const eu = dnsReducer(initialDns(), { type: "region", region: "EU" });
  expect(eu.hops).toHaveLength(3);
  expect(eu.answer).toBe("EU");
  expect(dnsReducer(eu, { type: "region", region: "US" }).hops).toEqual([]);
});

it("refreshes staggered caches at expiry and accounts for detection delay", () => {
  expect(remainingOld(60, 0, 0)).toBe(100);
  expect(remainingOld(60, 30, 0)).toBe(50);
  expect(remainingOld(60, 30, 20)).toBe(83);
  expect(remainingOld(60, 80, 20)).toBe(0);
});

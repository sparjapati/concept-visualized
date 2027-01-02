import { afterEach, expect, it, vi } from "vitest";
import { canPrefetchConcept } from "@/hooks/use-concept-prefetch";

afterEach(() => { vi.unstubAllGlobals(); });

it("warms concept links when the browser has no network information API", () => {
  vi.stubGlobal("navigator", { onLine: true });
  expect(canPrefetchConcept("/concepts/dns/")).toBe(true);
  expect(canPrefetchConcept("/roadmap/")).toBe(false);
});

it.each([
  { onLine: false },
  { onLine: true, connection: { saveData: true } },
  { onLine: true, connection: { effectiveType: "2g" } },
  { onLine: true, connection: { effectiveType: "slow-2g" } },
])("skips speculative requests on constrained connections %o", network => {
  vi.stubGlobal("navigator", network);
  expect(canPrefetchConcept("/concepts/dns/")).toBe(false);
});

it("reserves 3G prefetching for explicit intent", () => {
  vi.stubGlobal("navigator", { onLine: true, connection: { effectiveType: "3g" } });
  expect(canPrefetchConcept("/concepts/dns/", true)).toBe(false);
  expect(canPrefetchConcept("/concepts/dns/")).toBe(true);
});

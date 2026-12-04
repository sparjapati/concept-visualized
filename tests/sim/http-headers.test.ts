import { describe, expect, it } from "vitest";
import { FRESHNESS, SCENARIOS, cachePolicy, runScenario } from "@/lib/sim/http-headers";

const last = (s: (typeof SCENARIOS)[number]) => runScenario(s).steps.at(-1)!;

describe("runScenario", () => {
  it("gives every scenario an outcome on its last step only", () => {
    for (const s of SCENARIOS) {
      const steps = runScenario(s).steps;
      expect(steps.filter((x) => x.outcome), s).toEqual([steps.at(-1)]);
    }
  });

  it("only uses nodes the scenario declares", () => {
    for (const s of SCENARIOS) {
      const { nodes, steps } = runScenario(s);
      for (const st of steps) expect(nodes, s).toEqual(expect.arrayContaining([st.from, st.to]));
    }
  });

  it("answers a matching If-None-Match with a 304 and no body", () => {
    const steps = runScenario("revalidate").steps;
    const conditional = steps.findIndex((x) => x.headers.some((hd) => hd.name === "If-None-Match"));
    expect(steps[conditional + 1]).toMatchObject({ line: "304 Not Modified", bodyBytes: 0 });
  });

  it("serves the second visitor from the CDN without asking the app", () => {
    const end = last("cache");
    expect(end).toMatchObject({ from: "cdn", to: "browser2" });
    expect(end.headers.find((x) => x.name === "Age")!.value).toBe("3600");
  });

  it("fails without Vary and with a public personal page", () => {
    expect(last("vary").outcome!.tone).toBe("failure");
    expect(last("leak").outcome!.tone).toBe("failure");
    expect(runScenario("vary").steps.some((x) => x.headers.some((hd) => hd.name === "Vary"))).toBe(false);
  });

  it("strips hop-by-hop headers and overwrites the forged X-Forwarded-For at the proxy", () => {
    const toApp = runScenario("hop").steps[1];
    expect(toApp.headers.filter((x) => x.mark === "removed").map((x) => x.name)).toEqual(["Connection", "Keep-Alive"]);
    expect(toApp.headers.find((x) => x.name === "X-Forwarded-For")).toMatchObject({ value: "203.0.113.7", mark: "added" });
  });

  it("sends a preflight OPTIONS before the real cross-origin POST", () => {
    const lines = runScenario("cors").steps.map((x) => x.line);
    expect(lines[0]).toMatch(/^OPTIONS/);
    expect(lines[2]).toMatch(/^POST/);
  });
});

describe("cachePolicy", () => {
  it("never stores no-store anywhere", () => {
    for (const f of FRESHNESS) expect(cachePolicy("no-store", f)).toMatchObject({ browserStores: false, cdnStores: false, tenMinutesLater: "full download" });
  });

  it("keeps private responses out of the CDN, and revalidates no-cache", () => {
    expect(cachePolicy("private", "max-age")).toMatchObject({ browserStores: true, cdnStores: false, tenMinutesLater: "from cache" });
    expect(cachePolicy("public", "no-cache")).toMatchObject({ cdnStores: true, tenMinutesLater: "revalidate (304 if unchanged)" });
    expect(cachePolicy("public", "immutable").header).toBe("public, max-age=31536000, immutable");
  });
});

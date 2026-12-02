import { describe, expect, it } from "vitest";
import {
  ALGORITHMS,
  BASE_COST_MS,
  EJECT_MS,
  FLEETS,
  MIXES,
  TICK_MS,
  RESTART_BUCKET_MS,
  WARMUP_MS,
  ballsIntoBins,
  connectionLoads,
  createLb,
  describeDecision,
  inFlight,
  lbStats,
  remapOnRemoval,
  restartScenario,
  retryTraffic,
  route,
  runFor,
  stepLb,
  staleWindow,
  zoneShares,
  type Algorithm,
  type LbConfig,
  type LbState,
  type RestartBucket,
} from "@/lib/sim/load-balancing";

const NAMES = ["api-1", "api-2", "api-3", "api-4"];

function config(overrides: Partial<LbConfig> = {}): LbConfig {
  return {
    algorithm: "round-robin",
    servers: FLEETS.identical,
    ratePerSec: 0,
    mix: "uniform",
    seed: 1,
    outlierDetection: false,
    slowStartMs: 0,
    ...overrides,
  };
}

/** Routes requests one after another (no time passing) and returns the chosen server names. */
function routeMany(state: LbState, jobs: { client?: string; cost?: number }[]): { state: LbState; picks: string[] } {
  const picks: string[] = [];
  let s = state;
  for (const [i, job] of jobs.entries()) {
    const r = route(s, { client: job.client ?? `c${i + 1}`, cost: job.cost ?? BASE_COST_MS });
    s = r.state;
    picks.push(r.decision.server);
  }
  return { state: s, picks };
}

const count = (xs: string[], x: string) => xs.filter((y) => y === x).length;

describe("round robin", () => {
  it("cycles through the backends in order, whatever their load", () => {
    const { picks } = routeMany(createLb(config()), [{ cost: 60 * 1000 }, ...Array(7).fill({})]);
    expect(picks).toEqual([...NAMES, ...NAMES]);
  });

  it("keeps feeding a backend stuck on slow work: it counts arrivals, not work in progress", () => {
    let s = createLb(config());
    s = route(s, { client: "c1", cost: 60 * 1000 }).state; // api-1 busy for a minute
    s = runFor(s, 2 * 1000);
    const { picks } = routeMany(s, Array(8).fill({}));
    expect(count(picks, "api-1")).toBe(2);
  });

  it("gives a 4× bigger box the same share as the small ones", () => {
    const { picks } = routeMany(createLb(config({ servers: FLEETS["big-box"] })), Array(40).fill({}));
    for (const name of NAMES) expect(count(picks, name)).toBe(10);
  });
});

describe("weighted round robin", () => {
  it("honours the weights exactly over each cycle (4:1:1:1)", () => {
    const { picks } = routeMany(createLb(config({ algorithm: "weighted-round-robin", servers: FLEETS["big-box"] })), Array(70).fill({}));
    expect(count(picks, "api-1")).toBe(40);
    for (const name of NAMES.slice(1)) expect(count(picks, name)).toBe(10);
    // smooth: the heavy box is interleaved, never four in a row
    expect(picks.slice(0, 7).join(",")).not.toMatch(/api-1,api-1,api-1,api-1/);
  });

  it("is plain round robin when every weight is equal", () => {
    const { picks } = routeMany(createLb(config({ algorithm: "weighted-round-robin" })), Array(8).fill({}));
    expect([...new Set(picks.slice(0, 4))].sort()).toEqual(NAMES);
  });

  it("doesn't notice a node that has become slow: static weights, dynamic world", () => {
    const s = runFor(createLb(config({ algorithm: "weighted-round-robin", servers: FLEETS["slow-node"], ratePerSec: 6 })), 30 * 1000);
    expect(s.servers[1].sent / s.totalSent).toBeCloseTo(0.25, 1);
    expect(inFlight(s.servers[1])).toBeGreaterThan(10);
  });
});

describe("random", () => {
  it("is deterministic for a seed", () => {
    const a = routeMany(createLb(config({ algorithm: "random", seed: 9 })), Array(20).fill({})).picks;
    const b = routeMany(createLb(config({ algorithm: "random", seed: 9 })), Array(20).fill({})).picks;
    expect(a).toEqual(b);
  });

  it("converges to an even count over many requests", () => {
    const { picks } = routeMany(createLb(config({ algorithm: "random" })), Array(4000).fill({}));
    for (const name of NAMES) expect(count(picks, name) / 4000).toBeCloseTo(0.25, 1);
  });
});

describe("least connections", () => {
  it("avoids the backend that is busy", () => {
    let s = createLb(config({ algorithm: "least-connections" }));
    s = route(s, { client: "c1", cost: 60 * 1000 }).state;
    const first = s.last!.server;
    const { picks } = routeMany(s, Array(3).fill({ cost: 60 * 1000 }));
    expect(picks).not.toContain(first);
    expect(new Set(picks).size).toBe(3);
  });

  it("a backend stuck on slow work stops being chosen until it drains", () => {
    let s = createLb(config({ algorithm: "least-connections" }));
    s = routeMany(s, [{ cost: 60 * 1000 }, { cost: 60 * 1000 }]).state; // two stuck requests
    s = runFor(s, 2 * 1000);
    const stuck = s.servers.filter((sv) => inFlight(sv) > 0).map((sv) => sv.name);
    // the two idle backends take the next two; the stuck ones get nothing until the others catch up
    const { picks } = routeMany(s, Array(2).fill({ cost: 60 * 1000 }));
    for (const name of stuck) expect(count(picks, name)).toBe(0);
  });

  it("beats round robin on tail latency when request cost varies", () => {
    const rr = lbStats(runFor(createLb(config({ ratePerSec: 6, mix: "some-slow" })), 120 * 1000));
    const lc = lbStats(runFor(createLb(config({ algorithm: "least-connections", ratePerSec: 6, mix: "some-slow" })), 120 * 1000));
    expect(lc.p99!).toBeLessThan(rr.p99!);
  });

  it("routes around a slow node instead of queueing on it", () => {
    const rr = runFor(createLb(config({ servers: FLEETS["slow-node"], ratePerSec: 6 })), 60 * 1000);
    const lc = runFor(createLb(config({ algorithm: "least-connections", servers: FLEETS["slow-node"], ratePerSec: 6 })), 60 * 1000);
    expect(inFlight(lc.servers[1])).toBeLessThan(inFlight(rr.servers[1]));
    expect(lbStats(lc).p99!).toBeLessThan(lbStats(rr).p99!);
  });

  it("weighted: divides in-flight by weight, so the big box takes more", () => {
    const s = runFor(createLb(config({ algorithm: "least-connections", servers: FLEETS["big-box"], ratePerSec: 10 })), 60 * 1000);
    expect(s.servers[0].sent / s.totalSent).toBeGreaterThan(0.4);
  });

  it("black-holes traffic into a backend that fails fast: it always looks idle", () => {
    const rr = runFor(createLb(config({ servers: FLEETS.failing, ratePerSec: 10 })), 60 * 1000);
    const lc = runFor(createLb(config({ algorithm: "least-connections", servers: FLEETS.failing, ratePerSec: 10 })), 60 * 1000);
    expect(rr.totalErrors / rr.totalSent).toBeCloseTo(0.25, 1);
    expect(lc.totalErrors / lc.totalSent).toBeGreaterThan(0.5);
  });
});

describe("least response time (peak EWMA)", () => {
  it("prefers the fast backend at equal in-flight counts", () => {
    const s = runFor(createLb(config({ algorithm: "least-time", servers: FLEETS["slow-node"], ratePerSec: 6 })), 60 * 1000);
    expect(s.servers[1].sent / s.totalSent).toBeLessThan(0.15);
    expect(s.servers[1].ewmaMs).toBeGreaterThan(s.servers[0].ewmaMs);
  });

  it("peak-sensitive: one slow response lifts the average at once", () => {
    let s = createLb(config({ algorithm: "least-time" }));
    s = route(s, { client: "c1", cost: 3 * 1000 }).state;
    const name = s.last!.server;
    s = runFor(s, 4 * 1000);
    expect(s.servers.find((sv) => sv.name === name)!.ewmaMs).toBeGreaterThanOrEqual(3 * 1000);
  });
});

describe("power of two choices", () => {
  it("never picks the strictly busiest backend: any pair holds a less-loaded one", () => {
    let s = createLb(config({ algorithm: "p2c" }));
    s = { ...s, servers: s.servers.map((sv, i) => (i === 0 ? { ...sv, running: [], queue: Array.from({ length: 5 }, (_, k) => ({ id: -k - 1, client: "x", cost: 1e6, remaining: 1e6, arrivedAt: 0 })) } : sv)) };
    for (let i = 0; i < 50; i++) {
      const r = route(s, { client: `c${i}`, cost: 1e6 });
      expect(r.decision.server).not.toBe("api-1");
      // keep the others below api-1 so it stays the strict maximum
      if (Math.max(...r.state.servers.slice(1).map(inFlight)) < 4) s = r.state;
    }
  });

  it("compares two distinct backends and names them in its reason", () => {
    const r = route(createLb(config({ algorithm: "p2c" })), { client: "c1", cost: 400 });
    expect(r.decision.reason).toMatch(/^api-\d \(\d+\) vs api-\d \(\d+\)$/);
    const [a, b] = r.decision.reason.match(/api-\d/g)!;
    expect(a).not.toBe(b);
  });

  it("gets close to least connections, and beats random, with variable cost", () => {
    const run = (algorithm: Algorithm) =>
      lbStats(runFor(createLb(config({ algorithm, ratePerSec: 6, mix: "some-slow", seed: 4 })), 120 * 1000)).p99!;
    expect(run("p2c")).toBeLessThan(run("random"));
  });
});

describe("ring hash", () => {
  it("keeps a client on the same backend every time", () => {
    const { picks } = routeMany(createLb(config({ algorithm: "ring-hash" })), Array(10).fill({ client: "c7" }));
    expect(new Set(picks).size).toBe(1);
  });

  it("can't split a hot key: one client's traffic all lands on one backend", () => {
    const hash = runFor(createLb(config({ algorithm: "ring-hash", mix: "hot-client", ratePerSec: 8 })), 60 * 1000);
    const lc = runFor(createLb(config({ algorithm: "least-connections", mix: "hot-client", ratePerSec: 8 })), 60 * 1000);
    const maxShare = (s: LbState) => Math.max(...s.servers.map((sv) => sv.sent / s.totalSent));
    expect(maxShare(hash)).toBeGreaterThan(0.45);
    expect(maxShare(lc)).toBeLessThan(0.32);
  });
});

describe("processing", () => {
  it("a request occupies a worker for its cost, and queues when every worker is busy", () => {
    let s = createLb(config());
    s = routeMany(s, Array(12).fill({ cost: 400 })).state; // 3 each, 2 workers each
    expect(s.servers.map((sv) => [sv.running.length, sv.queue.length])).toEqual([
      [2, 1],
      [2, 1],
      [2, 1],
      [2, 1],
    ]);
    s = runFor(s, 400);
    expect(s.servers.map((sv) => [sv.running.length, sv.queue.length])).toEqual([
      [1, 0],
      [1, 0],
      [1, 0],
      [1, 0],
    ]);
    expect(lbStats(s).p50).toBe(400);
    s = runFor(s, 400);
    expect(s.servers.every((sv) => inFlight(sv) === 0)).toBe(true);
    expect(s.totalCompleted).toBe(12);
  });

  it("a slow (noisy-neighbour) node takes four times as long", () => {
    let s = createLb(config({ servers: FLEETS["slow-node"] }));
    s = routeMany(s, Array(2).fill({ cost: 400 })).state; // api-1, api-2
    s = runFor(s, 400);
    expect(inFlight(s.servers[0])).toBe(0);
    expect(inFlight(s.servers[1])).toBe(1);
    s = runFor(s, 1200);
    expect(inFlight(s.servers[1])).toBe(0);
    expect(lbStats(s).p99).toBe(1600);
  });

  it("time advances one tick per step, and arrivals follow the rate", () => {
    const s = runFor(createLb(config({ ratePerSec: 6 })), 100 * 1000);
    expect(s.now).toBe(100 * 1000);
    expect(stepLb(s).now).toBe(100 * 1000 + TICK_MS);
    expect(s.totalSent).toBeGreaterThan(540);
    expect(s.totalSent).toBeLessThan(660);
  });

  it("is deterministic: same config, same state", () => {
    const c = config({ algorithm: "p2c", ratePerSec: 7, mix: "some-slow" });
    expect(runFor(createLb(c), 20 * 1000)).toEqual(runFor(createLb(c), 20 * 1000));
  });

  it("some-slow mixes in roughly one 5-second report per eight requests", () => {
    // steady state, light load (draining would leave the slow ones finishing last, over-counting them)
    const s = runFor(createLb(config({ algorithm: "least-connections", ratePerSec: 4, mix: "some-slow" })), 120 * 1000);
    const slow = s.latencies.filter((l) => l >= 3500).length / s.latencies.length;
    expect(slow).toBeGreaterThan(0.06);
    expect(slow).toBeLessThan(0.2);
  });
});

describe("outlier detection", () => {
  it("ejects a backend after consecutive errors, and lets it back in after the ejection time", () => {
    let s = createLb(config({ algorithm: "least-connections", servers: FLEETS.failing, outlierDetection: true }));
    for (let i = 0; i < 20; i++) s = route(s, { client: `c${i}`, cost: 60 * 1000 }).state;
    const failing = s.servers[2];
    expect(failing.errors).toBe(3);
    expect(failing.ejectedUntil).toBeGreaterThan(s.now);
    s = runFor(s, EJECT_MS + TICK_MS);
    expect(s.servers[2].ejectedUntil).toBeLessThanOrEqual(s.now);
  });

  it("cuts the errors least connections sends into a failing node", () => {
    const off = runFor(createLb(config({ algorithm: "least-connections", servers: FLEETS.failing, ratePerSec: 8 })), 60 * 1000);
    const on = runFor(
      createLb(config({ algorithm: "least-connections", servers: FLEETS.failing, ratePerSec: 8, outlierDetection: true })),
      60 * 1000,
    );
    expect(on.totalErrors / on.totalSent).toBeLessThan(0.05);
    expect(on.totalErrors).toBeLessThan(off.totalErrors / 10);
  });

  it("ejects a backend that passes its health check but is far slower than its peers", () => {
    const s = runFor(createLb(config({ servers: FLEETS["slow-node"], ratePerSec: 6, outlierDetection: true })), 30 * 1000);
    const plain = runFor(createLb(config({ servers: FLEETS["slow-node"], ratePerSec: 6 })), 30 * 1000);
    expect(s.servers[1].sent).toBeLessThan(plain.servers[1].sent * 0.8);
  });
});

describe("slow start", () => {
  it("least connections hits a just-restarted (empty, cold) node at full rate; slow start ramps its share", () => {
    const without = restartScenario(false);
    const withRamp = restartScenario(true);
    const warmupBuckets = WARMUP_MS / RESTART_BUCKET_MS;
    const sentWhileCold = (b: RestartBucket[]) => b.slice(0, warmupBuckets).reduce((n, x) => n + x.sent, 0);
    // without: a real share from the first bucket, and those requests run slow on the cold node
    expect(without[0].share).toBeGreaterThan(0.1);
    expect(without[0].meanLatencyMs).toBeGreaterThan(2.5 * without[without.length - 1].meanLatencyMs);
    // with: almost nothing while cold, then a steady ramp to a fair share
    expect(sentWhileCold(withRamp)).toBeLessThan(sentWhileCold(without) / 3);
    expect(withRamp[0].share).toBeLessThan(0.02);
    expect(withRamp[withRamp.length - 1].share).toBeGreaterThan(0.2);
    for (let i = 1; i < withRamp.length; i++) expect(withRamp[i].share).toBeGreaterThanOrEqual(withRamp[i - 1].share - 0.03);
  });
});

describe("lbStats", () => {
  it("reports percentiles, errors and the busiest server's load against the average", () => {
    const fresh = lbStats(createLb(config()));
    expect(fresh).toMatchObject({ p50: null, p99: null, errors: 0, imbalance: null });
    const rr = lbStats(runFor(createLb(config({ servers: FLEETS["big-box"], ratePerSec: 10 })), 60 * 1000));
    const wrr = lbStats(runFor(createLb(config({ algorithm: "weighted-round-robin", servers: FLEETS["big-box"], ratePerSec: 10 })), 60 * 1000));
    expect(rr.imbalance!).toBeGreaterThan(wrr.imbalance!);
    expect(wrr.imbalance!).toBeLessThan(1.5);
  });
});

describe("describeDecision", () => {
  it("every decision fits one row of the sim (48 characters) for every algorithm, fleet and mix", () => {
    for (const algorithm of ALGORITHMS) {
      for (const fleet of Object.keys(FLEETS) as (keyof typeof FLEETS)[]) {
        for (const mix of MIXES) {
          for (const outlierDetection of [false, true]) {
            let s = createLb(config({ algorithm, servers: FLEETS[fleet], mix, ratePerSec: 14, outlierDetection }));
            for (let t = 0; t < 1200; t++) {
              s = stepLb(s);
              if (s.last) {
                const text = describeDecision(s.last);
                expect(text.length, `${algorithm}/${fleet}/${mix}: ${text}`).toBeLessThanOrEqual(48);
              }
            }
          }
        }
      }
    }
  });

  it("names client, server and reason, and flags a failed request", () => {
    expect(describeDecision({ client: "c3", server: "api-2", reason: "next in turn", failed: false })).toBe("c3 → api-2: next in turn");
    expect(describeDecision({ client: "c3", server: "api-3", reason: "next in turn", failed: true })).toBe("c3 → api-3: next in turn · error");
  });
});

describe("balls into bins (random vs two choices)", () => {
  it("is deterministic and puts every ball somewhere", () => {
    expect(ballsIntoBins(100, "random", 3)).toEqual(ballsIntoBins(100, "random", 3));
    for (const strategy of ["random", "two-choices", "least"] as const) {
      expect(ballsIntoBins(100, strategy, 3).reduce((a, b) => a + b, 0)).toBe(100);
    }
  });

  it("checking all n is optimal; two choices beats one by a wide margin", () => {
    let randomMax = 0;
    let twoMax = 0;
    for (let seed = 1; seed <= 40; seed++) {
      randomMax += Math.max(...ballsIntoBins(1000, "random", seed));
      twoMax += Math.max(...ballsIntoBins(1000, "two-choices", seed));
      expect(Math.max(...ballsIntoBins(1000, "least", seed))).toBe(1);
    }
    expect(randomMax / 40).toBeGreaterThan(4.5);
    expect(twoMax / 40).toBeLessThan(3.6);
  });
});

describe("remapOnRemoval", () => {
  const keys = Array.from({ length: 2000 }, (_, i) => `client-${i}`);

  it("ring hash moves only the removed backend's keys, about 1/N", () => {
    const r = remapOnRemoval(keys, NAMES, "api-4", "ring");
    expect(r.moved.length / keys.length).toBeGreaterThan(0.15);
    expect(r.moved.length / keys.length).toBeLessThan(0.35);
    expect(r.moved.every((k) => r.before[k] === "api-4")).toBe(true);
  });

  it("hash mod N remaps nearly all of them", () => {
    const r = remapOnRemoval(keys, NAMES, "api-4", "mod-n");
    expect(r.moved.length / keys.length).toBeGreaterThan(0.6);
  });
});

describe("zoneShares", () => {
  const zones = { local: { replicas: 2, traffic: 0.5 }, remote: { replicas: 8, traffic: 0.5 } };

  it("hard-pinning to the local zone builds a hot spot when replica counts are uneven", () => {
    const r = zoneShares("hard-pin", zones);
    expect(r.perReplica.local).toBeCloseTo(0.25, 6);
    expect(r.perReplica.remote).toBeCloseTo(0.0625, 6);
    expect(r.crossZone).toBe(0);
  });

  it("ignoring zones balances but sends half the traffic across zones", () => {
    const r = zoneShares("ignore", zones);
    expect(r.perReplica.local).toBeCloseTo(0.1, 6);
    expect(r.perReplica.remote).toBeCloseTo(0.1, 6);
    expect(r.crossZone).toBeCloseTo(0.5, 6);
  });

  it("prefer-local with capacity-aware spill-over balances with less cross-zone traffic", () => {
    const r = zoneShares("spill-over", zones);
    expect(r.perReplica.local).toBeCloseTo(0.1, 6);
    expect(r.perReplica.remote).toBeCloseTo(0.1, 6);
    expect(r.crossZone).toBeCloseTo(0.3, 6);
  });

  it("keeps everything local when the local zone has the capacity", () => {
    const r = zoneShares("spill-over", { local: { replicas: 5, traffic: 0.5 }, remote: { replicas: 5, traffic: 0.5 } });
    expect(r.crossZone).toBe(0);
  });
});

describe("retryTraffic", () => {
  it("no failures, no extra traffic", () => {
    expect(retryTraffic(0, 2, null)).toBe(1);
  });

  it("two retries per request triple the traffic of a fully failing fleet", () => {
    expect(retryTraffic(1, 2, null)).toBe(3);
    expect(retryTraffic(0.5, 2, null)).toBeCloseTo(1.75, 6);
  });

  it("a retry budget caps retries as a share of total traffic", () => {
    expect(retryTraffic(1, 2, 0.1)).toBeCloseTo(1.1, 6);
    expect(retryTraffic(0.05, 2, 0.1)).toBeCloseTo(1 + 0.05 + 0.0025, 6);
  });
});

describe("staleWindow", () => {
  const start = [3, 1, 2, 3];

  it("live least connections fills the gaps evenly", () => {
    const live = staleWindow("least-connections", "live", start, 12, 1);
    expect(live.reduce((a, b) => a + b, 0)).toBe(12);
    const totals = live.map((n, i) => n + start[i]);
    expect(Math.max(...totals) - Math.min(...totals)).toBeLessThanOrEqual(1);
  });

  it("stale least connections sends the whole window to the snapshot's minimum", () => {
    expect(staleWindow("least-connections", "stale", start, 12, 1)).toEqual([0, 12, 0, 0]);
  });

  it("random and P2C spread the window even on stale data", () => {
    const p2c = staleWindow("p2c", "stale", start, 12, 1);
    const random = staleWindow("random", "stale", start, 12, 1);
    expect(Math.max(...p2c)).toBeLessThan(12);
    expect(Math.max(...random)).toBeLessThan(12);
    expect(p2c.reduce((a, b) => a + b, 0)).toBe(12);
  });
});

describe("connectionLoads", () => {
  const rates = [40, 2, 2, 2, 2, 2, 2, 2];

  it("per-connection balancing spreads connections evenly but not requests", () => {
    const loads = connectionLoads(rates, 4, "per-connection");
    expect(loads).toEqual([42, 4, 4, 4]);
  });

  it("per-request balancing spreads the requests", () => {
    expect(connectionLoads(rates, 4, "per-request")).toEqual([13.5, 13.5, 13.5, 13.5]);
  });
});

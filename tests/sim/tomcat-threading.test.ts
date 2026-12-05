import { describe, expect, it } from "vitest";
import { BINS, DEFAULT_ACCEPT_COUNT, DEFAULT_MAX_CONNECTIONS, DEFAULT_MAX_THREADS, HORIZON_MS, SLOW_MS, connectionState, isSlow, nioFrames, simulate } from "@/lib/sim/tomcat-threading";

const base = { threads: 200, durationMs: 100, rate: 500, slowShare: 0, virtual: false };

describe("defaults", () => {
  it("match Spring Boot 3's Tomcat defaults", () => {
    expect([DEFAULT_MAX_THREADS, DEFAULT_MAX_CONNECTIONS, DEFAULT_ACCEPT_COUNT]).toEqual([200, 8192, 100]);
  });
});

describe("isSlow", () => {
  it("marks exactly the requested share, spread evenly", () => {
    const slow = Array.from({ length: 100 }, (_, i) => isSlow(i, 0.25)).filter(Boolean).length;
    expect(slow).toBe(25);
    expect([0, 1, 2, 3].map((i) => isSlow(i, 0.25))).toEqual([false, false, false, true]);
    expect(Array.from({ length: 50 }, (_, i) => isSlow(i, 0)).some(Boolean)).toBe(false);
  });
});

describe("simulate", () => {
  it("never queues when there are plenty of workers (Little's law: 500/s x 0.1 s = 50 busy)", () => {
    const r = simulate(base);
    expect(r.requests).toBe(5000);
    expect(r.waitMaxMs).toBe(0);
    expect(r.peakQueued).toBe(0);
    expect(r.peakBusy).toBe(50);
    expect(r.verdict).toBe("ok");
    expect(r.latencyP99Ms).toBe(100);
  });

  it("reproduces the note's overload: 100 workers, 100 ms requests, 10,000 arriving together wait ~9.9 s", () => {
    // Arrivals 10,000 per second for the first moments are effectively simultaneous at 0.1 ms spacing.
    const r = simulate({ threads: 100, durationMs: 100, rate: 10_000, slowShare: 0, virtual: false });
    expect(r.verdict).toBe("overload");
    expect(r.capacity).toBe(1000);
    expect(r.utilisation).toBe(10);
    expect(r.peakQueued).toBeGreaterThan(0);
    expect(r.waitMaxMs).toBeGreaterThan(8000);
    expect(r.latencyP99Ms).toBeGreaterThan(r.waitP99Ms);
  });

  it("keeps queue wait at zero until arrivals exceed capacity, then grows it without bound", () => {
    // 10 workers x 100 ms = 100 req/s capacity.
    const at = (rate: number) => simulate({ ...base, threads: 10, rate });
    expect(at(90).waitMaxMs).toBe(0);
    expect(at(100).waitMaxMs).toBe(0);
    expect(at(150).waitMaxMs).toBeGreaterThan(at(110).waitMaxMs);
    expect(at(110).verdict).toBe("overload");
  });

  it("lets a few slow requests exhaust the pool even though average load is low", () => {
    // 20 workers, 100 ms requests at 100/s is 50% busy; but 3% hung for 5 s (3/s x 5 s = 15 stuck workers) saturates it.
    const healthy = simulate({ ...base, threads: 20, rate: 100 });
    const hung = simulate({ ...base, threads: 20, rate: 100, slowShare: 0.03 });
    expect(healthy.waitMaxMs).toBe(0);
    expect(hung.peakBusy).toBe(20);
    expect(hung.waitMaxMs).toBeGreaterThan(0);
    expect(hung.verdict).not.toBe("ok");
    expect(hung.latencyP99Ms).toBeGreaterThanOrEqual(SLOW_MS);
  });

  it("removes the worker queue with virtual threads, whatever the pool size", () => {
    const r = simulate({ threads: 1, durationMs: 100, rate: 1000, slowShare: 0.05, virtual: true });
    expect(r.waitMaxMs).toBe(0);
    expect(r.peakQueued).toBe(0);
    expect(r.capacity).toBe(Infinity);
    expect(r.verdict).toBe("ok");
    expect(r.peakBusy).toBeGreaterThan(100);
  });

  it("samples the timeline at BINS points and never reports more busy than workers", () => {
    const r = simulate({ ...base, threads: 7, rate: 300 });
    expect(r.busy).toHaveLength(BINS);
    expect(r.queued).toHaveLength(BINS);
    expect(Math.max(...r.busy)).toBeLessThanOrEqual(7);
    expect(r.drainMs).toBeGreaterThan(HORIZON_MS * 0.9);
  });

  it("handles zero arrivals", () => {
    const r = simulate({ ...base, rate: 0 });
    expect(r.requests).toBe(0);
    expect(r.peakBusy).toBe(0);
    expect(r.verdict).toBe("ok");
  });
});

describe("connectionState", () => {
  const p = { open: 10_000, activeShare: 0, threads: 200, maxConnections: 8192, acceptCount: 100, virtual: false };

  it("costs no worker for any number of idle connections", () => {
    const s = connectionState({ ...p, open: 5_000 });
    expect(s).toMatchObject({ accepted: 5000, idle: 5000, active: 0, busyWorkers: 0, queued: 0, backlog: 0, refused: 0 });
  });

  it("fills the backlog after max-connections, then refuses the rest", () => {
    expect(connectionState({ ...p, open: 8200 })).toMatchObject({ accepted: 8192, backlog: 8, refused: 0 });
    expect(connectionState({ ...p, open: 10_000 })).toMatchObject({ accepted: 8192, backlog: 100, refused: 1708 });
  });

  it("needs workers only for active connections, and queues the excess", () => {
    expect(connectionState({ ...p, open: 1000, activeShare: 0.1 })).toMatchObject({ active: 100, busyWorkers: 100, queued: 0 });
    expect(connectionState({ ...p, open: 1000, activeShare: 0.5 })).toMatchObject({ active: 500, busyWorkers: 200, queued: 300 });
  });

  it("uses no pool workers with virtual threads", () => {
    expect(connectionState({ ...p, open: 1000, activeShare: 0.5, virtual: true })).toMatchObject({ busyWorkers: 0, queued: 0 });
  });
});

describe("nioFrames", () => {
  it("ends with the socket back at the poller and the worker free", () => {
    const f = nioFrames();
    expect(f.length).toBeGreaterThan(5);
    expect(f.at(-1)?.active).toContain("poller");
    expect(f[2].active).toEqual(["poller"]);
  });
});

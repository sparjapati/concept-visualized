import { describe, expect, it } from "vitest";
import {
  DEFAULT_FD,
  GC_PAUSE_MS,
  PROCESSES,
  allInformed,
  averageRounds,
  clockScript,
  compareVc,
  crash,
  createClocks,
  createFd,
  createGossip,
  currentPhi,
  deliver,
  fdRun,
  gcPause,
  gossipRound,
  happenedBefore,
  hlcLess,
  hlcLocal,
  hlcReceive,
  inventedOrders,
  localEvent,
  phiExponential,
  phiNormal,
  pittelRounds,
  runGossip,
  sendMessage,
  verdict,
  type ClockWorld,
  type FdConfig,
} from "@/lib/sim/gossip-heartbeats-clocks";

describe("gossip", () => {
  it("starts with only the origin informed and grows monotonically", () => {
    let w = createGossip({ n: 16, fanout: 1, style: "push", seed: 3 });
    expect(w.history).toEqual([1]);
    for (let i = 0; i < 30 && !allInformed(w); i++) {
      const before = w.history.at(-1)!;
      w = gossipRound(w);
      expect(w.history.at(-1)!).toBeGreaterThanOrEqual(before);
    }
    expect(allInformed(w)).toBe(true);
  });

  it("push with fanout 1 at most doubles the informed count per round", () => {
    let w = createGossip({ n: 16, fanout: 1, style: "push", seed: 9 });
    while (!allInformed(w)) {
      const before = w.history.at(-1)!;
      w = gossipRound(w);
      expect(w.history.at(-1)!).toBeLessThanOrEqual(2 * before);
    }
  });

  it("is deterministic for a seed", () => {
    const a = runGossip({ n: 12, fanout: 2, style: "pushpull", seed: 5 });
    const b = runGossip({ n: 12, fanout: 2, style: "pushpull", seed: 5 });
    expect(a.history).toEqual(b.history);
  });

  it("reaches everyone in about log2(n) + ln(n) rounds on average (Pittel), for push fanout 1", () => {
    for (const n of [16, 64, 256]) {
      const avg = averageRounds(n, 1, "push", 200);
      expect(avg).toBeGreaterThan(Math.log2(n));
      expect(Math.abs(avg - pittelRounds(n))).toBeLessThan(2.5);
    }
  });

  it("grows logarithmically: 64× more nodes costs only a few more rounds", () => {
    const small = averageRounds(16, 1, "push", 200);
    const big = averageRounds(1024, 1, "push", 50);
    // log growth: ratio ≈ (10 + 6.9) / (4 + 2.8) ≈ 2.5; linear growth would be 64.
    expect(big / small).toBeLessThan(3.2);
    expect(big - small).toBeLessThan(15);
  }, 20_000);

  it("is faster with push-pull than push, and with a bigger fanout", () => {
    const push = averageRounds(16, 1, "push");
    const pushpull = averageRounds(16, 1, "pushpull");
    const push3 = averageRounds(16, 3, "push");
    expect(pushpull).toBeLessThan(push);
    expect(push3).toBeLessThan(push);
  });

  it("counts messages: push sends only from informed nodes, pull from every node", () => {
    const push = gossipRound(createGossip({ n: 8, fanout: 2, style: "push", seed: 1 }));
    expect(push.messages).toBe(2);
    const pull = gossipRound(createGossip({ n: 8, fanout: 2, style: "pull", seed: 1 }));
    expect(pull.messages).toBe(16);
  });
});

describe("phi accrual", () => {
  it("matches -log10(1 - F(t)) for a normal distribution", () => {
    // mean 1000 ms, sd 100 ms
    expect(phiNormal(1000, 1000, 100)).toBeCloseTo(-Math.log10(0.5), 4); // 0.301
    expect(phiNormal(1000 + 1.644854 * 100, 1000, 100)).toBeCloseTo(-Math.log10(0.05), 3); // 1.301
    expect(phiNormal(1000 + 3.090232 * 100, 1000, 100)).toBeCloseTo(3, 3);
    expect(phiNormal(1000 + 5.612001 * 100, 1000, 100)).toBeCloseTo(8, 2);
    expect(phiNormal(500, 1000, 100)).toBeGreaterThan(0);
    expect(phiNormal(500, 1000, 100)).toBeLessThan(1e-5);
  });

  it("stays finite far into the tail", () => {
    const phi = phiNormal(10_000, 1000, 100);
    expect(Number.isFinite(phi)).toBe(true);
    expect(phi).toBeGreaterThan(1000);
  });

  it("Cassandra's exponential variant reaches 8 at 8 × ln(10) × mean", () => {
    expect(phiExponential(8 * Math.LN10 * 1000, 1000)).toBeCloseTo(8, 6);
  });
});

describe("failure detection", () => {
  const cfg = (patch: Partial<FdConfig>): FdConfig => ({ ...DEFAULT_FD, ...patch });

  it("a healthy calm network gives no false positives with either detector", () => {
    const w = fdRun(createFd(cfg({ timeoutMs: 2000 })), 120_000);
    expect(w.phi.falsePositives).toBe(0);
    expect(w.fixed.falsePositives).toBe(0);
    expect(currentPhi(w)).toBeLessThan(8);
  });

  it("on a calm network phi detects a crash faster than a 5 s timeout", () => {
    for (const seed of [1, 2, 3]) {
      let w = fdRun(createFd(cfg({ seed })), 20_000);
      w = fdRun(crash(w), 8000);
      expect(w.phi.detectedAfterMs).not.toBeNull();
      expect(w.fixed.detectedAfterMs).not.toBeNull();
      expect(w.phi.detectedAfterMs!).toBeLessThan(2500);
      expect(w.fixed.detectedAfterMs!).toBeGreaterThanOrEqual(4000);
    }
  });

  it("on a jittery network a 2 s timeout cries wolf while phi adapts", () => {
    for (const seed of [1, 2, 3]) {
      const w = fdRun(createFd(cfg({ network: "jittery", timeoutMs: 2000, seed })), 120_000);
      expect(w.fixed.falsePositives).toBeGreaterThan(0);
      expect(w.phi.falsePositives).toBe(0);
    }
  });

  it("a GC pause longer than phi's tolerance is a false positive for phi but not for a 5 s timeout", () => {
    let w = fdRun(createFd(cfg({})), 20_000);
    w = fdRun(gcPause(w), GC_PAUSE_MS + 3000);
    expect(w.phi.falsePositives).toBe(1);
    expect(w.fixed.falsePositives).toBe(0);
    expect(w.phi.suspect).toBe(false); // trusted again once heartbeats resume
  });
});

/** Random run of local events, sends and deliveries. */
function randomRun(seed: number, steps: number): ClockWorld {
  let s = seed;
  const rand = () => {
    s = (s * 1103515245 + 12345) % 2147483648;
    return s / 2147483648;
  };
  let w = createClocks();
  for (let i = 0; i < steps; i++) {
    const r = rand();
    const p = Math.floor(rand() * PROCESSES);
    if (r < 0.3) w = localEvent(w, p);
    else if (r < 0.65) w = sendMessage(w, p, (p + 1 + Math.floor(rand() * (PROCESSES - 1))) % PROCESSES);
    else if (w.pending.length) w = deliver(w, w.pending[Math.floor(rand() * w.pending.length)].msg);
  }
  return w;
}

describe("logical clocks", () => {
  it("Lamport: a send then receive orders the receive after the send", () => {
    let w = createClocks();
    w = localEvent(w, 0);
    w = sendMessage(w, 0, 1);
    w = deliver(w, 1);
    expect(w.events.map((e) => e.lamport)).toEqual([1, 2, 3]);
    expect(w.events.map((e) => e.vc)).toEqual([
      [1, 0, 0],
      [2, 0, 0],
      [2, 1, 0],
    ]);
  });

  it("the clock condition holds: a → b implies L(a) < L(b), and HLC(a) < HLC(b)", () => {
    for (let seed = 1; seed <= 40; seed++) {
      const w = randomRun(seed, 40);
      for (const a of w.events)
        for (const b of w.events)
          if (happenedBefore(w.events, a.id, b.id)) {
            expect(a.lamport).toBeLessThan(b.lamport);
            expect(hlcLess(a.hlc, b.hlc)).toBe(true);
          }
    }
  });

  it("vector clocks classify every pair exactly as happened-before does", () => {
    for (let seed = 1; seed <= 40; seed++) {
      const w = randomRun(seed, 40);
      for (const a of w.events)
        for (const b of w.events) {
          if (a.id === b.id) continue;
          const order = compareVc(a.vc, b.vc);
          const ab = happenedBefore(w.events, a.id, b.id);
          const ba = happenedBefore(w.events, b.id, a.id);
          expect(order).toBe(ab ? "before" : ba ? "after" : "concurrent");
        }
    }
  });

  it("Lamport alone can't tell: L(a) < L(b) for a concurrent pair", () => {
    const w = clockScript("blind");
    const v = verdict(w, w.selected[0], w.selected[1])!;
    expect(v.a.lamport).toBeLessThan(v.b.lamport);
    expect(v.relation).toBe("concurrent");
    expect(v.lamportAmbiguous).toBe(true);
    // b (L2) and c (L3) are both ordered after d (L1) by Lamport, yet concurrent with it.
    expect(inventedOrders(w)).toBe(2);
  });

  it("chain: vector clocks prove a → d through the message", () => {
    const w = clockScript("chain");
    const v = verdict(w, w.selected[0], w.selected[1])!;
    expect(v.relation).toBe("before");
    expect(v.lamportFirst).toBe("a");
  });

  it("concurrent writes on two processes are concurrent, and their merge sees both", () => {
    const w = clockScript("concurrent");
    const v = verdict(w, w.selected[0], w.selected[1])!;
    expect(v.relation).toBe("concurrent");
    const last = w.events.at(-1)!;
    expect(compareVc(w.events[0].vc, last.vc)).toBe("before");
    expect(compareVc(w.events[1].vc, last.vc)).toBe("before");
  });

  it("skew: the wall clock stamps a receive before its send; HLC doesn't", () => {
    const w = clockScript("skew");
    const v = verdict(w, w.selected[0], w.selected[1])!;
    expect(v.relation).toBe("before");
    expect(v.wallWrong).toBe(true);
    expect(v.b.wallMs).toBeLessThan(v.a.wallMs);
    expect(v.hlcFirst).toBe("a");
  });

  it("HLC follows the paper's rules and stays close to physical time", () => {
    expect(hlcLocal({ l: 10, c: 0 }, 5)).toEqual({ l: 10, c: 1 });
    expect(hlcLocal({ l: 10, c: 3 }, 20)).toEqual({ l: 20, c: 0 });
    expect(hlcReceive({ l: 10, c: 2 }, { l: 10, c: 5 }, 8)).toEqual({ l: 10, c: 6 });
    expect(hlcReceive({ l: 10, c: 2 }, { l: 30, c: 1 }, 8)).toEqual({ l: 30, c: 2 });
    expect(hlcReceive({ l: 10, c: 2 }, { l: 9, c: 1 }, 40)).toEqual({ l: 40, c: 0 });
    const w = randomRun(7, 60);
    const maxSkew = 290; // largest pairwise difference in SKEW_MS
    for (const e of w.events) {
      expect(e.hlc.l).toBeGreaterThanOrEqual(e.wallMs);
      expect(e.hlc.l - e.wallMs).toBeLessThanOrEqual(maxSkew);
    }
  });
});

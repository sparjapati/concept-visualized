import { describe, expect, it } from "vitest";
import {
  INITIAL_RTO_MS,
  INITIAL_WINDOW,
  JITTER_BUFFER_MS,
  LINK_GAP_MS,
  MIN_RTO_MS,
  SEGMENTS,
  firstRto,
  isLost,
  nextRto,
  simulateTcp,
  simulateUdp,
  type LinkParams,
} from "@/lib/sim/tcp-udp";

const base: LinkParams = { rttMs: 100, lossPct: 0, seed: 1, drops: {}, scenario: "file" };
const withDrop = (...seqs: number[]): LinkParams => ({ ...base, drops: Object.fromEntries(seqs.map((s) => [s, true])) });

describe("seeded loss", () => {
  it("is deterministic and follows the loss rate roughly", () => {
    const p = { ...base, lossPct: 20, seed: 7 };
    const a = Array.from({ length: 1000 }, (_, i) => isLost(p, i, 0));
    const b = Array.from({ length: 1000 }, (_, i) => isLost(p, i, 0));
    expect(a).toEqual(b);
    const rate = a.filter(Boolean).length / 1000;
    expect(rate).toBeGreaterThan(0.15);
    expect(rate).toBeLessThan(0.25);
  });

  it("a clicked drop overrides the random draw for the first transmission only", () => {
    expect(isLost(withDrop(3), 3, 0)).toBe(true);
    expect(isLost(withDrop(3), 3, 1)).toBe(false);
    expect(isLost({ ...base, lossPct: 100, drops: { 2: false } }, 2, 0)).toBe(false);
    expect(isLost({ ...base, lossPct: 0 }, 2, 0)).toBe(false);
  });
});

describe("RTO (RFC 6298)", () => {
  it("first sample: SRTT = R, RTTVAR = R/2, RTO = SRTT + 4·RTTVAR, floored at 1 s", () => {
    expect(INITIAL_RTO_MS).toBe(1000);
    expect(firstRto(100)).toEqual({ srtt: 100, rttvar: 50, rto: MIN_RTO_MS });
    expect(firstRto(400).rto).toBe(400 + 4 * 200);
  });

  it("later samples use alpha 1/8 and beta 1/4", () => {
    const s = nextRto(firstRto(400), 400);
    expect(s.rttvar).toBeCloseTo(0.75 * 200);
    expect(s.srtt).toBeCloseTo(400);
    expect(s.rto).toBeCloseTo(400 + 4 * 150);
  });
});

describe("clean link", () => {
  const tcp = simulateTcp(base);
  const udp = simulateUdp(base);

  it("TCP pays one RTT of handshake before any data; UDP sends at once", () => {
    expect(tcp.handshakeMs).toBe(100);
    expect(Math.min(...tcp.transmissions.map((t) => t.sentAt))).toBe(100);
    expect(udp.segments[0].sentAt).toBe(0);
    expect(udp.segments[0].deliveredAt).toBe(50);
  });

  it("everything arrives, nothing is retransmitted, and UDP finishes at least one RTT sooner", () => {
    expect(tcp.retransmissions).toBe(0);
    expect(udp.lost).toBe(0);
    expect(tcp.segments.every((s) => s.deliveredAt !== null)).toBe(true);
    expect(tcp.completionMs - udp.completionMs).toBeGreaterThanOrEqual(100);
  });

  it("slow start: only the initial window goes out before the first ACK, and cwnd grows by one per ACK", () => {
    const firstAck = 100 + 100; // first segment sent at 100 ms, ACK back one RTT later
    expect(tcp.transmissions.filter((t) => t.sentAt < firstAck).length).toBe(INITIAL_WINDOW);
    expect(tcp.cwnd[0].cwnd).toBe(INITIAL_WINDOW);
    expect(Math.max(...tcp.cwnd.map((c) => c.cwnd))).toBe(INITIAL_WINDOW + SEGMENTS);
  });

  it("the link spaces packets by the serialization gap", () => {
    expect(udp.segments[1].sentAt - udp.segments[0].sentAt).toBe(LINK_GAP_MS);
  });
});

describe("one lost segment in the middle", () => {
  const tcp = simulateTcp(withDrop(5));
  const udp = simulateUdp(withDrop(5));

  it("TCP recovers with a fast retransmit after 3 duplicate ACKs, no timeout", () => {
    expect(tcp.fastRetransmits).toBe(1);
    expect(tcp.timeouts).toBe(0);
    expect(tcp.transmissions.filter((t) => t.seq === 5).map((t) => t.reason)).toEqual(["new", "fast"]);
  });

  it("head-of-line blocking: segments that arrived after the hole wait for it, then go up together", () => {
    const s5 = tcp.segments[5];
    for (const s of tcp.segments.slice(6)) {
      if (s.firstArrival! < s5.deliveredAt!) expect(s.deliveredAt).toBe(s5.deliveredAt);
    }
    expect(tcp.segments[6].heldMs).toBeGreaterThan(0);
    expect(tcp.maxBuffered).toBeGreaterThanOrEqual(3);
  });

  it("congestion control halves the window on loss (ssthresh = flight / 2), then grows it slowly", () => {
    const fr = tcp.events.find((e) => e.kind === "retransmit")!.t;
    const before = Math.max(...tcp.cwnd.filter((c) => c.t < fr).map((c) => c.cwnd));
    const after = tcp.cwnd.filter((c) => c.t > fr);
    expect(Math.min(...after.map((c) => c.cwnd))).toBeLessThanOrEqual(before / 2);
    // Congestion avoidance: less than one segment per ACK once recovered.
    const last = after.slice(-2);
    expect(last[1].cwnd - last[0].cwnd).toBeLessThan(1);
  });

  it("UDP hands over everything else immediately and just misses #6", () => {
    expect(udp.lost).toBe(1);
    expect(udp.segments[5].deliveredAt).toBeNull();
    expect(udp.segments[6].deliveredAt).toBe(udp.segments[6].sentAt + 50);
  });
});

describe("losing the last segment", () => {
  it("no later segments means no duplicate ACKs, so TCP waits for the 1 s retransmission timeout", () => {
    const tcp = simulateTcp(withDrop(SEGMENTS - 1));
    expect(tcp.fastRetransmits).toBe(0);
    expect(tcp.timeouts).toBe(1);
    const last = tcp.segments[SEGMENTS - 1];
    expect(last.deliveredAt! - last.firstSentAt).toBeGreaterThanOrEqual(MIN_RTO_MS);
    expect(tcp.transmissions.at(-1)!.reason).toBe("rto");
  });

  it("the timer backs off: a second timeout for the same segment waits twice as long", () => {
    // Find a seeded run where a timeout retransmission is itself lost.
    for (let seed = 0; seed < 400; seed++) {
      const tcp = simulateTcp({ ...base, seed, lossPct: 25 });
      const rtos = tcp.transmissions.filter((t) => t.reason === "rto");
      for (let i = 1; i < rtos.length; i++) {
        if (rtos[i].seq === rtos[i - 1].seq && rtos[i - 1].arriveAt === null) {
          const prevGap = rtos[i - 1].sentAt - tcp.transmissions.filter((t) => t.seq === rtos[i].seq && t.sentAt < rtos[i - 1].sentAt).at(-1)!.sentAt;
          expect(rtos[i].sentAt - rtos[i - 1].sentAt).toBeGreaterThan(prevGap * 1.5);
          return;
        }
      }
    }
    throw new Error("no back-off case found");
  });
});

describe("random loss, many seeds", () => {
  for (const lossPct of [5, 15, 25]) {
    it(`${lossPct}%: TCP delivers every segment exactly in order; UDP loses exactly the first-try losses`, () => {
      for (let seed = 0; seed < 40; seed++) {
        const p = { ...base, lossPct, seed };
        const tcp = simulateTcp(p);
        const udp = simulateUdp(p);
        const times = tcp.segments.map((s) => s.deliveredAt);
        expect(times.every((t) => t !== null)).toBe(true);
        for (let i = 1; i < times.length; i++) expect(times[i]!).toBeGreaterThanOrEqual(times[i - 1]!);
        const firstTryLost = Array.from({ length: SEGMENTS }, (_, i) => isLost(p, i, 0)).filter(Boolean).length;
        expect(udp.lost).toBe(firstTryLost);
        expect(tcp.transmissions.filter((t) => t.attempt === 0 && t.arriveAt === null).length).toBe(firstTryLost);
      }
    });
  }

  it("same inputs, same run", () => {
    const p = { ...base, lossPct: 15, seed: 3 };
    expect(simulateTcp(p)).toEqual(simulateTcp(p));
  });
});

describe("live video scenario", () => {
  const live: LinkParams = { ...base, scenario: "live" };

  it("on a clean link nothing is late for either protocol", () => {
    expect(simulateTcp(live).lateCount).toBe(0);
    expect(simulateUdp(live).lateCount).toBe(0);
  });

  it("one lost frame: UDP skips it; TCP delivers it late and holds the frames behind it past their deadline", () => {
    const p = { ...live, drops: { 5: true } };
    const tcp = simulateTcp(p);
    const udp = simulateUdp(p);
    expect(udp.lost).toBe(1);
    expect(udp.lateCount).toBe(0);
    expect(tcp.segments[5].late).toBe(true);
    expect(tcp.lateCount).toBeGreaterThan(1);
    expect(tcp.segments[5].deadline).toBe(tcp.segments[5].readyAt + 50 + JITTER_BUFFER_MS);
  });
});

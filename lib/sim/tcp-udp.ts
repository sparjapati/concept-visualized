/**
 * TCP vs UDP: the same numbered stream sent over the same lossy link, once over each.
 *
 * UDP (RFC 768) sends each datagram as soon as it is ready and the receiver hands it to the app on
 * arrival; a lost datagram is simply missing. TCP (RFC 9293) first spends one round trip on the
 * three-way handshake, then sends segments within a congestion window, the receiver returns a
 * cumulative ACK for every segment and holds anything that arrives after a gap until the gap is
 * filled (head-of-line blocking), and the sender repairs losses with a fast retransmit after three
 * duplicate ACKs or, failing that, a retransmission timeout.
 *
 * Congestion control is a simplified Reno (RFC 5681): slow start from an initial window of 10
 * (RFC 6928), +1/cwnd per ACK in congestion avoidance, ssthresh = max(flight/2, 2) and
 * cwnd = ssthresh + 3 on three duplicate ACKs, cwnd = 1 on a timeout, plus NewReno's partial-ACK
 * retransmit (RFC 6582) so several losses in one window don't all wait for timeouts, and go-back-N
 * after a timeout. The RTO follows RFC 6298 (1 s initial and minimum, doubled on each expiry). Not modelled: handshake or
 * ACK loss, delayed ACKs, SACK, the receive window (flow control), reordering and jitter.
 * Pure: `simulateTcp(params)` and `simulateUdp(params)` return the whole run.
 */

export const SEGMENTS = 24;
/** RFC 6928: min(10·MSS, max(2·MSS, 14600 bytes)), i.e. 10 full-size segments. */
export const INITIAL_WINDOW = 10;
/** Time to put one packet on the wire. Illustrative. */
export const LINK_GAP_MS = 4;
/** Live scenario: the app produces one video frame (one packet here) every 40 ms, i.e. 25 fps. */
export const LIVE_INTERVAL_MS = 40;
/** Live scenario: how long past its one-way trip a frame may arrive and still be played. Illustrative. */
export const JITTER_BUFFER_MS = 60;
/** RFC 6298: initial RTO 1 s, and an RTO below 1 s SHOULD be rounded up to 1 s. */
export const INITIAL_RTO_MS = 1000;
export const MIN_RTO_MS = 1000;
/** RFC 6298 allows a maximum RTO of at least 60 s. */
export const MAX_RTO_MS = 60_000;
export const RTT_OPTIONS = [20, 100, 300] as const;

export type Scenario = "file" | "live";

export type LinkParams = {
  rttMs: number;
  /** Chance that any one transmission is lost, 0–100. */
  lossPct: number;
  seed: number;
  /** The reader's clicks: true = drop this packet's first transmission, false = let it through. */
  drops: Record<number, boolean>;
  scenario: Scenario;
  segments?: number;
};

/** A deterministic uniform draw in [0, 1) for one transmission of one packet. */
function draw(seed: number, seq: number, attempt: number): number {
  let h = Math.imul(seed + 1, 0x9e3779b1) ^ Math.imul(seq + 1, 0x85ebca77) ^ Math.imul(attempt + 1, 0xc2b2ae3d);
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  h ^= h >>> 16;
  return (h >>> 0) / 2 ** 32;
}

/** Whether transmission `attempt` (0 = first) of packet `seq` is lost. Both protocols share the draw. */
export function isLost(p: LinkParams, seq: number, attempt: number): boolean {
  if (attempt === 0 && p.drops[seq] !== undefined) return p.drops[seq];
  return draw(p.seed, seq, attempt) < p.lossPct / 100;
}

/** When the app has packet `seq` ready to send: all at once for a file, one per frame for live video. */
export function readyAt(p: LinkParams, seq: number, dataStart: number): number {
  return p.scenario === "live" ? dataStart + seq * LIVE_INTERVAL_MS : dataStart;
}

/** Live scenario: the latest a frame can reach the app and still be played. */
export function deadlineOf(p: LinkParams, seq: number, dataStart: number): number {
  return readyAt(p, seq, dataStart) + p.rttMs / 2 + JITTER_BUFFER_MS;
}

export type RtoState = { srtt: number; rttvar: number; rto: number };
const clampRto = (rto: number) => Math.min(Math.max(rto, MIN_RTO_MS), MAX_RTO_MS);
/** Clock granularity G in RFC 6298's RTO = SRTT + max(G, 4·RTTVAR). */
const CLOCK_G_MS = 1;

/** RFC 6298 (2.2): the first RTT sample R. */
export function firstRto(r: number): RtoState {
  const srtt = r;
  const rttvar = r / 2;
  return { srtt, rttvar, rto: clampRto(srtt + Math.max(CLOCK_G_MS, 4 * rttvar)) };
}

/** RFC 6298 (2.3): a later sample, alpha = 1/8, beta = 1/4 (RTTVAR first, using the old SRTT). */
export function nextRto(s: RtoState, r: number): RtoState {
  const rttvar = 0.75 * s.rttvar + 0.25 * Math.abs(s.srtt - r);
  const srtt = 0.875 * s.srtt + 0.125 * r;
  return { srtt, rttvar, rto: clampRto(srtt + Math.max(CLOCK_G_MS, 4 * rttvar)) };
}

export type Transmission = {
  seq: number;
  /** 0 = first transmission. */
  attempt: number;
  sentAt: number;
  /** null when this transmission was lost. */
  arriveAt: number | null;
  reason: "new" | "fast" | "rto";
};

export type TcpEventKind = "handshake" | "loss" | "retransmit" | "timeout" | "release" | "done";
export type TcpEvent = { t: number; kind: TcpEventKind; text: string };

export type TcpSegment = {
  seq: number;
  readyAt: number;
  firstSentAt: number;
  /** When the first copy reached the receiver; null never happens for a finished run. */
  firstArrival: number | null;
  /** When the receiver handed it to the app (in order). */
  deliveredAt: number | null;
  attempts: number;
  /** Time spent in the receive buffer waiting for an earlier gap: head-of-line blocking. */
  heldMs: number;
  deadline: number;
  late: boolean;
};

export type TcpRun = {
  handshakeMs: number;
  dataStart: number;
  segments: TcpSegment[];
  transmissions: Transmission[];
  events: TcpEvent[];
  /** Congestion window (in segments) after each change. */
  cwnd: { t: number; cwnd: number }[];
  completionMs: number;
  retransmissions: number;
  fastRetransmits: number;
  timeouts: number;
  /** Most segments held in the receive buffer at once. */
  maxBuffered: number;
  /** Live scenario: frames that reached the app after their deadline. */
  lateCount: number;
};

type QueuedEvent =
  | { t: number; order: number; kind: "ready" }
  | { t: number; order: number; kind: "arrive"; seq: number }
  | { t: number; order: number; kind: "ack"; ack: number }
  | { t: number; order: number; kind: "rto"; timer: number };

type Pending = QueuedEvent extends infer E ? (E extends QueuedEvent ? Omit<E, "order"> : never) : never;

const round1 = (x: number) => Math.round(x * 10) / 10;
const n1 = (seq: number) => `#${seq + 1}`;

export function simulateTcp(p: LinkParams): TcpRun {
  const n = p.segments ?? SEGMENTS;
  const ow = p.rttMs / 2;
  const dataStart = p.rttMs;

  const queue: QueuedEvent[] = [];
  let order = 0;
  const push = (e: Pending) => queue.push({ ...e, order: order++ } as QueuedEvent);
  const pop = (): QueuedEvent => {
    let best = 0;
    for (let i = 1; i < queue.length; i++) {
      const a = queue[i];
      const b = queue[best];
      if (a.t < b.t || (a.t === b.t && a.order < b.order)) best = i;
    }
    return queue.splice(best, 1)[0];
  };

  const segs: TcpSegment[] = Array.from({ length: n }, (_, seq) => ({
    seq,
    readyAt: readyAt(p, seq, dataStart),
    firstSentAt: NaN,
    firstArrival: null,
    deliveredAt: null,
    attempts: 0,
    heldMs: 0,
    deadline: deadlineOf(p, seq, dataStart),
    late: false,
  }));
  const transmissions: Transmission[] = [];
  const events: TcpEvent[] = [
    { t: 0, kind: "handshake", text: "SYN →: the client asks to open a connection" },
    { t: ow, kind: "handshake", text: "← SYN-ACK: the server agrees; no data has moved yet" },
    { t: dataStart, kind: "handshake", text: `ACK →, carrying the first data: the handshake cost 1 RTT (${p.rttMs} ms)` },
  ];

  // Sender
  let cwnd = INITIAL_WINDOW;
  let ssthresh = Infinity;
  let sndUna = 0;
  let nextSeq = 0;
  let dupAcks = 0;
  let inRecovery = false;
  let recover = -1;
  let linkFree = dataStart;
  let rto: RtoState | null = null;
  let rtoMs = INITIAL_RTO_MS;
  let timer: { id: number; fireAt: number } | null = null;
  let timerIds = 0;
  const cwndTrace = [{ t: dataStart, cwnd }];
  const setCwnd = (t: number, v: number) => {
    cwnd = v;
    cwndTrace.push({ t, cwnd: round1(v) });
  };

  // Receiver
  let rcvNext = 0;
  const buffered = new Set<number>();
  let maxBuffered = 0;
  let holeReported = -1;

  let fastRetransmits = 0;
  let timeouts = 0;

  const armTimer = (from: number) => {
    timer = { id: ++timerIds, fireAt: from + rtoMs };
    push({ t: timer.fireAt, kind: "rto", timer: timer.id });
  };

  const transmit = (seq: number, now: number, reason: Transmission["reason"]) => {
    const sentAt = Math.max(now, linkFree);
    linkFree = sentAt + LINK_GAP_MS;
    const s = segs[seq];
    const attempt = s.attempts++;
    if (attempt === 0) s.firstSentAt = sentAt;
    const lost = isLost(p, seq, attempt);
    transmissions.push({ seq, attempt, sentAt, arriveAt: lost ? null : sentAt + ow, reason });
    if (lost) events.push({ t: sentAt, kind: "loss", text: `${n1(seq)} is lost on the way${attempt > 0 ? " (again)" : ""}` });
    else push({ t: sentAt + ow, kind: "arrive", seq });
    if (!timer) armTimer(sentAt);
  };

  const trySend = (now: number) => {
    while (nextSeq < n && segs[nextSeq].readyAt <= now && nextSeq - sndUna < Math.floor(cwnd)) {
      transmit(nextSeq, now, "new");
      nextSeq++;
    }
  };

  push({ t: dataStart, kind: "ready" });
  if (p.scenario === "live") for (let i = 1; i < n; i++) push({ t: segs[i].readyAt, kind: "ready" });

  for (let guard = 0; queue.length > 0 && sndUna < n && guard < 100_000; guard++) {
    const e = pop();
    if (e.kind === "ready") {
      trySend(e.t);
    } else if (e.kind === "arrive") {
      const s = segs[e.seq];
      s.firstArrival ??= e.t;
      if (e.seq >= rcvNext) buffered.add(e.seq);
      if (e.seq === rcvNext) {
        const from = rcvNext;
        while (buffered.has(rcvNext)) {
          buffered.delete(rcvNext);
          segs[rcvNext].deliveredAt = e.t;
          rcvNext++;
        }
        if (rcvNext - from > 1) {
          events.push({
            t: e.t,
            kind: "release",
            text: `${n1(from)} fills the gap: ${n1(from)}–${n1(rcvNext - 1)} go up to the app at once`,
          });
        }
      } else if (e.seq > rcvNext && holeReported !== rcvNext) {
        holeReported = rcvNext;
        events.push({
          t: e.t,
          kind: "loss",
          text: `${n1(e.seq)} arrives but ${n1(rcvNext)} is missing: held in the buffer, duplicate ACK “still need ${n1(rcvNext)}”`,
        });
      }
      maxBuffered = Math.max(maxBuffered, buffered.size);
      push({ t: e.t + ow, kind: "ack", ack: rcvNext });
    } else if (e.kind === "ack") {
      const { ack, t } = e;
      if (ack > sndUna) {
        const k = ack - 1;
        // Karn: sample only a segment sent once, and only when this ACK answered it directly.
        if (segs[k].attempts === 1 && segs[k].deliveredAt === segs[k].firstArrival) {
          const r = t - segs[k].firstSentAt;
          rto = rto ? nextRto(rto, r) : firstRto(r);
          rtoMs = rto.rto;
        }
        const oldUna = sndUna;
        sndUna = ack;
        nextSeq = Math.max(nextSeq, sndUna);
        dupAcks = 0;
        if (inRecovery) {
          if (ack > recover) {
            inRecovery = false;
            setCwnd(t, ssthresh);
          } else {
            // NewReno partial ACK: the next hole is lost too; resend it now.
            setCwnd(t, Math.max(cwnd - (ack - oldUna) + 1, 1));
            events.push({ t, kind: "retransmit", text: `partial ACK: ${n1(sndUna)} is missing too, resend it` });
            transmit(sndUna, t, "fast");
          }
        } else if (cwnd < ssthresh) {
          setCwnd(t, cwnd + 1);
        } else {
          setCwnd(t, cwnd + 1 / cwnd);
        }
        // RFC 6298 (5.2, 5.3): stop the timer when all is ACKed, otherwise restart it.
        timer = null;
        if (sndUna < nextSeq) armTimer(t);
        trySend(t);
      } else if (ack === sndUna && nextSeq > sndUna) {
        dupAcks++;
        if (!inRecovery && dupAcks === 3) {
          const flight = nextSeq - sndUna;
          const old = cwnd;
          ssthresh = Math.max(Math.floor(flight / 2), 2);
          inRecovery = true;
          recover = nextSeq - 1;
          setCwnd(t, ssthresh + 3);
          fastRetransmits++;
          events.push({
            t,
            kind: "retransmit",
            text: `3 duplicate ACKs → fast retransmit ${n1(sndUna)}; cwnd ${round1(old)} → ${ssthresh} (+3 while recovering)`,
          });
          transmit(sndUna, t, "fast");
        } else if (inRecovery && dupAcks > 3) {
          setCwnd(t, cwnd + 1);
          trySend(t);
        }
      }
    } else if (e.kind === "rto") {
      // `timer` is reassigned inside closures, which TypeScript's narrowing can't see.
      const active = timer as { id: number } | null;
      if (!active || active.id !== e.timer) continue;
      timeouts++;
      const flight = nextSeq - sndUna;
      ssthresh = Math.max(Math.floor(flight / 2), 2);
      inRecovery = false;
      dupAcks = 0;
      setCwnd(e.t, 1);
      events.push({
        t: e.t,
        kind: "timeout",
        text: `no ACK for ${n1(sndUna)} within the ${rtoMs} ms RTO → timeout: resend it, cwnd → 1, next RTO ${Math.min(rtoMs * 2, MAX_RTO_MS)} ms`,
      });
      rtoMs = Math.min(rtoMs * 2, MAX_RTO_MS);
      timer = null;
      transmit(sndUna, e.t, "rto");
      // Go back N (as BSD-derived stacks do): everything after it is resent as the window reopens.
      nextSeq = sndUna + 1;
    }
  }

  let lateCount = 0;
  for (const s of segs) {
    s.heldMs = s.deliveredAt !== null && s.firstArrival !== null ? s.deliveredAt - s.firstArrival : 0;
    s.late = p.scenario === "live" && s.deliveredAt !== null && s.deliveredAt > s.deadline;
    if (s.late) lateCount++;
  }
  const completionMs = Math.max(...segs.map((s) => s.deliveredAt ?? 0));
  events.push({ t: completionMs, kind: "done", text: `every segment delivered, in order, at ${Math.round(completionMs)} ms` });
  events.sort((a, b) => a.t - b.t);

  return {
    handshakeMs: p.rttMs,
    dataStart,
    segments: segs,
    transmissions,
    events,
    cwnd: cwndTrace,
    completionMs,
    retransmissions: transmissions.filter((t) => t.attempt > 0).length,
    fastRetransmits,
    timeouts,
    maxBuffered,
    lateCount,
  };
}

export type UdpSegment = { seq: number; readyAt: number; sentAt: number; deliveredAt: number | null; deadline: number; late: boolean };
export type UdpRun = { segments: UdpSegment[]; completionMs: number; lost: number; lateCount: number };

export function simulateUdp(p: LinkParams): UdpRun {
  const n = p.segments ?? SEGMENTS;
  const ow = p.rttMs / 2;
  let linkFree = 0;
  const segments: UdpSegment[] = Array.from({ length: n }, (_, seq) => {
    const ready = readyAt(p, seq, 0);
    const sentAt = Math.max(ready, linkFree);
    linkFree = sentAt + LINK_GAP_MS;
    const deliveredAt = isLost(p, seq, 0) ? null : sentAt + ow;
    const deadline = deadlineOf(p, seq, 0);
    return { seq, readyAt: ready, sentAt, deliveredAt, deadline, late: p.scenario === "live" && deliveredAt !== null && deliveredAt > deadline };
  });
  return {
    segments,
    completionMs: Math.max(0, ...segments.map((s) => s.deliveredAt ?? 0)),
    lost: segments.filter((s) => s.deliveredAt === null).length,
    lateCount: segments.filter((s) => s.late).length,
  };
}

/** Segments in TCP's receive buffer at time t: arrived, but waiting for an earlier gap. */
export function heldAt(run: TcpRun, t: number): number[] {
  return run.segments.filter((s) => s.firstArrival !== null && s.firstArrival <= t && (s.deliveredAt === null || s.deliveredAt > t)).map((s) => s.seq);
}

/** The congestion window in force at time t. */
export function cwndAt(run: TcpRun, t: number): number {
  let c = run.cwnd[0].cwnd;
  for (const point of run.cwnd) if (point.t <= t) c = point.cwnd;
  return c;
}

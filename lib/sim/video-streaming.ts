/**
 * Design a video streaming platform: adaptive bitrate (ABR) playback over a bitrate ladder, plus
 * the estimate, edge-cache and chunked-transcoding calculators the case study's deep dives use.
 *
 * The player model: video is cut into fixed-length segments, each available in every rendition.
 * The player downloads one segment at a time, picks the next segment's rendition with an ABR rule,
 * and plays from its buffer. Playback starts when the first segment arrives; if the buffer runs
 * dry the video stalls (rebuffers) until the next segment arrives. Request latency is ignored:
 * a download takes exactly its size divided by the link's bandwidth.
 */

// ---------------------------------------------------------------- the ladder

export type Rendition = { label: string; kbps: number };

/**
 * A subset of the example H.264 ladder in Apple's HLS Authoring Specification (item 1.25, kbit/s).
 * Real services tune their ladder per title; these are a reference point, not a recommendation.
 */
export const LADDER: readonly Rendition[] = [
  { label: "234p", kbps: 145 },
  { label: "360p", kbps: 365 },
  { label: "432p", kbps: 730 },
  { label: "540p", kbps: 2_000 },
  { label: "720p", kbps: 4_500 },
  { label: "1080p", kbps: 7_800 },
];

const KBPS = LADDER.map((r) => r.kbps);
const LOWEST = 0;
const HIGHEST = LADDER.length - 1;

// ---------------------------------------------------------------- player settings (illustrative)

/** Seconds of wall-clock time the sim replays. */
export const SESSION_S = 120;
/** The player stops fetching when another segment would push the buffer past this (illustrative). */
export const MAX_BUFFER_S = 30;
/** Throughput rule: use only this share of the estimated throughput (illustrative). */
export const SAFETY = 0.8;
/** Throughput rule: how many recent segment downloads the harmonic mean covers (illustrative). */
export const HISTORY = 5;
/**
 * Buffer-based rule: BBA-0's piecewise-linear rate map (Huang et al., SIGCOMM 2014) with the
 * reservoir and cushion scaled down from the paper's 90 s reservoir in a 240 s buffer.
 */
export const BBA = { reservoirS: 6, cushionS: 15 } as const;

export type Algo = "throughput" | "buffer";
export type Trace = "steady" | "drop" | "fluctuating";
export type SegmentS = 2 | 4 | 6;

export type PlaybackConfig = { algo: Algo; segmentS: SegmentS; trace: Trace; peakKbps: number };

// ---------------------------------------------------------------- bandwidth traces

/** Multipliers of the peak for the fluctuating trace, one per 6-second block, cycling. */
const FLUCTUATION = [1, 0.5, 0.85, 0.3, 0.95, 0.6, 0.25, 0.8, 0.45, 1];
const FLUCTUATION_BLOCK_S = 6;
export const DROP_START_S = 40;
export const DROP_END_S = 70;
const DROP_SHARE = 0.08;

/** The link's bandwidth (kbit/s) during second ⌊t⌋. Constant within each whole second. */
export function bandwidthAt(trace: Trace, peakKbps: number, t: number): number {
  const second = Math.max(0, Math.floor(t + 1e-9));
  switch (trace) {
    case "steady":
      return peakKbps;
    case "drop":
      return second >= DROP_START_S && second < DROP_END_S ? peakKbps * DROP_SHARE : peakKbps;
    case "fluctuating":
      return peakKbps * FLUCTUATION[Math.floor(second / FLUCTUATION_BLOCK_S) % FLUCTUATION.length];
  }
}

/** Seconds to download `kbits` starting at `start`, integrating the piecewise-constant trace. */
export function downloadTime(trace: Trace, peakKbps: number, start: number, kbits: number): number {
  let t = start;
  let left = kbits;
  for (;;) {
    const rate = bandwidthAt(trace, peakKbps, t);
    const boundary = Math.floor(t + 1e-9) + 1;
    const canSend = rate * (boundary - t);
    if (canSend >= left) return t + left / rate - start;
    left -= canSend;
    t = boundary;
  }
}

// ---------------------------------------------------------------- ABR rules

/** Harmonic mean of throughput samples; null when there are none. Damps one unusually fast download. */
export function harmonicMean(samples: readonly number[]): number | null {
  if (samples.length === 0) return null;
  return samples.length / samples.reduce((sum, x) => sum + 1 / x, 0);
}

/** Throughput rule: the highest rendition at or below SAFETY × estimate; the lowest without an estimate. */
export function throughputChoice(estimateKbps: number | null): number {
  if (estimateKbps === null) return LOWEST;
  const budget = SAFETY * estimateKbps;
  let pick = LOWEST;
  KBPS.forEach((k, i) => {
    if (k <= budget) pick = i;
  });
  return pick;
}

/** BBA-0's rate map f(B): lowest rate in the reservoir, rising linearly across the cushion to the highest. */
export function bbaRateMap(bufferS: number): number {
  const { reservoirS, cushionS } = BBA;
  if (bufferS <= reservoirS) return KBPS[LOWEST];
  if (bufferS >= reservoirS + cushionS) return KBPS[HIGHEST];
  return KBPS[LOWEST] + ((KBPS[HIGHEST] - KBPS[LOWEST]) * (bufferS - reservoirS)) / cushionS;
}

/**
 * BBA-0's choice: stay at the current rendition until f(B) crosses the next rendition up (then
 * take the highest rendition below f(B)) or the next one down (then the lowest above f(B)).
 */
export function bbaChoice(bufferS: number, current: number): number {
  const { reservoirS, cushionS } = BBA;
  if (bufferS <= reservoirS) return LOWEST;
  if (bufferS >= reservoirS + cushionS) return HIGHEST;
  const f = bbaRateMap(bufferS);
  const up = KBPS[Math.min(current + 1, HIGHEST)];
  const down = KBPS[Math.max(current - 1, LOWEST)];
  if (current < HIGHEST && f >= up) {
    let pick = LOWEST;
    KBPS.forEach((k, i) => {
      if (k < f) pick = i;
    });
    return pick;
  }
  if (current > LOWEST && f <= down) {
    const above = KBPS.findIndex((k) => k > f);
    return above === -1 ? HIGHEST : above;
  }
  return current;
}

// ---------------------------------------------------------------- playback

export type SegmentRecord = {
  index: number;
  rendition: number;
  /** When the request went out and when the last byte arrived (s). */
  start: number;
  end: number;
  /** Buffer (s of video) when the request went out and just after the segment was added. */
  bufferBefore: number;
  bufferAfter: number;
  /** Measured throughput of this download (kbit/s) and the estimate used to choose it (null: none yet). */
  throughputKbps: number;
  estimateKbps: number | null;
};

export type Stall = { start: number; end: number };

export type PlaybackRun = {
  config: PlaybackConfig;
  segments: SegmentRecord[];
  /** Buffer level over time, as polyline points; two points share a `t` where a segment lands. */
  buffer: { t: number; b: number }[];
  /** Rebuffering intervals after playback started. */
  stalls: Stall[];
  /** When playback started (first segment arrived). */
  startupS: number | null;
};

export function simulatePlayback(config: PlaybackConfig): PlaybackRun {
  const { algo, segmentS, trace, peakKbps } = config;
  const segments: SegmentRecord[] = [];
  const stalls: Stall[] = [];
  const buffer: { t: number; b: number }[] = [{ t: 0, b: 0 }];
  const samples: number[] = [];
  let t = 0;
  let b = 0;
  let playing = false;
  let startupS: number | null = null;
  let current = LOWEST;

  while (t < SESSION_S) {
    // Buffer full: idle (still playing) until one more segment fits.
    if (b + segmentS > MAX_BUFFER_S) {
      const wait = b + segmentS - MAX_BUFFER_S;
      t += wait;
      b -= wait;
      buffer.push({ t, b });
      if (t >= SESSION_S) break;
    }

    const estimateKbps = harmonicMean(samples.slice(-HISTORY));
    const rendition = segments.length === 0 ? LOWEST : algo === "throughput" ? throughputChoice(estimateKbps) : bbaChoice(b, current);
    const kbits = KBPS[rendition] * segmentS;
    const d = downloadTime(trace, peakKbps, t, kbits);
    const bufferBefore = b;

    if (playing) {
      if (b >= d - 1e-9) {
        b = Math.max(0, b - d);
        buffer.push({ t: t + d, b });
      } else {
        buffer.push({ t: t + b, b: 0 });
        stalls.push({ start: t + b, end: t + d });
        b = 0;
        buffer.push({ t: t + d, b: 0 });
      }
    } else {
      buffer.push({ t: t + d, b: 0 });
    }

    t += d;
    b += segmentS;
    buffer.push({ t, b });
    if (!playing) {
      playing = true;
      startupS = t;
    }
    samples.push(kbits / d);
    current = rendition;
    segments.push({ index: segments.length, rendition, start: t - d, end: t, bufferBefore, bufferAfter: b, throughputKbps: kbits / d, estimateKbps });
  }

  return { config, segments, buffer, stalls, startupS };
}

export type PlaybackSummary = {
  /** Segments fully downloaded by the cursor. */
  segments: number;
  avgKbps: number;
  switches: number;
  /** Seconds spent rebuffering after startup, up to the cursor. */
  rebufferS: number;
  stallCount: number;
  startupS: number | null;
};

/** What has happened by `untilS` (default: the whole run). */
export function summarize(run: PlaybackRun, untilS = Infinity): PlaybackSummary {
  const done = run.segments.filter((s) => s.end <= untilS);
  const kb = done.map((s) => KBPS[s.rendition]);
  let switches = 0;
  for (let i = 1; i < done.length; i++) if (done[i].rendition !== done[i - 1].rendition) switches++;
  const started = run.stalls.filter((s) => s.start < untilS);
  const rebufferS = started.reduce((sum, s) => sum + Math.min(s.end, untilS) - s.start, 0);
  return {
    segments: done.length,
    avgKbps: kb.length ? kb.reduce((a, x) => a + x, 0) / kb.length : 0,
    switches,
    rebufferS,
    stallCount: started.length,
    startupS: run.startupS !== null && run.startupS <= untilS ? run.startupS : null,
  };
}

/** The rendition being downloaded (or last downloaded) at time t, for the bitrate step line. */
export function renditionAt(run: PlaybackRun, t: number): number | null {
  const seg = run.segments.find((s) => s.start <= t && t < s.end) ?? [...run.segments].reverse().find((s) => s.end <= t);
  return seg ? seg.rendition : null;
}

// ---------------------------------------------------------------- estimates

export type EstimateInput = {
  dailyViewers: number;
  watchMinPerViewer: number;
  avgPlaybackMbps: number;
  uploadsPerDay: number;
  avgVideoMin: number;
  /** Bitrate of the uploaded original, kept alongside the renditions. */
  sourceMbps: number;
  replicas: number;
  peakFactor: number;
};

const SECONDS_PER_DAY = 24 * 60 * 60;

/** Decimal units: 1 GB = 10^9 bytes, 1 PB = 10^15 bytes, 1 Tbps = 10^12 bit/s. */
export function estimate(i: EstimateInput) {
  const hoursUploadedPerDay = (i.uploadsPerDay * i.avgVideoMin) / 60;
  const ladderMbps = KBPS.reduce((a, b) => a + b, 0) / 1_000;
  const ladderGbPerHour = (ladderMbps * 3_600) / 8 / 1_000;
  const sourceGbPerHour = (i.sourceMbps * 3_600) / 8 / 1_000;
  const storedTbPerDay = (hoursUploadedPerDay * (ladderGbPerHour + sourceGbPerHour) * i.replicas) / 1_000;
  const ingressGbps = (hoursUploadedPerDay * 3_600 * i.sourceMbps) / SECONDS_PER_DAY / 1_000;
  const egressBytesPerDay = (i.dailyViewers * i.watchMinPerViewer * 60 * i.avgPlaybackMbps * 1e6) / 8;
  const egressPbPerDay = egressBytesPerDay / 1e15;
  const avgEgressTbps = (egressBytesPerDay * 8) / SECONDS_PER_DAY / 1e12;
  return {
    uploadsPerSec: i.uploadsPerDay / SECONDS_PER_DAY,
    hoursUploadedPerDay,
    ladderMbps,
    ladderGbPerHour,
    sourceGbPerHour,
    storedTbPerDay,
    storedPbPerYear: (storedTbPerDay * 365) / 1_000,
    ingressGbps,
    egressPbPerDay,
    avgEgressTbps,
    peakEgressTbps: avgEgressTbps * i.peakFactor,
    egressToIngress: avgEgressTbps / (ingressGbps / 1_000),
  };
}

export const ESTIMATE_DEFAULTS: EstimateInput = {
  dailyViewers: 200e6,
  watchMinPerViewer: 30,
  avgPlaybackMbps: 2,
  uploadsPerDay: 1e6,
  avgVideoMin: 8,
  sourceMbps: 10,
  replicas: 3,
  peakFactor: 2,
};

// ---------------------------------------------------------------- edge cache

function harmonicNumber(n: number, s: number): number {
  let sum = 0;
  for (let k = 1; k <= n; k++) sum += 1 / Math.pow(k, s);
  return sum;
}

/**
 * Share of views an edge cache answers when popularity follows Zipf(s) over `catalogue` videos and
 * the cache holds the `cached` most popular ones (an idealised popularity-aware cache).
 */
export function edgeHitRatio(cached: number, catalogue: number, s: number): number {
  const k = Math.max(0, Math.min(Math.floor(cached), catalogue));
  if (k === 0) return 0;
  return harmonicNumber(k, s) / harmonicNumber(catalogue, s);
}

// ---------------------------------------------------------------- chunked transcoding

/**
 * Encoding cost per rendition: CPU-seconds per second of video (illustrative, grows with pixels).
 * Same order as LADDER.
 */
export const ENCODE_COST = [0.1, 0.2, 0.3, 0.45, 0.9, 1.8];
/** Fixed CPU-seconds per task: fetch the chunk, start the encoder, upload the result (illustrative). */
export const TASK_OVERHEAD_S = 3;

export type TranscodeInput = { videoMin: number; chunkS: number; workers: number };

/** Splits the video into chunks, one task per chunk per rendition, and schedules longest-first onto workers. */
export function transcodeTime({ videoMin, chunkS, workers }: TranscodeInput) {
  const videoS = videoMin * 60;
  const chunks = Math.ceil(videoS / chunkS);
  const taskS: number[] = [];
  for (let c = 0; c < chunks; c++) {
    const len = Math.min(chunkS, videoS - c * chunkS);
    ENCODE_COST.forEach((cost) => taskS.push(TASK_OVERHEAD_S + len * cost));
  }
  const sorted = [...taskS].sort((a, b) => b - a);
  const load = new Array<number>(Math.max(1, Math.min(workers, sorted.length))).fill(0);
  for (const d of sorted) {
    let min = 0;
    for (let w = 1; w < load.length; w++) if (load[w] < load[min]) min = w;
    load[min] += d;
  }
  const sequentialS = taskS.reduce((a, b) => a + b, 0);
  const parallelS = Math.max(...load);
  return { chunks, tasks: taskS.length, taskS, sequentialS, parallelS, speedup: sequentialS / parallelS };
}

/** Buffer level (s) at time t, interpolated along the run's buffer polyline (the later point at a jump). */
export function bufferAt(run: PlaybackRun, t: number): number {
  const pts = run.buffer;
  let value = pts[0].b;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const p = pts[i];
    if (p.t > t) {
      if (p.t === a.t) return value;
      return a.b + ((p.b - a.b) * (t - a.t)) / (p.t - a.t);
    }
    value = p.b;
  }
  return value;
}

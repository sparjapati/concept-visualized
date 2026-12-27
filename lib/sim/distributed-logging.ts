/**
 * Design a distributed logging system: the ingest pipeline under a burst, plus the estimate,
 * indexing-strategy and retention-cost calculators the case study's deep dives use.
 *
 * The pipeline model, one tick per simulated second, fleet-wide totals:
 *   apps → agent buffers → Kafka (partitions) → indexer consumers → searchable.
 * Agents forward to Kafka at most PRODUCE_PER_PARTITION lines/s per partition; one indexer consumer
 * per partition indexes at most CONSUME_PER_PARTITION lines/s. Whatever agents can't forward waits
 * in their buffer; whatever indexers can't keep up with waits in Kafka (consumer lag). Kafka keeps
 * days of data, so it never drops lines here; the agent buffer is bounded, and when it would
 * overflow the overload policy decides what happens. All constants are illustrative.
 */

// ---------------------------------------------------------------- levels

export type Level = "error" | "warn" | "info" | "debug";

/** Priority order: the first level is the last one shed. */
export const LEVELS: readonly Level[] = ["error", "warn", "info", "debug"];

/** Share of lines at each level (illustrative; real mixes vary a lot by service). */
export const LEVEL_MIX: Readonly<Record<Level, number>> = { error: 0.03, warn: 0.07, info: 0.3, debug: 0.6 };

export type LevelCounts = Record<Level, number>;
const zero = (): LevelCounts => ({ error: 0, warn: 0, info: 0, debug: 0 });
const total = (c: LevelCounts) => c.error + c.warn + c.info + c.debug;
const split = (lines: number): LevelCounts => ({
  error: lines * LEVEL_MIX.error,
  warn: lines * LEVEL_MIX.warn,
  info: lines * LEVEL_MIX.info,
  debug: lines * LEVEL_MIX.debug,
});

// ---------------------------------------------------------------- pipeline constants (illustrative)

/** Simulated seconds in one run. */
export const RUN_S = 360;
/** The incident: the log rate is multiplied by the burst factor in [start, end). */
export const BURST_START_S = 60;
export const BURST_END_S = 120;
/** Hosts in the fleet and bytes per line, used to express buffers per agent. */
export const HOSTS = 2_000;
export const LINE_BYTES = 500;
/** Lines/s the agents can forward into one Kafka partition. */
export const PRODUCE_PER_PARTITION = 30_000;
/** Lines/s one indexer consumer (one per partition) can parse, index and write. */
export const CONSUME_PER_PARTITION = 20_000;
/** A 2 MB in-memory buffer per agent: 4,000 lines × 2,000 hosts. */
export const MEMORY_BUFFER_LINES = ((2 * 1_000_000) / LINE_BYTES) * HOSTS;
/** A 1 GB disk buffer per agent: 2 M lines × 2,000 hosts. */
export const DISK_BUFFER_LINES = ((1 * 1_000_000_000) / LINE_BYTES) * HOSTS;
/** Batching plus the index refresh: seconds from leaving Kafka to being searchable. */
export const INDEX_DELAY_S = 2;
/** Sampling policy: once the buffer is this full, keep only SAMPLE_KEEP of debug and info lines. */
export const SAMPLE_THRESHOLD = 0.5;
export const SAMPLE_KEEP = 0.1;

export type BufferKind = "memory" | "disk";
export type Policy = "block" | "drop-newest" | "drop-debug" | "sample";

export type PipelineConfig = {
  /** Fleet-wide lines per second outside the incident. */
  normalRate: number;
  /** Multiplier during the incident. */
  burstFactor: number;
  /** Kafka partitions, one indexer consumer each. */
  partitions: number;
  buffer: BufferKind;
  policy: Policy;
};

export const bufferCapacity = (b: BufferKind) => (b === "memory" ? MEMORY_BUFFER_LINES : DISK_BUFFER_LINES);

export function rateAt(cfg: PipelineConfig, t: number): number {
  return t >= BURST_START_S && t < BURST_END_S ? cfg.normalRate * cfg.burstFactor : cfg.normalRate;
}

// ---------------------------------------------------------------- admission into a full buffer

export type Admission = { admitted: LevelCounts; lost: LevelCounts; heldBack: number };

/**
 * How many of the offered lines enter a buffer with `space` free, by policy:
 * block admits what fits and holds the rest back in the app (nothing lost, the app waits);
 * drop-newest and sample lose every level in proportion; drop-debug fills by priority
 * (error, warn, info, debug), so debug is lost first.
 */
export function admit(offered: LevelCounts, space: number, policy: Policy): Admission {
  const want = total(offered);
  const room = Math.max(space, 0);
  if (want <= room) return { admitted: { ...offered }, lost: zero(), heldBack: 0 };
  const admitted = zero();
  const lost = zero();
  if (policy === "drop-debug") {
    let left = room;
    for (const l of LEVELS) {
      admitted[l] = Math.min(offered[l], left);
      lost[l] = offered[l] - admitted[l];
      left -= admitted[l];
    }
    return { admitted, lost, heldBack: 0 };
  }
  const f = want === 0 ? 0 : room / want;
  for (const l of LEVELS) admitted[l] = offered[l] * f;
  if (policy === "block") return { admitted, lost, heldBack: want - room };
  for (const l of LEVELS) lost[l] = offered[l] - admitted[l];
  return { admitted, lost, heldBack: 0 };
}

// ---------------------------------------------------------------- the run

export type Tick = {
  t: number;
  /** Lines/s the apps tried to log this second. */
  rate: number;
  /** Lines waiting in agent buffers, at the end of the second. */
  agent: number;
  /** Kafka consumer lag: lines written to Kafka but not yet indexed. */
  lag: number;
  /** Lines the apps couldn't hand to the agent (block policy only). */
  appBacklog: number;
  /** Estimated seconds from a line being logged now to being searchable. */
  freshnessS: number;
  blocking: boolean;
  sampling: boolean;
  lostSoFar: LevelCounts;
};

export type PipelineRun = {
  config: PipelineConfig;
  points: Tick[];
  lost: LevelCounts;
  offered: number;
  indexed: number;
  peakAgent: number;
  peakLag: number;
  peakFreshnessS: number;
  /** Seconds the app spent blocked on a full buffer. */
  appBlockedS: number;
  /** First second after the burst with every queue drained, or null if not within the run. */
  caughtUpAtS: number | null;
  /** If not caught up: seconds more at normal load, at least (Infinity if it never will). */
  remainingCatchUpS: number | null;
  /** The normal rate alone exceeds what the agents can forward or the indexers can index. */
  underProvisioned: boolean;
  produceCap: number;
  consumeCap: number;
};

export function simulatePipeline(cfg: PipelineConfig): PipelineRun {
  const produceCap = cfg.partitions * PRODUCE_PER_PARTITION;
  const consumeCap = cfg.partitions * CONSUME_PER_PARTITION;
  const capacity = bufferCapacity(cfg.buffer);
  let agent = 0;
  let lag = 0;
  let appBacklog = 0;
  let offeredTotal = 0;
  let indexed = 0;
  let blockedS = 0;
  let caughtUpAtS: number | null = null;
  const lost = zero();
  const points: Tick[] = [];

  for (let t = 0; t < RUN_S; t++) {
    const rate = rateAt(cfg, t);
    offeredTotal += rate;
    const offered = split(rate + appBacklog);

    // Sampling kicks in early, at a fill threshold, before the buffer is full.
    const sampling = cfg.policy === "sample" && agent >= SAMPLE_THRESHOLD * capacity;
    if (sampling) {
      for (const l of ["info", "debug"] as const) {
        const out = offered[l] * (1 - SAMPLE_KEEP);
        offered[l] -= out;
        lost[l] += out;
      }
    }

    // Lines that will leave for Kafka this second free room too.
    const space = capacity - agent + produceCap;
    const a = admit(offered, space, cfg.policy);
    for (const l of LEVELS) lost[l] += a.lost[l];
    appBacklog = a.heldBack;
    const blocking = a.heldBack > 0;
    if (blocking) blockedS += 1;

    const inBuffer = agent + total(a.admitted);
    const shipped = Math.min(inBuffer, produceCap);
    agent = inBuffer - shipped;

    lag += shipped;
    const consumed = Math.min(lag, consumeCap);
    lag -= consumed;
    indexed += consumed;

    // Little's law per stage: time in queue ≈ depth / drain rate.
    const freshnessS = INDEX_DELAY_S + (agent + appBacklog) / produceCap + lag / consumeCap;
    points.push({ t, rate, agent, lag, appBacklog, freshnessS, blocking, sampling, lostSoFar: { ...lost } });

    if (caughtUpAtS === null && t >= BURST_END_S && agent < 1 && appBacklog < 1 && lag < 1) caughtUpAtS = t;
  }

  const underProvisioned = cfg.normalRate > consumeCap || cfg.normalRate > produceCap;
  const last = points[points.length - 1];
  const backlog = last.agent + last.lag + last.appBacklog;
  const spare = Math.min(consumeCap, produceCap) - cfg.normalRate;
  const remainingCatchUpS = caughtUpAtS !== null ? null : spare <= 0 ? Infinity : backlog / spare;

  return {
    config: cfg,
    points,
    lost,
    offered: offeredTotal,
    indexed,
    peakAgent: Math.max(...points.map((p) => p.agent)),
    peakLag: Math.max(...points.map((p) => p.lag)),
    peakFreshnessS: Math.max(...points.map((p) => p.freshnessS)),
    appBlockedS: blockedS,
    caughtUpAtS,
    remainingCatchUpS,
    underProvisioned,
    produceCap,
    consumeCap,
  };
}

/** The tick at a replay cursor (clamped to the run). */
export function tickAt(run: PipelineRun, t: number): Tick {
  const i = Math.min(Math.max(Math.floor(t), 0), run.points.length - 1);
  return run.points[i];
}

// ---------------------------------------------------------------- back-of-the-envelope estimate

export type EstimateInput = {
  hosts: number;
  linesPerHostPerS: number;
  bytesPerLine: number;
  peakFactor: number;
  /** Raw bytes ÷ compressed bytes. */
  compression: number;
  hotDays: number;
  coldDays: number;
};

export const ESTIMATE_DEFAULTS: EstimateInput = {
  hosts: HOSTS,
  linesPerHostPerS: 25,
  bytesPerLine: LINE_BYTES,
  peakFactor: 10,
  compression: 10,
  hotDays: 7,
  coldDays: 90,
};

export function estimate(i: EstimateInput) {
  const linesPerS = i.hosts * i.linesPerHostPerS;
  const mbPerS = (linesPerS * i.bytesPerLine) / 1e6;
  const rawGbPerDay = (mbPerS * 86_400) / 1_000;
  const compressedGbPerDay = rawGbPerDay / i.compression;
  const fullTextHotTb = (rawGbPerDay * FULL_TEXT.storedRatio * (1 + FULL_TEXT.replicas) * i.hotDays) / 1_000;
  /** Cold as plain compressed archives (cheap, but must be restored before searching). */
  const coldTb = (compressedGbPerDay * i.coldDays) / 1_000;
  /** Cold as one searchable copy (source plus index, no replica), e.g. a snapshot in object storage. */
  const coldSearchableTb = (rawGbPerDay * FULL_TEXT.storedRatio * i.coldDays) / 1_000;
  return {
    linesPerS,
    linesPerDay: linesPerS * 86_400,
    mbPerS,
    peakLinesPerS: linesPerS * i.peakFactor,
    peakMbPerS: mbPerS * i.peakFactor,
    rawGbPerDay,
    compressedGbPerDay,
    fullTextHotTb,
    coldTb,
    coldSearchableTb,
  };
}

// ---------------------------------------------------------------- indexing strategies (illustrative constants)

/** Elasticsearch-style: every term of every line goes into an inverted index. */
export const FULL_TEXT = {
  /** Stored bytes ÷ raw bytes: compressed source plus the inverted index and doc values. */
  storedRatio: 1.1,
  /** Index part of storedRatio. */
  indexRatio: 0.6,
  /** Replica copies on top of the primary; each replica indexes the line again. */
  replicas: 1,
  /** Raw MB/s one core can tokenise and index. */
  mbPerSPerCore: 5,
  /** A term lookup: fixed overhead plus a little per GB in the window (more segments to visit). */
  queryBaseS: 0.1,
  queryPerGbS: 0.001,
} as const;

/** Loki-style: only the labels are indexed; lines sit compressed in chunks in object storage. */
export const LABELS = {
  chunkRatio: 0.1,
  indexRatio: 0.001,
  mbPerSPerCore: 50,
  queryBaseS: 0.1,
  /** Decompress-and-grep throughput per querier, and queriers working in parallel. */
  scanGbPerSPerQuerier: 1,
  queriers: 10,
} as const;

export type IndexInput = {
  dailyGb: number;
  /** How far back the needle search looks. */
  windowHours: number;
  /** Share of the window's data the label selector (e.g. one service) leaves to scan. */
  selectorFraction: number;
};

export type StrategyResult = { storedGbPerDay: number; indexGbPerDay: number; ingestCores: number; scannedGb: number; queryS: number };

export function indexCompare(i: IndexInput): { fullText: StrategyResult; labels: StrategyResult } {
  const mbPerS = (i.dailyGb * 1_000) / 86_400;
  const windowGb = (i.dailyGb * i.windowHours) / 24;
  const copies = 1 + FULL_TEXT.replicas;
  const scannedGb = windowGb * i.selectorFraction;
  return {
    fullText: {
      storedGbPerDay: i.dailyGb * FULL_TEXT.storedRatio * copies,
      indexGbPerDay: i.dailyGb * FULL_TEXT.indexRatio * copies,
      ingestCores: (mbPerS / FULL_TEXT.mbPerSPerCore) * copies,
      scannedGb: 0,
      queryS: FULL_TEXT.queryBaseS + FULL_TEXT.queryPerGbS * windowGb,
    },
    labels: {
      storedGbPerDay: i.dailyGb * (LABELS.chunkRatio + LABELS.indexRatio),
      indexGbPerDay: i.dailyGb * LABELS.indexRatio,
      ingestCores: mbPerS / LABELS.mbPerSPerCore,
      scannedGb,
      queryS: LABELS.queryBaseS + scannedGb / (LABELS.scanGbPerSPerQuerier * LABELS.queriers),
    },
  };
}

// ---------------------------------------------------------------- retention tiers (illustrative prices)

/** USD per GB-month: replicated SSD for hot search nodes, object storage for cold data. */
export const PRICE = { hotSsd: 0.1, object: 0.02 } as const;

export type Strategy = "full-text" | "labels";

/**
 * Steady-state storage bill: after D days of retention, D days of data are stored. Full-text keeps
 * hot days on replicated SSD and cold days as one copy in object storage (e.g. snapshots); the
 * label-only store keeps compressed chunks in object storage throughout.
 */
export function retentionCost(i: { dailyGb: number; strategy: Strategy; hotDays: number; coldDays: number }) {
  const full = i.strategy === "full-text";
  const hotGb = full ? i.dailyGb * FULL_TEXT.storedRatio * (1 + FULL_TEXT.replicas) * i.hotDays : i.dailyGb * (LABELS.chunkRatio + LABELS.indexRatio) * i.hotDays;
  const coldGb = full ? i.dailyGb * FULL_TEXT.storedRatio * i.coldDays : i.dailyGb * (LABELS.chunkRatio + LABELS.indexRatio) * i.coldDays;
  const hotUsd = hotGb * (full ? PRICE.hotSsd : PRICE.object);
  const coldUsd = coldGb * PRICE.object;
  return { hotGb, coldGb, hotUsd, coldUsd, monthlyUsd: hotUsd + coldUsd };
}

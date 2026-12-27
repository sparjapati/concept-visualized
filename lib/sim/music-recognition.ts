/**
 * Audio fingerprinting as in Avery Wang, "An Industrial-Strength Audio Search Algorithm" (ISMIR
 * 2003): a constellation map of spectrogram peaks, combinatorial hashes of anchor/target peak
 * pairs (f1, f2, Δt) stored with the anchor's time, an inverted index hash → (song, time), and
 * scoring by the tallest bin of the histogram of offsets t_song − t_clip.
 *
 * The spectrogram is synthetic: each song is a seeded constellation map on a small time ×
 * frequency grid (no FFT). Grid sizes, densities and thresholds are illustrative.
 */

/** Song length in frames, and the frequency bins of the simplified spectrogram. */
export const TIME_FRAMES = 200;
export const FREQ_BINS = 32;
/** Illustrative: 10 frames stand for one second. */
export const FRAMES_PER_SECOND = 10;
/** Wang's index entry: a 32-bit hash plus 32 bits of time offset and track ID. */
export const BYTES_PER_ENTRY = 8;
/**
 * Illustrative significance test: a match needs at least MIN_SCORE time-aligned hashes and
 * MIN_RATIO times the runner-up's score. (Wang picks the threshold from the score distribution of
 * wrong tracks for a target false-positive rate.)
 */
export const MIN_SCORE = 6;
export const MIN_RATIO = 1.5;

export type Peak = { t: number; f: number };
export type Song = {
  id: number;
  title: string;
  peaks: Peak[];
  /** A section copied later in the song (a repeated chorus): frames [from, from+length) reappear at `to`. */
  repeat?: { from: number; to: number; length: number };
};

export type FingerprintParams = {
  /** F: how many target-zone peaks each anchor is paired with. */
  fanOut: number;
  /** The target zone: Δt in [minDt, maxDt] frames after the anchor, |Δf| ≤ maxDf bins. */
  minDt: number;
  maxDt: number;
  maxDf: number;
};

export const DEFAULT_PARAMS: FingerprintParams = { fanOut: 5, minDt: 1, maxDt: 16, maxDf: 12 };
export const FAN_OUTS = [1, 2, 3, 5, 8, 10] as const;

// ---------------------------------------------------------------------------------------------
// Deterministic randomness

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A stable uniform value in [0, 1) for a tuple of integers. */
function hashUnit(...parts: number[]): number {
  let h = 0x811c9dc5;
  for (const p of parts) {
    h ^= p & 0xffff;
    h = Math.imul(h, 0x01000193);
    h ^= p >>> 16;
    h = Math.imul(h, 0x01000193);
  }
  return mulberry32(h)();
}

const byTimeThenFreq = (a: Peak, b: Peak) => a.t - b.t || a.f - b.f;

// ---------------------------------------------------------------------------------------------
// Songs

/**
 * A synthetic constellation map: 0–2 peaks per frame (about 1.1 on average), frequencies skewed
 * towards the low bins the way bass and vocals dominate real music, so some hashes are common.
 */
export function generateSong(id: number, title: string, seed: number, repeat?: Song["repeat"]): Song {
  const rnd = mulberry32(seed);
  const cells = new Set<number>();
  let peaks: Peak[] = [];
  for (let t = 0; t < TIME_FRAMES; t++) {
    const u = rnd();
    const count = u < 0.15 ? 0 : u < 0.75 ? 1 : 2;
    for (let i = 0; i < count; i++) {
      const f = Math.min(FREQ_BINS - 1, Math.floor(FREQ_BINS * rnd() ** 1.5));
      if (cells.has(t * FREQ_BINS + f)) continue;
      cells.add(t * FREQ_BINS + f);
      peaks.push({ t, f });
    }
  }
  if (repeat) {
    const shift = repeat.to - repeat.from;
    const kept = peaks.filter((p) => p.t < repeat.to || p.t >= repeat.to + repeat.length);
    const copied = peaks.filter((p) => p.t >= repeat.from && p.t < repeat.from + repeat.length).map((p) => ({ t: p.t + shift, f: p.f }));
    peaks = [...kept, ...copied];
  }
  return { id, title, peaks: peaks.sort(byTimeThenFreq), repeat };
}

/** The sim's catalogue: five made-up songs; "Copper Sky" repeats its chorus. */
export const SONGS: Song[] = [
  generateSong(0, "Neon Tide", 11),
  generateSong(1, "Paper Moons", 23),
  generateSong(2, "Low Orbit", 37),
  generateSong(3, "Glass Harbour", 41),
  generateSong(4, "Copper Sky", 59, { from: 40, to: 120, length: 40 }),
];

// ---------------------------------------------------------------------------------------------
// Hashes

const F_BITS = 5;
const DT_BITS = 6;

/** Packs (f1, f2, Δt) into one integer: f1 | f2 | Δt, 5 + 5 + 6 bits here (Wang: 32 bits in all). */
export function packHash(f1: number, f2: number, dt: number): number {
  return (f1 << (F_BITS + DT_BITS)) | (f2 << DT_BITS) | dt;
}

export function unpackHash(hash: number): { f1: number; f2: number; dt: number } {
  return { f1: hash >>> (F_BITS + DT_BITS), f2: (hash >>> DT_BITS) & ((1 << F_BITS) - 1), dt: hash & ((1 << DT_BITS) - 1) };
}

/** One fingerprint: the hash and its anchor's time (not part of the hash). */
export type HashEntry = { hash: number; t: number };

/**
 * Combinatorial hashing: every peak is an anchor, paired with the first F peaks (in time order)
 * of its target zone. Expects peaks sorted by time, then frequency.
 */
export function fingerprint(peaks: readonly Peak[], params: FingerprintParams): HashEntry[] {
  const out: HashEntry[] = [];
  for (let i = 0; i < peaks.length; i++) {
    const a = peaks[i];
    let paired = 0;
    for (let j = i + 1; j < peaks.length && paired < params.fanOut; j++) {
      const b = peaks[j];
      const dt = b.t - a.t;
      if (dt > params.maxDt) break;
      if (dt < params.minDt || Math.abs(b.f - a.f) > params.maxDf) continue;
      out.push({ hash: packHash(a.f, b.f, dt), t: a.t });
      paired++;
    }
  }
  return out;
}

export type Posting = { songId: number; t: number };
export type FingerprintIndex = {
  postings: Map<number, Posting[]>;
  /** Index entries (one per hash per song occurrence). */
  entries: number;
  /** Distinct hash values. */
  distinct: number;
  /** The longest posting list: the hottest hash. */
  hottest: number;
  bytes: number;
};

/** The inverted index: hash → every (song, anchor time) it occurs at. */
export function buildIndex(songs: readonly Song[], params: FingerprintParams): FingerprintIndex {
  const postings = new Map<number, Posting[]>();
  let entries = 0;
  for (const song of songs) {
    for (const { hash, t } of fingerprint(song.peaks, params)) {
      const list = postings.get(hash);
      if (list) list.push({ songId: song.id, t });
      else postings.set(hash, [{ songId: song.id, t }]);
      entries++;
    }
  }
  let hottest = 0;
  for (const list of postings.values()) hottest = Math.max(hottest, list.length);
  return { postings, entries, distinct: postings.size, hottest, bytes: entries * BYTES_PER_ENTRY };
}

const indexCache = new Map<number, FingerprintIndex>();
/** The catalogue's index for a fan-out (deterministic, so cached). */
export function catalogueIndex(fanOut: number): FingerprintIndex {
  let index = indexCache.get(fanOut);
  if (!index) {
    index = buildIndex(SONGS, { ...DEFAULT_PARAMS, fanOut });
    indexCache.set(fanOut, index);
  }
  return index;
}

// ---------------------------------------------------------------------------------------------
// The clip

export type ClipConfig = {
  songId: number;
  /** First frame of the clip in the song. */
  start: number;
  /** Clip length in frames. */
  length: number;
  /** Percent of the song's real peaks lost to noise. */
  dropPct: number;
  /** Spurious peaks added per second of clip (noise that looks like peaks). */
  extraPerSec: number;
  fanOut: number;
};

export const DEFAULT_CLIP: ClipConfig = { songId: 2, start: 60, length: 50, dropPct: 30, extraPerSec: 8, fanOut: DEFAULT_PARAMS.fanOut };

export type ClipPeak = Peak & { kind: "kept" | "spurious" };
export type Clip = {
  config: ClipConfig;
  /** Peaks the phone hears, times relative to the clip start, sorted. */
  peaks: ClipPeak[];
  /** The song's peaks lost to noise (clip-relative times). */
  dropped: Peak[];
};

/**
 * Cuts the clip out of the song and degrades it. Each real peak has a fixed random draw, so
 * raising the drop rate only ever removes more peaks; spurious peaks come from a fixed sequence.
 */
export function makeClip(config: ClipConfig): Clip {
  const song = SONGS[config.songId];
  const end = config.start + config.length;
  const peaks: ClipPeak[] = [];
  const dropped: Peak[] = [];
  const truth = new Set<number>();
  for (const p of song.peaks) {
    if (p.t < config.start || p.t >= end) continue;
    const local = { t: p.t - config.start, f: p.f };
    truth.add(local.t * FREQ_BINS + local.f);
    if (hashUnit(config.songId, p.t, p.f, 7) * 100 < config.dropPct) dropped.push(local);
    else peaks.push({ ...local, kind: "kept" });
  }
  const wanted = Math.min(
    Math.round((config.extraPerSec * config.length) / FRAMES_PER_SECOND),
    config.length * FREQ_BINS - truth.size,
  );
  const rnd = mulberry32(config.songId * 100_003 + config.start * 211 + config.length);
  const taken = new Set<number>();
  while (taken.size < wanted) {
    const t = Math.floor(rnd() * config.length);
    const f = Math.floor(rnd() * FREQ_BINS);
    const cell = t * FREQ_BINS + f;
    if (truth.has(cell) || taken.has(cell)) continue;
    taken.add(cell);
    peaks.push({ t, f, kind: "spurious" });
  }
  return { config, peaks: peaks.sort(byTimeThenFreq), dropped };
}

// ---------------------------------------------------------------------------------------------
// Matching

export type SongScore = {
  songId: number;
  /** Hash hits for this song, at any offset. */
  matches: number;
  /** Offset t_song − t_clip → hits: the histogram Wang scans for a peak. */
  histogram: Map<number, number>;
  /** The tallest bin: the number of time-aligned matching hashes. */
  score: number;
  bestOffset: number | null;
};

export type MatchResult = {
  clipHashes: number;
  scores: SongScore[];
  winner: number | null;
  runnerUp: number | null;
  /** Winner's score minus the runner-up's. */
  margin: number;
  recognized: boolean;
};

/** Looks up every clip hash, bins the hits by song and offset, and scores each song. */
export function matchClip(peaks: readonly Peak[], index: FingerprintIndex, params: FingerprintParams): MatchResult {
  const hashes = fingerprint(peaks, params);
  const scores: SongScore[] = SONGS.map((s) => ({ songId: s.id, matches: 0, histogram: new Map(), score: 0, bestOffset: null }));
  for (const { hash, t } of hashes) {
    for (const hit of index.postings.get(hash) ?? []) {
      const s = scores[hit.songId];
      const offset = hit.t - t;
      s.histogram.set(offset, (s.histogram.get(offset) ?? 0) + 1);
      s.matches++;
    }
  }
  for (const s of scores) {
    for (const [offset, count] of s.histogram) {
      if (count > s.score || (count === s.score && s.bestOffset !== null && offset < s.bestOffset)) {
        s.score = count;
        s.bestOffset = offset;
      }
    }
  }
  const ranked = [...scores].sort((a, b) => b.score - a.score || a.songId - b.songId);
  const [first, second] = ranked;
  const margin = first.score - (second?.score ?? 0);
  const recognized = first.score >= MIN_SCORE && first.score >= MIN_RATIO * (second?.score ?? 0);
  return {
    clipHashes: hashes.length,
    scores,
    winner: first.score > 0 ? first.songId : null,
    runnerUp: second && second.score > 0 ? second.songId : null,
    margin,
    recognized,
  };
}

export type Recognition = {
  clip: Clip;
  clipHashes: number;
  match: MatchResult;
  index: FingerprintIndex;
};

/** The whole query: cut and degrade the clip, fingerprint it, look it up, score. */
export function recognize(config: ClipConfig): Recognition {
  const params = { ...DEFAULT_PARAMS, fanOut: config.fanOut };
  const clip = makeClip(config);
  const index = catalogueIndex(config.fanOut);
  const match = matchClip(clip.peaks, index, params);
  return { clip, clipHashes: match.clipHashes, match, index };
}

/** True song's score and the best wrong song's score, per drop rate. */
export function noiseSweep(config: ClipConfig, drops: readonly number[]) {
  return drops.map((drop) => {
    const { match } = recognize({ ...config, dropPct: drop });
    const trueScore = match.scores[config.songId].score;
    const bestWrong = Math.max(...match.scores.filter((s) => s.songId !== config.songId).map((s) => s.score));
    return { drop, trueScore, bestWrong, correct: match.recognized && match.winner === config.songId };
  });
}

/** Index size against the true song's score, per fan-out. */
export function fanOutSweep(config: ClipConfig, fanOuts: readonly number[]) {
  return fanOuts.map((fanOut) => {
    const { match, index } = recognize({ ...config, fanOut });
    const trueScore = match.scores[config.songId].score;
    const bestWrong = Math.max(...match.scores.filter((s) => s.songId !== config.songId).map((s) => s.score));
    return {
      fanOut,
      indexEntries: index.entries,
      indexBytes: index.bytes,
      avgPostings: index.entries / index.distinct,
      clipHashes: match.clipHashes,
      trueScore,
      bestWrong,
      correct: match.recognized && match.winner === config.songId,
    };
  });
}

/**
 * Wang 2003, §2.2: if each peak survives with probability p, a pair hash survives with p², and
 * at least one hash per anchor survives with p·(1 − (1 − p)^F).
 */
export function hashSurvival(p: number, fanOut: number) {
  return { pair: p * p, anchor: p * (1 - (1 - p) ** fanOut) };
}

// ---------------------------------------------------------------------------------------------
// Back-of-the-envelope

export type EstimateInputs = {
  tracks: number;
  avgTrackSeconds: number;
  peaksPerSecond: number;
  fanOut: number;
  bytesPerEntry: number;
  replicas: number;
  monthlyUsers: number;
  recognitionsPerUserPerMonth: number;
  peakFactor: number;
  clipSeconds: number;
  hashBits: number;
  /** Raw audio upload rate, e.g. 8 kHz × 16-bit mono = 16,000 B/s. */
  audioBytesPerSecond: number;
};

const SECONDS_PER_MONTH = 30 * 24 * 60 * 60;

export function estimate(i: EstimateInputs) {
  const hashesPerSecond = i.peaksPerSecond * i.fanOut;
  const hashesPerTrack = hashesPerSecond * i.avgTrackSeconds;
  const indexEntries = hashesPerTrack * i.tracks;
  const indexBytes = indexEntries * i.bytesPerEntry;
  const avgQps = (i.monthlyUsers * i.recognitionsPerUserPerMonth) / SECONDS_PER_MONTH;
  const peakQps = avgQps * i.peakFactor;
  const hashesPerQuery = hashesPerSecond * i.clipSeconds;
  const avgPostingsPerHash = indexEntries / 2 ** i.hashBits;
  return {
    hashesPerSecond,
    hashesPerTrack,
    indexEntries,
    indexBytes,
    replicatedBytes: indexBytes * i.replicas,
    avgQps,
    peakQps,
    hashesPerQuery,
    lookupsPerSecondPeak: peakQps * hashesPerQuery,
    avgPostingsPerHash,
    postingsPerQuery: hashesPerQuery * avgPostingsPerHash,
    /** Each query hash travels with its 32-bit clip time: 8 bytes. */
    uploadBytesHashes: hashesPerQuery * 8,
    uploadBytesAudio: i.clipSeconds * i.audioBytesPerSecond,
  };
}

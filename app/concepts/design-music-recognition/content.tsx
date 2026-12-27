/** Text and data for the music recognition case study, kept apart from its layout in page.tsx. */
import type { AnalogyItem } from "@/components/concept/analogy";
import type { DataTableRow } from "@/components/concept/data-table";
import type { DecisionRow } from "@/components/concept/decision-table";
import type { Pitfall } from "@/components/concept/pitfall-list";
import type { Term } from "@/components/concept/term-list";
import type { FlowStep } from "@/components/viz/flow-chain";
import { estimate, hashSurvival, type ClipConfig } from "@/lib/sim/music-recognition";

export const SOURCES = {
  wang: "https://www.princeton.edu/~cuff/ele201/files/Wang03-shazam.pdf",
  apple: "https://www.apple.com/newsroom/2024/11/shazam-hits-100-billion-song-recognitions/",
  shazamKit: "https://developer.apple.com/documentation/shazamkit",
  hum: "https://blog.google/products/search/hum-to-search/",
  humResearch: "https://research.google/blog/the-machine-learning-behind-hum-to-search/",
} as const;

/** "Show me" presets for the main sim (each starts from the default clip). */
export const PRESETS = {
  clean: { songId: 2, start: 60, length: 50, dropPct: 0, extraPerSec: 0, fanOut: 5 },
  noisy: { songId: 2, start: 60, length: 80, dropPct: 60, extraPerSec: 20, fanOut: 5 },
  tooShort: { songId: 2, start: 60, length: 20, dropPct: 80, extraPerSec: 24, fanOut: 5 },
  chorus: { songId: 4, start: 40, length: 30, dropPct: 20, extraPerSec: 6, fanOut: 5 },
  fanOutOne: { songId: 2, start: 60, length: 30, dropPct: 60, extraPerSec: 15, fanOut: 1 },
  fanOutTen: { songId: 2, start: 60, length: 30, dropPct: 60, extraPerSec: 15, fanOut: 10 },
} satisfies Record<string, Partial<ClipConfig>>;

export const STRIP_CHART_ANALOGY: AnalogyItem[] = [
  {
    analogy: "Print every song’s pattern of dots on a long paper strip chart",
    stands_for: "each catalogue song’s constellation map of spectrogram peaks",
  },
  {
    analogy: "Draw the few seconds you heard on a sheet of transparent plastic",
    stands_for: "the clip’s constellation map, its times starting at 0",
  },
  {
    analogy: "Slide the plastic along the strip until many dots line up at once",
    stands_for: "finding the time offset where the clip’s peaks coincide with the song’s",
  },
  {
    analogy: "Coffee stains on the plastic and dots smudged away don’t stop the line-up: enough dots still coincide",
    stands_for: "noise adds spurious peaks and deletes real ones, but the aligned count stays significant",
  },
  {
    analogy: "Instead of sliding over every strip, look up each pair of dots in an index at the back of the binder",
    stands_for: "combinatorial hashing plus the inverted index, which jump straight to candidate songs and offsets",
  },
];

// ---------------------------------------------------------------------------------------------
// Requirements

export const FUNCTIONAL: React.ReactNode[] = [
  <>Identify the song playing nearby from a short clip (about 5–10 s) recorded by a phone microphone.</>,
  <>Return title, artist and where in the track the clip came from, plus links (lyrics, streaming, artwork).</>,
  <>Keep a per-user history of recognitions; queue recognitions taken offline and resolve them later.</>,
  <>Add new releases to the catalogue continuously, findable within hours.</>,
];

export const NON_FUNCTIONAL: React.ReactNode[] = [
  <>
    <strong>Robust</strong> to background voices, traffic, reverb, a cheap microphone and codec compression.
  </>,
  <>
    <strong>Fast:</strong> an answer within a few seconds of listening, so the server-side search must take milliseconds to hundreds of
    milliseconds.
  </>,
  <>
    <strong>Huge catalogue:</strong> tens of millions of tracks (illustrative), with very few false positives (a wrong song is worse than “try
    again”).
  </>,
  <>
    <strong>Read-heavy:</strong> queries vastly outnumber catalogue writes; the index can be rebuilt offline.
  </>,
];

// ---------------------------------------------------------------------------------------------
// Estimates (illustrative inputs except where a source is named)

export const ESTIMATE_INPUTS = {
  tracks: 50_000_000,
  avgTrackSeconds: 210,
  peaksPerSecond: 20,
  fanOut: 10,
  bytesPerEntry: 8,
  replicas: 3,
  monthlyUsers: 300_000_000,
  recognitionsPerUserPerMonth: 5,
  peakFactor: 3,
  clipSeconds: 10,
  hashBits: 32,
  audioBytesPerSecond: 16_000,
};
const E = estimate(ESTIMATE_INPUTS);
/** Illustrative RAM per index server. */
const RAM_PER_SHARD = 512 * 1024 ** 3;
const SHARDS = Math.ceil(E.indexBytes / RAM_PER_SHARD);

const n = (v: number) => Math.round(v).toLocaleString("en-US");
const tb = (bytes: number) => `${(bytes / 1e12).toFixed(1)} TB`;
const kb = (bytes: number) => `${Math.round(bytes / 1000)} KB`;

export const ESTIMATE_ROWS: DataTableRow[] = [
  { key: "hps", cells: ["Hashes per second of audio", `${ESTIMATE_INPUTS.peaksPerSecond} peaks/s × F = ${ESTIMATE_INPUTS.fanOut}`, `${n(E.hashesPerSecond)}`] },
  { key: "hpt", cells: ["Hashes per track", `${n(E.hashesPerSecond)} × ${ESTIMATE_INPUTS.avgTrackSeconds} s`, n(E.hashesPerTrack)] },
  { key: "entries", cells: ["Index entries", `× ${n(ESTIMATE_INPUTS.tracks)} tracks`, `${(E.indexEntries / 1e12).toFixed(1)} trillion`] },
  { key: "bytes", cells: ["Index size", "× 8 bytes per entry (Wang’s 64-bit struct)", tb(E.indexBytes)] },
  { key: "repl", cells: ["With replicas", `× ${ESTIMATE_INPUTS.replicas}`, tb(E.replicatedBytes)] },
  { key: "shards", cells: ["Index servers per replica", "÷ 512 GB RAM each", `${n(SHARDS)}`] },
  {
    key: "qps",
    cells: [
      "Queries per second",
      `300 M monthly users × ${ESTIMATE_INPUTS.recognitionsPerUserPerMonth} per month ÷ 30 days`,
      `${n(E.avgQps)} average, ${n(E.peakQps)} at ${ESTIMATE_INPUTS.peakFactor}× peak`,
    ],
  },
  { key: "hpq", cells: ["Hashes per query", `${n(E.hashesPerSecond)}/s × ${ESTIMATE_INPUTS.clipSeconds} s clip`, n(E.hashesPerQuery)] },
  { key: "lps", cells: ["Hash lookups per second at peak", `${n(E.peakQps)} × ${n(E.hashesPerQuery)}`, `${(E.lookupsPerSecondPeak / 1e6).toFixed(1)} million`] },
  {
    key: "post",
    cells: ["Average postings per hash", `${(E.indexEntries / 1e12).toFixed(1)} T entries ÷ 2³² hash values`, `≈ ${n(E.avgPostingsPerHash)}`],
  },
  { key: "ppq", cells: ["Postings scanned per query", `${n(E.hashesPerQuery)} × ${n(E.avgPostingsPerHash)}`, `≈ ${(E.postingsPerQuery / 1e6).toFixed(1)} million`] },
  {
    key: "upload",
    cells: ["Upload per query", "hashes (8 B each) vs raw 8 kHz 16-bit mono audio", `${kb(E.uploadBytesHashes)} vs ${kb(E.uploadBytesAudio)}`],
  },
];

export const ESTIMATE_FIGURES = {
  indexTb: tb(E.indexBytes),
  replicatedTb: tb(E.replicatedBytes),
  shards: n(SHARDS),
  peakQps: n(E.peakQps),
  lookupsM: (E.lookupsPerSecondPeak / 1e6).toFixed(1),
  postingsM: (E.postingsPerQuery / 1e6).toFixed(1),
  avgPostings: n(E.avgPostingsPerHash),
  uploadHashes: kb(E.uploadBytesHashes),
  uploadAudio: kb(E.uploadBytesAudio),
};

// ---------------------------------------------------------------------------------------------
// API and data model

export const API_REQUEST = `
POST /v1/recognitions
Idempotency-Key: 6f1c2a9e-1d7b-4a52-9a0e-3c8d1f0b7e21
Content-Type: application/json

{
  "signature": "AAEAAQ…base64 of packed (hash, clipTimeMs) pairs…",
  "sampleRateHz": 16000,
  "durationMs": 6000,
  "recordedAt": "2026-12-27T21:14:05Z"
}
`;

export const API_RESPONSE = `
200 OK
{
  "status": "matched",
  "track": { "id": "trk_81723", "title": "Low Orbit", "artist": "Example Artist" },
  "offsetMs": 6000,
  "score": 77,
  "links": { "artwork": "https://cdn.example.com/art/trk_81723/600.jpg" }
}

200 OK
{ "status": "no_match", "listenMoreMs": 4000 }
`;

export const DATA_MODEL: Term[] = [
  {
    term: "Fingerprint index (inverted)",
    detail: (
      <>
        <code>hash → [(trackId, anchorTime), …]</code>. Wang packs each entry into 64 bits: 32 for the hash, 32 for the time offset and track
        ID, and sorts the entries by hash. Read-only between rebuilds, held in RAM, sharded.
      </>
    ),
  },
  {
    term: "Track metadata",
    detail: (
      <>
        <code>trackId → title, artist, album, ISRC, artwork URL, duration</code>. A normal database plus a cache; only touched for the winner.
      </>
    ),
  },
  {
    term: "Recognition history",
    detail: (
      <>
        <code>(userId, recognizedAt) → trackId, offsetMs, location?</code>. Write-heavy, per-user, partitioned by user; the source of the
        “my tags” list.
      </>
    ),
  },
  {
    term: "Ingestion queue",
    detail: <>New masters waiting to be fingerprinted; workers write fresh index segments, merged into the main index later.</>,
  },
];

export const HLD_STEPS: FlowStep[] = [
  { label: "Microphone", detail: "5–10 s of audio", tone: "neutral" },
  { label: "On-device spectrogram", detail: "peaks → (f1, f2, Δt) hashes", tone: "primary" },
  { label: "Recognition API", detail: "auth, rate limit, idempotency", tone: "neutral" },
  { label: "Fingerprint index shards", detail: "hash → (track, time)", tone: "primary" },
  { label: "Scorer", detail: "offset histogram per track", tone: "success" },
  { label: "Metadata + CDN", detail: "title, artist, artwork", tone: "side" },
];

export const INGEST_STEPS: FlowStep[] = [
  { label: "New master audio", tone: "neutral" },
  { label: "Fingerprint workers", detail: "same peaks + hashes", tone: "primary" },
  { label: "Fresh segment", detail: "small, sorted by hash", tone: "side" },
  { label: "Periodic merge", detail: "into the big index", tone: "primary" },
];

// ---------------------------------------------------------------------------------------------
// Naive approaches

export const CHAIN_ROWS: DataTableRow[] = [
  {
    key: "raw",
    cells: [
      "Compare raw audio samples",
      "Slide the clip’s waveform over every position of every song and correlate",
      "Any gain, EQ, reverb or codec change alters every sample; and the clip could start anywhere in nearly a billion seconds of catalogue (Wang’s figure for 2003), so the slide alone is hopeless",
    ],
  },
  {
    key: "spectro",
    cells: [
      "Compare whole spectrograms",
      "Slide the clip’s time × frequency energy grid over each song’s",
      "More robust to phase and EQ, but noise fills every cell, and it is still a full slide over the whole catalogue",
    ],
  },
  {
    key: "peaks",
    cells: [
      "Match constellation peaks",
      "Keep only local maxima (time, frequency); count coinciding points at each offset",
      "Robust: noise adds or deletes peaks without moving the real ones. But one peak carries at most 10 bits (a 1024-bin axis), so a lookup returns a vast number of candidates",
    ],
  },
  {
    key: "pairs",
    cells: [
      "Hash pairs of peaks",
      "Each anchor paired with F peaks in a target zone: (f1, f2, Δt) ≈ 30 bits, stored with the anchor time",
      "About a million times more specific per hash; Wang: ≈ 10,000× faster overall at F = 10 for ≈ 10× the storage, and a hash only survives if both its peaks do",
    ],
  },
];

const S30 = hashSurvival(0.3, 10);
export const SURVIVAL = {
  pair: `${Math.round(S30.pair * 100)}%`,
  anchor: `${Math.round(S30.anchor * 100)}%`,
};

// ---------------------------------------------------------------------------------------------
// Decisions

const DEVICE = "Fingerprint on the device";
const SERVER = "Upload audio, fingerprint on the server";
export const DEVICE_OPTIONS = [DEVICE, SERVER];

export const DEVICE_ROWS: DecisionRow[] = [
  {
    question: "How much bandwidth does the client have?",
    answers: {
      [DEVICE]: `Little or metered: hashes are about ${ESTIMATE_FIGURES.uploadHashes} for a 10 s clip in the estimate above`,
      [SERVER]: `Plenty: raw 8 kHz 16-bit audio is ${ESTIMATE_FIGURES.uploadAudio} for the same 10 s (less if compressed)`,
    },
    examples: {
      [DEVICE]: "A phone on a weak signal in a crowded bar sends a few kilobytes and gets an answer",
      [SERVER]: "A broadcast-monitoring rack on a data-centre link streams whole radio channels to the matcher",
    },
  },
  {
    question: "Must the audio stay private?",
    answers: {
      [DEVICE]: "Yes: only a one-way signature leaves the phone; nearby conversation is never uploaded",
      [SERVER]: "Raw audio, voices included, reaches the server and must be handled as personal data",
    },
    examples: {
      [DEVICE]: "Apple documents ShazamKit signatures as a one-way conversion that can’t be turned back into the recording",
      [SERVER]: "A call-centre tool that already records the call anyway, with consent, can send the audio",
    },
  },
  {
    question: "Will the fingerprint algorithm change?",
    answers: {
      [DEVICE]: "Rarely: every client version in the field must produce hashes the index understands, so changes need versioned signatures",
      [SERVER]: "Often: change it on the server, re-fingerprint the catalogue, and no client update is needed",
    },
    examples: {
      [DEVICE]: "A mobile app supports signature v1 and v2 for a year while old installs upgrade",
      [SERVER]: "A research team tries new peak-picking every week against the same uploaded test set",
    },
  },
  {
    question: "How weak is the client device?",
    answers: {
      [DEVICE]: "Any modern phone: an FFT and peak picking over 10 s of 8–16 kHz audio is cheap",
      [SERVER]: "Very weak or no DSP at all: the server does the work",
    },
    examples: {
      [DEVICE]: "Today’s smartphone apps and watches",
      [SERVER]: "Wang 2003: users phoned a number and the call’s GSM audio was matched at the server",
    },
  },
];

const BY_HASH = "Shard by hash";
const BY_TRACK = "Shard by track";
export const SHARD_OPTIONS = [BY_HASH, BY_TRACK];

export const SHARD_ROWS: DecisionRow[] = [
  {
    question: "How many shards does one query touch?",
    answers: {
      [BY_HASH]: "Each hash goes to one shard, but a query’s ~2,000 hashes spread over all of them",
      [BY_TRACK]: "All of them: every shard holds whole tracks and scores its own candidates",
    },
    examples: {
      [BY_HASH]: "Shard = hash mod 64; the gateway splits the clip’s hashes into 64 batches",
      [BY_TRACK]: "64 shards of ~780 k tracks each all receive the full list of hashes",
    },
  },
  {
    question: "What comes back over the network?",
    answers: {
      [BY_HASH]: "Raw postings (track, time) for every hit, which a central scorer must histogram: up to millions per query",
      [BY_TRACK]: "Only each shard’s best few (track, offset, score): tiny",
    },
    examples: {
      [BY_HASH]: "A hot hash returns tens of thousands of postings that cross the network only to score 1 each",
      [BY_TRACK]: "Each shard replies “trk_81723 at 6.0 s, score 77” and the gateway takes the max",
    },
  },
  {
    question: "How do you add a track?",
    answers: {
      [BY_HASH]: "Its hashes land on every shard",
      [BY_TRACK]: "It goes to one shard (or a fresh-releases shard)",
    },
    examples: {
      [BY_HASH]: "A new album touches all 64 shards’ next segments",
      [BY_TRACK]: "Friday’s releases are fingerprinted into the small “new” shard and searched alongside the rest",
    },
  },
  {
    question: "What does one slow shard do?",
    answers: {
      [BY_HASH]: "Its slice of every query’s hashes is missing; scores drop a little but can still win",
      [BY_TRACK]: "Its tracks are invisible for that query: the answer may be “no match” or a wrong runner-up",
    },
    examples: {
      [BY_HASH]: "Answer without shard 17 after a 150 ms timeout; the true track loses about 1/64 of its votes",
      [BY_TRACK]: "Hedge the request to a second replica of shard 17 rather than drop it",
    },
  },
];

// ---------------------------------------------------------------------------------------------
// Bottlenecks and follow-ups

export const BOTTLENECK_ROWS: DataTableRow[] = [
  {
    key: "ram",
    cells: [
      "Index doesn’t fit one machine",
      `Shard it (≈ ${ESTIMATE_FIGURES.shards} × 512 GB per replica in the estimate) and replicate each shard for throughput and failover`,
      "More machines; every query fans out",
    ],
  },
  {
    key: "hot",
    cells: [
      "Hot hashes",
      "Some (f1, f2, Δt) are everywhere (common bass notes, silence-edge artefacts). Cap or drop posting lists above a length, like stop words in text search",
      "A capped hash votes for nobody; harmless when the clip has thousands of other hashes",
    ],
  },
  {
    key: "tail",
    cells: [
      "Tail latency of the fan-out",
      "Per-shard timeouts, hedged requests to a second replica, answer from the shards that replied",
      "Slightly lower scores on a timeout; extra load from hedges",
    ],
  },
  {
    key: "fresh",
    cells: [
      "New releases",
      "Small fresh segments searched alongside the big immutable index, merged in periodically (the segment idea from search engines)",
      "Every query checks one more segment until the merge",
    ],
  },
  {
    key: "listen",
    cells: [
      "Long listening time",
      "Send hashes progressively (e.g. every 2–3 s); stop as soon as one track clears the threshold",
      "More requests per recognition; the server must merge a query’s batches",
    ],
  },
  {
    key: "offline",
    cells: [
      "Offline recognitions",
      "Store the signature (not the audio) with its timestamp; send it when back online with an idempotency key",
      "Answers arrive late; the queue must survive app restarts",
    ],
  },
  {
    key: "popular",
    cells: [
      "Popular tracks dominate",
      "Cache metadata and artwork (CDN) for the winners; an optional small in-memory index of currently charting tracks answered first",
      "A second index to keep in sync; never skip the full search when it doesn’t clear the threshold",
    ],
  },
];

export const FOLLOW_UPS: Term[] = [
  {
    term: "How noisy can it get?",
    detail: (
      <>
        Wang reports a significant match from a heavily corrupted 15 s sample with only about 1–2% of its hashes surviving. In his test (250
        clips, 10,000 tracks, pub noise) recognition fell to 50% at about −9, −6 and −3 dB SNR for 15, 10 and 5 s clips; with GSM compression
        added, at about −3, 0 and +4 dB.
      </>
    ),
  },
  {
    term: "Tempo or pitch shift (a DJ speeds a track up 5%)",
    detail: (
      <>
        Both break plain hashes: a pitch shift moves f1 and f2, a tempo change scales every Δt, and the offset scatter no longer lines up
        on a slope of 1 (Wang assumes slope 1.0). Fixes trade entropy for invariance: coarser quantisation, frequency differences or ratios
        instead of absolute bins, Δt ratios between three peaks, or searching a few stretched versions of the clip.
      </>
    ),
  },
  {
    term: "Humming or singing",
    detail: (
      <>
        A hum has none of the recording’s peaks, so fingerprints can’t work. It needs melody matching: Google’s Hum to Search turns the
        audio into a number sequence for the melody, stripping instruments and the voice’s timbre, using machine-learned models.
      </>
    ),
  },
  {
    term: "Live versions and covers",
    detail: (
      <>
        Wang: the algorithm “is not expected to generalize to live recordings”, and it is very sensitive to which version was recorded, picking
        the right one of several near-identical performances. Covers need melody or chord-level similarity, a different system.
      </>
    ),
  },
  {
    term: "Two songs at once, or a voice-over",
    detail: (
      <>
        Peaks roughly superpose, so each song keeps its own diagonal: Wang calls this transparency, identifying several mixed tracks, and music
        under a loud radio-ad voice-over.
      </>
    ),
  },
  {
    term: "How do you pick the threshold?",
    detail: (
      <>
        From data: collect scores of wrong tracks, model the best wrong score for the catalogue size, and choose the score that meets a target
        false-positive rate (Wang gives 0.1% or 0.01% as examples). A bigger catalogue means more chance collisions and a higher threshold.
      </>
    ),
  },
];

// ---------------------------------------------------------------------------------------------
// Code, mistakes, takeaways

export const KOTLIN_CODE = `
// (f1, f2, Δt) packed into one Int: 10 + 10 + 10 bits (Wang: a hash fits in 32 bits).
fun packHash(f1: Int, f2: Int, dt: Int): Int =
    (f1 and 0x3FF shl 20) or (f2 and 0x3FF shl 10) or (dt and 0x3FF)

data class Posting(val trackId: Int, val anchorTime: Int)
data class Candidate(val trackId: Int, val offset: Int, val score: Int)

/** Score every track by the tallest bin of its offset histogram (t_track − t_clip). */
fun score(
    clipHashes: List<Pair<Int, Int>>,           // (hash, anchor time in the clip)
    index: Map<Int, List<Posting>>,             // hash → postings
): Candidate? {
    val bins = HashMap<Long, Int>()              // (trackId, offset) → votes
    for ((hash, tClip) in clipHashes) {
        for (p in index[hash].orEmpty()) {
            val offset = p.anchorTime - tClip
            val key = (p.trackId.toLong() shl 32) or (offset.toLong() and 0xFFFF_FFFFL)
            bins.merge(key, 1, Int::plus)
        }
    }
    val best = bins.maxByOrNull { it.value } ?: return null
    return Candidate(trackId = (best.key ushr 32).toInt(), offset = best.key.toInt(), score = best.value)
}
`;

export const PITFALLS: Pitfall[] = [
  {
    mistake: "Scoring by raw hash hits per track",
    consequence:
      "Common hashes hit long, popular tracks everywhere, so a song with many chance hits beats the right one. Only hits that agree on one time offset count.",
  },
  {
    mistake: "Hashing single peaks",
    consequence:
      "A frequency bin has about 10 bits: each lookup returns a huge fraction of the catalogue and the scorer drowns. Pairs carry about 30 bits.",
  },
  {
    mistake: "Putting absolute time into the hash",
    consequence: "The clip could start anywhere in the song, so its hashes would never equal the catalogue’s. Store the anchor time beside the hash, not in it.",
  },
  {
    mistake: "Cranking the fan-out without counting the cost",
    consequence:
      "Index size and hashes per query both grow about F-fold; Wang’s F = 10 already means 10× the storage of single peaks. Tune F and peak density to the noise you expect.",
  },
  {
    mistake: "Answering with the top track even when it barely leads",
    consequence: "Two weak candidates close together means noise is winning: return “no match, keep listening” rather than a confident wrong song.",
  },
  {
    mistake: "Uploading raw audio by default",
    consequence: "Ten times the bytes (or more) and private conversation on your servers, when a one-way signature does the job.",
  },
  {
    mistake: "Treating humming, covers and live versions as the same problem",
    consequence: "Exact-recording fingerprints don’t generalise to them; they need melody-level matching. Say so when the interviewer asks.",
  },
];

export const TAKEAWAYS: React.ReactNode[] = [
  <>
    Reduce audio to a <strong>constellation map</strong> of spectrogram peaks: noise adds or removes peaks but rarely moves the real ones.
  </>,
  <>
    Hash <strong>pairs of peaks</strong> (f1, f2, Δt) with the anchor time stored alongside: about 30 bits per hash instead of 10, so lookups
    are specific, and the hash doesn’t depend on where the clip started.
  </>,
  <>
    An <strong>inverted index</strong> hash → (track, time) turns search into a few thousand lookups instead of sliding over the catalogue.
  </>,
  <>
    Score each track by the <strong>tallest bin of t_track − t_clip</strong>: the right track lines up on one offset, chance hits scatter.
    Require a margin before answering.
  </>,
  <>
    <strong>Fan-out F</strong> buys robustness with storage and query work, roughly F-fold; clip length and noise decide how many hashes
    survive.
  </>,
  <>
    At scale: fingerprint on the device, shard the in-RAM index, fan out with timeouts, add new releases as fresh segments, and cache
    metadata.
  </>,
];

/** Text and data for the video streaming case study, kept apart from its layout in page.tsx. */
import { CloudUpload, Database, Film, Globe, ListOrdered, MonitorPlay, Scissors, Server } from "lucide-react";
import type { AnalogyItem } from "@/components/concept/analogy";
import type { DataTableRow } from "@/components/concept/data-table";
import type { DecisionRow } from "@/components/concept/decision-table";
import type { Pitfall } from "@/components/concept/pitfall-list";
import type { Term } from "@/components/concept/term-list";
import type { FlowStep } from "@/components/viz/flow-chain";
import { ESTIMATE_DEFAULTS, LADDER, estimate } from "@/lib/sim/video-streaming";

const row = (key: string, ...cells: React.ReactNode[]): DataTableRow => ({ key, cells });
const fmt = (n: number, digits = 0) => n.toLocaleString("en", { maximumFractionDigits: digits, minimumFractionDigits: digits });

// ---------------------------------------------------------------- requirements

export const FUNCTIONAL: React.ReactNode[] = [
  <>
    <strong>Upload</strong> a video file of up to several GB, from a phone on a flaky network, and resume after a drop.
  </>,
  <>
    <strong>Process</strong> it into renditions for every screen and network, plus thumbnails, within minutes of upload.
  </>,
  <>
    <strong>Watch</strong> on any device, starting fast, seeking anywhere, and adapting quality to the connection.
  </>,
  <>
    <strong>Show metadata</strong>: title, channel, view count. Search, recommendations, comments and ads are named and put out of scope.
  </>,
];

export const NON_FUNCTIONAL: Term[] = [
  { term: "Read-heavy, by a lot", detail: "Each upload is watched many times; egress dwarfs ingress (about 150× in the estimate below)." },
  { term: "Playback quality is the product", detail: "Low startup time, few stalls (rebuffering), as high a bitrate as the link allows, few visible quality switches." },
  { term: "Playback highly available, processing can lag", detail: "A video that is still transcoding for two more minutes is fine; one that won't play is not." },
  { term: "Originals are durable", detail: "Renditions can be regenerated from the original upload; the original can't be regenerated from anything." },
  { term: "Global", detail: "Viewers everywhere; bytes must come from close to them, not from one region." },
];

// ---------------------------------------------------------------- estimates

export const E = estimate(ESTIMATE_DEFAULTS);
const A = ESTIMATE_DEFAULTS;

export const ASSUMPTION_ROWS: DataTableRow[] = [
  row("viewers", "Daily viewers", `${fmt(A.dailyViewers / 1e6)} M, ${A.watchMinPerViewer} min each, ${A.avgPlaybackMbps} Mbit/s average delivered bitrate`),
  row("uploads", "Uploads", `${fmt(A.uploadsPerDay / 1e6)} M a day, ${A.avgVideoMin} min long on average, uploaded at ${A.sourceMbps} Mbit/s`),
  row(
    "ladder",
    "Rendition ladder",
    `${LADDER.map((r) => `${r.label} ${fmt(r.kbps)}`).join(", ")} kbit/s: one codec, ${fmt(E.ladderMbps, 2)} Mbit/s for the whole ladder`,
  ),
  row("copies", "Copies and peak", `${A.replicas} stored copies of everything; peak traffic ${A.peakFactor}× the daily average`),
];

export const ESTIMATE_ROWS: DataTableRow[] = [
  row("upload-rate", "Upload rate", `${fmt(A.uploadsPerDay)} ÷ 86,400 s`, `≈ ${fmt(E.uploadsPerSec)} uploads/s`),
  row("hours", "Hours uploaded per day", `${fmt(A.uploadsPerDay)} × ${A.avgVideoMin} min ÷ 60`, `≈ ${fmt(E.hoursUploadedPerDay)} h/day`),
  row(
    "per-hour",
    "Storage per hour of video",
    `ladder ${fmt(E.ladderMbps, 2)} Mbit/s × 3,600 s ÷ 8 = ${fmt(E.ladderGbPerHour, 1)} GB, plus the original ${fmt(E.sourceGbPerHour, 1)} GB`,
    `≈ ${fmt(E.ladderGbPerHour + E.sourceGbPerHour, 1)} GB per hour`,
  ),
  row(
    "storage",
    "New storage per day",
    `${fmt(E.hoursUploadedPerDay)} h × ${fmt(E.ladderGbPerHour + E.sourceGbPerHour, 1)} GB × ${A.replicas} copies`,
    `≈ ${fmt(E.storedTbPerDay / 1_000, 1)} PB/day, ${fmt(E.storedPbPerYear / 1_000, 1)} EB/year`,
  ),
  row("ingress", "Upload bandwidth", `${fmt(E.hoursUploadedPerDay)} h × 3,600 s × ${A.sourceMbps} Mbit/s ÷ 86,400 s`, `≈ ${fmt(E.ingressGbps)} Gbit/s`),
  row(
    "egress",
    "Playback egress",
    `${fmt(A.dailyViewers / 1e6)} M × ${A.watchMinPerViewer * 60} s × ${A.avgPlaybackMbps} Mbit/s ÷ 8`,
    `${fmt(E.egressPbPerDay)} PB/day ≈ ${fmt(E.avgEgressTbps, 1)} Tbit/s, ${fmt(E.peakEgressTbps, 1)} Tbit/s at peak`,
  ),
];

// ---------------------------------------------------------------- API

export const UPLOAD_HTTP = `
# 1. Start a session: metadata only, no bytes yet
POST /v1/uploads
Content-Type: application/json
X-Upload-Content-Length: 734003200
X-Upload-Content-Type: video/mp4

{ "title": "Trip to the coast", "visibility": "private" }

200 OK
Location: https://upload.example.com/v1/uploads/sess_8f2c

# 2. Send the bytes (all at once, or in chunks)
PUT /v1/uploads/sess_8f2c
Content-Range: bytes 0-268435455/734003200

308 Resume Incomplete
Range: bytes=0-268435455

# 3. After a dropped connection: ask what arrived, then send the rest
PUT /v1/uploads/sess_8f2c
Content-Length: 0
Content-Range: bytes */734003200

308 Resume Incomplete
Range: bytes=0-268435455
`;

export const PLAYBACK_HTTP = `
GET /v1/videos/v_93kd/playback

200 OK
Content-Type: application/json

{
  "videoId": "v_93kd",
  "status": "ready",
  "durationS": 482.5,
  "hls": "https://cdn.example.com/v/v_93kd/master.m3u8",
  "dash": "https://cdn.example.com/v/v_93kd/manifest.mpd",
  "thumbnails": "https://cdn.example.com/v/v_93kd/thumbs/sprite.jpg"
}
`;

export const MULTIVARIANT_M3U8 = `
#EXTM3U
#EXT-X-VERSION:7
#EXT-X-INDEPENDENT-SEGMENTS
#EXT-X-STREAM-INF:BANDWIDTH=440000,AVERAGE-BANDWIDTH=365000,RESOLUTION=640x360,CODECS="avc1.4d401e,mp4a.40.2"
360p/index.m3u8
#EXT-X-STREAM-INF:BANDWIDTH=2400000,AVERAGE-BANDWIDTH=2000000,RESOLUTION=960x540,CODECS="avc1.4d401f,mp4a.40.2"
540p/index.m3u8
#EXT-X-STREAM-INF:BANDWIDTH=9400000,AVERAGE-BANDWIDTH=7800000,RESOLUTION=1920x1080,CODECS="avc1.640028,mp4a.40.2"
1080p/index.m3u8
`;

export const MEDIA_M3U8 = `
#EXTM3U
#EXT-X-VERSION:7
#EXT-X-TARGETDURATION:6
#EXT-X-PLAYLIST-TYPE:VOD
#EXT-X-MAP:URI="init.mp4"
#EXTINF:6.006,
seg-00000.m4s
#EXTINF:6.006,
seg-00001.m4s
#EXTINF:4.171,
seg-00002.m4s
#EXT-X-ENDLIST
`;

// ---------------------------------------------------------------- data model

export const DATA_MODEL_ROWS: DataTableRow[] = [
  row(
    "videos",
    <code key="v">videos</code>,
    "video_id (PK), owner_id, title, status (uploading → processing → ready | failed | blocked), duration_s, created_at",
    "One row per video; read on every page view, so cache it. Shard by video_id.",
  ),
  row(
    "uploads",
    <code key="u">upload_sessions</code>,
    "session_id (PK), video_id, total_bytes, bytes_received, expires_at",
    "Lets a client resume; expired sessions and their partial objects are garbage-collected.",
  ),
  row(
    "renditions",
    <code key="r">renditions</code>,
    "video_id + rendition (PK), codec, width × height, bitrate, segment_s, storage_prefix, playlist_key",
    "One row per ladder rung; the manifest is generated from these rows once every rung is ready.",
  ),
  row(
    "segments",
    "Segments (objects, not rows)",
    "v/{video_id}/{rendition}/seg-00042.m4s, immutable, listed in that rendition's playlist",
    "Billions of small files: they live in blob storage, keyed by path; no database row per segment.",
  ),
  row(
    "views",
    <code key="c">view_counts</code>,
    "video_id (PK), count, updated_at",
    "Written in batches from a stream of view events, never incremented per view (see follow-ups).",
  ),
];

// ---------------------------------------------------------------- high-level design

export const UPLOAD_FLOW: FlowStep[] = [
  { label: "Client", detail: "resumable upload", icon: CloudUpload },
  { label: "Upload service", detail: "session, auth", icon: Server },
  { label: "Blob storage", detail: "original file", icon: Database, tone: "primary" },
  { label: "Queue", detail: "video uploaded event", icon: ListOrdered, tone: "side" },
  { label: "Transcoding DAG", detail: "split → encode × ladder → stitch", icon: Scissors, tone: "side" },
  { label: "Segments + manifests", detail: "back to blob storage", icon: Film, tone: "primary" },
];

export const PLAYBACK_FLOW: FlowStep[] = [
  { label: "Player", detail: "asks for the video", icon: MonitorPlay },
  { label: "Metadata API", detail: "status, manifest URLs", icon: Server },
  { label: "CDN edge", detail: "manifest + segments", icon: Globe, tone: "success" },
  { label: "Origin shield", detail: "on a miss", icon: Globe, tone: "primary" },
  { label: "Blob storage", detail: "on a shield miss", icon: Database, tone: "primary" },
];

export const DAG_STEPS: FlowStep[] = [
  { label: "Validate + probe", detail: "container, codec, length" },
  { label: "Split", detail: "chunks at keyframes" },
  { label: "Encode", detail: "chunk × rendition tasks", tone: "side" },
  { label: "Stitch + package", detail: "segments, playlists" },
  { label: "Publish", detail: "status = ready", tone: "success" },
];

// ---------------------------------------------------------------- ABR

export const TANK_ANALOGY: AnalogyItem[] = [
  { analogy: "A water tank with a tap at the bottom that always runs at the same rate", stands_for: "the playback buffer, drained at one second of video per second while playing" },
  { analogy: "You refill it by carrying buckets from a well, one bucket at a time", stands_for: "downloading one segment at a time over HTTP" },
  { analogy: "Bigger buckets hold richer water but take longer to carry", stands_for: "higher renditions: more bits per segment, longer downloads" },
  { analogy: "If the tank runs dry, the tap stops until the next bucket arrives", stands_for: "a stall (rebuffering)" },
  { analogy: "One carrier picks bucket size by how fast the last few trips were", stands_for: "the throughput rule" },
  { analogy: "Another picks it by how full the tank is right now", stands_for: "the buffer-based rule (BBA)" },
];

export const ABR_KOTLIN = `
data class Rendition(val label: String, val kbps: Int)

val ladder = listOf(
    Rendition("234p", 145), Rendition("360p", 365), Rendition("432p", 730),
    Rendition("540p", 2_000), Rendition("720p", 4_500), Rendition("1080p", 7_800),
)

/** Throughput rule: harmonic mean of recent downloads, times a safety factor. */
fun chooseByThroughput(recentKbps: List<Double>, safety: Double = 0.8): Int {
    if (recentKbps.isEmpty()) return 0
    val estimate = recentKbps.size / recentKbps.sumOf { 1.0 / it }
    return ladder.indexOfLast { it.kbps <= safety * estimate }.coerceAtLeast(0)
}

/** BBA-0: buffer level -> rate; move only when the map crosses a neighbouring rung. */
fun chooseByBuffer(bufferS: Double, current: Int, reservoirS: Double = 6.0, cushionS: Double = 15.0): Int {
    if (bufferS <= reservoirS) return 0
    if (bufferS >= reservoirS + cushionS) return ladder.lastIndex
    val low = ladder.first().kbps
    val f = low + (ladder.last().kbps - low) * (bufferS - reservoirS) / cushionS
    return when {
        current < ladder.lastIndex && f >= ladder[current + 1].kbps -> ladder.indexOfLast { it.kbps < f }
        current > 0 && f <= ladder[current - 1].kbps -> ladder.indexOfFirst { it.kbps > f }
        else -> current
    }
}
`;

export const SEGMENT_LENGTH_ROWS: DataTableRow[] = [
  row("startup", "Startup and seek", "First frame sooner: the first segment is a third the size", "First segment takes three times as long on the same link"),
  row("reaction", "Reacting to a drop", "Can switch down every 2 s; less is in flight when the link falls", "One in-flight segment can outlast the buffer (try the drop in the sim)"),
  row("compression", "Encoding efficiency", "Every segment starts with a keyframe, so keyframes can be no further apart than 2 s (Apple's spec recommends 2 s anyway)", "Allows keyframes further apart where a player permits it, which saves a little bitrate"),
  row("requests", "Requests and manifests", "Three times the requests and playlist entries per minute", "Fewer requests; CDN and origin see fewer objects"),
  row("live", "Live latency", "Viewer can sit closer to live (a live client starts about three target durations back)", "With 6 s segments, about 18 s behind live before anything else"),
];

// ---------------------------------------------------------------- how to decide

export const DECIDE_OPTIONS = ["Throughput-based ABR", "Buffer-based ABR (BBA)"];

export const DECIDE_ROWS: DecisionRow[] = [
  {
    question: "Is the buffer empty (startup, seek) or already full?",
    answers: {
      "Throughput-based ABR": "Startup and seeks: there is no buffer to read, only the speed of the first downloads.",
      "Buffer-based ABR (BBA)": "Steady state: once tens of seconds are buffered, the buffer level is the more reliable signal.",
    },
    examples: {
      "Throughput-based ABR": "A viewer taps a video in a feed: the first segments' download speed picks 540p instead of crawling up from 234p.",
      "Buffer-based ABR (BBA)": "Twenty minutes into a film on a TV, the player has a large buffer and only needs to keep it from draining.",
    },
  },
  {
    question: "How noisy is the link's throughput?",
    answers: {
      "Throughput-based ABR": "Fairly stable: recent downloads predict the next one well.",
      "Buffer-based ABR (BBA)": "Very noisy: estimates swing, but the buffer integrates the noise.",
    },
    examples: {
      "Throughput-based ABR": "A desktop on wired fibre at home.",
      "Buffer-based ABR (BBA)": "A phone on a train switching cells, or Wi-Fi shared with a game download.",
    },
  },
  {
    question: "How much buffer can the player hold?",
    answers: {
      "Throughput-based ABR": "Small (a few seconds, e.g. live or low-latency): there's no buffer range to map rates onto.",
      "Buffer-based ABR (BBA)": "Large (the BBA paper's browser player held 240 s): room for a reservoir plus a cushion.",
    },
    examples: {
      "Throughput-based ABR": "A low-latency live sports stream that sits two or three seconds behind live.",
      "Buffer-based ABR (BBA)": "An on-demand film on a smart TV with plenty of memory.",
    },
  },
  {
    question: "What hurts more: a stall, or a lower bitrate than the link could take?",
    answers: {
      "Throughput-based ABR": "Stalls: a safety factor under the estimate keeps quality conservative.",
      "Buffer-based ABR (BBA)": "Wasted capacity: it climbs until the buffer stops growing, using the whole link.",
    },
    examples: {
      "Throughput-based ABR": "A paid live event where a freeze at the decisive moment generates complaints.",
      "Buffer-based ABR (BBA)": "A film where the viewer notices soft 540p on a large TV more than a rare pause.",
    },
  },
];

// ---------------------------------------------------------------- bottlenecks

export const BOTTLENECK_ROWS: DataTableRow[] = [
  row("egress", "Playback egress (Tbit/s)", "CDN in front of everything; edge servers inside ISPs for the biggest services", "Cost and cache space; the long tail still misses"),
  row("origin", "Origin read load on misses", "Origin shield / tiered cache so each segment is fetched from storage once per tier", "One more hop on a miss"),
  row("transcode", "Transcoding backlog after a spike", "Queue + autoscaled worker pool; priority for popular uploaders; encode cheap renditions first", "Higher renditions appear later; spot workers can be preempted (tasks must be retryable)"),
  row("storage", "Storage growing by PB/day", "Tier cold renditions to cheaper storage; drop rarely watched rungs and regenerate on demand", "Slower first play of old videos; regeneration costs compute"),
  row("metadata", "Metadata reads on every play", "Cache video rows; shard by video_id; replicas for reads", "Cache invalidation when status or title changes"),
  row("hot", "A video that goes viral", "Request collapsing at the edge; pre-warm popular videos", "Pre-warming wastes space if the prediction is wrong"),
];

// ---------------------------------------------------------------- follow-ups

export const FOLLOW_UPS: Term[] = [
  {
    term: "How would you do live streaming, and how low can the latency go?",
    detail: (
      <>
        The encoder publishes segments as they&apos;re produced and the playlist grows (no <code>EXT-X-ENDLIST</code>). RFC 8216 says a client
        should not start within three target durations of the playlist&apos;s end, so 6 s segments put viewers about 18 s behind live before any
        encode or CDN delay. Low-Latency HLS splits segments into partial segments; Apple recommends a part target of about 1 s and a{" "}
        <code>PART-HOLD-BACK</code> of at least three parts. Under a second needs a different transport, such as WebRTC.
      </>
    ),
  },
  {
    term: "Popular vs long-tail: what goes on the edge?",
    detail:
      "The head of the popularity curve fits in edge caches and gets most views; the tail is fetched through the shield from storage on demand. Big services also push predicted-popular content to edges before peak hours, rather than waiting for the first miss.",
  },
  {
    term: "How do you stop copyright infringement?",
    detail: (
      <>
        Fingerprint each upload (audio and video) during processing and match it against reference files from rights holders, before
        publishing. YouTube&apos;s Content ID works this way: every upload is scanned, and on a match the owner&apos;s policy blocks, monetises or
        tracks the video, and the policy can differ by country. In the design it is one more task in the DAG, and the video stays{" "}
        <code>blocked</code> instead of <code>ready</code>.
      </>
    ),
  },
  {
    term: "How do you count views at this scale?",
    detail:
      "Players send view events (after a minimum watch time) to a log or stream. A stream job deduplicates per viewer and window, filters bots, and aggregates counts per video per minute, then writes totals in batches. One database increment per view would turn the hottest video into the hottest row. The displayed count can lag by seconds to minutes.",
  },
  {
    term: "Which codec?",
    detail:
      "H.264 plays almost everywhere. Newer codecs such as VP9, HEVC and AV1 reach similar quality at lower bitrates, which cuts egress, but cost more CPU to encode and need decoder support on the device. A common answer: H.264 for every video, newer codecs added for videos popular enough that the bandwidth saving repays the encoding cost.",
  },
  {
    term: "What about resumable uploads at the edge?",
    detail:
      "Accept upload chunks at a nearby region and write them straight to object storage (multipart upload), so the upload service never holds whole files in memory; the session row records how many bytes have arrived.",
  },
];

// ---------------------------------------------------------------- mistakes and takeaways

export const PITFALLS: Pitfall[] = [
  {
    mistake: "Serving one MP4 file per video",
    consequence: "No quality adaptation, no cheap seeking, and a CDN miss on one huge object. Segment it and describe the segments in a manifest.",
  },
  {
    mistake: "Picking the rendition from the last download alone",
    consequence: "One fast download makes the player jump up, then stall. Smooth the estimate (a harmonic mean) and keep a safety margin.",
  },
  {
    mistake: "Transcoding the whole file on one machine",
    consequence: "A two-hour film takes hours per rendition. Split at keyframes into chunks and encode them in parallel, then stitch.",
  },
  {
    mistake: "Making chunks as small as possible",
    consequence: "Per-task overhead (fetch, encoder start-up, upload) dominates and total CPU work grows; the slowest single task, not the chunk count, sets the floor.",
  },
  {
    mistake: "Storing segment rows in the database",
    consequence: "Billions of rows for data the manifest already lists. Segments are immutable objects keyed by path in blob storage.",
  },
  {
    mistake: "Forgetting that originals are the only irreplaceable data",
    consequence: "Renditions can be rebuilt; a lost original can't. Replicate originals durably and treat renditions as a cache you can regenerate.",
  },
  {
    mistake: "Incrementing a counter row per view",
    consequence: "A viral video turns one row into a write hotspot. Aggregate view events in a stream and write in batches.",
  },
];

export const TAKEAWAYS: React.ReactNode[] = [
  "Uploads are resumable sessions into blob storage; processing is asynchronous, driven by a queue, and a video only becomes ready when every step finishes.",
  "Transcoding is a DAG: split at keyframes, encode chunk × rendition tasks in parallel, stitch into segments and playlists.",
  "Playback is plain HTTP: a manifest lists renditions and segments, and the player chooses a rendition per segment.",
  "Throughput-based ABR reacts to measured speed and suits startup; buffer-based ABR reads the buffer and uses the link better in steady state. Real players combine both.",
  "Segment length trades startup, reaction time and live latency against encoding efficiency and request count.",
  "Egress is the dominant cost: a CDN (with edges inside ISPs at the largest scale) serves the popular head; the long tail goes through a shield to storage.",
];

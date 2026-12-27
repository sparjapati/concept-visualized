import type { Metadata } from "next";
import { Analogy } from "@/components/concept/analogy";
import { BulletList } from "@/components/concept/bullet-list";
import { Callout } from "@/components/concept/callout";
import { CodeBlock } from "@/components/concept/code-block";
import { ConceptLink } from "@/components/concept/concept-link";
import { ConceptPage } from "@/components/concept/concept-page";
import { DataTable } from "@/components/concept/data-table";
import { DecisionTable } from "@/components/concept/decision-table";
import { PitfallList } from "@/components/concept/pitfall-list";
import { Section } from "@/components/concept/section";
import { SubHeading } from "@/components/concept/sub-heading";
import { Takeaways } from "@/components/concept/takeaways";
import { TermList } from "@/components/concept/term-list";
import { AbrSim } from "@/components/sims/video-streaming/abr-sim";
import { EdgeCachePanel, TranscodePanel } from "@/components/sims/video-streaming/deep-dive-panels";
import { AbrProvider, ShowMeAbr } from "@/components/sims/video-streaming/store";
import { FlowChain } from "@/components/viz/flow-chain";
import { StickySim } from "@/components/viz/sticky-sim";
import type { PlaybackConfig } from "@/lib/sim/video-streaming";
import { conceptMetadata } from "@/lib/metadata";
import {
  ABR_KOTLIN,
  ASSUMPTION_ROWS,
  BOTTLENECK_ROWS,
  DAG_STEPS,
  DATA_MODEL_ROWS,
  DECIDE_OPTIONS,
  DECIDE_ROWS,
  E,
  ESTIMATE_ROWS,
  FOLLOW_UPS,
  FUNCTIONAL,
  MEDIA_M3U8,
  MULTIVARIANT_M3U8,
  NON_FUNCTIONAL,
  PITFALLS,
  PLAYBACK_FLOW,
  PLAYBACK_HTTP,
  SEGMENT_LENGTH_ROWS,
  TAKEAWAYS,
  TANK_ANALOGY,
  UPLOAD_FLOW,
  UPLOAD_HTTP,
} from "./content";

const SLUG = "design-video-streaming";

export const metadata: Metadata = conceptMetadata(SLUG);

const link = "underline underline-offset-4 hover:text-flow-primary";
const ext = { target: "_blank", rel: "noreferrer", className: link } as const;

function Show({ patch, children }: { patch: Partial<PlaybackConfig>; children: React.ReactNode }) {
  return <ShowMeAbr action={{ type: "demo", patch: { peakKbps: 5_000, ...patch } }}>{children}</ShowMeAbr>;
}

function Row({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap gap-2">{children}</div>;
}

export default function VideoStreamingPage() {
  return (
    <ConceptPage slug={SLUG}>
      <div className="max-w-3xl space-y-14">
        <Section id="requirements" title="Requirements">
          <p>
            Pin the scope down first. &ldquo;Design YouTube&rdquo; is too big for 45 minutes, so name the core loop (upload, process, watch) and
            park the rest out loud.
          </p>
          <SubHeading>Functional</SubHeading>
          <BulletList spacing="relaxed" items={FUNCTIONAL} />
          <SubHeading>Non-functional</SubHeading>
          <TermList items={NON_FUNCTIONAL} />
        </Section>

        <Section id="estimates" title="Back-of-the-envelope estimates">
          <p>
            Illustrative assumptions, chosen to be round rather than to match any real service (method in{" "}
            <ConceptLink slug="back-of-envelope-estimation" className={link}>
              back-of-the-envelope estimation
            </ConceptLink>
            ; decimal units, 1 GB = 10<sup>9</sup> bytes):
          </p>
          <DataTable columns={["Assumption", "Value"]} rows={ASSUMPTION_ROWS} />
          <DataTable columns={["Quantity", "Working", "Result"]} rows={ESTIMATE_ROWS} />
          <p>
            Three things fall out. Uploads are only about {Math.round(E.uploadsPerSec)} per second, so the upload API is not the hard part; the
            work behind each one is. Storage grows by petabytes a day, so the ladder and the number of copies are cost decisions. And playback
            egress is about {Math.round(E.egressToIngress)}× the upload bandwidth, at {E.peakEgressTbps.toFixed(0)} Tbit/s at peak, which no
            single data centre serves: the design is mostly about getting bytes out of caches near viewers.
          </p>
        </Section>

        <Section id="api" title="API">
          <p>
            Uploads must survive a dropped connection on a phone, so they are <strong>resumable sessions</strong>: create a session, send bytes,
            and after a failure ask the server how much arrived and continue from there. This mirrors the{" "}
            <a href="https://developers.google.com/youtube/v3/guides/using_resumable_upload_protocol" {...ext}>
              YouTube Data API&apos;s resumable upload protocol
            </a>{" "}
            (its <code>308 Resume Incomplete</code> plus a <code>Range</code> header). Sending the same byte range twice is harmless, which makes
            the retries{" "}
            <ConceptLink slug="idempotency" className={link}>
              idempotent
            </ConceptLink>
            .
          </p>
          <CodeBlock language="http" caption="Resumable upload (illustrative endpoints)" code={UPLOAD_HTTP} />
          <p>Playback is a metadata call that returns manifest URLs on the CDN. After that, the player only talks to the CDN.</p>
          <CodeBlock language="http" caption="Playback metadata" code={PLAYBACK_HTTP} />
          <p>
            The manifest is the real playback API. In HLS (
            <a href="https://www.rfc-editor.org/rfc/rfc8216" {...ext}>
              RFC 8216
            </a>
            ) a multivariant playlist lists the variant streams with their <code>BANDWIDTH</code> (the peak segment bitrate) and the player picks
            among them; RFC 8216 says clients should switch variants &ldquo;to adapt to network conditions&rdquo;. Each variant&apos;s media playlist
            lists its segments. MPEG-DASH (ISO/IEC 23009-1, profiled by the{" "}
            <a href="https://dashif.org/guidelines/" {...ext}>
              DASH-IF guidelines
            </a>
            ) does the same with an XML MPD of adaptation sets and representations. With fragmented MP4 (CMAF) segments, one set of segment
            files can be referenced by both an HLS playlist and a DASH MPD.
          </p>
          <CodeBlock language="m3u8" caption="master.m3u8: three of the six variants (excerpt)" code={MULTIVARIANT_M3U8} />
          <CodeBlock language="m3u8" caption="540p/index.m3u8: fMP4 segments of a VOD title (excerpt)" code={MEDIA_M3U8} />
          <p>
            <code>EXT-X-TARGETDURATION</code> is the maximum segment duration: each <code>EXTINF</code>, rounded to the nearest integer, must
            not exceed it. Apple&apos;s{" "}
            <a href="https://developer.apple.com/documentation/http-live-streaming/hls-authoring-specification-for-apple-devices" {...ext}>
              HLS authoring specification
            </a>{" "}
            recommends 6 s target durations and a keyframe every 2 s.
          </p>
        </Section>

        <Section id="data-model" title="Data model">
          <DataTable columns={["Store", "Fields", "Notes"]} rows={DATA_MODEL_ROWS} />
          <p>
            Two kinds of data with nothing in common. Metadata is small, hot and keyed by <code>video_id</code>: a sharded key-value or relational
            store with a cache in front (see{" "}
            <ConceptLink slug="database-scaling" className={link}>
              database scaling
            </ConceptLink>
            ). Media is huge, immutable and read sequentially: object storage, where the original upload is the one irreplaceable copy (see{" "}
            <ConceptLink slug="blobs-and-large-objects" className={link}>
              blobs and large objects
            </ConceptLink>
            ).
          </p>
        </Section>

        <Section id="high-level-design" title="High-level design">
          <SubHeading>Upload and processing (write path, asynchronous)</SubHeading>
          <FlowChain steps={UPLOAD_FLOW} label="Upload path" />
          <p>
            The upload service writes the original into blob storage and publishes a &ldquo;video uploaded&rdquo; event. Nothing downstream runs
            inside the upload request: a{" "}
            <ConceptLink slug="message-queue-vs-pubsub" className={link}>
              queue
            </ConceptLink>{" "}
            hands the job to the transcoding pipeline, which can lag behind a spike in uploads without losing any. When every rendition, the
            thumbnails and the copyright check are done, the pipeline writes the manifests and flips the video&apos;s status to <code>ready</code>.
          </p>
          <SubHeading>Playback (read path, synchronous)</SubHeading>
          <FlowChain steps={PLAYBACK_FLOW} label="Playback path" />
          <p>
            The player fetches the manifest and then segments, one HTTP request each, from the nearest{" "}
            <ConceptLink slug="cdn" className={link}>
              CDN
            </ConceptLink>{" "}
            edge. Segments are immutable, so they cache perfectly with long lifetimes. The origin is blob storage behind a shield; it sees one
            request per segment per cache tier, not one per viewer.
          </p>
        </Section>
      </div>

      <AbrProvider>
        <div className="mt-14 grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div className="lg:order-2">
            <StickySim>
              <AbrSim />
            </StickySim>
          </div>

          <div className="space-y-14 lg:order-1">
            <Section id="deep-dive-abr" title="Deep dive: adaptive bitrate playback">
              <p>
                The player has one decision to make, over and over: <em>which rendition should the next segment be?</em> Too high and the download
                takes longer than the buffer lasts, so playback stalls. Too low and the viewer watches a blurry picture on a link that could carry
                better. The sim replays two minutes of one session: the blue area is the link, the green line the rendition fetched, the orange
                line the seconds of video in the buffer.
              </p>
              <Analogy items={TANK_ANALOGY} />

              <SubHeading>Why a single file and a single bitrate fail</SubHeading>
              <p>
                Progressive download of one MP4 at one bitrate is the predecessor. A 1080p file on a 1 Mbit/s phone link stalls constantly; a 360p
                file looks bad on a TV with fibre; and the bitrate can&apos;t change mid-video when the train enters a tunnel. Cutting the video into
                short segments, each available at every rung of a ladder, lets the player change its mind every few seconds, at the cost of
                encoding every rung and storing many small files.
              </p>

              <SubHeading>Rule 1: throughput-based</SubHeading>
              <p>
                Measure how fast recent segments downloaded, estimate the next download speed, and choose the highest rung below a safety share
                of that estimate. The sim uses the harmonic mean of the last five downloads, as FESTIVE (Jiang et al., CoNEXT 2012) does over a
                longer window, because one unusually fast download barely moves it, and a safety factor of 0.8.
              </p>
              <Row>
                <Show patch={{ algo: "throughput", trace: "steady", segmentS: 4 }}>Show me: throughput rule, steady 5 Mbit/s</Show>
              </Row>
              <p>
                On a steady 5 Mbit/s link it settles at 540p (2 Mbit/s) and stays there: 720p needs 4.5 Mbit/s, which is more than 0.8 × 5. Very
                stable, never stalls, but uses well under half of the link. The safety margin and the gaps between rungs decide where it lands.
              </p>

              <SubHeading>Rule 2: buffer-based (BBA)</SubHeading>
              <p>
                Huang et al. (
                <a href="https://web.stanford.edu/class/cs244/papers/sigcomm2014-video.pdf" {...ext}>
                  SIGCOMM 2014
                </a>
                , with Netflix) argued that throughput estimates are often wrong and chose the rate from the buffer level alone. BBA-0 maps the
                buffer to a rate: the lowest rung while the buffer is in a <strong>reservoir</strong>, rising linearly across a{" "}
                <strong>cushion</strong> to the highest. It only changes rung when the map crosses the next rung up or down, which makes the rate
                &ldquo;sticky&rdquo;. In Netflix&apos;s browser player, with a 240 s buffer, they used a 90 s reservoir and reached the top rate at 90%
                full; the sim scales that down to a 30 s buffer.
              </p>
              <Row>
                <Show patch={{ algo: "buffer", trace: "steady", segmentS: 4 }}>Show me: buffer rule, steady 5 Mbit/s</Show>
                <Show patch={{ algo: "buffer", trace: "fluctuating", segmentS: 4 }}>Buffer rule, fluctuating</Show>
                <Show patch={{ algo: "throughput", trace: "fluctuating", segmentS: 2 }}>Throughput rule, fluctuating</Show>
              </Row>
              <p>
                On the same steady link the buffer rule starts at 234p (the buffer is empty), climbs as it fills, and spends most of the run at 720p
                and briefly 1080p: more than twice the throughput rule&apos;s average bitrate, for a handful of switches. On the fluctuating trace it
                keeps a higher average again but switches more. The paper also found that pure buffer-based selection is slow at startup, when the
                buffer is empty, and that a simple capacity estimate helps there. Real players combine both signals.
              </p>

              <SubHeading>Segment length and the drop</SubHeading>
              <Row>
                <Show patch={{ algo: "throughput", trace: "drop", segmentS: 6 }}>Show me: drop, 6 s segments</Show>
                <Show patch={{ algo: "throughput", trace: "drop", segmentS: 2 }}>Drop, 2 s segments</Show>
                <Show patch={{ algo: "buffer", trace: "drop", segmentS: 4 }}>Drop, buffer rule</Show>
              </Row>
              <p>
                At 40 s the link falls to 0.4 Mbit/s for 30 s. A segment already being downloaded can&apos;t be swapped for a smaller one in this
                model (the BBA paper notes most clients can&apos;t cancel a chunk download either). With 6 s segments at 2 Mbit/s the in-flight
                segment is 12 Mbit, which takes 30 s at the new speed, longer than the buffer holds: a stall. With 2 s segments the same rule
                notices after one small download and steps down in time. The buffer rule was at 720p when the drop hit, so its in-flight segment is
                bigger still and it stalls longest: a full cushion is what protects BBA, and the sim&apos;s 30 s buffer is small.
              </p>
              <DataTable columns={["", "Short segments (2 s)", "Long segments (6 s)"]} rows={SEGMENT_LENGTH_ROWS} />
              <Callout>
                The metrics viewers feel, and the ones the sim reports: startup delay, rebuffering time, average bitrate and the number of
                switches. Every ABR rule trades them against each other; none wins on all four on every network.
              </Callout>
              <CodeBlock language="kotlin" caption="Both rules, as the sim implements them" code={ABR_KOTLIN} />
              <p>
                The segments travel over ordinary HTTPS, so on-demand video gets reliable, ordered delivery from TCP (or QUIC under HTTP/3) and
                CDN caching for free; see{" "}
                <ConceptLink slug="http-versions" className={link}>
                  HTTP versions
                </ConceptLink>{" "}
                and{" "}
                <ConceptLink slug="tcp-vs-udp" className={link}>
                  TCP vs UDP
                </ConceptLink>{" "}
                for when UDP-based real-time video is the better fit.
              </p>
            </Section>

            <Section id="deep-dive-transcoding" title="Deep dive: the transcoding pipeline">
              <FlowChain steps={DAG_STEPS} label="Transcoding DAG for one video" />
              <p>
                Encoding one long video into six rungs on one machine takes far longer than the video itself. The pipeline is a DAG of tasks:
                probe the file, split it at keyframes into chunks, encode every chunk at every rung as an independent task on a worker pool, then
                stitch and package the results into segments and playlists. Netflix has described the same approach: chunks of about 30 seconds to
                a couple of minutes, encoded independently and in parallel, then reassembled (
                <a href="https://www.infoq.com/presentations/video-encoding-netflix" {...ext}>
                  InfoQ talk
                </a>
                ).
              </p>
              <TranscodePanel />
              <p>
                Try 1 worker vs 16 vs 256, and 2 s chunks vs 1 min. More workers help until each rung of each chunk has its own; after that the
                slowest single task (a 1080p chunk) sets the floor, so shorter chunks lower the floor. But every task pays a fixed overhead, so very
                short chunks add total CPU work. &ldquo;Whole file&rdquo; can only spread across rungs, so it&apos;s bounded by encoding the whole
                1080p rung on one machine.
              </p>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    Tasks are queued messages that workers claim, so a crashed worker&apos;s task is redelivered and retried. The output path is
                    derived from the input (video, rung, chunk), so a retry overwrites instead of duplicating.
                  </>,
                  <>
                    The worker pool scales on queue depth (see{" "}
                    <ConceptLink slug="horizontal-vertical-auto-scaling" className={link}>
                      horizontal, vertical and automatic scaling
                    </ConceptLink>
                    ). Encoding is batch work that tolerates interruption, which makes it a good fit for cheaper preemptible capacity.
                  </>,
                  <>Encode the low rungs first: the video can be published at the lower rungs while 1080p is still encoding.</>,
                ]}
              />
            </Section>

            <Section id="deep-dive-cdn" title="Deep dive: edge caching and the long tail">
              <p>
                Segments never change once written, so caching them is easy; the question is whether the cache has room. Views are concentrated on
                a small head of popular videos with a very long tail of rarely watched ones. The panel assumes Zipf-shaped popularity and an edge
                that keeps exactly the most popular videos.
              </p>
              <EdgeCachePanel />
              <p>
                With a typical skew, caching the top 5% of the catalogue answers about half the views, and each further percent buys less. The
                tail goes back through the shield to blob storage on a miss, which is why the origin still needs real read capacity. Caching
                principles are in{" "}
                <ConceptLink slug="caching-fundamentals" className={link}>
                  caching fundamentals
                </ConceptLink>
                .
              </p>
              <p>
                At the largest scale a service runs its own edge. Netflix&apos;s{" "}
                <a href="https://openconnect.netflix.com/en/" {...ext}>
                  Open Connect
                </a>{" "}
                gives qualifying ISPs its appliances at no charge to install inside their networks, pre-fills each with content suited to that
                location, and updates them with nightly fills, so viewers on those ISPs stream from servers inside their own provider&apos;s network.
              </p>
            </Section>
          </div>
        </div>
      </AbrProvider>

      <div className="mt-14 max-w-3xl space-y-14">
        <Section id="bottlenecks" title="Bottlenecks and trade-offs">
          <DataTable columns={["Bottleneck", "Mitigation", "What it costs"]} rows={BOTTLENECK_ROWS} />
        </Section>
      </div>

      <Section id="how-to-decide" title="How to decide: throughput-based or buffer-based ABR">
        <DecisionTable options={DECIDE_OPTIONS} rows={DECIDE_ROWS} />
        <div className="max-w-3xl">
          <Callout emphasis>
            Use measured throughput while the buffer is empty (startup, seeks, low-latency live), and let the buffer level drive the choice once
            there are tens of seconds of it. Most production players blend the two.
          </Callout>
        </div>
      </Section>

      <div className="max-w-3xl space-y-14">
        <Section id="follow-ups" title="Follow-up questions">
          <TermList items={FOLLOW_UPS} />
          <p>
            View counting is a stream aggregation problem; see{" "}
            <ConceptLink slug="batch-vs-stream-processing" className={link}>
              batch vs stream processing
            </ConceptLink>
            .
          </p>
        </Section>

        <Section id="mistakes" title="Common mistakes">
          <PitfallList items={PITFALLS} />
        </Section>

        <Section id="key-takeaways" title="Key takeaways">
          <Takeaways items={TAKEAWAYS} />
        </Section>
      </div>
    </ConceptPage>
  );
}

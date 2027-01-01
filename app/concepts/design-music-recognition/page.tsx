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
import { ProsCons } from "@/components/concept/pros-cons";
import { Section } from "@/components/concept/section";
import { SubHeading } from "@/components/concept/sub-heading";
import { Takeaways } from "@/components/concept/takeaways";
import { TermList } from "@/components/concept/term-list";
import { FanOutTable } from "@/components/sims/music-recognition/fanout-table";
import { NoiseChart } from "@/components/sims/music-recognition/noise-chart";
import { RecognitionSim } from "@/components/sims/music-recognition/recognition-sim";
import { MusicProvider, ShowMeMusic } from "@/components/sims/music-recognition/store";
import { TargetZoneDiagram } from "@/components/sims/music-recognition/target-zone-diagram";
import { FlowChain } from "@/components/viz/flow-chain";
import { StickySim } from "@/components/viz/sticky-sim";
import type { ClipConfig } from "@/lib/sim/music-recognition";
import { conceptMetadata } from "@/lib/metadata";
import {
  API_REQUEST,
  API_RESPONSE,
  BOTTLENECK_ROWS,
  CHAIN_ROWS,
  DATA_MODEL,
  DEVICE_OPTIONS,
  DEVICE_ROWS,
  ESTIMATE_FIGURES,
  ESTIMATE_ROWS,
  FOLLOW_UPS,
  FUNCTIONAL,
  HLD_STEPS,
  INGEST_STEPS,
  KOTLIN_CODE,
  NON_FUNCTIONAL,
  PITFALLS,
  PRESETS,
  SHARD_OPTIONS,
  SHARD_ROWS,
  SOURCES,
  STRIP_CHART_ANALOGY,
  SURVIVAL,
  TAKEAWAYS,
} from "./content";

const SLUG = "design-music-recognition";

export const metadata: Metadata = conceptMetadata(SLUG);

const link = "underline underline-offset-4 hover:text-flow-primary";
const ext = { target: "_blank", rel: "noreferrer", className: link } as const;

function Show({ config, children }: { config: Partial<ClipConfig>; children: React.ReactNode }) {
  return <ShowMeMusic action={{ type: "preset", config }}>{children}</ShowMeMusic>;
}

function Row({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap gap-2">{children}</div>;
}

function L({ slug, children }: { slug: string; children: React.ReactNode }) {
  return (
    <ConceptLink slug={slug} className={link}>
      {children}
    </ConceptLink>
  );
}

function Formula({ children }: { children: React.ReactNode }) {
  return <p className="rounded-lg bg-muted px-3 py-2 text-center font-mono text-sm [overflow-wrap:anywhere]">{children}</p>;
}

function Wang({ children = "Wang 2003" }: { children?: React.ReactNode }) {
  return (
    <a href={SOURCES.wang} {...ext}>
      {children}
    </a>
  );
}

export default function DesignMusicRecognitionPage() {
  return (
    <ConceptPage slug={SLUG}>
      <MusicProvider>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div className="lg:order-2">
            <StickySim>
              <RecognitionSim />
            </StickySim>
          </div>

          <div className="space-y-14 lg:order-1">
            <Section id="the-problem" title="The problem">
              <p>
                Someone hears a song in a café, holds up a phone for a few seconds, and wants its title. The service has to find which of tens of
                millions of recordings those seconds came from, through chatter, clinking cups and a cheap microphone, in well under a second of
                server time. Shazam is the reference product; its algorithm is published in Avery Wang’s paper{" "}
                <Wang>“An Industrial-Strength Audio Search Algorithm”</Wang> (ISMIR 2003), which this page follows. In 2003 the service matched
                against over 1.8 million tracks; Apple, which now owns Shazam, reported{" "}
                <a href={SOURCES.apple} {...ext}>
                  over 100 billion recognitions and over 300 million monthly active users
                </a>{" "}
                in November 2024.
              </p>
              <Analogy intro="Wang’s own picture of the matching, extended to the index:" items={STRIP_CHART_ANALOGY} />
            </Section>

            <Section id="requirements" title="Requirements">
              <SubHeading>Functional</SubHeading>
              <BulletList spacing="relaxed" items={FUNCTIONAL} />
              <SubHeading>Non-functional</SubHeading>
              <BulletList spacing="relaxed" items={NON_FUNCTIONAL} />
              <p>
                Out of scope unless asked: humming, cover versions and live recordings. They need a different technique (see the{" "}
                <a href="#follow-ups" className={link}>
                  follow-up questions
                </a>
                ).
              </p>
            </Section>

            <Section id="naive-approaches" title="Why the obvious approaches fail">
              <p>
                Every step below fixes the previous one’s limit; the last is Wang’s design, the one the sim runs.
              </p>
              <DataTable caption="Each approach and the limit that motivated the next" columns={["Approach", "How it matches", "Its limit"]} rows={CHAIN_ROWS} />
              <p>
                Peaks are what make it robust. Wang chose spectrogram peaks because they survive noise and GSM compression: a time-frequency point
                is a candidate if it has more energy than all its neighbours, peaks are picked to cover the spectrogram evenly, and the
                amplitude is then thrown away. What is left is a sparse star field, the <strong>constellation map</strong>. Noise adds stars
                and hides some, but rarely moves the real ones.
              </p>
              <p>
                The sim’s top panel is one such map (synthetic, not computed from audio). Green dots are the peaks the phone heard, red rings the
                ones lost to noise, orange dots noise that looks like peaks:
              </p>
              <Row>
                <Show config={PRESETS.clean}>Show me: a clean 5 s clip</Show>
                <Show config={PRESETS.noisy}>A noisy 8 s clip</Show>
              </Row>
              <p>
                Even with 60% of the real peaks gone and 20 noise peaks a second added, one bar in Low Orbit’s histogram stands far above
                everything else.
              </p>
            </Section>

            <Section id="estimates" title="Back-of-the-envelope estimates">
              <p>
                The inputs are illustrative except where a source says otherwise: 300 million monthly users is Apple’s November 2024 figure, and
                F = 10, 8-byte entries and 32-bit hashes come from Wang’s paper. Wang doesn’t publish a peak density, so 20 peaks a second is an
                assumption. (How to run these numbers: <L slug="back-of-envelope-estimation">back-of-the-envelope estimation</L>.)
              </p>
              <DataTable caption="Estimates, computed" columns={["Quantity", "Working", "Result"]} rows={ESTIMATE_ROWS} />
              <Callout>
                The index is about {ESTIMATE_FIGURES.indexTb} ({ESTIMATE_FIGURES.replicatedTb} with 3 replicas), so it must be sharded and held
                in RAM; and at peak the cluster does about {ESTIMATE_FIGURES.lookupsM} million hash lookups a second. With about{" "}
                {ESTIMATE_FIGURES.avgPostings} postings per 32-bit hash, one query touches about {ESTIMATE_FIGURES.postingsM} million postings:
                that is why hash specificity, posting-list caps and scoring locally on each shard matter.
              </Callout>
            </Section>

            <Section id="api" title="API">
              <p>
                The phone does the signal processing and sends a <strong>signature</strong>: the packed (hash, clip time) pairs. Apple’s{" "}
                <a href={SOURCES.shazamKit} {...ext}>
                  ShazamKit documentation
                </a>{" "}
                describes its signature the same way: it captures the time-frequency distribution of the signal’s energy, is much smaller than
                the audio, and is a one-way conversion that can’t be turned back into the recording.
              </p>
              <CodeBlock language="http" caption="Request" code={API_REQUEST} />
              <CodeBlock language="http" caption="Responses: a match, and “keep listening”" code={API_RESPONSE} />
              <p>
                The <code>Idempotency-Key</code> lets an offline-queued recognition be retried without creating two history entries. A{" "}
                <code>no_match</code> with <code>listenMoreMs</code> tells the client to send more hashes instead of guessing.
              </p>
              <SubHeading>How to decide: fingerprint on the device or on the server</SubHeading>
              <DecisionTable options={DEVICE_OPTIONS} rows={DEVICE_ROWS} />
            </Section>

            <Section id="data-model" title="Data model">
              <TermList items={DATA_MODEL} />
              <p>
                The fingerprint index is an <L slug="search-inverted-index">inverted index</L> exactly like a search engine’s: the “term” is a
                hash, the posting is (track, anchor time) instead of (document, position). Like a search index it is built offline in big sorted,
                immutable segments and read far more than written.
              </p>
            </Section>

            <Section id="high-level-design" title="High-level design">
              <FlowChain label="A recognition request" steps={HLD_STEPS} />
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>Client:</strong> records, computes the spectrogram, picks peaks, forms hashes, and sends them in batches (every few
                    seconds) until it gets an answer.
                  </>,
                  <>
                    <strong>Recognition API:</strong> authenticates, rate-limits, dedupes by idempotency key, and fans the hashes out to the index
                    shards.
                  </>,
                  <>
                    <strong>Index shards:</strong> look up each hash in RAM and, when sharded by track, score their own candidates and return the
                    best few.
                  </>,
                  <>
                    <strong>Scorer / gateway:</strong> takes the best (track, offset, score), applies the significance threshold, loads metadata
                    (cached) and writes the history entry.
                  </>,
                ]}
              />
              <SubHeading>Adding songs</SubHeading>
              <FlowChain label="Ingesting a new release" steps={INGEST_STEPS} />
            </Section>

            <Section id="deep-dive-hashing" title="Deep dive: combinatorial hashing">
              <p>
                Searching the constellation directly is slow because one peak says little: a 1024-bin frequency axis gives at most 10 bits. Wang
                pairs peaks instead. Each peak is an <strong>anchor</strong> with a <strong>target zone</strong> just after it; the anchor is
                paired with up to F peaks in the zone (the <strong>fan-out</strong>), and each pair gives a hash of two frequencies and their
                time gap. The anchor’s time is stored with the hash, never inside it, so the same music gives the same hashes wherever the clip
                started.
              </p>
              <TargetZoneDiagram />
              <Formula>hash = [f1 : f2 : Δt] → stored as (hash, trackId, t1)</Formula>
              <p>
                With 10 bits for each frequency and 10 for Δt, a hash carries 30 bits: about a million times more specific than one peak. There
                are F times as many hashes on both sides, so Wang puts the net speed-up at about 1,000,000 / F², roughly 10,000× at F = 10, for
                about 10× the storage.
              </p>
              <p>
                The cost is survival: a hash needs both its peaks. If each peak survives with probability p, a pair survives with p², but at least
                one hash per anchor survives with p·(1 − (1 − p)^F). At p = 0.3 and F = 10 that is {SURVIVAL.pair} per pair but {SURVIVAL.anchor}{" "}
                per anchor, close to p itself: the fan-out wins back most of what pairing loses.
              </p>
              <Formula>P(pair survives) ≈ p²   P(anchor keeps ≥ 1 hash) ≈ p·(1 − (1 − p)^F)</Formula>
            </Section>

            <Section id="deep-dive-scoring" title="Deep dive: scoring by time offset">
              <p>
                Every clip hash is looked up in the index; each hit is a pair (t_track, t_clip) for some track. For the right track, the hits
                line up on a diagonal: t_track = t_clip + offset. Wang’s shortcut avoids fitting a line: compute δt = t_track − t_clip for every
                hit, histogram those values per track, and take the <strong>tallest bin as the score</strong>. The work is about N·log N for N
                hits, and the lists are small because the hashes are specific.
              </p>
              <p>
                In the sim each row is one song’s histogram. Wrong songs still get hits (the right column’s second number), but those scatter
                over many offsets; the true song piles them into one bar at the clip’s real start, marked by the green dotted line.
              </p>
              <Row>
                <Show config={PRESETS.chorus}>Show me: a clip from a repeated chorus</Show>
              </Row>
              <p>
                Copper Sky repeats its chorus 8 s later, so a clip from the chorus gets two tall bins, 8 s apart: still the right song, with two
                possible positions. That is why the API returns an offset as a best guess, not a fact.
              </p>
              <p>
                The final decision is a significance test. Wang collects the scores of wrong tracks, models the best wrong score for the size of
                the catalogue, and picks the threshold that meets a target false-positive rate (0.1% or 0.01% in his examples). The sim uses a
                simpler illustrative rule: at least 6 aligned hashes and 1.5× the runner-up.
              </p>
            </Section>
          </div>
        </div>

        <div className="max-w-3xl space-y-14">
          <Section id="deep-dive-fan-out" title="Deep dive: the fan-out trade-off">
            <p>
              F is the main dial. Each step up adds hashes to every track in the index and to every query, and each extra hash is another chance
              for the clip to survive noise. The table runs the sim’s current clip at every F (change the sim and it updates):
            </p>
            <FanOutTable />
            <Row>
              <Show config={PRESETS.fanOutOne}>Show me: F = 1 on a noisy 3 s clip</Show>
              <Show config={PRESETS.fanOutTen}>The same clip at F = 10</Show>
            </Row>
            <p>
              At F = 1 the true song gets almost no aligned votes and nothing is recognised; at F = 10 the same clip matches, from an index about
              8–9× bigger. Wang notes the choice depends on the audio: clean radio monitoring can use a small F and low peak density, a phone in
              a pub needs more, and the processing cost can differ by orders of magnitude.
            </p>
          </Section>

          <Section id="deep-dive-noise" title="Deep dive: noise and clip length">
            <p>
              More listening means more peaks, so more surviving hashes at the same noise. The chart sweeps the drop rate for three clip lengths
              using the sim’s song and settings:
            </p>
            <NoiseChart />
            <p>
              The real system behaves the same way. In <Wang>Wang’s test</Wang> (250 clips against 10,000 tracks, with pub noise mixed in),
              recognition dropped to 50% at about −9, −6 and −3 dB signal-to-noise ratio for 15, 10 and 5 s clips; with GSM compression on top,
              at about −3, 0 and +4 dB. A heavily corrupted 15 s sample could still match with only 1–2% of its hashes surviving. This is why
              the client keeps listening and sends more hashes when the first batch doesn’t clear the threshold.
            </p>
          </Section>

          <Section id="deep-dive-sharding" title="Deep dive: sharding and serving the index">
            <p>
              At {ESTIMATE_FIGURES.indexTb} the index lives across many machines, in RAM. You can split it by hash value (each hash lives on one
              shard) or by track (each shard is a complete small index over a subset of tracks). Either way a query reaches every shard, so
              placement uses a stable scheme (see <L slug="consistent-hashing">consistent hashing</L> and{" "}
              <L slug="database-scaling">database scaling</L>) and each shard is replicated.
            </p>
            <SubHeading>How to decide: shard by hash or by track</SubHeading>
            <DecisionTable options={SHARD_OPTIONS} rows={SHARD_ROWS} />
            <Callout>
              Sharding by track usually wins for this workload: scoring needs every hit for a track in one place, and a by-track shard has them
              locally, so only a few candidates cross the network. Sharding by hash spreads lookups evenly but ships raw postings to a central
              scorer.
            </Callout>
            <p>
              A query waits for its slowest shard, so tail latency, not the average, sets the user’s wait (see{" "}
              <L slug="latency-percentiles">latency percentiles</L>): per-shard timeouts and a hedged request to a second replica keep the p99
              down.
            </p>
          </Section>

          <Section id="bottlenecks" title="Bottlenecks and trade-offs">
            <DataTable caption="Bottlenecks" columns={["Bottleneck", "Fix", "What it costs"]} rows={BOTTLENECK_ROWS} />
            <ProsCons
              prosLabel="Where caches help"
              consLabel="Where they don’t"
              pros={
                <BulletList
                  spacing="tight"
                  items={[
                    <>
                      Track metadata and artwork for winners, via a <L slug="cdn">CDN</L> and an app cache (
                      <L slug="caching-fundamentals">caching</L>)
                    </>,
                    "A small in-RAM index of currently charting tracks, tried first",
                    "The client’s own history: the same song again",
                  ]}
                />
              }
              cons={
                <BulletList
                  spacing="tight"
                  items={[
                    "Query signatures: no two recordings give the same hashes, so there is nothing to cache by key",
                    "The main index: it already is the in-memory structure",
                  ]}
                />
              }
            />
            <p>
              A <L slug="bloom-filters">Bloom filter</L> per shard of its hash set can skip shards that hold none of a query’s hashes, but only
              for small specialised shards (fresh releases, a regional catalogue): a shard with millions of tracks contains nearly every hash, so
              the filter would almost always say “maybe”.
            </p>
          </Section>

          <Section id="follow-ups" title="Follow-up questions">
            <TermList items={FOLLOW_UPS} />
            <p className="text-sm text-muted-foreground">
              Sources: <Wang />;{" "}
              <a href={SOURCES.hum} {...ext}>
                Google, “Song stuck in your head? Just hum to search”
              </a>{" "}
              and{" "}
              <a href={SOURCES.humResearch} {...ext}>
                “The Machine Learning Behind Hum to Search”
              </a>{" "}
              (2020).
            </p>
          </Section>

          <Section id="in-an-interview" title="In the interview">
            <BulletList
              spacing="relaxed"
              items={[
                <>
                  <strong>Start from the signal.</strong> “Raw audio can’t be compared under noise; I’ll reduce it to spectrogram peaks, then
                  hash pairs of peaks with the anchor time kept beside the hash.”
                </>,
                <>
                  <strong>Name the index and the score.</strong> Inverted index hash → (track, time); score = tallest bin of t_track − t_clip;
                  answer only above a threshold with a margin.
                </>,
                <>
                  <strong>Size it.</strong> Peaks per second × F × seconds × tracks × 8 bytes; queries per second × hashes per query.
                </>,
                <>
                  <strong>Serve it.</strong> On-device signatures, sharded in-RAM index (by track), fan-out with timeouts, fresh segments for new
                  releases, cached metadata.
                </>,
                <>
                  <strong>Know the limits.</strong> Pitch/tempo shift, humming, live versions and covers need other features.
                </>,
              ]}
            />
          </Section>

          <Section id="code" title="Code" collapsible>
            <CodeBlock language="kotlin" caption="Packing a hash and scoring by offset histogram" code={KOTLIN_CODE} />
            <p>
              The bin key packs (trackId, offset) into one <code>Long</code> so one hash map holds every track’s histogram; a shard sharded by
              track runs exactly this over its own postings and returns its best candidate.
            </p>
          </Section>

          <Section id="mistakes" title="Common mistakes">
            <PitfallList items={PITFALLS} />
          </Section>

          <Section id="key-takeaways" title="Key takeaways">
            <Takeaways items={TAKEAWAYS} />
          </Section>
        </div>
      </MusicProvider>
    </ConceptPage>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { Analogy } from "@/components/concept/analogy";
import { BulletList } from "@/components/concept/bullet-list";
import { Callout } from "@/components/concept/callout";
import { CodeBlock } from "@/components/concept/code-block";
import { ConceptLink } from "@/components/concept/concept-link";
import { ConceptPage } from "@/components/concept/concept-page";
import { DataTable } from "@/components/concept/data-table";
import { DecisionTable } from "@/components/concept/decision-table";
import { InfoCard, InfoCardGrid } from "@/components/concept/info-card";
import { PitfallList } from "@/components/concept/pitfall-list";
import { ProsCons } from "@/components/concept/pros-cons";
import { Section } from "@/components/concept/section";
import { SubHeading } from "@/components/concept/sub-heading";
import { Takeaways } from "@/components/concept/takeaways";
import { TermList } from "@/components/concept/term-list";
import { BloomSim } from "@/components/sims/bloom-filters/bloom-sim";
import { CountingDiagram } from "@/components/sims/bloom-filters/counting-diagram";
import type { BloomDemo } from "@/components/sims/bloom-filters/state";
import { BloomProvider, ShowMeBloom } from "@/components/sims/bloom-filters/store";
import { StickySim } from "@/components/viz/sticky-sim";
import { getConcept } from "@/lib/concepts";
import {
  BLOOM_ANALOGY,
  CQL_CODE,
  DECIDE_OPTIONS,
  DECIDE_ROWS,
  DEMOS,
  GUAVA_CODE,
  KOTLIN_INDEX_CODE,
  MECHANISM_TERMS,
  MEMORY_ROWS,
  PG_CODE,
  PITFALLS,
  REDIS_CODE,
  ROCKSDB_CODE,
  SIZING_ROWS,
  TAKEAWAYS,
  VARIANT_ROWS,
} from "./content";

const SLUG = "bloom-filters";
const concept = getConcept(SLUG);

export const metadata: Metadata = {
  title: concept.title,
  description: concept.tagline,
};

const link = "underline underline-offset-4 hover:text-flow-primary";
const ext = { target: "_blank", rel: "noreferrer", className: link } as const;

function Show({ demo, children }: { demo: BloomDemo; children: React.ReactNode }) {
  return <ShowMeBloom action={{ type: "demo", demo }}>{children}</ShowMeBloom>;
}

function Row({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap gap-2">{children}</div>;
}

function Formula({ children }: { children: React.ReactNode }) {
  return <p className="rounded-lg bg-muted px-3 py-2 text-center font-mono text-sm [overflow-wrap:anywhere]">{children}</p>;
}

export default function BloomFiltersPage() {
  return (
    <ConceptPage slug={SLUG}>
      <BloomProvider>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div className="lg:order-2">
            <StickySim>
              <BloomSim />
            </StickySim>
          </div>

          <div className="space-y-14 lg:order-1">
            <Section id="what-it-is" title="What it is">
              <p>
                A <strong>Bloom filter</strong> answers one question, “is this key in the set?”, using a few bits per key and without
                storing the keys. It answers either <strong>“definitely not”</strong> or <strong>“maybe”</strong>. “Definitely not” is
                always right. “Maybe” is usually right, and wrong a small, tunable fraction of the time (a <strong>false positive</strong>).
              </p>
              <p>
                That one-sided answer is exactly what you want in front of something expensive: a disk read, a network call, a database
                query. If the filter says no, you skip the expensive step; if it says maybe, you do it. Burton Bloom described it in 1970
                (“Space/Time Trade-offs in Hash Coding with Allowable Errors”, CACM), with a hyphenation program as the example: simple
                rules handle about 90% of words, and the filter tells the program, without a disk access, when a word is <em>not</em> one
                of the exceptions stored on disk.
              </p>
              <Analogy items={BLOOM_ANALOGY} />
            </Section>

            <Section id="before-the-filter" title="Before the filter: keeping the exact set">
              <p>
                The obvious way to answer membership is to keep the set itself: a hash set, or a sorted array you binary-search. Both are
                exact, support deletes and can list their members. Their problem is size: they store every key, plus overhead for
                pointers, empty slots or object headers, so memory grows with the number of keys <em>and</em> their length.
              </p>
              <p>For a billion keys (memory figures computed from the per-key cost; the Redis figure is Redis’s own estimate):</p>
              <DataTable columns={["Structure", "Per key", "1 billion keys", "Exact?"]} rows={MEMORY_ROWS} />
              <p>
                Tens of gigabytes don’t fit in one server’s memory, so the exact set ends up on disk or across the network, and checking it
                costs the very I/O you were trying to avoid. A Bloom filter for the same keys fits in a little over a gigabyte, and the
                size doesn’t depend on whether a key is 8 bytes or 800.
              </p>
              <ProsCons
                prosLabel="What the Bloom filter fixes"
                consLabel="What it costs"
                pros={
                  <BulletList
                    spacing="tight"
                    items={[
                      "About 10 bits per key for 1%, whatever the key size",
                      "Fits in memory, or travels cheaply over the network",
                      "O(k) inserts and lookups, no pointers to chase",
                    ]}
                  />
                }
                cons={
                  <BulletList
                    spacing="tight"
                    items={[
                      "False positives: “maybe” needs the real check",
                      "No deletes, no resizing",
                      "Can’t list or count its keys exactly",
                    ]}
                  />
                }
              />
            </Section>

            <Section id="how-it-works" title="How it works: m bits, k hashes">
              <TermList items={MECHANISM_TERMS} />
              <p>
                Type a key in the sim and add it: the ringed cells are its k bits. Then query a key you never added. With few keys in the
                filter, most queries hit at least one 0 bit and come back “definitely not”:
              </p>
              <Row>
                <Show demo={DEMOS.addAndQuery}>Show me: 10 keys, then a never-added query</Show>
              </Row>
              <p>
                Keep pressing <em>Query a never-added key</em>. Each one is a key (<code>guest:0</code>, <code>guest:1</code>, …) that was
                never inserted, so every “maybe” is a false positive, and the sim counts them. The “measured” number does the same for a
                thousand such keys at once.
              </p>
            </Section>

            <Section id="false-positive-maths" title="The false-positive maths">
              <p>
                After n keys have each set k bits at random, the chance that one particular bit is still 0 is (1 − 1/m)^(kn), which is
                close to e^(−kn/m). A never-added key is a false positive when all k of its bits happen to be 1:
              </p>
              <Formula>p ≈ (1 − e^(−kn/m))^k</Formula>
              <p>
                The sim shows this as the blue curve, the measured rate as red dots, and the fill ratio raised to the k as a third
                estimate. On a 64-bit toy filter the dots wander around the curve, because one particular set of 10 keys can fill more or
                fewer bits than average; on a filter with millions of bits they sit on it.
              </p>
              <SubHeading>Choosing k</SubHeading>
              <p>
                Too few hashes and each query checks too few bits; too many and the array fills up faster. For given m and n, the rate is
                lowest at:
              </p>
              <Formula>k = (m / n) · ln 2</Formula>
              <p>
                At that k, about half the bits are 1. Try 16 keys in 64 bits (4 bits per key, best k ≈ 2.8) with 8 hashes, then with 3:
              </p>
              <Row>
                <Show demo={DEMOS.tooManyHashes}>Show me: k = 8 (too many)</Show>
                <Show demo={DEMOS.rightHashes}>k = 3 (near the best)</Show>
              </Row>
              <p>The formula gives about 31% for k = 8 and 15% for k = 3; on this particular set of keys the sim measures about 37% and 14%.</p>
              <SubHeading>Sizing for a target rate</SubHeading>
              <p>
                Put the best k back into the formula and solve for bits per key. For a target rate ε you need m/n = −ln ε / (ln 2)², about
                1.44·log2(1/ε) bits per key, and k = log2(1/ε) hashes (rounded up):
              </p>
              <DataTable columns={["Target rate", "Bits per key", "Hashes (k)", "1 billion keys"]} rows={SIZING_ROWS} />
              <Callout>
                Rule of thumb: <strong>about 9.6 bits per key for 1%</strong>, and every extra 4.8 bits per key divides the rate by 10.
                These are the numbers Redis documents for <code>BF.RESERVE</code>; RocksDB’s table, for its cache-local filter, gives 9.9
                bits per key for 1%.
              </Callout>
              <Row>
                <Show demo={DEMOS.sizedForOnePercent}>Show me: 9.6 bits per key, k = 7</Show>
                <Show demo={DEMOS.bigSizedForOnePercent}>The same, in 256 bits</Show>
              </Row>
              <p>
                Both are sized for 1%. With these keys the sim measures about 1.5% in 96 bits and about 1% in 256: the smaller the filter,
                the more one particular set of keys can stray from the average.
              </p>
            </Section>

            <Section id="double-hashing" title="k hashes from two">
              <p>
                Computing k independent hash functions per key is wasteful. Kirsch and Mitzenmacher (“Less Hashing, Same Performance:
                Building a Better Bloom Filter”, ESA 2006; journal version 2008) showed that two are enough: derive the rest as
              </p>
              <Formula>g_i(x) = h1(x) + i · h2(x)  (mod m),  i = 0 … k−1</Formula>
              <p>
                with no loss in the asymptotic false-positive rate. That’s what the sim does, with FNV-1a as h1 and Murmur3 as h2.
                Libraries usually take both halves of one wide hash: Guava splits a 128-bit Murmur3 hash, and the cuckoo filter paper’s
                Bloom baseline split a 64-bit CityHash into two 32-bit values.
              </p>
              <CodeBlock language="kotlin" caption="The k positions of a key" code={KOTLIN_INDEX_CODE} />
            </Section>

            <Section id="no-deletes" title="Why you can’t delete">
              <p>
                A bit doesn’t remember which keys set it. To “remove” a key you’d have to clear its k bits, but other keys may share them,
                and those keys would then read “definitely not” while still in the set: <strong>false negatives</strong>, the one error a
                Bloom filter promises never to make.
              </p>
              <Row>
                <Show demo={DEMOS.naiveDelete}>Show me: delete by clearing bits</Show>
              </Row>
              <p>
                With 16 keys in 64 bits (the sim’s toy sizes), clearing the first key’s 4 bits breaks 4 other keys. The fixes are the variants below: a counter
                per position, or a structure that stores per-key fingerprints.
              </p>
            </Section>

            <Section id="filling-up" title="Filling up, and rebuilding">
              <p>
                A Bloom filter never refuses an insert. It just gets worse: every insert sets more bits to 1, until nearly every query reads
                all 1s. Fill one past its design point:
              </p>
              <Row>
                <Show demo={DEMOS.fillUntilItBreaks}>Show me: fill until false positives explode</Show>
              </Row>
              <p>
                At 4 hashes and 64 bits, the rate passes 50% around 30 keys and ends above 90% at 64: a filter that says “maybe” to almost
                everything filters nothing. And it can’t be grown in place, because the keys aren’t stored and each key’s bit positions
                depend on m. The options are:
              </p>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>Rebuild</strong> a bigger filter from the source data. LSM stores get this for free: each SSTable is immutable
                    and gets its own filter when it is written, and compaction writes new files with new filters.
                  </>,
                  <>
                    <strong>Rotate.</strong> Akamai’s cache filter keeps two: new keys go into the primary; when it reaches its maximum,
                    it becomes the secondary, a fresh empty one becomes the primary, and the old secondary is thrown away. Queries check
                    both, so the filter remembers recent keys and forgets old ones.
                  </>,
                  <>
                    <strong>Stack</strong> new filters as it grows: a scalable Bloom filter, which is what Redis does by default.
                  </>,
                ]}
              />
            </Section>
          </div>
        </div>

        <div className="max-w-3xl space-y-14">
          <Section id="variants" title="Variants, and what each one fixes">
            <p>Each variant exists because of one of the limits above, and each pays for it somewhere else.</p>
            <DataTable columns={["Variant", "Limitation it fixes", "How", "What it costs"]} rows={VARIANT_ROWS} />
            <SubHeading>Counting Bloom filters: deletes</SubHeading>
            <p>
              Summary Cache (Fan, Cao, Almeida and Broder; SIGCOMM 1998, ToN 2000) gave each position a counter, so proxies could track
              documents entering and leaving a peer’s cache. They found 4 bits per counter enough: overflow is very unlikely, and a counter
              that reaches 15 stays there. The picture shows why it works where clearing bits fails:
            </p>
            <CountingDiagram />
            <SubHeading>Scalable Bloom filters: unknown n</SubHeading>
            <p>
              Almeida, Baquero, Preguiça and Hutchison (Information Processing Letters, 2007) chain plain filters. The first has error P0;
              when it is full (half its bits set), a bigger one is added with error P0·r, then P0·r², and so on. A query checks every filter,
              and the combined rate stays below P0 / (1 − r). The paper suggests growing each filter 2× for slow growth or 4× for fast, with
              r around 0.8–0.9.
            </p>
            <p>
              Redis Bloom filters scale this way unless created with <code>NONSCALING</code>: when one reaches capacity, a sub-filter{" "}
              <code>EXPANSION</code> times larger (default 2) is stacked on top, with more hash functions to hold the error rate. Adds stay
              as fast; lookups slow down with each sub-filter they may have to check.
            </p>
            <SubHeading>Cuckoo filters: deletes and lower space</SubHeading>
            <p>
              Fan, Andersen, Kaminsky and Mitzenmacher (“Cuckoo Filter: Practically Better Than Bloom”, CoNEXT 2014) store a short{" "}
              <strong>fingerprint</strong> of each key in a cuckoo hash table. A key has two candidate buckets, i1 = hash(x) and i2 = i1 XOR
              hash(fingerprint), so a fingerprint can be moved to its other bucket without knowing the key. With 4-entry buckets the table
              can be about 95% full. A lookup reads at most two buckets, and delete removes one copy of the fingerprint.
            </p>
            <p>
              The paper finds it smaller than a space-optimised Bloom filter when the target rate is below about 3%. The catches: an insert
              can fail when the table is too full (the paper gives up after 500 displacements), the same key can’t be inserted more than
              2b times (b entries per bucket), and deleting a key that was never inserted can remove someone else’s fingerprint. Redis 8
              includes it as <code>CF.*</code>, and its own docs sum it up: Bloom is better for frequent inserts, cuckoo is quicker to check
              and allows deletes.
            </p>
            <SubHeading>Blocked and Ribbon filters: CPU and memory</SubHeading>
            <p>
              A classic filter’s k bits land on k random cache lines, so a lookup on a big filter can cost k cache misses. RocksDB’s full
              filter (format_version 5, since RocksDB 6.6) puts all of a key’s probes inside one cache line: one miss per lookup, for a
              slightly higher rate at the same size. RocksDB’s Ribbon filter (since 6.15) goes the other way, saving about 30% of the memory
              for 3–4× the CPU.
            </p>
          </Section>

          <Section id="where-used" title="Where it’s used">
            <InfoCardGrid>
              <InfoCard title="LSM storage engines">
                <p>
                  An LSM store (RocksDB, Cassandra, HBase) keeps data in many immutable sorted files (SSTables) and a read may have to check
                  each one. A per-file Bloom filter in memory lets a read skip every file that definitely doesn’t hold the key, so a lookup
                  for a missing key often touches no disk at all. Writes reach these files through the{" "}
                  <Link href="/concepts/write-ahead-log/" className={link}>
                    write-ahead log
                  </Link>{" "}
                  and memtable first.
                </p>
                <p>
                  <a href="https://github.com/facebook/rocksdb/wiki/RocksDB-Bloom-Filter" {...ext}>
                    RocksDB
                  </a>
                  : one full filter per SST file, ~10 bits per key for ~1%, optional prefix filters.{" "}
                  <a href="https://cassandra.apache.org/doc/latest/cassandra/managing/operating/bloom_filters.html" {...ext}>
                    Cassandra
                  </a>
                  : <code>bloom_filter_fp_chance</code>, default 0.01 (0.1 with LeveledCompactionStrategy), stored off-heap. HBase: a{" "}
                  <code>BLOOMFILTER</code> setting per column family (<code>NONE</code>, <code>ROW</code>, <code>ROWCOL</code>,{" "}
                  <code>ROWPREFIX_FIXED_LENGTH</code>); a table created with defaults shows <code>ROW</code>.
                </p>
              </InfoCard>
              <InfoCard title="Redis">
                <p>
                  Since{" "}
                  <a href="https://redis.io/docs/latest/develop/data-types/probabilistic/bloom-filter/" {...ext}>
                    Redis 8.0
                  </a>{" "}
                  (May 2025), Bloom and cuckoo filters are built into Redis Open Source (with count-min sketch, top-k and t-digest); before,
                  they came from the RedisBloom module or Redis Stack. <code>BF.ADD</code> on a missing key creates a filter with the
                  defaults <code>bf-error-rate</code> 0.01 and <code>bf-initial-size</code> 100, which suits only small filters: reserve
                  real ones with <code>BF.RESERVE</code>. Like every Redis command, these run on{" "}
                  <Link href="/concepts/redis-single-threaded/" className={link}>
                    Redis’s single command thread
                  </Link>
                  .
                </p>
              </InfoCard>
              <InfoCard title="CDN cache filtering">
                <p>
                  Maggs and Sitaraman (“Algorithmic Nuggets in Content Delivery”, CCR 2015) found that on one Akamai cluster about 74% of
                  roughly 400 million objects were requested only once in two days: <strong>one-hit wonders</strong>. Caching them wastes
                  disk. The fix is cache-on-second-hit: a Bloom filter records every URL seen, and an object is written to disk only when
                  the filter already has it.
                </p>
                <p>
                  On about 47 production servers, turning it on raised the byte hit rate from about 74% to 83%, cut disk writes by 44%
                  (10,209 to 5,738 per second) and disk latency by about 24%. The same paper covers{" "}
                  <Link href="/concepts/consistent-hashing/" className={link}>
                    consistent hashing
                  </Link>{" "}
                  for{" "}
                  <Link href="/concepts/caching-fundamentals/" className={link}>
                    caching
                  </Link>{" "}
                  inside a cluster. More on <ConceptLink slug="cdn" className={link}>CDNs</ConceptLink>.
                </p>
              </InfoCard>
              <InfoCard title="PostgreSQL’s bloom index">
                <p>
                  The{" "}
                  <a href="https://www.postgresql.org/docs/current/bloom.html" {...ext}>
                    <code>bloom</code> extension
                  </a>{" "}
                  (contrib, since PostgreSQL 9.6) is an index access method that stores one small signature per row: 80 bits by default (up
                  to 4096), with 2 bits per column by default. It handles equality on any combination of up to 32 columns, for{" "}
                  <code>int4</code> and <code>text</code>.
                </p>
                <p>
                  It’s lossy, so every match is rechecked against the row. In the docs’ example on 10 million rows it is 153 MB against 386
                  MB for one six-column B-tree, and answers a two-column query the B-tree can’t use. See{" "}
                  <ConceptLink slug="database-indexing" className={link}>
                    database indexing
                  </ConceptLink>
                  .
                </p>
              </InfoCard>
              <InfoCard title="Cache penetration">
                <p>
                  Requests for keys that don’t exist miss the cache every time and all land on the database. A Bloom filter of the keys that
                  do exist rejects the impossible ones before the cache lookup, one of the defences on the{" "}
                  <Link href="/concepts/thundering-herd/" className={link}>
                    thundering herd
                  </Link>{" "}
                  page.
                </p>
              </InfoCard>
              <InfoCard title="Application checks">
                <p>
                  Redis’s docs list the pattern: “has this username been taken?”, “has this user seen this ad?”, “has this card been
                  reported stolen?”. Each is a cheap “definitely not” in front of a database lookup. On the JVM, Guava’s{" "}
                  <code>BloomFilter</code> does it in process.
                </p>
              </InfoCard>
            </InfoCardGrid>
          </Section>
        </div>

        <Section id="how-to-decide" title="How to decide: exact set, Bloom, counting Bloom or cuckoo">
          <DecisionTable options={DECIDE_OPTIONS} rows={DECIDE_ROWS} />
          <div className="max-w-3xl">
            <Callout>
              Start with an exact set if it fits in memory. When it doesn’t and a wrong “maybe” only costs one extra lookup, use a Bloom
              filter. Need deletes? A cuckoo filter if you want low rates and small size, a counting Bloom filter if you need its simple
              update path. Don’t know n? A scalable filter (Redis’s default).
            </Callout>
          </div>
        </Section>

        <div className="max-w-3xl space-y-14">
          <Section id="in-an-interview" title="In a system design interview">
            <BulletList
              spacing="relaxed"
              items={[
                <>
                  <strong>Say what it guards.</strong> “Before reading SSTables / calling the user service / caching this object, check
                  a Bloom filter; a ‘no’ skips the expensive step.” It’s a filter in front of a source of truth, never the source of truth.
                </>,
                <>
                  <strong>Size it out loud.</strong> 1 billion keys at 1%: 9.6 bits × 10⁹ ≈ 1.2 GB with k = 7. At 0.1%, 1.8 GB and k = 10.
                </>,
                <>
                  <strong>Name the costs.</strong> False positives (how often the expensive path still runs), no deletes, and what happens
                  as n grows past the design point.
                </>,
                <>
                  <strong>Know the escape hatches.</strong> Rebuild or rotate; counting or cuckoo for deletes; scalable for unknown n.
                </>,
              ]}
            />
          </Section>

          <Section id="code" title="Code">
            <SubHeading>Redis</SubHeading>
            <CodeBlock language="bash" caption="redis-cli: Bloom and cuckoo filters" code={REDIS_CODE} />
            <SubHeading>In process, with Guava (Kotlin)</SubHeading>
            <CodeBlock language="kotlin" caption="A “definitely not” check in front of the database" code={GUAVA_CODE} />
            <p>
              <code>put</code> returns <code>true</code> when bits changed (the key was definitely new), and <code>expectedFpp()</code>{" "}
              reports the current rate, which climbs above the configured one once you insert more than you sized for. The class is marked{" "}
              <code>@Beta</code>.
            </p>
            <SubHeading>RocksDB (Kotlin, RocksJava)</SubHeading>
            <CodeBlock language="kotlin" caption="A Bloom filter per SST file" code={ROCKSDB_CODE} />
            <SubHeading>Cassandra</SubHeading>
            <CodeBlock language="sql" caption="CQL" code={CQL_CODE} />
            <SubHeading>PostgreSQL</SubHeading>
            <CodeBlock language="sql" caption="A bloom index over three columns" code={PG_CODE} />
          </Section>

          <Section id="mistakes" title="Common mistakes">
            <PitfallList items={PITFALLS} />
          </Section>

          <Section id="key-takeaways" title="Key takeaways">
            <Takeaways items={TAKEAWAYS} />
          </Section>
        </div>
      </BloomProvider>
    </ConceptPage>
  );
}

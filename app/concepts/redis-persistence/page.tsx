import type { Metadata } from "next";
import Link from "@/components/navigation-link";
import { Analogy } from "@/components/concept/analogy";
import { BulletList } from "@/components/concept/bullet-list";
import { CodeBlock } from "@/components/concept/code-block";
import { ConceptPage } from "@/components/concept/concept-page";
import { DataTable } from "@/components/concept/data-table";
import { DecisionTable } from "@/components/concept/decision-table";
import { PitfallList } from "@/components/concept/pitfall-list";
import { Section } from "@/components/concept/section";
import { Takeaways } from "@/components/concept/takeaways";
import { AofRewrite } from "@/components/sims/redis-persistence/aof-rewrite";
import { CowMemory } from "@/components/sims/redis-persistence/cow-memory";
import { CrashSim } from "@/components/sims/redis-persistence/crash-sim";
import { RedisCrashProvider, ShowMeRedisCrash } from "@/components/sims/redis-persistence/store";
import { StickySim } from "@/components/viz/sticky-sim";
import type { Mode } from "@/lib/sim/redis-persistence";
import { conceptMetadata } from "@/lib/metadata";
import { DECIDE_OPTIONS, DECIDE_ROWS, EXAMPLE, PITFALLS, TAKEAWAYS, WHICH, WHITEBOARD_ANALOGY } from "./content";

const SLUG = "redis-persistence";

export const metadata: Metadata = conceptMetadata(SLUG);

const link = "underline underline-offset-4 hover:text-flow-primary";

function Show({ mode, at, children }: { mode: Mode; at: number; children: React.ReactNode }) {
  return <ShowMeRedisCrash action={{ type: "set", mode, crashAt: at }}>{children}</ShowMeRedisCrash>;
}

function Row({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap gap-2">{children}</div>;
}

export default function RedisPersistencePage() {
  return (
    <ConceptPage slug={SLUG}>
      <RedisCrashProvider>
        <blockquote className="max-w-2xl border-l-2 pl-4 text-muted-foreground">
          <p className="text-pretty">“There are only two kinds of people: those who have lost data, and those who will.”</p>
          <p className="mt-1 text-sm">Sysadmin adage</p>
          <p className="mt-2 text-sm italic text-pretty">RDB and AOF are two different answers to how much you’re willing to lose when it happens.</p>
        </blockquote>

        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div className="lg:order-2">
            <StickySim>
              <CrashSim />
            </StickySim>
          </div>

          <div className="space-y-14 lg:order-1">
            <Section id="why" title="Why persistence exists at all">
              <p>
                Redis keeps data in RAM for speed, but RAM is volatile: a crash or restart wipes everything unless Redis has saved a
                copy to disk. RDB and AOF are the two mechanisms for that, and they solve it very differently.
              </p>
              <Analogy items={WHITEBOARD_ANALOGY} />
              <p>
                The sim runs a minute of writes, one every two seconds, and crashes Redis at the moment you pick with the slider. Green
                writes came back after the restart; red ones were told OK and then lost. The lower track zooms in on the last three
                seconds, where an <code>everysec</code> loss is too small to see on the full minute.
              </p>
            </Section>

            <Section id="rdb" title="RDB: periodic snapshots">
              <p>
                RDB takes a full snapshot of the whole dataset at intervals (e.g. “if at least 100 keys changed in the last 60 seconds,
                save”), writing it to one compact binary file, <code>dump.rdb</code>.
              </p>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>How:</strong> Redis forks a child process. The child writes the dataset <em>as it was at the moment of
                    the fork</em> to a temporary file while the parent keeps serving requests, then renames it over{" "}
                    <code>dump.rdb</code>, so a crash mid-snapshot leaves the previous <code>dump.rdb</code> intact. The fork uses
                    copy-on-write memory: parent and child share every page until the parent modifies one, so starting a snapshot
                    costs little memory.
                  </>,
                  <>
                    <strong>Pro:</strong> very fast to restart from (just load one file), and the file is compact, which makes it good
                    for backups.
                  </>,
                  <>
                    <strong>Con:</strong> you lose everything since the last snapshot. With a snapshot every 60 s and a crash 45 s
                    after the last one, those 45 seconds of writes are gone.
                  </>,
                ]}
              />
              <Row>
                <Show mode="rdb" at={45}>
                  Show me: RDB, crash 5 s after a snapshot
                </Show>
                <Show mode="rdb" at={22}>
                  Show me: RDB, crash mid-snapshot
                </Show>
              </Row>
              <p>
                A crash at 22 s brings back nothing at all: the first snapshot was forked at 20 s but still being written, and an
                unfinished temp file never replaces <code>dump.rdb</code>.
              </p>
              <p>
                <strong>Copy-on-write is cheap only if few pages change during the snapshot.</strong> Every page the parent writes to
                while the child is still saving gets copied. A write-heavy instance that touches most of its pages during a long
                snapshot can briefly need close to <strong>double</strong> its memory: the classic way a Redis box with no headroom
                gets OOM-killed during <code>BGSAVE</code>. The <code>fork()</code> itself also pauses the parent while the page
                tables are copied: milliseconds on a small instance, longer on a very large one.
              </p>
              <CowMemory />
            </Section>

            <Section id="aof" title="AOF: a log of every write">
              <p>
                AOF logs every write command (<code>SET foo bar</code>, <code>INCR counter</code>) to a file, in order, as it
                happens. On restart, Redis replays every command in the log from the start to rebuild the dataset exactly.
              </p>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>Pro:</strong> much less data loss. The fsync can happen every second (<code>appendfsync everysec</code>,
                    losing at most about a second of writes) or on every write (<code>appendfsync always</code>, effectively zero
                    loss, but slower).
                  </>,
                  <>
                    <strong>Con:</strong> the file grows with every write ever made, and replaying a huge log on restart is slower
                    than loading an RDB snapshot.
                  </>,
                ]}
              />
              <Row>
                <Show mode="aof-everysec" at={59.8}>
                  Show me: everysec, crash just before an fsync
                </Show>
                <Show mode="aof-always" at={59.8}>
                  Show me: always, same crash
                </Show>
              </Row>
              <p>
                AOF is Redis’s version of a{" "}
                <Link href="/concepts/write-ahead-log/" className={link}>
                  write-ahead log
                </Link>
                , with one catch: it’s technically write-<em>behind</em>. The command runs in memory before it’s logged, which is
                exactly why <code>everysec</code> can lose a write Redis already acknowledged, as the crash at 59.8 s shows.
              </p>
              <p>
                Redis limits the file’s growth with <strong>AOF rewriting</strong>: periodically compacting the log to the minimal set
                of commands that reproduces the current dataset, e.g. collapsing 1,000 <code>INCR counter</code> calls into one{" "}
                <code>SET counter 1000</code>. A rewrite forks a child too, so it carries the same memory costs as a snapshot.
              </p>
              <AofRewrite />
            </Section>

            <Section id="example" title="An example comparing durability">
              <CodeBlock language="text" code={EXAMPLE} />
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>RDB only:</strong> the restart restores the state as of t=20s, so <code>c</code> is lost.
                  </>,
                  <>
                    <strong>AOF (everysec):</strong> the restart replays the log up to about t=29s, so <code>c</code> survives; at
                    most the last second is at risk.
                  </>,
                ]}
              />
            </Section>

            <Section id="which" title="Which to use">
              <DataTable columns={["", "RDB", "AOF"]} rows={WHICH} />
            </Section>

            <Section id="in-practice" title="In practice: both">
              <p>
                Redis lets you enable both at once: RDB for fast backups and restarts, AOF for durability. Since Redis 4 there’s also a{" "}
                <strong>hybrid mode</strong>, where an AOF rewrite writes RDB’s compact binary format as its base, plus a small tail
                of recent commands: AOF’s durability with RDB-like file size and restart speed.
              </p>
              <Row>
                <Show mode="hybrid" at={59.8}>
                  Show me: hybrid, the same crash
                </Show>
              </Row>
              <p>
                It loses exactly what <code>everysec</code> loses, but the restart loads a preamble written at 30 s and replays only
                the commands since, instead of all of them.
              </p>
            </Section>
          </div>
        </div>

        <Section id="how-to-decide" title="How to decide: which persistence for your Redis?">
          <DecisionTable options={DECIDE_OPTIONS} rows={DECIDE_ROWS} />
        </Section>

        <div className="max-w-3xl space-y-14">
          <Section id="mistakes" title="Common mistakes">
            <PitfallList items={PITFALLS} />
          </Section>

          <Section id="connections" title="Where this connects">
            <BulletList
              spacing="relaxed"
              items={[
                <>
                  The{" "}
                  <Link href="/concepts/write-ahead-log/" className={link}>
                    write-ahead log
                  </Link>{" "}
                  is the general mechanism: an AOF rewrite plays the role of a checkpoint, and hybrid mode is the same design as a
                  base backup plus archived WAL.
                </>,
                <>
                  Where Redis sits among the other{" "}
                  <Link href="/concepts/caching-fundamentals/" className={link}>
                    caching layers
                  </Link>
                  , and why a pure cache can often run with no persistence at all.
                </>,
                <>
                  Why the{" "}
                  <Link href="/concepts/redis-single-threaded/" className={link}>
                    single execution thread
                  </Link>{" "}
                  matters here: the fork lets a child write the snapshot or rewrite while that thread keeps serving commands.
                </>,
                <>
                  A cache that restarts empty sends every read to the database at once: a{" "}
                  <Link href="/concepts/thundering-herd/" className={link}>
                    thundering herd
                  </Link>
                  , which a warm restart from <code>dump.rdb</code> avoids.
                </>,
              ]}
            />
          </Section>

          <Section id="key-takeaways" title="Key takeaways">
            <Takeaways items={TAKEAWAYS} />
          </Section>
        </div>
      </RedisCrashProvider>
    </ConceptPage>
  );
}

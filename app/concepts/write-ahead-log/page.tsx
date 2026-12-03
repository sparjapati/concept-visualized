import type { Metadata } from "next";
import Link from "next/link";
import { Analogy } from "@/components/concept/analogy";
import { BulletList } from "@/components/concept/bullet-list";
import { Callout } from "@/components/concept/callout";
import { CodeBlock } from "@/components/concept/code-block";
import { ConceptPage } from "@/components/concept/concept-page";
import { DataTable } from "@/components/concept/data-table";
import { DecisionTable } from "@/components/concept/decision-table";
import { PitfallList } from "@/components/concept/pitfall-list";
import { Section } from "@/components/concept/section";
import { SubHeading } from "@/components/concept/sub-heading";
import { Takeaways } from "@/components/concept/takeaways";
import { CheckpointDial } from "@/components/sims/write-ahead-log/checkpoint-dial";
import { GroupCommit } from "@/components/sims/write-ahead-log/group-commit";
import { ShowMeWal, WalProvider } from "@/components/sims/write-ahead-log/store";
import { WalSim } from "@/components/sims/write-ahead-log/wal-sim";
import { StickySim } from "@/components/viz/sticky-sim";
import { getConcept } from "@/lib/concepts";
import type { WalRun } from "@/lib/sim/write-ahead-log";
import {
  AOF_MAPPING,
  AOF_ORDER,
  ARIES_ROWS,
  CHECKPOINT_DECIDE,
  CHECKPOINT_OPTIONS,
  CHECKPOINT_ROWS,
  COMMIT_FLOW,
  FSYNC_LAYERS,
  FSYNC_OPTIONS,
  FSYNC_ROWS,
  FSYNC_SETTINGS,
  LOG_FEATURES,
  MISTAKES,
  PERSIST_OPTIONS,
  PERSIST_ROWS,
  PHARMACY_ANALOGY,
  REDO_UNDO,
  TAKEAWAYS,
  TOY_RECOVER,
  TOY_WAL,
  TRANSFER_SQL,
  WHY_FASTER,
} from "./content";

const SLUG = "write-ahead-log";
const concept = getConcept(SLUG);

export const metadata: Metadata = {
  title: concept.title,
  description: concept.tagline,
};

const link = "underline underline-offset-4 hover:text-flow-primary";

function Show({ run, children }: { run: WalRun; children: React.ReactNode }) {
  return <ShowMeWal action={{ type: "setVariant", variant: run, play: true }}>{children}</ShowMeWal>;
}

export default function WriteAheadLogPage() {
  return (
    <ConceptPage slug={SLUG}>
      <WalProvider>
        <blockquote className="max-w-2xl border-l-2 pl-4 text-muted-foreground">
          <p className="text-pretty">“The truth is the log. The database is a cache of a subset of the log.”</p>
          <p className="mt-1 text-sm">Pat Helland, Immutability Changes Everything (2015)</p>
          <p className="mt-2 text-sm italic text-pretty">
            Once you believe that sentence, replication, backups, CDC and crash recovery all turn out to be the same feature.
          </p>
        </blockquote>

        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div className="lg:order-2">
            <StickySim>
              <WalSim />
            </StickySim>
          </div>

          <div className="space-y-14 lg:order-1">
            <Section id="problem" title="The problem: has the ₹500 moved?">
              <p>You run this and get a success response:</p>
              <CodeBlock language="sql" code={TRANSFER_SQL} />
              <p>
                The power fails one millisecond later. When the machine comes back, has that ₹500 moved? The naive answer is “write
                the row to disk before acking”. That fails for three separate reasons:
              </p>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>Random I/O is slow.</strong> The row lives on one 8 KB page somewhere in a multi-terabyte file.
                    Committing means seeking to that page, and a transaction touching five tables and their indexes means a dozen
                    scattered writes, each an <code>fsync</code>, before you can answer the client.
                  </>,
                  <>
                    <strong>A page write is not atomic.</strong> An 8 KB page spans several 512-byte sectors. Lose power mid-write
                    and you get a <strong>torn page</strong>: half old, half new, checksum broken, unrecoverable. You didn’t just fail
                    to save the change; you destroyed data that was previously fine.
                  </>,
                  <>
                    <strong>A transaction spans many pages.</strong> “Debit A, credit B” touches two pages. Crash between them and
                    the money has vanished. No ordering of N page writes makes them atomic.
                  </>,
                ]}
              />
              <p>
                The sim follows that transfer: A starts with ₹1,000 and B with ₹200, each on its own page. Panels show memory, the
                log and the data files; whatever a step touched is outlined in blue.
              </p>
              <div className="flex flex-wrap gap-2">
                <Show run="no-log">Show me: no log, then a crash</Show>
              </div>
            </Section>

            <Section id="insight" title="The insight: write down what you’re about to do">
              <p>
                Don’t try to make the data files crash-safe. Instead, <strong>write down what you’re about to do, in one cheap
                sequential append, and make that durable first.</strong>
              </p>
              <CodeBlock language="text" caption="The commit path" code={COMMIT_FLOW} />
              <Callout emphasis>
                The WAL rule: a modified page may not be written to the data files until the log record describing that
                modification is durable; and a transaction is committed exactly when its commit record is durable.
              </Callout>
              <p>Everything else (recovery, replication, point-in-time recovery) falls out of that one rule.</p>
              <Analogy items={PHARMACY_ANALOGY} />
              <div className="flex flex-wrap gap-2">
                <Show run="wal">Show me: the WAL path, then a crash</Show>
              </div>
              <p>
                The data files never change in that run. The crash wipes memory, and the transfer comes back entirely from the log.
              </p>
            </Section>

            <Section id="write-path" title="The write path, and why more writing is faster">
              <p>
                WAL writes the <em>same data twice</em>, once to the log and later to the data files, and is still dramatically
                faster:
              </p>
              <DataTable columns={["Reason", "Detail"]} rows={WHY_FASTER} />
              <p>
                Group commit is why throughput keeps rising with concurrency under the same durability setting, while per-commit
                latency barely moves. Each commit still waits for one flush (sometimes the tail of the one already running, then its
                own), but that flush is shared by everyone waiting. It never makes a commit <em>faster</em> than on an idle
                database; it stops the flush becoming a queue.
              </p>
              <GroupCommit />
              <p>
                The disk does the same 500 fsyncs a second either way. Grouped, 50 clients get about 10,800 commits a second at under
                3 ms each; one fsync per commit caps them at 500 a second, and each waits over 90 ms in the queue.
              </p>
            </Section>

            <Section id="fsync" title="fsync: where durability is actually won or lost">
              <p>
                Every WAL guarantee reduces to one question: <strong>did the bytes reach stable storage?</strong>
              </p>
              <CodeBlock language="text" code={FSYNC_LAYERS} />
              <p>
                A <code>write()</code> that returns no error means nothing. This is the layer where “we lost committed data”
                incidents come from:
              </p>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>Consumer SSDs that lie about flushes</strong> to win benchmarks. <code>fsync</code> returns, the data is
                    in volatile drive cache, the power fails, the data is gone.
                  </>,
                  <>
                    <strong>
                      <code>fsync</code> failing, and the error being reported once.
                    </strong>{" "}
                    Linux could historically report a writeback error to only the <em>first</em> caller and then mark the page clean
                    (the “fsyncgate” episode). Postgres now panics and recovers from the WAL rather than carry on running on data it
                    can’t trust.
                  </>,
                  <>
                    <strong>Virtualised or network storage</strong> adding a layer that reorders or buffers.
                  </>,
                ]}
              />
              <p>
                The consequence: <strong>durability is a property of the whole stack</strong>, not of your database config. A
                correct <code>synchronous_commit = on</code> on a drive that ignores flush barriers is not durable. Acknowledging
                before the fsync, on purpose, is the same gap opened deliberately:
              </p>
              <div className="flex flex-wrap gap-2">
                <Show run="ack-early">Show me: ack before fsync, then a crash</Show>
              </div>
            </Section>

            <Section id="checkpoint" title="Checkpointing">
              <p>
                The log can’t grow forever, and recovery time is proportional to how much log must be replayed. A{" "}
                <strong>checkpoint</strong> flushes all dirty pages to the data files and records “everything up to LSN X is safely
                in the data files”. The log before that point can be recycled or archived, and recovery replays only from the last
                checkpoint, not from the beginning of time.
              </p>
              <DataTable columns={["Checkpoints", "Steady-state I/O", "Recovery time"]} rows={CHECKPOINT_ROWS} />
              <p>
                That’s why databases spread checkpoint I/O over time (Postgres’s <code>checkpoint_completion_target</code>) instead
                of flushing everything at once: an unspread checkpoint shows up as a periodic latency cliff. Spreading has a smaller
                cost of its own: recovery starts from the last <em>completed</em> checkpoint, so a crash just before a spread
                checkpoint finishes replays up to almost two intervals of log.
              </p>
              <CheckpointDial />
              <p>
                Every 30 minutes, the data files take 8 GB an hour, but a crash can mean 5 minutes of replay. Every minute, replay
                drops to 10 seconds and the writes rise to 30 GB, because hot pages are written again at every checkpoint.
              </p>
            </Section>

            <Section id="recovery" title="Crash recovery: REDO and UNDO">
              <p>
                On restart the database finds the last checkpoint and runs the classic <strong>ARIES</strong> three phases:
              </p>
              <DataTable columns={["Phase", "What it does"]} rows={ARIES_ROWS} />
              <p>
                <strong>Replay must be idempotent.</strong> Recovery can itself crash and restart. Each page stores the{" "}
                <strong>LSN</strong> (log sequence number) of the last change applied to it, so replay skips any record the page
                already reflects. Applying the log twice is therefore safe: exactly the{" "}
                <Link href="/concepts/idempotency/" className={link}>
                  idempotency
                </Link>{" "}
                property, applied to crash recovery.
              </p>
              <p>
                <strong>The log tail is expected to be corrupt.</strong> The crash happened <em>during</em> a write, so the final
                record is probably half-written. Every record carries a checksum; recovery replays until the first bad checksum, then
                truncates there. A torn tail is normal, not an error.
              </p>
              <div className="flex flex-wrap gap-2">
                <Show run="crash-mid">Show me: a crash mid-transaction</Show>
              </div>
              <p>
                In that run an uncommitted change reached the data file before the crash, which the WAL rule allows once its record
                is durable. That’s why UNDO exists, and why REDO skips page B: its LSN says it already has record 104.
              </p>
              <SubHeading>Redo vs undo</SubHeading>
              <CodeBlock language="text" code={REDO_UNDO} />
              <p>
                Postgres keeps old row versions in the table itself (hence <code>VACUUM</code>); MySQL’s InnoDB keeps a separate
                undo log and a redo log. That’s also why <strong>InnoDB has two logs people confuse</strong>: the{" "}
                <em>redo log</em> is crash recovery, while the <em>binlog</em> is a separate logical log for replication and
                point-in-time recovery.
              </p>
            </Section>
          </div>
        </div>

        <div className="max-w-3xl space-y-14">
          <Section id="what-the-log-gives" title="What the log gives you for free">
            <p>
              This is the real reason WAL is everywhere. Once an ordered, durable record of every change exists, several
              unrelated-seeming features become the same feature:
            </p>
            <DataTable columns={["Feature", "How the log provides it"]} rows={LOG_FEATURES} />
            <Callout emphasis>
              A replica is not a special mechanism. It is a machine permanently stuck in crash recovery, being fed log records
              forever.
            </Callout>
            <p>
              <Link href="/concepts/database-scaling/" className={link}>
                Database replication
              </Link>{" "}
              is exactly that: followers replaying the leader’s log.
            </p>
          </Section>

          <Section id="redis-aof" title="Redis AOF as a write-ahead log">
            <p>
              Redis’s <strong>AOF (append-only file)</strong> is the same core idea: an append-only record of every mutation,
              replayed on restart to rebuild state. Two differences matter, and both change what you’re allowed to promise a user.
            </p>
            <SubHeading>Difference 1: AOF is write-behind, not write-ahead</SubHeading>
            <CodeBlock language="text" code={AOF_ORDER} />
            <p>
              Redis executes the command first and appends afterwards. With the default <code>appendfsync everysec</code>, the
              client is told OK <strong>before</strong> the record is durable, so a crash can lose up to a second of{" "}
              <em>acknowledged</em> writes: the “ack before fsync” run in the sim. <code>appendfsync always</code> closes the gap
              (fsync before the next event-loop iteration proceeds) at a large throughput cost, which is the durability/latency dial
              from the fsync section, exposed as one config line. So the name is a little generous: it’s an append-only redo log,
              but not write-ahead in the strict sense unless you set <code>always</code>.
            </p>
            <SubHeading>Difference 2: AOF logs commands, a classic WAL logs changes</SubHeading>
            <p>
              AOF stores the command (<code>SET foo bar</code>, <code>INCR counter</code>): logical, statement-level. Postgres’s WAL
              stores physical page changes. That creates the <strong>non-determinism problem</strong>: replaying a command must
              produce the same result it produced originally. <code>SPOP</code> (pop a <em>random</em> member) or a relative{" "}
              <code>EXPIRE 60</code> would diverge on replay, so Redis rewrites them into deterministic equivalents before logging:{" "}
              <code>SPOP</code> becomes <code>SREM</code> of the member actually removed, and relative expiries become absolute{" "}
              <code>PEXPIREAT</code> timestamps.
            </p>
            <p>
              That’s precisely the failure mode of statement-based replication (<code>NOW()</code>, <code>RAND()</code> and
              auto-increment behaving differently on the replica), with the same fix: log the <em>effect</em>, not the instruction.
            </p>
            <SubHeading>The concept mapping</SubHeading>
            <DataTable columns={["Classic WAL", "Redis equivalent", "Notes"]} rows={AOF_MAPPING} />
            <Callout>
              AOF is a redo log with statement-level records and a write-behind fsync policy; a database WAL is a redo log with
              physical records and a write-ahead fsync policy. Same family, different guarantees, and the guarantee is the part that
              matters when someone asks “can we lose a payment?”
            </Callout>
          </Section>

          <Section id="toy-wal" title="A toy WAL, to make the ordering concrete">
            <p>The whole mechanism is about the order of four lines:</p>
            <CodeBlock language="kotlin" caption="Commit" code={TOY_WAL} />
            <p>
              Moving <code>client.ack()</code> above <code>wal.logAndSync(record)</code> turns this into AOF with{" "}
              <code>everysec</code>: faster, and able to lose acknowledged writes.
            </p>
            <CodeBlock language="kotlin" caption="Recovery, including the expected torn tail" code={TOY_RECOVER} />
          </Section>
        </div>

        <Section id="how-to-decide" title="How to decide: durability settings">
          <SubHeading>Which fsync policy?</SubHeading>
          <DecisionTable options={FSYNC_OPTIONS} rows={FSYNC_ROWS} />
          <DataTable columns={["Setting", "Sync on every commit", "Periodic (~1 s)", "Never / OS decides"]} rows={FSYNC_SETTINGS} />
          <SubHeading>Log-based or snapshot-based persistence?</SubHeading>
          <DecisionTable options={PERSIST_OPTIONS} rows={PERSIST_ROWS} />
          <Callout tone="success">
            The best answer for most systems is <strong>both</strong>: a snapshot as the base and the log for the recent tail.
            Postgres point-in-time recovery and Redis hybrid AOF are the same design.
          </Callout>
          <SubHeading>Checkpoint or rewrite frequency</SubHeading>
          <DecisionTable options={CHECKPOINT_OPTIONS} rows={CHECKPOINT_DECIDE} />
        </Section>

        <div className="max-w-3xl space-y-14">
          <Section id="mistakes" title="Common mistakes">
            <PitfallList items={MISTAKES} />
          </Section>

          <Section id="connections" title="Where this connects">
            <BulletList
              spacing="relaxed"
              items={[
                <>
                  <Link href="/concepts/redis-persistence/" className={link}>
                    Redis persistence
                  </Link>{" "}
                  offers both halves of the “snapshot plus log” design: RDB snapshots and the AOF, combined in hybrid mode.
                </>,
                <>
                  <Link href="/concepts/database-scaling/" className={link}>
                    Replication
                  </Link>{" "}
                  is log shipping: the statement, WAL and logical replication formats are the same distinction as Redis’s commands
                  vs Postgres’s page changes.
                </>,
                <>
                  <Link href="/concepts/idempotency/" className={link}>
                    Idempotency
                  </Link>{" "}
                  is why replaying a log twice has to be safe, which is what per-page LSNs buy.
                </>,
                <>
                  <Link href="/concepts/cap-theorem/" className={link}>
                    Synchronous log shipping to a quorum
                  </Link>{" "}
                  is where durability meets availability.
                </>,
                <>
                  A{" "}
                  <Link href="/concepts/distributed-transactions/#chapter-5" className={link}>
                    CDC-based outbox relay
                  </Link>{" "}
                  tails exactly this log, which is why replication and event publishing turn out to be the same mechanism.
                </>,
                <>
                  Telling a user “order received” before the work is durable everywhere is the application-level version of
                  “acknowledge now, make it durable slightly later”.
                </>,
              ]}
            />
          </Section>

          <Section id="key-takeaways" title="Key takeaways">
            <Takeaways items={TAKEAWAYS} />
          </Section>
        </div>
      </WalProvider>
    </ConceptPage>
  );
}

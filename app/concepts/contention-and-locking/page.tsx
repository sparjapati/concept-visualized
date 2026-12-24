import type { Metadata } from "next";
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
import { ContentionSim } from "@/components/sims/contention-and-locking/contention-sim";
import type { ContentionSettings } from "@/components/sims/contention-and-locking/state";
import { ContentionProvider, ShowMeContention } from "@/components/sims/contention-and-locking/store";
import { FlowChain } from "@/components/viz/flow-chain";
import { StickySim } from "@/components/viz/sticky-sim";
import { getConcept } from "@/lib/concepts";
import {
  ANATOMY_NOTE,
  ANOMALIES,
  ATOMIC_KOTLIN,
  ATOMIC_SQL,
  BOX_OFFICE_ANALOGY,
  CHECK_SQL,
  DEADLOCK_SQL,
  DECIDE_OPTIONS,
  DECIDE_ROWS,
  ENGINE_ROWS,
  FOR_UPDATE_KOTLIN,
  FOR_UPDATE_SQL,
  HOT_ROW_STEPS,
  INTERVIEW_ROWS,
  LOCK_WAIT_ROWS,
  MVCC_STEPS,
  NAIVE_SQL,
  NAIVE_TIMELINE,
  OPTIMISTIC_KOTLIN,
  OPTIMISTIC_SQL,
  PITFALLS,
  RESERVATION_SQL,
  RETRY_KOTLIN,
  SHARDED_SQL,
  SSI_PRACTICE,
  STANDARD_ROWS,
  TAKEAWAYS,
  WRITE_SKEW_ROWS,
  WRITE_SKEW_SQL,
} from "./content";

const SLUG = "contention-and-locking";
const concept = getConcept(SLUG);

export const metadata: Metadata = {
  title: concept.title,
  description: concept.tagline,
};

const link = "underline underline-offset-4 hover:text-flow-primary";
const ext = { target: "_blank", rel: "noreferrer", className: link } as const;
const PG = "https://www.postgresql.org/docs/current";
const MY = "https://dev.mysql.com/doc/refman/8.4/en";

function Show({ patch, children }: { patch: Partial<ContentionSettings>; children: React.ReactNode }) {
  return <ShowMeContention action={{ type: "demo", patch }}>{children}</ShowMeContention>;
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

export default function ContentionAndLockingPage() {
  return (
    <ConceptPage slug={SLUG}>
      <ContentionProvider>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div className="lg:order-2">
            <StickySim>
              <ContentionSim />
            </StickySim>
          </div>

          <div className="space-y-14 lg:order-1">
            <Section id="the-problem" title="The problem: two buyers, one seat">
              <p>
                A show has one seat left. Two people press “Book” within the same few milliseconds, and two requests run the same code on
                two threads (or two servers) against one database row. Unless something stops it, both see “1 left”, both book, and you have
                sold a seat twice. The same shape is behind flash sales, wallet balances, coupon codes and inventory:{" "}
                <strong>contention</strong>, many transactions wanting to change the same data at once.
              </p>
              <p>
                In an interview this is the core of “design Ticketmaster” or “design a flash sale”. The answer is a chain of techniques,
                each fixing what the previous one couldn’t: a single atomic statement, a pessimistic lock, an optimistic version check, a
                stricter isolation level, and, when one row is too hot for any of them, changing the design so the crowd never meets on one
                row. The sim on the right runs the real rules of PostgreSQL and MySQL’s InnoDB for each.
              </p>
              <Analogy items={BOX_OFFICE_ANALOGY} />
            </Section>

            <Section id="lost-update" title="Read, then write: the lost update">
              <p>The natural code reads the count, checks it, and writes back the new value:</p>
              <CodeBlock language="sql" caption="Read, decide in code, write back" code={NAIVE_SQL} />
              <p>
                Run alone, it is correct. Run by two buyers whose statements interleave, it isn’t. The transaction doesn’t help: at
                PostgreSQL’s default level (READ COMMITTED) and at InnoDB’s (REPEATABLE READ), a plain <code>SELECT</code> takes no lock, so
                both buyers read 1. The first <code>UPDATE</code> locks the row; the second waits for that lock, and once the first commits
                it goes ahead and writes the value <em>it</em> computed, 0, over the 0 already there.
              </p>
              <DataTable
                caption="Two buyers, one seat, at the default isolation level"
                columns={["t", "Buyer A", "Buyer B"]}
                rows={NAIVE_TIMELINE}
              />
              <Row>
                <Show patch={{ strategy: "naive" }}>Show me: A and B in turns</Show>
                <Show
                  patch={{
                    strategy: "naive",
                    mode: "race",
                    raceBuyers: 10,
                    seats: 5,
                  }}
                >
                  10 buyers, 5 seats
                </Show>
              </Row>
              <p>
                The sim counts a <strong>lost update</strong> for every decrement that vanished and <strong>oversold</strong> for every
                booking beyond the seats there were. With two seats left and two buyers, nobody is oversold but the count ends at 1 when it
                should be 0: the next buyer is sold a seat that doesn’t exist. The limitation: the check happens in your code, on a value
                that can be stale by the time you write. The fix is to stop carrying the value out of the database.
              </p>
            </Section>

            <Section id="atomic-update" title="Step 1: one atomic conditional UPDATE">
              <p>Let the database do the check and the change in one statement, against whatever the row holds at that instant:</p>
              <CodeBlock language="sql" caption="The check lives in the WHERE clause" code={ATOMIC_SQL} />
              <p>
                Why it works: an <code>UPDATE</code> locks the row it changes, and when it had to wait for another transaction’s lock, it
                decides on the <strong>newest committed version</strong>, not on what it saw when it started. PostgreSQL’s docs say that in
                READ COMMITTED “the search condition of the command (the <code>WHERE</code> clause) is re-evaluated to see if the updated
                version of the row still matches”. InnoDB’s locking reads and DML read the latest committed row even in REPEATABLE READ. So
                the second buyer’s <code>seats &gt; 0</code> is checked against 0 and matches nothing: <code>UPDATE 0</code> means sold out.
              </p>
              <Row>
                <Show patch={{ strategy: "atomic" }}>Show me: B’s UPDATE returns 0 rows</Show>
                <Show
                  patch={{
                    strategy: "atomic",
                    mode: "race",
                    raceBuyers: 50,
                    seats: 5,
                  }}
                >
                  50 buyers, 5 seats
                </Show>
              </Row>
              <CodeBlock language="kotlin" caption="Spring Data JPA: the row count is the answer" code={ATOMIC_KOTLIN} />
              <CodeBlock language="sql" caption="Belt and braces" code={CHECK_SQL} />
              <p>
                It is the cheapest correct answer, and the same idea as a unique constraint deciding a race (see{" "}
                <L slug="idempotency">idempotency</L>) or a compare-and-set in memory (see <L slug="java-atomics">Java atomics</L>). Its
                limitation: the whole decision must fit in one statement on one row. If you have to read first and think in code (a price, a
                per-user limit, several rows that change together), you are back to a read and a separate write, and need to keep the row
                still between them.
              </p>
            </Section>

            <Section id="pessimistic" title="Step 2: pessimistic locking, SELECT … FOR UPDATE">
              <p>
                Lock the row when you read it, so nobody can change it until you commit. The semantics of <code>FOR UPDATE</code> (an
                exclusive row lock held to the end of the transaction, plain reads not blocked) are covered on{" "}
                <L slug="distributed-transactions">distributed transactions</L>, along with <code>SKIP LOCKED</code> for claiming queue
                work. Here it protects a read-then-write:
              </p>
              <CodeBlock language="sql" caption="Read under a lock, then write" code={FOR_UPDATE_SQL} />
              <p>
                The second buyer’s <code>SELECT … FOR UPDATE</code> waits; when the first commits, it returns the <em>current</em> row
                (seats = 0), so the code sees the truth. Nobody retries; the cost is waiting, and in a crowd the waits add up, because
                buyers go through the row one at a time.
              </p>
              <Row>
                <Show patch={{ strategy: "for-update" }}>Show me: B waits for A</Show>
                <Show
                  patch={{
                    strategy: "for-update",
                    mode: "race",
                    raceBuyers: 10,
                    seats: 2,
                  }}
                >
                  A queue of 10
                </Show>
                <Show
                  patch={{
                    strategy: "for-update",
                    lockWait: "nowait",
                    mode: "race",
                    raceBuyers: 10,
                    seats: 2,
                  }}
                >
                  The same with NOWAIT
                </Show>
              </Row>
              <CodeBlock language="kotlin" caption="JPA: PESSIMISTIC_WRITE takes a row lock for the transaction" code={FOR_UPDATE_KOTLIN} />
              <SubHeading>Waits, timeouts and deadlocks</SubHeading>
              <DataTable caption="Lock waits by engine" columns={["", "PostgreSQL", "MySQL InnoDB (8.4)"]} rows={LOCK_WAIT_ROWS} />
              <p>
                A deadlock needs two locks taken in opposite orders. With one row per transaction it can’t happen; with two (a transfer
                between accounts, two seats in one order) it can:
              </p>
              <CodeBlock language="sql" caption="Two rows in opposite order, and the fix" code={DEADLOCK_SQL} />
              <p>
                The limitations: a lock is only as short as the transaction that holds it, so a payment call or a user’s think-time inside
                it blocks everyone behind it; every waiter holds a database connection while it waits; and more rows mean deadlock risk.
                When conflicts are rare, all that waiting machinery is overhead. The in-memory version of the same trade-off is on{" "}
                <L slug="java-locks">Java locks</L>.
              </p>
            </Section>

            <Section id="optimistic" title="Step 3: optimistic locking with a version column">
              <p>
                Don’t lock while reading; instead, detect at write time whether anyone changed the row since. Add a <code>version</code>{" "}
                column, read it with the data, and make the write conditional on it still being the same:
              </p>
              <CodeBlock language="sql" caption="Compare-and-set on a row" code={OPTIMISTIC_SQL} />
              <p>
                The loser’s <code>UPDATE</code> matches 0 rows. It rolls back, reads again, and this time sees seats = 0. It is
                compare-and-set at row level, the same move as <code>AtomicInteger.compareAndSet</code> (see{" "}
                <L slug="java-atomics">Java atomics</L>) or StampedLock’s optimistic read (see <L slug="java-locks">Java locks</L>).
              </p>
              <Row>
                <Show patch={{ strategy: "optimistic" }}>Show me: B’s version check fails</Show>
                <Show
                  patch={{
                    strategy: "optimistic",
                    mode: "race",
                    raceBuyers: 50,
                    seats: 5,
                  }}
                >
                  50 buyers, 5 seats
                </Show>
              </Row>
              <p>
                JPA builds this in. A <code>@Version</code> attribute (one per entity; <code>int</code>, <code>short</code>,{" "}
                <code>long</code> or their wrappers, <code>java.sql.Timestamp</code>, <code>Instant</code> or <code>LocalDateTime</code> in
                Jakarta Persistence 3.2) is set only by the provider. Hibernate adds <code>and version = ?</code> to the entity’s UPDATE;
                when it matches no row, the provider throws <code>OptimisticLockException</code>, which “always causes the transaction to be
                marked for rollback”, and Spring rethrows it as an <code>OptimisticLockingFailureException</code> (with Hibernate,{" "}
                <code>ObjectOptimisticLockingFailureException</code>).
              </p>
              <CodeBlock language="kotlin" caption="@Version, and a retry around the whole transaction" code={OPTIMISTIC_KOTLIN} />
              <ProsCons
                prosLabel="Where it shines"
                consLabel="Where it hurts"
                pros={
                  <BulletList
                    items={[
                      "No locks held between read and write, so it survives long gaps (a form open for minutes; an ETag over HTTP)",
                      "No waiting and no deadlocks",
                      "Readers pay nothing",
                    ]}
                  />
                }
                cons={
                  <BulletList
                    items={[
                      "Under contention, most attempts lose and redo their work: retries grow with the crowd",
                      "Buyers can give up while seats remain, unless retries are unlimited",
                      "Protects only rows whose version you check",
                    ]}
                  />
                }
              />
              <p>
                In the 50-buyer race, the retry count and the “gave up” tile show the first limitation. The last one matters more: a rule
                that spans several rows isn’t guarded by any single row’s version. For that, you need the database itself to reason about
                whole transactions.
              </p>
            </Section>

            <Section id="isolation" title="Step 4: stricter isolation">
              <p>
                Isolation levels say which interference between concurrent transactions the database prevents. The SQL standard defines them
                by three phenomena; Berenson et al.’s 1995 “A Critique of ANSI SQL Isolation Levels” showed those definitions were ambiguous
                and added the ones that bite in practice, lost update and write skew:
              </p>
              <TermList items={ANOMALIES} />
              <SubHeading>What the standard says</SubHeading>
              <DataTable
                caption="SQL standard isolation levels"
                columns={["Level", "Dirty read", "Non-repeatable read", "Phantom"]}
                rows={STANDARD_ROWS}
              />
              <p>
                The standard only says which phenomena each level must <em>not</em> allow; engines may prevent more. And what they do in
                practice differs a lot:
              </p>
            </Section>

            <Section id="by-engine" title="What PostgreSQL and InnoDB actually do">
              <DataTable
                caption="Anomalies by engine and level"
                columns={["Level", "Dirty read", "Non-repeatable read", "Phantom", "Lost update (read, then write back)", "Write skew"]}
                rows={ENGINE_ROWS}
              />
              <div className="space-y-4">
                <p>
                  The defaults differ: PostgreSQL runs <strong>READ COMMITTED</strong>, InnoDB <strong>REPEATABLE READ</strong>. In
                  PostgreSQL READ UNCOMMITTED behaves like READ COMMITTED (“the only sensible way to map the standard isolation levels to
                  PostgreSQL’s multiversion concurrency control architecture”), and REPEATABLE READ is snapshot isolation: the whole
                  transaction sees a snapshot taken at its first statement, so phantoms can’t appear, and an UPDATE of a row someone changed
                  since fails with <code>could not serialize access due to concurrent update</code>. InnoDB’s REPEATABLE READ also reads
                  from a snapshot, but its UPDATE uses the newest committed row and overwrites it without an error; its docs warn against
                  mixing plain and locking statements in one REPEATABLE READ transaction for this reason.
                </p>
                <Callout tone="side">{ANATOMY_NOTE}</Callout>
              </div>
            </Section>

            <Section id="mvcc" title="MVCC: why readers don’t block writers">
              <p>
                Both engines are multiversion: a write creates a new version of the row instead of overwriting it in place. PostgreSQL keeps
                old versions in the table itself until <code>VACUUM</code> removes them; InnoDB keeps them in undo logs until purge. Each
                statement or transaction reads from a snapshot, the versions committed as of a moment, so in PostgreSQL’s words “reading
                never blocks writing and writing never blocks reading”. Writers of the <em>same</em> row still queue for its lock.
              </p>
              <FlowChain steps={MVCC_STEPS} label="Row versions while A’s write is uncommitted" />
              <p>
                That is why the naive buyers both read 1: neither read waited for the other’s write. It is also why a transaction left open
                for hours hurts: old versions can’t be cleaned up while a snapshot might still need them.
              </p>
            </Section>

            <Section id="serializable" title="SERIALIZABLE: the same naive code, made safe">
              <p>
                Run the read-then-write code unchanged at <code>SERIALIZABLE</code>. In PostgreSQL the second buyer’s UPDATE waits for the
                first, then fails with SQLSTATE <code>40001</code> the moment the first commits; its retry reads 0. In InnoDB every plain{" "}
                <code>SELECT</code> becomes <code>SELECT … FOR SHARE</code> (with autocommit off), so both buyers hold a shared lock, both
                need it upgraded to write, and InnoDB breaks the deadlock by rolling one back.
              </p>
              <Row>
                <Show patch={{ strategy: "serializable" }}>Show me: PostgreSQL, 40001</Show>
                <Show patch={{ strategy: "serializable", engine: "mysql" }}>MySQL, a deadlock</Show>
                <Show
                  patch={{
                    strategy: "serializable",
                    engine: "mysql",
                    mode: "race",
                    raceBuyers: 10,
                    seats: 2,
                  }}
                >
                  MySQL, 10 buyers
                </Show>
              </Row>
              <SubHeading>Write skew, the anomaly row locks miss</SubHeading>
              <p>
                Snapshot isolation stops two transactions writing the <em>same</em> row. Write skew is two transactions writing{" "}
                <em>different</em> rows, each justified by a read the other invalidates. General admission, no seat numbers:
              </p>
              <CodeBlock language="sql" caption="Count, then insert" code={WRITE_SKEW_SQL} />
              <DataTable caption="Write skew: 101 bookings for 100 places" columns={["t", "Buyer A", "Buyer B"]} rows={WRITE_SKEW_ROWS} />
              <p>
                No row was written twice, so neither REPEATABLE READ nor a version on any booking notices. PostgreSQL’s SERIALIZABLE does:
                it is <strong>Serializable Snapshot Isolation</strong> (Cahill, Röhm and Fekete, SIGMOD 2008; in PostgreSQL since 9.1,
                described by Ports and Grittner, VLDB 2012). It runs on snapshots like REPEATABLE READ, records what each transaction read
                with non-blocking predicate locks (<code>SIReadLock</code> in <code>pg_locks</code>), and aborts one transaction when it
                finds a pattern of read/write dependencies that no serial order could produce. It can abort a transaction that would have
                been fine (a false positive), but it never blocks a reader. In InnoDB, SERIALIZABLE turns the count into a locking read
                whose next-key locks block the other buyer’s insert, so one of them waits or is rolled back as a deadlock. Without
                SERIALIZABLE, lock one row that stands for the rule (<code>SELECT … FROM shows WHERE id = 7 FOR UPDATE</code> before
                counting), or keep a counter and go back to Step 1.
              </p>
              <SubHeading>Serialization failures need a retry loop</SubHeading>
              <p>
                PostgreSQL’s docs: “It is important to retry the complete transaction, including all logic that decides which SQL to issue
                and/or which values to use. Therefore, PostgreSQL does not offer an automatic retry facility.” They recommend retrying{" "}
                <code>40001</code> unconditionally and, often, <code>40P01</code> deadlocks; with very high contention a transaction may
                need many attempts.
              </p>
              <CodeBlock language="kotlin" caption="One wrapper for every conflict-shaped failure" code={RETRY_KOTLIN} />
              <p>
                Spring translates these SQLSTATEs and vendor codes, and optimistic lock failures, into subclasses of{" "}
                <code>ConcurrencyFailureException</code>. Add backoff with jitter (see{" "}
                <L slug="retries-backoff-jitter">retries, backoff and jitter</L>) so retries don’t collide again. Practical rules from the
                PostgreSQL docs:
              </p>
              <BulletList spacing="relaxed" items={SSI_PRACTICE} />
              <p>
                The limitation of every technique so far: they make concurrent buyers take turns on one row, by waiting or by retrying. When
                100,000 people want 1,000 seats at 10:00, the row itself is the bottleneck, whatever isolation level guards it.
              </p>
            </Section>
          </div>
        </div>

        <div className="max-w-3xl space-y-14">
          <Section id="hot-rows" title="Step 5: when one row is too hot">
            <p>
              A lock makes buyers take turns; it can’t make turns faster. A flash crowd on one counter means a long queue of waiters, a
              storm of retries, or both, all inside the database. The fixes change the shape of the data or of the traffic so that the crowd
              never meets on one row:
            </p>
            <FlowChain steps={HOT_ROW_STEPS} label="A ticket on-sale, end to end" />
            <InfoCardGrid>
              <InfoCard title="Reservations with expiry">
                <p>
                  One row per seat instead of one counter. Holding a seat is an atomic conditional UPDATE on that seat’s row, with an
                  expiry, so buyers of different seats never touch the same row, and an abandoned checkout frees itself. Payment happens
                  outside any transaction; confirming is another conditional UPDATE.
                </p>
              </InfoCard>
              <InfoCard title="Queue the requests">
                <p>
                  Put booking requests on a queue partitioned by show, with one consumer per partition applying them in order. No two
                  writers ever race; the user gets “processing”, then the result (see <L slug="message-queue-vs-pubsub">message queues</L>).
                </p>
              </InfoCard>
              <InfoCard title="Shard the counter">
                <p>
                  Split 1,000 units into 16 rows of about 62. Each buyer decrements a random shard that still has stock, so 16 buyers can
                  proceed at once. Total stock is the sum; the last units need a sweep across shards.
                </p>
              </InfoCard>
              <InfoCard title="A virtual waiting room">
                <p>
                  Hold the crowd in front of the system and admit users at a rate it can take (products such as Cloudflare Waiting Room do
                  this). It turns a spike into a steady stream and gives fair, first-come order (see{" "}
                  <L slug="thundering-herd">thundering herds</L> and <L slug="rate-limiters">rate limiters</L>).
                </p>
              </InfoCard>
            </InfoCardGrid>
            <CodeBlock language="sql" caption="Hold a seat for ten minutes, then confirm it" code={RESERVATION_SQL} />
            <CodeBlock language="sql" caption="A sharded stock counter" code={SHARDED_SQL} />
            <p>
              An in-memory counter is another common answer: Redis runs commands one at a time, so <code>DECR</code> on a stock key is
              atomic with no locks (see <L slug="redis-single-threaded">why Redis is single-threaded</L>), with the durable order written
              afterwards. And when the contended thing lives across several machines or stores, a database row lock no longer reaches it:
              that is a job for <L slug="distributed-locks">distributed locks</L> with fencing tokens, or for per-key ordering as in{" "}
              <L slug="consistency-and-quorums">consistency and quorums</L>.
            </p>
          </Section>

          <Section id="in-interviews" title="Where it comes up in interviews">
            <DataTable columns={["Scenario", "Usual answer", "Why"]} rows={INTERVIEW_ROWS} />
          </Section>
        </div>

        <Section id="how-to-decide" title="How to decide">
          <DecisionTable options={DECIDE_OPTIONS} rows={DECIDE_ROWS} />
          <div className="max-w-3xl">
            <Callout emphasis>
              One atomic UPDATE when the rule fits in a WHERE clause; a lock when you must read and compute; a version when conflicts are
              rare or the gap is long; SERIALIZABLE when the rule spans rows; and holds, queues or a waiting room when the crowd is too big
              for any lock.
            </Callout>
          </div>
        </Section>

        <div className="max-w-3xl space-y-14">
          <Section id="mistakes" title="Common mistakes">
            <PitfallList items={PITFALLS} />
          </Section>

          <Section id="key-takeaways" title="Key takeaways">
            <Takeaways items={TAKEAWAYS} />
          </Section>

          <Section id="connections" title="Where this connects">
            <BulletList
              spacing="relaxed"
              items={[
                <>
                  <L slug="distributed-transactions">Distributed transactions</L>: FOR UPDATE, SKIP LOCKED and claiming work from a table;
                  what happens when the transaction spans services.
                </>,
                <>
                  <L slug="idempotency">Idempotency</L>: the check-then-insert race, decided by a unique constraint.
                </>,
                <>
                  <L slug="java-locks">Java locks</L> and <L slug="java-atomics">Java atomics</L>: the same pessimistic vs optimistic
                  choice, in memory.
                </>,
                <>
                  <L slug="database-indexing">Database indexing</L>: locking reads and SSI predicate locks follow the index you search
                  through; without one they cover far more.
                </>,
                <>
                  <L slug="sql-vs-nosql">SQL vs NoSQL</L>: which stores give you multi-row transactions at all.
                </>,
              ]}
            />
          </Section>

          <Section id="sources" title="Sources">
            <BulletList
              spacing="tight"
              items={[
                <a key="pg-iso" href={`${PG}/transaction-iso.html`} {...ext}>
                  PostgreSQL: Transaction Isolation
                </a>,
                <a key="pg-mvcc" href={`${PG}/mvcc-intro.html`} {...ext}>
                  PostgreSQL: MVCC Introduction
                </a>,
                <a key="pg-lock" href={`${PG}/explicit-locking.html`} {...ext}>
                  PostgreSQL: Explicit Locking
                </a>,
                <a key="pg-retry" href={`${PG}/mvcc-serialization-failure-handling.html`} {...ext}>
                  PostgreSQL: Serialization Failure Handling
                </a>,
                <a key="pg-cfg" href={`${PG}/runtime-config-locks.html`} {...ext}>
                  PostgreSQL: Lock Management settings (deadlock_timeout)
                </a>,
                <a key="pg-client" href={`${PG}/runtime-config-client.html`} {...ext}>
                  PostgreSQL: Client Connection Defaults (lock_timeout, default_transaction_isolation)
                </a>,
                <a key="my-iso" href={`${MY}/innodb-transaction-isolation-levels.html`} {...ext}>
                  MySQL 8.4: Transaction Isolation Levels
                </a>,
                <a key="my-cr" href={`${MY}/innodb-consistent-read.html`} {...ext}>
                  MySQL 8.4: Consistent Nonlocking Reads
                </a>,
                <a key="my-lr" href={`${MY}/innodb-locking-reads.html`} {...ext}>
                  MySQL 8.4: Locking Reads
                </a>,
                <a key="my-lk" href={`${MY}/innodb-locking.html`} {...ext}>
                  MySQL 8.4: InnoDB Locking
                </a>,
                <a key="my-dl" href={`${MY}/innodb-deadlock-detection.html`} {...ext}>
                  MySQL 8.4: Deadlock Detection
                </a>,
                <a key="my-par" href={`${MY}/innodb-parameters.html#sysvar_innodb_lock_wait_timeout`} {...ext}>
                  MySQL 8.4: innodb_lock_wait_timeout
                </a>,
                <a
                  key="berenson"
                  href="https://www.microsoft.com/en-us/research/publication/a-critique-of-ansi-sql-isolation-levels/"
                  {...ext}
                >
                  Berenson et al., A Critique of ANSI SQL Isolation Levels (1995)
                </a>,
                <a key="cahill" href="https://dl.acm.org/doi/10.1145/1376616.1376690" {...ext}>
                  Cahill, Röhm and Fekete, Serializable Isolation for Snapshot Databases (SIGMOD 2008)
                </a>,
                <a key="ports" href="https://arxiv.org/abs/1208.4179" {...ext}>
                  Ports and Grittner, Serializable Snapshot Isolation in PostgreSQL (VLDB 2012)
                </a>,
                <a key="jpa" href="https://jakarta.ee/specifications/persistence/3.2/jakarta-persistence-spec-3.2" {...ext}>
                  Jakarta Persistence 3.2: entity versions and locking
                </a>,
              ]}
            />
          </Section>
        </div>
      </ContentionProvider>
    </ConceptPage>
  );
}

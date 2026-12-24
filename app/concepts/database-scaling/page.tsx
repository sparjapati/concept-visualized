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
import { ProsCons } from "@/components/concept/pros-cons";
import { Section } from "@/components/concept/section";
import { SubHeading } from "@/components/concept/sub-heading";
import { Takeaways } from "@/components/concept/takeaways";
import { CopyVsSplit, ShardChecklist, ShardsAndReplicas } from "@/components/sims/db-scaling/layouts";
import { QuorumPicker } from "@/components/sims/db-scaling/quorum-picker";
import { RebalanceBars } from "@/components/sims/db-scaling/rebalance-bars";
import { ReplicationSim } from "@/components/sims/db-scaling/replication-sim";
import { Salting } from "@/components/sims/db-scaling/salting";
import { ShardKeySim } from "@/components/sims/db-scaling/shard-key-sim";
import { ReplicationProvider, ShardKeyProvider, ShowMeReplication, ShowMeShardKey } from "@/components/sims/db-scaling/store";
import { StickySim } from "@/components/viz/sticky-sim";
import { getConcept } from "@/lib/concepts";
import type { ReplicationMode, ReplicationScenario, ShardKey } from "@/lib/sim/db-scaling";
import {
  ASYNC,
  BOTTLENECKS,
  BREAKS,
  CHAPTERS,
  CONFLICTS,
  DIRECTORY_EXAMPLE,
  FIXED_PARTITIONS_CODE,
  HASH,
  HOSPITAL_ANALOGY,
  INDEXES,
  KEY_ROWS,
  LADDER,
  LAG_FALLBACK_CODE,
  LEADERLESS,
  LEADER_ROWS,
  LEFTOVERS,
  LIBRARY_ANALOGY,
  MISTAKES,
  MOD_N_CODE,
  MULTI,
  ORDER_ID_CODE,
  PARTITION_SQL,
  PURPOSE_REPLICAS,
  RANGE,
  RANGE_HASH,
  READ_YOUR_WRITES_CODE,
  REAL_SYSTEMS,
  REJECTED,
  REPLICATION,
  RESULT,
  ROUTING,
  ROUTING_DATASOURCE_CODE,
  SALTING_CODE,
  SALT_ALTERNATIVES,
  SALT_MERGES,
  SHARDING,
  SHIPPING,
  SINGLE,
  SITUATION,
  SPLIT_WHERE,
  STADIUM_ANALOGY,
  SYNC,
  SYNC_ASYNC,
  SYNC_ROWS,
  TAKEAWAYS,
  TECHNIQUES,
  TECHNIQUE_ROWS,
  TERMS,
  THREE_WORDS,
  VERTICAL_SQL,
} from "./content";

const SLUG = "database-scaling";
const concept = getConcept(SLUG);

export const metadata: Metadata = {
  title: concept.title,
  description: concept.tagline,
};

const link = "underline underline-offset-4 hover:text-flow-primary";
const twoColumn = "grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12";

/** Opens a chapter: a numbered h2 that the chapter list links to; its topics follow as level-3 sections. */
function ChapterHeading({ number, title }: { number: number; title: string }) {
  return (
    <div id={`chapter-${number}`} className="scroll-mt-20 border-t pt-8">
      <h2 className="text-3xl font-semibold tracking-tight text-balance">
        <span className="mb-1 block font-mono text-xs font-medium tracking-widest text-flow-primary uppercase">Chapter {number}</span>
        <span className="sr-only">: </span>
        {title}
      </h2>
    </div>
  );
}

function Row({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap gap-2">{children}</div>;
}

function ShowRepl({ mode, scenario, children }: { mode: ReplicationMode; scenario: ReplicationScenario; children: React.ReactNode }) {
  return <ShowMeReplication action={{ type: "setVariant", variant: { mode, scenario }, play: true }}>{children}</ShowMeReplication>;
}

function ShowKey({ shardKey, encode = false, children }: { shardKey: ShardKey; encode?: boolean; children: React.ReactNode }) {
  return <ShowMeShardKey action={{ type: "set", key: shardKey, partitionInOrderId: encode }}>{children}</ShowMeShardKey>;
}

export default function DatabaseScalingPage() {
  return (
    <ConceptPage slug={SLUG}>
      <blockquote className="max-w-2xl border-l-2 pl-4 text-muted-foreground">
        <p className="text-pretty">“If you can’t split it, you can’t scale it.”</p>
        <p className="mt-1 text-sm">Distributed-systems folklore</p>
        <p className="mt-2 text-sm italic text-pretty">
          And the corollary nobody quotes: once you split it, everything that used to be one <code>JOIN</code> away is now a network
          call.
        </p>
      </blockquote>

      <div className="max-w-3xl space-y-14">
        <Section id="three-words" title="Three words, three different things">
          <p>Three words that get used interchangeably and mean completely different things:</p>
          <CodeBlock language="text" caption="Copy vs split" code={THREE_WORDS} />
          <CopyVsSplit />
          <p>
            They solve different problems, and picking the wrong one is how you end up with three copies of a dataset that was
            already too big for one machine.
          </p>
          <ol className="divide-y rounded-xl border text-sm">
            {CHAPTERS.map((c) => (
              <li key={c.number} className="px-4 py-2.5">
                <span className="mr-2 font-mono text-xs text-muted-foreground">{c.number}.</span>
                <a href={`#chapter-${c.number}`} className={link}>
                  {c.title}
                </a>
              </li>
            ))}
          </ol>
        </Section>

        <Section id="bottleneck" title="Start here: what are you actually running out of?">
          <p>Every scaling decision follows from this. Name the bottleneck before naming the technique.</p>
          <DataTable columns={["Running out of", "Symptom", "What actually helps", "What doesn’t"]} rows={BOTTLENECKS} />
          <Callout emphasis>
            Replication scales reads; sharding scales writes and storage. A read replica doesn’t reduce write load <em>at all</em>:
            every follower applies every write the leader took. If your problem is writes, adding replicas makes it slightly worse.
          </Callout>
        </Section>
      </div>

      {/* ——— Chapter 1: Replication ——— */}
      <ReplicationProvider>
        <ChapterHeading number={1} title="Replication" />
        <div className={twoColumn}>
          <div className="lg:order-2">
            <StickySim>
              <ReplicationSim />
            </StickySim>
          </div>
          <div className="space-y-14 lg:order-1">
            <Section level={3} id="what-replication-is" title="What it is, and why">
              <p>
                Keeping a <strong>complete copy</strong> of the dataset on more than one node: every replica holds all the rows. It
                buys you:
              </p>
              <BulletList
                spacing="relaxed"
                items={[
                  <><strong>Availability.</strong> A machine dies and something else already has the data.</>,
                  <><strong>Read scaling.</strong> N replicas can serve roughly N× the reads.</>,
                  <><strong>Latency.</strong> Put a copy near the users.</>,
                  <><strong>Backups and analytics.</strong> Run the expensive nightly report against a replica, away from production.</>,
                ]}
              />
              <Analogy items={LIBRARY_ANALOGY} />
            </Section>

            <Section level={3} id="single-leader" title="Single-leader replication">
              <p>
                The default in Postgres, MySQL, MongoDB replica sets and most managed cloud databases. <strong>All writes go to the
                leader</strong>; the leader streams its change log to the followers; reads may be served by any node. Followers are
                read-only: that’s what makes the model simple, and it’s also its ceiling. The sim runs one leader and two followers.
              </p>
              <SubHeading level={4}>Synchronous vs asynchronous: the durability/latency dial</SubHeading>
              <DataTable columns={["", "Leader waits for follower?", "Write latency", "On leader crash", "Availability risk"]} rows={SYNC_ASYNC} />
              <p>
                Fully synchronous replication to <em>all</em> followers is almost never used: one slow or dead follower stops the whole
                database. <strong>Semi-synchronous</strong>, one synchronous follower and the rest async, is the usual production
                setting, and what “durability” means in most managed offerings.
              </p>
              <Row>
                <ShowRepl mode="sync" scenario="follower-down">Show me: sync, a follower goes down</ShowRepl>
                <ShowRepl mode="semi-sync" scenario="follower-down">Same, semi-sync</ShowRepl>
              </Row>
            </Section>

            <Section level={3} id="lag" title="Replication lag and the three anomalies it causes">
              <p>
                Async replication leaves a window where a follower is behind. That window produces three distinct, named bugs, each
                with a specific fix; knowing which one you’re looking at is most of the debugging.
              </p>
              <SubHeading level={4}>1. Read-your-writes violation</SubHeading>
              <p>
                A user updates their profile, the read goes to a lagging follower, and they see the old value. They assume the save
                failed and do it again.
              </p>
              <Row>
                <ShowRepl mode="async" scenario="read-your-writes">Show me: read your own write</ShowRepl>
                <ShowRepl mode="async" scenario="read-your-writes-fixed">With leader reads after a write</ShowRepl>
              </Row>
              <BulletList
                spacing="relaxed"
                items={[
                  "Read from the leader for a short window after that user writes (simplest, most common).",
                  <>Read from the leader for data the user <em>can</em> modify; use replicas for everything else.</>,
                  "Track the write’s log position and require the replica to have caught up to it.",
                ]}
              />
              <CodeBlock language="kotlin" caption="Read-your-writes window" code={READ_YOUR_WRITES_CODE} />
              <SubHeading level={4}>2. Monotonic reads violation</SubHeading>
              <p>
                The user refreshes and time appears to go <em>backwards</em>: the first read hits an up-to-date replica, the second
                a more lagged one, and a comment that existed vanishes. The fix is <strong>sticky routing</strong>: always send the
                same user to the same replica (hash the user ID to one), so they may be behind but never jump backwards.
              </p>
              <Row>
                <ShowRepl mode="semi-sync" scenario="monotonic">Show me: a comment vanishes</ShowRepl>
                <ShowRepl mode="semi-sync" scenario="monotonic-fixed">With sticky routing</ShowRepl>
              </Row>
              <SubHeading level={4}>3. Consistent prefix reads violation</SubHeading>
              <p>
                Causally related writes are seen out of order. The classic: an observer sees the answer “About ten seconds” before
                the question “How far into the future can you see?”. The fix is to keep causally related writes in the same
                partition, or to track causal dependencies explicitly.
              </p>
              <Callout tone="side">
                These aren’t exotic. Read-your-writes is the single most common production complaint after adding read replicas to an
                app that previously had one database.
              </Callout>
            </Section>

            <Section level={3} id="failover" title="Failover, and why automatic failover is dangerous">
              <p>When the leader dies: detect it, choose a new leader, and repoint clients. Every step has a failure mode:</p>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>Lost writes.</strong> An async follower promoted to leader never received the last writes; they’re gone.
                    Worse, if the old leader comes back and its extra writes are discarded, any external system that already saw them
                    (a cache, a search index, an email) is now inconsistent with the database.
                  </>,
                  <>
                    <strong>Split brain.</strong> Both the old and new leader accept writes. This is the one that corrupts data. It’s
                    prevented by fencing (STONITH) and by requiring a majority quorum to elect a leader.
                  </>,
                  <>
                    <strong>Bad timeout tuning.</strong> Too short and a GC pause triggers an unnecessary failover under load, exactly
                    when you least want one; too long and you’re down.
                  </>,
                ]}
              />
              <Row>
                <ShowRepl mode="async" scenario="leader-crash">Show me: async failover</ShowRepl>
                <ShowRepl mode="semi-sync" scenario="leader-crash">Same, semi-sync</ShowRepl>
              </Row>
              <p>
                This is where the{" "}
                <Link href="/concepts/cap-theorem/" className={link}>
                  CAP theorem
                </Link>{" "}
                becomes concrete: a minority-side node that can’t reach the quorum must choose between refusing writes (CP) and
                accepting writes it may have to reconcile later (AP).
              </p>
            </Section>

            <Section level={3} id="shipping" title="How the data actually ships">
              <p>Worth knowing, because it explains several odd restrictions:</p>
              <DataTable columns={["Method", "What’s shipped", "Gotcha"]} rows={SHIPPING} />
              <p>
                A follower applying the leader’s write-ahead log is, in effect, a node permanently stuck in crash recovery.
              </p>
            </Section>
          </div>
        </div>
      </ReplicationProvider>

      <div className="max-w-3xl space-y-14">
        <Section level={3} id="read-write-splitting" title="Read/write splitting in the application">
          <p>
            The topology only pays off if reads actually reach the replicas. Two terminology notes first: the “write” node is the{" "}
            <strong>primary</strong>: it accepts writes <em>and</em> can serve reads. The replicas are genuinely{" "}
            <strong>read-only</strong>; they reject a write outright, a useful safety net. There are three places to implement the
            split, and they aren’t equivalent:
          </p>
          <DataTable columns={["Where", "How", "Pros", "Cons"]} rows={SPLIT_WHERE} />
          <p>In Spring Boot the idiomatic version is a routing DataSource keyed off the transaction’s read-only flag:</p>
          <CodeBlock language="kotlin" caption="Routing DataSource" code={ROUTING_DATASOURCE_CODE} />
          <p>
            <code>@Transactional(readOnly = true)</code> earns its keep here: it’s both the routing key and a hint that lets
            Hibernate skip dirty-checking.
          </p>
          <SubHeading level={4}>What must never be routed to a replica</SubHeading>
          <BulletList
            spacing="relaxed"
            items={[
              "Anything inside a write transaction, including the reads it does: a read-modify-write must see its own uncommitted state.",
              <>
                A read whose result decides a write (<code>SELECT stock …</code> then <code>UPDATE</code>). Stale input produces a
                wrong write: the most damaging misroute.
              </>,
              "A read immediately after that same user’s write, unless you apply the read-your-writes fix.",
              <>Anything needing a lock (<code>SELECT … FOR UPDATE</code>).</>,
            ]}
          />
          <p>
            <strong>Route around lag; don’t assume it’s zero.</strong> Lag is a number you can query (
            <code>pg_last_xact_replay_timestamp()</code>, <code>SHOW REPLICA STATUS</code>), so treat a replica beyond a threshold as
            unhealthy:
          </p>
          <CodeBlock language="kotlin" caption="Fall back to the primary" code={LAG_FALLBACK_CODE} />
          <p>
            Falling back to the primary is the right default: correctness degrades gracefully into extra load, rather than load
            degrading silently into wrong answers. Purpose-built replicas cost nothing beyond a replica you already run:
          </p>
          <DataTable columns={["Kind", "Use"]} rows={PURPOSE_REPLICAS} />
          <Callout tone="side">
            The mistake that undoes all of it: adding replicas to fix a <em>write</em> bottleneck. Every replica applies every write,
            and each one adds replication work. That problem is sharding’s.
          </Callout>
        </Section>

        <Section level={3} id="multi-leader" title="Multi-leader replication">
          <p>More than one node accepts writes, and the leaders replicate to each other. It’s genuinely justified for:</p>
          <BulletList
            spacing="relaxed"
            items={[
              <><strong>Multiple datacenters:</strong> each region has a local leader, so writes don’t pay a cross-ocean round trip.</>,
              <><strong>Offline-capable clients:</strong> a calendar app on a phone is a leader for its own local copy, and every device syncs on reconnect.</>,
              <><strong>Real-time collaborative editing:</strong> every client is effectively a leader.</>,
            ]}
          />
          <p>
            The cost is <strong>write conflicts</strong>: two leaders modify the same row concurrently, with no single authority to
            serialise them. None of the resolutions is free:
          </p>
          <DataTable columns={["Strategy", "How", "Cost"]} rows={CONFLICTS} />
          <Callout>
            Multi-leader is a specialist tool. If you’re reaching for it to scale writes in a single-region app, you want sharding
            instead.
          </Callout>
        </Section>

        <Section level={3} id="leaderless" title="Leaderless replication (Dynamo-style)">
          <p>
            No leader at all: clients (or a coordinator) write to several replicas directly. Used by Cassandra, DynamoDB, Riak and
            ScyllaDB. With <code>N</code> replicas, <code>W</code> write acks required and <code>R</code> read responses required,{" "}
            <strong>
              <code>W + R &gt; N</code> makes every read set overlap every write set
            </strong>
            , so a read reaches at least one node holding the latest acknowledged write. That holds only with strict quorums: a
            sloppy quorum (writes accepted by stand-in nodes) breaks the overlap, and a write that failed after reaching some
            replicas can still be read (<Link href="/concepts/consistency-and-quorums/">Consistency Models and Quorums</Link> shows both).
          </p>
          <QuorumPicker />
          <BulletList
            spacing="relaxed"
            items={[
              <><code>W=1, R=1</code>: fastest, weakest. Effectively no consistency guarantee.</>,
              <><code>W=N, R=1</code>: reads are cheap and always fresh, but any node being down blocks writes.</>,
              <><code>W=2, R=2</code> on <code>N=3</code>: the usual balanced default; tolerates one node down for both reads and writes.</>,
            ]}
          />
          <p>The supporting machinery:</p>
          <BulletList
            spacing="relaxed"
            items={[
              <><strong>Read repair:</strong> a read that notices a stale replica writes the fresh value back to it.</>,
              <><strong>Anti-entropy:</strong> a background process comparing replicas (often via Merkle trees) and reconciling.</>,
              <><strong>Hinted handoff:</strong> while a node is down, another holds its writes and forwards them on recovery.</>,
            ]}
          />
          <p>
            <strong>The catch:</strong> <code>W + R &gt; N</code> is not a transaction. Two concurrent writes still conflict, detecting
            them needs version vectors, and last-write-wins remains the common default and still silently drops data.
          </p>
        </Section>
      </div>

      {/* ——— Chapter 2: Partitioning and sharding ——— */}
      <ShardKeyProvider>
        <ChapterHeading number={2} title="Partitioning and sharding" />
        <div className="max-w-3xl space-y-14">
          <Section level={3} id="terminology" title="The terminology, settled">
            <DataTable columns={["Term", "Splits", "Across"]} rows={TERMS} />
            <p>
              <strong>Horizontal partitioning vs sharding</strong> is the distinction people get wrong most often. Native table
              partitioning (Postgres <code>PARTITION BY RANGE</code>, MySQL partitions) splits a table into pieces that still live
              inside <strong>one database instance</strong>, managed by <strong>one query planner</strong>:
            </p>
            <CodeBlock language="sql" caption="Native range partitioning" code={PARTITION_SQL} />
            <p>
              You keep real transactions, joins, foreign keys and one connection string, and gain <strong>partition pruning</strong>{" "}
              (a query filtered on <code>created_at</code> scans one partition), cheap bulk deletion (<code>DROP TABLE orders_2026_08</code>{" "}
              instead of a month-long <code>DELETE</code>) and smaller per-partition indexes. <strong>Sharding</strong> puts the
              pieces on different machines that know nothing about each other, and that’s where transactions, joins and uniqueness
              constraints stop working across the boundary.
            </p>
            <Callout emphasis>
              Native partitioning is a local optimisation you can adopt in an afternoon and revert. Sharding is an architectural
              commitment. Always exhaust partitioning first.
            </Callout>
          </Section>

          <Section level={3} id="vertical" title="Vertical partitioning">
            <p>Split a wide table by column, by access pattern:</p>
            <CodeBlock language="sql" caption="Hot and cold columns" code={VERTICAL_SQL} />
            <p>
              Databases read in pages. A 2 KB <code>bio</code> and a 500 KB avatar in the same row mean every{" "}
              <code>SELECT email FROM users</code> drags that weight through the buffer pool, evicting rows you needed. Split them and
              the hot table stays small enough to live in memory. The cost: every query needing both halves is now a join, and you
              lose atomicity across the two if they end up on separate machines.
            </p>
            <Analogy items={HOSPITAL_ANALOGY} />
          </Section>
        </div>

        <div className={twoColumn}>
          <div className="lg:order-2">
            <StickySim>
              <ShardKeySim />
            </StickySim>
          </div>
          <div className="space-y-14 lg:order-1">
            <Section level={3} id="shard-key" title="The shard key is the whole decision">
              <p>
                Everything else is mechanics. The shard key decides whether your queries hit one machine or all of them, and it’s{" "}
                <strong>extremely expensive to change</strong>: changing it means moving every row. A good shard key has:
              </p>
              <ol className="list-decimal space-y-2 pl-5">
                <li>
                  <strong>High cardinality.</strong> <code>country</code> gives you ~200 possible shards and India will be 20% of them;{" "}
                  <code>user_id</code> gives you millions.
                </li>
                <li><strong>Even distribution:</strong> no value dramatically hotter than the others.</li>
                <li><strong>Presence in your most common queries</strong>, otherwise every read becomes scatter-gather.</li>
              </ol>
              <p>
                The third is the one people miss. Shard <code>orders</code> by <code>order_id</code> when your hottest query is “all
                orders for this customer”, and every one of those queries asks every shard. Shard by <code>customer_id</code> and it
                becomes a single-shard lookup, while “find order by ID” becomes the scatter-gather. <strong>You are choosing which query
                gets to be fast.</strong>
              </p>
              <Row>
                <ShowKey shardKey="order-id">Show me: shard by order_id</ShowKey>
                <ShowKey shardKey="customer-id">Shard by customer_id</ShowKey>
              </Row>
            </Section>

            <Section level={3} id="range-vs-hash" title="Range vs hash">
              <DataTable columns={["", "Range sharding", "Hash sharding"]} rows={RANGE_HASH} />
              <ShowKey shardKey="created-at">Show me: range-shard on created_at</ShowKey>
              <p>
                The compromise most systems land on is a <strong>compound key</strong>: hash the first component to spread load, and
                range-order within it. Cassandra’s <code>PRIMARY KEY ((user_id), created_at)</code> puts one user’s rows together on
                one node (the partition key, hashed) and keeps them time-ordered inside it (the clustering key, ranged), so “this
                user’s last 20 events” is one node and one sequential scan.
              </p>
            </Section>

            <Section level={3} id="worked-example" title="Worked example: sharding an order service">
              <p>Concrete numbers, because the decision is only ever as good as the query mix it was chosen for. A single Postgres instance behind an e-commerce checkout:</p>
              <CodeBlock language="text" caption="The situation" code={SITUATION} />
              <p>
                Indexes are in order, N+1s are gone, hot reads are cached, BLOBs already live in object storage, and read replicas
                already carry the reads. <strong>Writes and dataset size are the bottleneck</strong>, so this is a genuine sharding
                case, not a premature one.
              </p>
              <SubHeading level={4}>1. Measure the query mix</SubHeading>
              <p>
                The step people skip, and it decides everything. The sim lists it: 71% “this customer’s orders”, 22% “this order by
                ID”, 5% an ops dashboard filtering on status, 2% revenue by day.
              </p>
              <SubHeading level={4}>2. Reject the tempting keys</SubHeading>
              <DataTable columns={["Key", "Why not"]} rows={REJECTED} />
              <Row>
                <ShowKey shardKey="created-at">Show me: created_at</ShowKey>
                <ShowKey shardKey="region">region</ShowKey>
              </Row>
              <SubHeading level={4}>3. Choose: hash on customer_id, 1024 fixed partitions over 8 nodes</SubHeading>
              <p>
                128 partitions per node. Growing to 16 nodes later moves whole partitions and never rehashes a key (see{" "}
                <a href="#rebalancing" className={link}>
                  rebalancing
                </a>
                ).
              </p>
              <SubHeading level={4}>4. Co-locate the entity group</SubHeading>
              <p>
                Every table is sharded on the <em>same</em> <code>customer_id</code>: a shard holds orders, order items, payments,
                shipping addresses and order events for its customers only. The 71% query is one shard, and placing an order (insert
                order, items and payment) is a <strong>single-shard ACID transaction</strong>, exactly as before sharding.
              </p>
              <ShowKey shardKey="customer-id">Show me: customer_id</ShowKey>
              <SubHeading level={4}>5. Rescue the 22% query</SubHeading>
              <p>Fetching an order by ID would be scatter-gather, unless the shard is encoded into the ID when it’s created:</p>
              <CodeBlock language="kotlin" caption="The partition inside the order ID" code={ORDER_ID_CODE} />
              <ShowKey shardKey="customer-id" encode>
                Show me: with the partition in the order ID
              </ShowKey>
              <p>
                That takes <strong>93% of traffic to a single shard</strong> with no lookup service, and ULID also solves the
                auto-increment problem: sortable and unique without coordination.
              </p>
              <SubHeading level={4}>6. Handle what’s left</SubHeading>
              <DataTable columns={["Query", "Approach"]} rows={LEFTOVERS} />
              <CodeBlock language="text" caption="The result" code={RESULT} />
              <p>
                The answer came out of the query-mix table, not out of a preference for hash over range. If this were a reporting
                product where 80% of queries are date ranges, range sharding on a hashed-prefix time key would be the right answer
                instead.
              </p>
            </Section>
          </div>
        </div>
      </ShardKeyProvider>

      <div className="max-w-3xl space-y-14">
        <Section level={3} id="techniques" title="The full menu of sharding techniques">
          <p>
            Range and hash are the two <em>mechanisms</em>. In practice you choose from six named strategies, and the last three are
            what large SaaS products actually run.
          </p>
          <SubHeading level={4}>1. Range (dynamic) sharding</SubHeading>
          <p>
            Shards hold contiguous key ranges, and a shard that grows too big splits in two. Range scans stay on one shard;
            sequential keys create a hot shard. HBase, Bigtable, MongoDB in ranged mode.
          </p>
          <SubHeading level={4}>2. Hash (algorithmic) sharding</SubHeading>
          <p>
            <code>shard = hash(customer_id) mod partitions</code>. No lookup and no state: every client works out the answer itself.
            Even distribution and cheap routing, but <strong>you can’t move one key without changing the function</strong>, and range
            scans hit everything. Cassandra, DynamoDB, MongoDB in hashed mode.
          </p>
          <SubHeading level={4}>3. Consistent hashing</SubHeading>
          <p>
            Keys and nodes both hash onto a ring, and a key belongs to the next node clockwise. Adding a node reassigns only about
            1/N of the keys, and virtual nodes even out the distribution. Best when nodes join and leave often, which is why it’s the
            standard for distributed caches and Dynamo-style stores. The full treatment is on the{" "}
            <Link href="/concepts/consistent-hashing/" className={link}>
              consistent hashing
            </Link>{" "}
            page.
          </p>
          <SubHeading level={4}>4. Directory (lookup-table) sharding</SubHeading>
          <p>A small, separately stored map from key to shard. Routing is a lookup, not a calculation:</p>
          <CodeBlock language="text" caption="A shard directory" code={DIRECTORY_EXAMPLE} />
          <ProsCons
            prosLabel="Gains"
            consLabel="Costs"
            pros="Move one tenant without touching anybody else; give a huge customer dedicated hardware; rebalance on your own schedule; isolate a noisy tenant the moment it becomes a problem."
            cons="An extra hop on every request, so the directory must be cached; it’s a hot path and a single point of failure; it must stay consistent while a move is in flight; one more stateful service to operate."
          />
          <p>
            This is what wins for <strong>multi-tenant B2B SaaS</strong>: tenants differ in size by orders of magnitude, and an
            algorithmic function can’t express “this one customer needs its own machine”.
          </p>
          <SubHeading level={4}>5. Entity-group (tenant) sharding</SubHeading>
          <p>
            Not a routing mechanism but a <strong>modelling decision</strong>: pick the entity that owns everything else, and put its
            whole object graph on one shard. Everything a request touches is on one shard, so joins and ACID transactions keep
            working inside a tenant. That’s why Slack shards by workspace, Salesforce runs org-per-pod and Shopify runs
            shop-per-pod. Cross-tenant queries become the hard case, and for these products they barely exist.
          </p>
          <SubHeading level={4}>6. Geo (region) sharding</SubHeading>
          <p>
            Shard on location, usually for <strong>data residency</strong> rather than performance: EU users’ rows must physically
            live in the EU. The catch: the key can change (a user relocates) and it skews heavily, so geo sharding is normally
            combined with hash sharding within each region.
          </p>
          <SubHeading level={4}>Choosing between them</SubHeading>
          <DataTable columns={["Technique", "Routing cost", "Rebalancing", "Move one key?", "Best for"]} rows={TECHNIQUES} />
          <Callout emphasis>
            The combination most large products land on: entity-group modelling (decide <em>what</em> travels together) + directory
            routing (decide <em>where</em> it lives) + hash sharding inside a region. They’re layers, not alternatives.
          </Callout>
        </Section>

        <Section level={3} id="hot-spots" title="Hot spots, and why hashing doesn’t fix all of them">
          <p>
            Hashing spreads <em>distinct keys</em> evenly. It does nothing when a <strong>single key</strong> is hot: the celebrity
            problem, which the{" "}
            <Link href="/concepts/thundering-herd/#herd-stampede-celebrity" className={link}>
              thundering herd
            </Link>{" "}
            page separates from a stampede. <code>hash(&quot;post:123&quot;)</code> is one number, so it maps to one partition forever.
            That determinism is the feature, and it’s exactly why no hash function can split a single key.
          </p>
          <SubHeading level={4}>Key salting: stop having one key</SubHeading>
          <p>Turn one logical key into N physical keys with a suffix. Writes pick a bucket at random; reads gather every bucket and combine:</p>
          <CodeBlock language="kotlin" caption="A salted counter" code={SALTING_CODE} />
          <Salting />
          <p>It only works when the merge is commutative:</p>
          <DataTable columns={["Data", "Merge", "Works?"]} rows={SALT_MERGES} />
          <p>
            That last row is the real limit: after salting, <strong>the logical total exists nowhere</strong>; it’s only ever
            computed. There’s no atomic conditional update on it, so a hard-cap rate limiter or last-unit reservation becomes
            approximate. Three sizing details bite:
          </p>
          <BulletList
            spacing="relaxed"
            items={[
              <><strong>N buckets ≠ N nodes.</strong> The suffixed keys are hashed too, so several land on the same partition. Size N well above the spread you need.</>,
              <><strong>N is effectively permanent.</strong> Going from 16 to 32 leaves old data in the old buckets, so readers must read both.</>,
              <><strong>Salt only the hot keys</strong>, which means the read path has to know a key is salted: a hot-key registry, or a rule for a whole class.</>,
            ]}
          />
          <Analogy items={STADIUM_ANALOGY} />
          <SubHeading level={4}>Salting is often not the best fix</SubHeading>
          <DataTable columns={["Mitigation", "When it beats salting"]} rows={SALT_ALTERNATIVES} />
          <p>
            For a counter, <strong>try local aggregation first</strong>: it removes the hot spot rather than redistributing it, and
            costs nothing on the read path. Reach for salting when each write must be individually durable and immediately visible.
          </p>
        </Section>

        <Section level={3} id="rebalancing" title="Rebalancing: why mod N is a trap">
          <CodeBlock language="kotlin" caption="The obvious approach" code={MOD_N_CODE} />
          <p>
            Going from 4 nodes to 5 changes the target for roughly <strong>80% of all keys</strong>: almost the whole dataset moves at
            once, while serving traffic.
          </p>
          <RebalanceBars />
          <p>
            <strong>Fix 1: a fixed, large number of logical partitions.</strong> Create far more partitions than nodes, once, and
            assign partitions to nodes. Adding a node moves whole partitions, and the key → partition mapping never changes:
          </p>
          <CodeBlock language="kotlin" caption="Fixed partitions" code={FIXED_PARTITIONS_CODE} />
          <p>
            Use an explicit stable hash (murmur3, xxHash) rather than <code>hashCode()</code>, which is only guaranteed stable for{" "}
            <code>String</code> within the JVM and could silently reshuffle your data. This is Elasticsearch’s model (shard count fixed
            at index creation, which is why you can’t change it later) and Kafka’s (partition count per topic).
          </p>
          <p>
            <strong>Fix 2: consistent hashing.</strong> Adding a node reassigns only the keys between it and its predecessor, about
            1/N. Cassandra, DynamoDB and most distributed caches. <strong>Fix 3: dynamic splitting.</strong> Start with one
            partition, split it past a size threshold, merge when it shrinks: automatic, but rebalancing competes with live traffic.
            HBase, Bigtable, MongoDB.
          </p>
        </Section>

        <Section level={3} id="routing" title="Routing: who knows where the data is?">
          <DataTable columns={["Approach", "How", "Examples"]} rows={ROUTING} />
          <p>
            All three need a source of truth for the topology (ZooKeeper, etcd or a gossip protocol), and a story for in-flight
            requests while a partition is moving.
          </p>
        </Section>

        <Section level={3} id="secondary-indexes" title="Secondary indexes get hard">
          <p>
            You sharded <code>orders</code> by <code>customer_id</code>. Now: “all orders with <code>status = SHIPPED</code>”.
          </p>
          <DataTable columns={["Index type", "How it works", "Read", "Write"]} rows={INDEXES} />
          <p>
            Local indexes are the common default (Elasticsearch, MongoDB) because global ones make every write a cross-shard
            operation. DynamoDB offers both and prices them differently, which tells you what they cost.
          </p>
        </Section>

        <Section level={3} id="what-sharding-breaks" title="What sharding breaks">
          <p>The honest cost list, and why “just shard it” is bad advice:</p>
          <DataTable columns={["What you lose", "Detail", "Workaround"]} rows={BREAKS} />
          <p>
            <strong>Co-locating related data is the main mitigation.</strong> Sharding customers, orders and order items all by{" "}
            <code>customer_id</code> keeps a customer’s whole object graph on one shard, so the queries you run stay single-shard and
            transactional. Across shards, a{" "}
            <Link href="/concepts/saga-pattern/" className={link}>
              saga
            </Link>{" "}
            gets correctness back where a transaction can’t reach. And a query that scatters to every shard waits for the slowest
            one, so a rare slow shard becomes a common slow query.
          </p>
        </Section>

        {/* ——— Chapter 3 ——— */}
        <ChapterHeading number={3} title="Combining them" />
        <Section level={3} id="combining" title="Sharding for capacity, replication for durability">
          <p>Real systems do both, and neither substitutes for the other:</p>
          <ShardsAndReplicas />
          <p>
            Each shard is an independent replicated group with its own leader and its own failover. A MongoDB sharded cluster is
            exactly this (shards, each a replica set), and so is an Elasticsearch index (primary shards, each with replica shards).
            The counting surprises people: your storage bill is 3× the dataset and you have 9 things that can fail, but any single
            node loss is invisible.
          </p>
        </Section>

        {/* ——— Chapter 4 ——— */}
        <ChapterHeading number={4} title="When not to shard" />
        <Section level={3} id="ladder" title="Work down the ladder; stop when the pain stops">
          <p>Sharding is the last resort, not a milestone. Most applications never reach the bottom:</p>
          <DataTable columns={["#", "Step", "Typical gain", "Effort"]} rows={LADDER} />
          <p>
            Step 3 is the subject of{" "}
            <Link href="/concepts/caching-fundamentals/" className={link}>
              caching fundamentals
            </Link>
            . A modern single Postgres or MySQL instance on good hardware handles far more than most people assume: tens of thousands
            of writes a second and multi-terabyte datasets. The honest reasons to shard: the working set no longer fits in RAM on the
            largest machine available, single-node write throughput is genuinely saturated, or you need data residency in specific
            regions. Not reasons: “we’re building for scale”, “big companies shard”, “each microservice should have its own shard”.
          </p>
          <SubHeading level={4}>Have I earned the right to shard?</SubHeading>
          <ShardChecklist />
        </Section>
      </div>

      {/* ——— Chapter 5 ——— */}
      <ChapterHeading number={5} title="How to decide" />
      <Section level={3} id="which-technique" title="Which technique does my bottleneck need?">
        <DecisionTable options={[REPLICATION, SHARDING]} rows={TECHNIQUE_ROWS} />
      </Section>
      <Section level={3} id="sync-or-async" title="Synchronous or asynchronous replication?">
        <DecisionTable options={[SYNC, ASYNC]} rows={SYNC_ROWS} />
      </Section>
      <Section level={3} id="range-or-hash" title="Range or hash shard key?">
        <DecisionTable options={[RANGE, HASH]} rows={KEY_ROWS} />
      </Section>
      <Section level={3} id="leaders" title="Single-leader, multi-leader or leaderless?">
        <DecisionTable options={[SINGLE, MULTI, LEADERLESS]} rows={LEADER_ROWS} />
      </Section>

      <div className="max-w-3xl space-y-14">
        <Section id="real-systems" title="Real systems, for reference">
          <DataTable columns={["System", "Sharding", "Replication"]} rows={REAL_SYSTEMS} />
          <p>
            The pattern worth noticing: <strong>the fixed-partition-count model shows up everywhere</strong> (Elasticsearch shards,
            Kafka partitions, Redis’s 16384 hash slots), because it makes rebalancing a matter of moving partitions rather than
            rehashing keys.
          </p>
        </Section>

        <Section id="common-mistakes" title="Common mistakes">
          <PitfallList items={MISTAKES} />
        </Section>

        <Section id="key-takeaways" title="Key takeaways">
          <Takeaways items={TAKEAWAYS} />
          <Callout tone="side">
            Many “NoSQL scales better” claims are really about built-in sharding and leaderless replication, not the{" "}
            <Link href="/concepts/sql-vs-nosql/" className={link}>
              data model
            </Link>
            ; and a cluster like this
            usually relies on a coordination service (ZooKeeper, etcd) for leader election, failover and shard topology.
          </Callout>
        </Section>
      </div>
    </ConceptPage>
  );
}

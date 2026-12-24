import type { Metadata } from "next";
import Link from "next/link";
import { Analogy } from "@/components/concept/analogy";
import { BulletList } from "@/components/concept/bullet-list";
import { Callout } from "@/components/concept/callout";
import { CheckMatrix } from "@/components/concept/check-matrix";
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
import { QuorumSim } from "@/components/sims/consistency-and-quorums/quorum-sim";
import { QuorumProvider, ShowMeQuorum } from "@/components/sims/consistency-and-quorums/store";
import type { Want } from "@/components/sims/consistency-and-quorums/state";
import { FlowChain } from "@/components/viz/flow-chain";
import { StickySim } from "@/components/viz/sticky-sim";
import { getConcept } from "@/lib/concepts";
import { MAX_N, type Fault, type QuorumConfig } from "@/lib/sim/consistency-and-quorums";
import {
  ANOMALY_OPTIONS,
  ANOMALY_ROWS,
  CASSANDRA_KOTLIN,
  CASSANDRA_LEVELS,
  CQL_EXAMPLE,
  DYNAMO_KOTLIN,
  INTERVIEW_ROWS,
  LWT_EXAMPLE,
  MODEL_DECIDE,
  MODEL_OPTIONS,
  MODEL_ROWS,
  MONGO_EXAMPLE,
  NOTEBOOK_ANALOGY,
  OVERLAP_GAPS,
  PITFALLS,
  QUORUM_CONFIGS,
  QUORUM_DECIDE,
  QUORUM_OPTIONS,
  REPAIR_TERMS,
  SESSION_ROWS,
  SLOPPY_STEPS,
  SPANNER_STEPS,
  SYSTEM_ROWS,
  TAKEAWAYS,
  THREE_THINGS_ROWS,
} from "./content";

const SLUG = "consistency-and-quorums";
const concept = getConcept(SLUG);

export const metadata: Metadata = {
  title: concept.title,
  description: concept.tagline,
};

const link = "underline underline-offset-4 hover:text-flow-primary";
const ext = { target: "_blank", rel: "noreferrer", className: link } as const;

/** Faults for the first replicas; the rest are healthy. */
const faults = (...f: Fault[]): Fault[] => [...f, ...Array<Fault>(MAX_N - f.length).fill("ok")];

function Show({ patch, want, children }: { patch: Partial<QuorumConfig>; want?: Want; children: React.ReactNode }) {
  return <ShowMeQuorum action={{ type: "demo", patch, want }}>{children}</ShowMeQuorum>;
}

function Row({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap gap-2">{children}</div>;
}

export default function ConsistencyAndQuorumsPage() {
  return (
    <ConceptPage slug={SLUG}>
      <QuorumProvider>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div className="lg:order-2">
            <StickySim>
              <QuorumSim />
            </StickySim>
          </div>

          <div className="space-y-14 lg:order-1">
            <Section id="the-question" title="The question: after a write, what may a read return?">
              <p>
                With one copy of the data the answer is obvious: the last value written. With several replicas, a write reaches them
                at different moments, and a read that lands on a replica that hasn’t got it yet returns the old value. A{" "}
                <strong>consistency model</strong> is the contract that says which of those answers are allowed.
              </p>
              <p>
                The{" "}
                <Link href="/concepts/cap-theorem/" className={link}>
                  CAP theorem
                </Link>{" "}
                page treats consistency as a yes/no switch and explains what you give up during a partition;{" "}
                <Link href="/concepts/database-scaling/" className={link}>
                  database scaling
                </Link>{" "}
                shows how leader/follower lag produces stale reads. This page goes one level down: the named models between “always
                the latest” and “eventually the same”, and the arithmetic leaderless databases use to pick a point on that line for
                each request, <strong>N</strong> replicas, <strong>W</strong> write acks and <strong>R</strong> read replies.
              </p>
              <Analogy items={NOTEBOOK_ANALOGY} />
            </Section>

            <Section id="models" title="The models, strongest to weakest">
              <p>
                Each model is defined by which histories it allows. Going down the list, more anomalies become legal, and in return
                the system can answer from closer replicas and keep answering during partitions (the last column uses Jepsen’s
                availability classes).
              </p>
              <DataTable columns={["Model", "Promise", "Defined by", "In a partition"]} rows={MODEL_ROWS} />
              <SubHeading>Which anomaly each model forbids</SubHeading>
              <p>
                The quickest way to tell the models apart in an interview is to name the bug each one rules out. A tick means the model
                forbids it:
              </p>
              <CheckMatrix criterion="Anomaly" options={ANOMALY_OPTIONS} rows={ANOMALY_ROWS} />
              <p>
                Two consequences worth saying out loud. <strong>Sequential consistency is not “linearizable but slower”:</strong> it
                lets a read miss a write that finished before it started, as long as everyone agrees on the same order. And{" "}
                <strong>causal is the strongest model that can stay available</strong> during a partition (Mahajan, Alvisi and
                Dahlin, 2011; see the{" "}
                <Link href="/concepts/cap-theorem/#eventual-consistency" className={link}>
                  CAP page
                </Link>
                ), which is why geo-replicated systems that refuse to block aim for it.
              </p>
            </Section>

            <Section id="session-guarantees" title="Session guarantees: fixing eventual consistency for one user">
              <p>
                Plain eventual consistency was what early weakly connected systems offered, and its limitation showed up at once: a
                user could write something and then not see it, or see it and then lose it. Terry and colleagues, building the Bayou
                system at Xerox PARC, named four guarantees in 1994 that a client session can demand on top of an eventually
                consistent store, without making the whole system strong:
              </p>
              <DataTable columns={["Guarantee", "Promise", "Anomaly without it", "How systems provide it"]} rows={SESSION_ROWS} />
              <p>
                The cost is that the session has to carry state (the versions it has written and read) and a replica may have to wait,
                or redirect, until it has caught up. Causal consistency implies all four; the four are how a system offers part of it to one
                client cheaply.
              </p>
              <Callout tone="side">
                “Consistent prefix”, listed on the{" "}
                <Link href="/concepts/database-scaling/#lag" className={link}>
                  replication lag
                </Link>{" "}
                section and by Azure Cosmos DB, isn’t one of Terry’s 1994 four: it comes from Terry’s later “baseball” paper (2013), and
                says a reader sees some prefix of the write order, never a gap.
              </Callout>
            </Section>

            <Section id="not-isolation" title="Not to be confused with isolation levels, or with CAP’s C">
              <DataTable columns={["Term", "Answers", "Where"]} rows={THREE_THINGS_ROWS} />
              <p>
                Isolation levels (see{" "}
                <ConceptLink slug="contention-and-locking" className={link}>
                  contention and locking
                </ConceptLink>
                ) are about transactions touching several items at once; consistency models about one item’s replicas. They combine:{" "}
                <strong>strict serializability</strong> is serializable transactions that also respect real time, i.e. linearizability
                for transactions. Spanner offers it; a replicated database can be serializable and still serve a read from a stale
                snapshot.
              </p>
            </Section>

            <Section id="quorums" title="Quorums: N, W and R">
              <p>
                Leaderless databases (Dynamo, Cassandra, ScyllaDB, Riak) have no single replica that knows the latest value. Each key
                lives on <strong>N</strong> replicas. The coordinator sends a write to all N and reports success once{" "}
                <strong>W</strong> have acknowledged it; a read asks replicas and answers once <strong>R</strong> have replied,
                returning the newest version among them.
              </p>
              <p>
                If <strong>R + W &gt; N</strong>, any set of R replicas and any set of W replicas must share at least one node (there
                aren’t enough replicas for them to be disjoint), so the read always reaches a replica that acknowledged the write.
                Werner Vogels’ “Eventually Consistent” (2008) puts it as: the read set and the write set always overlap, and that gives
                strong consistency for reads after the write completes. If <strong>R + W ≤ N</strong>, nothing forces an overlap.
              </p>
              <Row>
                <Show patch={{ n: 3, w: 2, r: 2 }} want="fresh">
                  Show me: W = R = 2 of 3
                </Show>
                <Show patch={{ n: 3, w: 1, r: 1 }} want="stale">
                  W = R = 1: a stale read
                </Show>
                <Show patch={{ n: 5, w: 3, r: 3 }} want="fresh">
                  N = 5 at QUORUM
                </Show>
              </Row>
              <p>
                The sim marks each replica that acked with <strong>W</strong> and each replica read with <strong>R</strong>; with R + W
                &gt; N at least one is outlined green as both. The counter underneath runs 1,000 random runs of the current settings.
                Notice that R + W ≤ N isn’t stale every time, only when the read happens to miss every replica that has the write. How
                often depends on how long the tail of replica latencies is: Bailis et al. measured this as{" "}
                <em>probabilistically bounded staleness</em> (2012). A slow replica makes it far worse.
              </p>
              <Row>
                <Show patch={{ n: 3, w: 1, r: 1, faults: faults("ok", "ok", "slow") }} want="stale">
                  W = R = 1 with a slow replica
                </Show>
                <Show patch={{ n: 3, w: 3, r: 1 }} want="fresh">
                  W = N, R = 1
                </Show>
              </Row>
              <DataTable columns={["Setting", "Good for", "Cost"]} rows={QUORUM_CONFIGS} />
              <p>
                A majority (Cassandra’s <code>QUORUM</code>, floor(N/2) + 1) for both is the default for a reason: it overlaps and
                tolerates the most failures. With N = 3 it survives one replica down for reads and writes; N = 5 survives two.
              </p>
            </Section>

            <Section id="overlap-is-not-enough" title="Why overlap still isn’t linearizability">
              <p>
                R + W &gt; N is often quoted as “strong consistency”. It guarantees a read meets the latest <em>acknowledged</em> write
                under strict quorums and no failures. Five things break that in practice:
              </p>
              <TermList items={OVERLAP_GAPS} />
              <SubHeading>A failed write that still wins</SubHeading>
              <p>
                Set W = N and take one replica down. The coordinator can’t collect three acks, so the client gets a timeout (or, if the
                coordinator already knew the replica was down, an <code>UnavailableException</code> before anything is written). But
                the two healthy replicas applied it, and nothing rolls them back:
              </p>
              <Row>
                <Show patch={{ n: 3, w: 3, r: 2, faults: faults("down") }} want="failed-write-seen">
                  Show me: a failed write is read
                </Show>
                <Show patch={{ n: 3, w: 3, r: 1, faults: faults("down"), readRepair: false }} want="fresh">
                  Same, read returns old value
                </Show>
              </Row>
              <p>
                Without read repair, one read can return the new value and the next the old one. Cassandra’s docs describe exactly this:
                with <code>read_repair = &apos;NONE&apos;</code> a failed write can be visible in one read and gone in the next; with
                the default blocking read repair, a quorum read that saw it writes it back first, so later quorum reads keep seeing it.
              </p>
              <SubHeading>Sloppy quorums: available, but not overlapping</SubHeading>
              <p>
                A strict quorum has an availability limitation: if W of the N home replicas can’t be reached, writes fail. Amazon’s
                Dynamo (DeCandia et al., 2007) wanted the shopping cart to accept writes through failures, so it uses a{" "}
                <strong>sloppy quorum</strong>: reads and writes go to the first N <em>healthy</em> nodes on the hash ring, and a
                stand-in node holding a write for a down replica stores a hint and counts towards W. The cost is the overlap guarantee:
              </p>
              <FlowChain steps={SLOPPY_STEPS} label="How a sloppy quorum reads stale" />
              <Row>
                <Show patch={{ n: 3, w: 2, r: 2, sloppy: true, faults: faults("down", "down") }} want="stale">
                  Show me: sloppy quorum, stale
                </Show>
                <Show patch={{ n: 3, w: 2, r: 2, sloppy: false, faults: faults("down", "down") }}>Same, strict: the write fails</Show>
              </Row>
              <p>
                Dynamo’s paper quotes (N, R, W) = (3, 2, 2) as a common configuration. Riak exposes sloppy quorums too; Cassandra does
                not count hints towards the consistency level (except <code>ANY</code>), so its quorums are strict.
              </p>
              <SubHeading>Last write wins, and the clocks behind it</SubHeading>
              <p>
                Cassandra resolves two versions of a cell by timestamp: the higher one wins on every replica. That makes replicas
                converge, but if two clients write at once, one acknowledged write is thrown away, and a client whose clock runs ahead
                can overwrite newer data. Dynamo instead kept both versions with <strong>vector clocks</strong> and let the application
                merge them (the cart takes the union). How vector clocks and hybrid clocks work is on the{" "}
                <ConceptLink slug="gossip-heartbeats-clocks" className={link}>
                  gossip, heartbeats and clocks
                </ConceptLink>{" "}
                page.
              </p>
            </Section>

            <Section id="convergence" title="How replicas catch up: read repair, hints and Merkle trees">
              <p>
                Leaderless replicas drift apart whenever a write misses one. Three mechanisms bring them back, each covering what the
                previous one misses:
              </p>
              <TermList items={REPAIR_TERMS} />
              <Row>
                <Show patch={{ n: 5, w: 3, r: 3, faults: faults("slow") }} want="repair">
                  Show me: read repair
                </Show>
              </Row>
              <p>
                A Merkle tree is how two replicas compare millions of rows cheaply: equal root hashes mean the range is identical; if
                they differ, compare the two children and recurse, so only the differing leaves are streamed.
              </p>
            </Section>

            <Section id="real-systems" title="What real systems offer">
              <SubHeading>Cassandra and ScyllaDB consistency levels</SubHeading>
              <p>
                Cassandra calls its consistency levels “a version of Dynamo’s R + W &gt; N”. The level is chosen per request; the
                write is still sent to every replica, the level only sets how many replies to wait for. ScyllaDB implements the same
                levels. (Cassandra 5.0 is the current release; 6.0, in alpha as of December 2026, adds Accord multi-partition ACID
                transactions.)
              </p>
              <DataTable columns={["Level", "Waits for", "Notes"]} rows={CASSANDRA_LEVELS} />
              <CodeBlock language="sql" caption="CQL in cqlsh" code={CQL_EXAMPLE} />
              <p>
                Quorums can’t do “only if nobody else did”, so Cassandra adds <strong>lightweight transactions</strong>, a Paxos round
                among the replicas, for conditional writes:
              </p>
              <CodeBlock language="sql" caption="A lightweight transaction" code={LWT_EXAMPLE} />
              <CodeBlock language="kotlin" caption="Per-statement levels from Kotlin" code={CASSANDRA_KOTLIN} />
              <SubHeading>The rest</SubHeading>
              <DataTable columns={["System", "How it replicates", "What you can ask for"]} rows={SYSTEM_ROWS} />
              <CodeBlock language="kotlin" caption="A strongly consistent DynamoDB read" code={DYNAMO_KOTLIN} />
              <CodeBlock language="javascript" caption="MongoDB write concern, read concern and a causal session" code={MONGO_EXAMPLE} />
              <SubHeading>Spanner: linearizable across the planet with TrueTime</SubHeading>
              <p>
                Ordering transactions by timestamp has a limitation: clocks on different machines disagree, so a later transaction can
                get a smaller timestamp. Spanner’s TrueTime API returns an interval guaranteed to contain the real time, backed by GPS
                and atomic clocks, and every commit <strong>waits out the uncertainty</strong> before becoming visible. Any transaction
                that starts after another commits then gets a larger timestamp: <strong>external consistency</strong>. The cost is that
                wait on every write, kept to a few milliseconds by keeping the uncertainty small.
              </p>
              <FlowChain steps={SPANNER_STEPS} label="Spanner commit wait" />
              <p>
                CockroachDB has no atomic clocks, so it bounds skew by configuration instead and restarts reads that land in the
                uncertainty window; coordination services such as{" "}
                <Link href="/concepts/zookeeper/" className={link}>
                  ZooKeeper
                </Link>{" "}
                get linearizable writes from a leader and a majority (see{" "}
                <ConceptLink slug="raft-leader-election" className={link}>
                  Raft leader election
                </ConceptLink>
                ). A linearizable store is also what a correct{" "}
                <ConceptLink slug="distributed-locks" className={link}>
                  distributed lock
                </ConceptLink>{" "}
                needs underneath.
              </p>
            </Section>

            <Section id="in-interviews" title="Where it comes up in interviews">
              <DataTable columns={["Scenario", "Model it needs", "Design"]} rows={INTERVIEW_ROWS} />
              <p>
                The move interviewers look for is choosing <strong>per operation</strong>, not per database: the cart is eventually
                consistent, checkout’s payment is linearizable, and the order page gives the buyer read-your-writes. When a retry is
                part of the answer (a timed-out quorum write may already have landed), make the write{" "}
                <Link href="/concepts/idempotency/" className={link}>
                  idempotent
                </Link>
                .
              </p>
            </Section>
          </div>
        </div>

        <Section id="how-to-decide" title="How to decide">
          <SubHeading>Which consistency model does this operation need?</SubHeading>
          <DecisionTable options={MODEL_OPTIONS} rows={MODEL_DECIDE} />
          <SubHeading>Which quorum setting?</SubHeading>
          <DecisionTable options={QUORUM_OPTIONS} rows={QUORUM_DECIDE} />
          <div className="max-w-3xl">
            <Callout emphasis>
              Strong where a stale value causes a wrong decision, session guarantees where a user must see their own change, eventual
              everywhere else. In a leaderless store that means QUORUM/QUORUM (or LOCAL_QUORUM for both), a conditional write for
              uniqueness, and ONE only for data you can afford to read stale.
            </Callout>
          </div>
        </Section>

        <div className="max-w-3xl space-y-14">
          <Section id="mistakes" title="Common mistakes">
            <PitfallList items={PITFALLS} />
          </Section>

          <Section id="key-takeaways" title="Key takeaways">
            <Takeaways items={TAKEAWAYS} />
            <BulletList
              spacing="relaxed"
              items={[
                <>
                  Where the data lives in the first place:{" "}
                  <Link href="/concepts/consistent-hashing/" className={link}>
                    consistent hashing
                  </Link>{" "}
                  picks each key’s N replicas.
                </>,
                <>
                  What a replica does with a write before acking it:{" "}
                  <Link href="/concepts/write-ahead-log/" className={link}>
                    the write-ahead log
                  </Link>
                  .
                </>,
              ]}
            />
            <p className="text-sm text-muted-foreground">
              Sources:{" "}
              <a href="https://cs.brown.edu/~mph/HerlihyW90/p463-herlihy.pdf" {...ext}>
                Herlihy &amp; Wing 1990
              </a>
              ,{" "}
              <a href="https://jepsen.io/consistency/models" {...ext}>
                Jepsen consistency models
              </a>
              ,{" "}
              <a href="https://www.allthingsdistributed.com/2008/12/eventually_consistent.html" {...ext}>
                Vogels 2008
              </a>
              ,{" "}
              <a href="https://www.allthingsdistributed.com/files/amazon-dynamo-sosp2007.pdf" {...ext}>
                DeCandia et al. 2007 (Dynamo)
              </a>
              ,{" "}
              <a href="https://cassandra.apache.org/doc/latest/cassandra/architecture/dynamo.html" {...ext}>
                Apache Cassandra docs
              </a>
              ,{" "}
              <a href="https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/HowItWorks.ReadConsistency.html" {...ext}>
                DynamoDB read consistency
              </a>
              ,{" "}
              <a href="https://www.mongodb.com/docs/manual/core/causal-consistency-read-write-concerns/" {...ext}>
                MongoDB causal consistency
              </a>
              ,{" "}
              <a href="https://docs.cloud.google.com/spanner/docs/true-time-external-consistency" {...ext}>
                Spanner TrueTime
              </a>
              .
            </p>
          </Section>
        </div>
      </QuorumProvider>
    </ConceptPage>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { Analogy } from "@/components/concept/analogy";
import { BulletList } from "@/components/concept/bullet-list";
import { Callout } from "@/components/concept/callout";
import { CodeBlock } from "@/components/concept/code-block";
import { ConceptPage } from "@/components/concept/concept-page";
import { DataTable } from "@/components/concept/data-table";
import { DecisionTable } from "@/components/concept/decision-table";
import { Section } from "@/components/concept/section";
import { SubHeading } from "@/components/concept/sub-heading";
import { Takeaways } from "@/components/concept/takeaways";
import { ElectionSim } from "@/components/sims/zookeeper/election-sim";
import { QuorumSplit } from "@/components/sims/zookeeper/quorum-split";
import { ElectionProvider, ShowMeElection } from "@/components/sims/zookeeper/store";
import { StickySim } from "@/components/viz/sticky-sim";
import { getConcept } from "@/lib/concepts";
import type { Run } from "@/lib/sim/zookeeper";
import {
  ALTERNATIVES,
  CURATOR_CODE,
  FACTS,
  FENCING_CODE,
  FENCING_FAILURE,
  MISTAKES,
  NEED_OPTIONS,
  NEED_ROWS,
  NOT_FOR,
  QUORUM_SIZES,
  RECEPTION_ANALOGY,
  RECIPES,
  SIDES,
  TAKEAWAYS,
  USED_BY,
  WHICH_OPTIONS,
  WHICH_ROWS,
  ZNODE_TYPES,
} from "./content";

const SLUG = "zookeeper";
const concept = getConcept(SLUG);

export const metadata: Metadata = {
  title: concept.title,
  description: concept.tagline,
};

const link = "underline underline-offset-4 hover:text-flow-primary";

function Show({ run, children }: { run: Run; children: React.ReactNode }) {
  return <ShowMeElection action={{ type: "setVariant", variant: run, play: true }}>{children}</ShowMeElection>;
}

export default function ZooKeeperPage() {
  return (
    <ConceptPage slug={SLUG}>
      <ElectionProvider>
        <blockquote className="max-w-2xl border-l-2 pl-4 text-muted-foreground">
          <p className="text-pretty">“The hardest problem in distributed systems is getting several machines to agree on one small fact.”</p>
          <p className="mt-2 text-sm italic text-pretty">
            ZooKeeper’s whole pitch: don’t solve that yourself. Solve it once, in one service, and let everything else ask.
          </p>
        </blockquote>

        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div className="lg:order-2">
            <StickySim>
              <ElectionSim />
            </StickySim>
          </div>

          <div className="space-y-14 lg:order-1">
            <Section id="what-it-is" title="An agreement service, not a database">
              <p>
                <strong>Apache ZooKeeper is a small, strongly consistent, replicated store for coordination metadata</strong>: the handful
                of facts every distributed system needs its nodes to agree on.
              </p>
              <CodeBlock language="text" code={FACTS} />
              <p>
                It looks like a tiny filesystem, a tree of paths each holding a small blob, replicated across an odd number of servers (an{" "}
                <strong>ensemble</strong>) that agree through a consensus protocol.
              </p>
              <p>
                Every distributed system needs agreement on those facts, and hand-rolling it (heartbeats, timeouts, a vote, a tiebreak) is
                easy to get subtly wrong. The failure mode is the worst there is: <strong>split brain</strong>, two nodes each believing
                they lead and both writing. ZooKeeper solves it once, correctly, and everything else asks.
              </p>
              <Analogy items={RECEPTION_ANALOGY} />
            </Section>

            <Section id="znodes" title="Znodes, sessions and watches">
              <p>
                The tree holds <strong>znodes</strong> addressed like paths (<code>/app/leader</code>). Each holds a small payload, capped
                at 1 MB by default, usually a few bytes: a hostname, a port, a JSON stub.
              </p>
              <DataTable columns={["Type", "Behaviour"]} rows={ZNODE_TYPES} />
              <p>
                <strong>Ephemeral and sequential together</strong> mean “I’m alive, and I got here Nth”, cleaned up when you die: no reaper
                job, no stuck locks from a crashed process.
              </p>
              <SubHeading>Sessions: how liveness is detected</SubHeading>
              <p>
                A client opens a <strong>session</strong> and heartbeats. Miss heartbeats for longer than the session timeout and ZooKeeper
                expires the session and <strong>deletes every ephemeral node it created</strong>. What matters is not whether your process
                is alive but whether your session is: a long GC pause or a network hiccup can expire a perfectly healthy process’s session.
              </p>
              <SubHeading>Watches: notification, not data</SubHeading>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>One-shot, classically:</strong> a standard watch fires once and must be re-registered. Since 3.6,{" "}
                    <code>addWatch</code> can set persistent watches that keep firing.
                  </>,
                  <>
                    <strong>They say that something changed, not what:</strong> you re-read to find out.
                  </>,
                  <>
                    <strong>There’s a gap</strong> between the notification and your re-read, in which the value can change again.
                  </>,
                ]}
              />
              <SubHeading>Writes are linearizable; reads are not</SubHeading>
              <p>
                <strong>Writes</strong> go through the ensemble’s leader, are broadcast with ZAB, and commit once a quorum acknowledges:
                linearizable and totally ordered. <strong>Reads</strong> are answered locally by whichever server the client is connected
                to, with no quorum: fast, but possibly <strong>stale</strong>. Call <code>sync()</code> first when a read must reflect all
                earlier writes. So adding servers makes reads faster and writes slower; it’s built for read-heavy coordination, not
                throughput.
              </p>
            </Section>

            <Section id="election" title="Leader election, concretely">
              <DataTable columns={["Recipe", "Mechanism"]} rows={RECIPES} />
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>1.</strong> Every candidate creates an <strong>ephemeral sequential</strong> znode under <code>/election/</code>.
                  </>,
                  <>
                    <strong>2.</strong> Whoever holds the <strong>lowest number</strong> leads.
                  </>,
                  <>
                    <strong>3.</strong> Everyone else watches <strong>only their immediate predecessor</strong>, not the parent.
                  </>,
                  <>
                    <strong>4.</strong> When the leader dies, its session ends, its znode disappears by itself, and only the next in line is
                    notified.
                  </>,
                ]}
              />
              <p>
                Step 3 matters: watching the parent wakes all N−1 followers on every change, the <strong>herd effect</strong>; watching your
                predecessor wakes exactly one.
              </p>
              <div className="flex flex-wrap gap-2">
                <Show run="crash">Show me: the leader crashes</Show>
              </div>
              <p>
                Use a library, not the raw API: <strong>Apache Curator</strong> implements the recipes with the retry and session-expiry
                handling that hand-rolled versions get wrong.
              </p>
              <CodeBlock language="kotlin" code={CURATOR_CODE} />
            </Section>

            <Section id="partition" title="During a network partition">
              <p>
                An ensemble of N servers needs <strong>more than N/2</strong> to agree. Because a majority is required,{" "}
                <strong>at most one side of any partition can have one</strong>: two disjoint groups can’t both hold more than half. That
                single fact is what makes split brain impossible.
              </p>
              <DataTable columns={["Ensemble", "Quorum", "Failures tolerated"]} rows={QUORUM_SIZES} />
              <CodeBlock language="text" caption="A 5-server ensemble split 3 / 2" code={SIDES} />
              <QuorumSplit />
              <p>
                The minority side doesn’t guess; it stops. That’s CP in the{" "}
                <Link href="/concepts/cap-theorem/" className={link}>
                  CAP theorem
                </Link>{" "}
                made concrete. An application doesn’t decide where to write either: the election winner writes its address into{" "}
                <code>/app/leader</code>, everyone else watches it, and a leader whose session expires must{" "}
                <strong>stop acting as leader at once</strong>, however healthy it feels.
              </p>
            </Section>

            <Section id="fencing" title="The part almost everyone gets wrong: fencing tokens">
              <p>A lock alone isn’t enough for safety:</p>
              <CodeBlock language="text" code={FENCING_FAILURE} />
              <p>
                Both wrote. The lock service did nothing wrong; A was frozen and couldn’t know. The fix is a <strong>fencing token</strong>:
                every acquisition hands out an increasing number (the znode’s sequence number or ZooKeeper’s zxid), the writer sends it with
                every write, and <strong>the resource rejects any token lower than the highest it has seen</strong>.
              </p>
              <div className="flex flex-wrap gap-2">
                <Show run="gc-pause">Show me: a GC pause, no fencing</Show>
                <Show run="fenced">Show me: the same, fenced</Show>
              </div>
              <CodeBlock language="kotlin" code={FENCING_CODE} />
              <Callout emphasis>Without fencing, a lock is a strong hint. With fencing, it’s a guarantee, but only if the resource can check the token.</Callout>
            </Section>
          </div>
        </div>

        <div className="max-w-3xl space-y-14">
          <Section id="not-for" title="What ZooKeeper is not">
            <DataTable columns={["Not", "Because"]} rows={NOT_FOR} />
            <p>
              Use it to <em>decide</em> things occasionally (who leads, what the config is), then cache the answer and keep serving. A system
              that consults it on every request inherits its availability as a hard ceiling.
            </p>
          </Section>

          <Section id="used-by" title="Where it’s used, and what replaced it">
            <DataTable columns={["System", "Use"]} rows={USED_BY} />
            <p>
              Kafka has moved <strong>off</strong> ZooKeeper to <strong>KRaft</strong>, its own built-in Raft quorum: introduced in 2.8,
              production-ready in 3.3, and the only option from Kafka 4.0. That’s the trend: systems embedding a consensus module rather than
              running a separate ensemble.
            </p>
            <DataTable columns={["Option", "Consensus", "Notes"]} rows={ALTERNATIVES} />
          </Section>
        </div>

        <Section id="how-to-decide" title="How to decide">
          <SubHeading>Do you need a coordination service at all?</SubHeading>
          <DecisionTable options={NEED_OPTIONS} rows={NEED_ROWS} />
          <p className="max-w-3xl">
            The most common mistake is reaching for one too early: if everything shares one database, a row lock or a unique constraint gives
            you mutual exclusion with no new infrastructure.
          </p>
          <SubHeading>Which one?</SubHeading>
          <DecisionTable options={WHICH_OPTIONS} rows={WHICH_ROWS} />
        </Section>

        <div className="max-w-3xl space-y-14">
          <Section id="mistakes" title="Common mistakes">
            <DataTable columns={["Mistake", "What goes wrong"]} rows={MISTAKES} />
          </Section>

          <Section id="connections" title="Where this connects">
            <BulletList
              spacing="relaxed"
              items={[
                <>
                  The{" "}
                  <Link href="/concepts/cap-theorem/" className={link}>
                    CAP theorem
                  </Link>
                  : ZooKeeper is the canonical CP system.
                </>,
                <>
                  <Link href="/concepts/database-scaling/" className={link}>
                    Replication and sharding
                  </Link>
                  : the shard map and failover decisions a coordination service usually arbitrates.
                </>,
                <>
                  <Link href="/concepts/consistent-hashing/" className={link}>
                    Consistent hashing
                  </Link>
                  : the ring still needs an agreed list of nodes, which is what ZooKeeper provides.
                </>,
                <>
                  <Link href="/concepts/distributed-transactions/" className={link}>
                    Distributed transactions
                  </Link>
                  : leases, stale publishers and fencing tokens for work claimed from a database.
                </>,
              ]}
            />
          </Section>

          <Section id="key-takeaways" title="Key takeaways">
            <Takeaways items={TAKEAWAYS} />
          </Section>
        </div>
      </ElectionProvider>
    </ConceptPage>
  );
}

import type { Metadata } from "next";
import Link from "@/components/navigation-link";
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
import { TermList } from "@/components/concept/term-list";
import { CapSim } from "@/components/sims/cap/cap-sim";
import { ConflictResolver } from "@/components/sims/cap/conflict-resolver";
import { ConsistencyLadder } from "@/components/sims/cap/consistency-ladder";
import { PacelcGrid } from "@/components/sims/cap/pacelc-grid";
import { PacelcLatency } from "@/components/sims/cap/pacelc-latency";
import { ReplicationVsSharding } from "@/components/sims/cap/replication-vs-sharding";
import { SessionGuarantees } from "@/components/sims/cap/session-guarantees";
import { ShardGroups } from "@/components/sims/cap/shard-groups";
import { CapProvider, ShowMeButton } from "@/components/sims/cap/store";
import { TimeoutDial } from "@/components/sims/cap/timeout-dial";
import { FlowChain } from "@/components/viz/flow-chain";
import { StickySim } from "@/components/viz/sticky-sim";
import { PUBLISHED } from "@/lib/concepts";
import { conceptMetadata } from "@/lib/metadata";
import {
  AP,
  BANK_BRANCHES,
  CAP_CONDITIONAL,
  CAP_PROPERTIES,
  CONFLICT_RULES,
  COORDINATION_COST,
  CP,
  CP_AP_DECISION,
  CP_AP_ROWS,
  CP_AP_WORKED,
  EC,
  EL,
  EL_EC_DECISION,
  EVENTUAL,
  LEVEL_DECISION,
  ODD_ONE_OUT_ROWS,
  PACELC_ELSE,
  PACELC_PARTITION,
  PARTITION_CAUSES,
  PER_OPERATION_KNOBS,
  PER_SHARD,
  PITFALLS,
  REPLICATION_SHARDING_ROWS,
  RTT_ROWS,
  SESSION,
  STORM,
  STRONG,
  TAKEAWAYS,
  THREE_CS,
  US_EUROPE_LINK,
  WHY_IT_MATTERS,
} from "./content";

const SLUG = "cap-theorem";

export const metadata: Metadata = conceptMetadata(SLUG);

export default function CapTheoremPage() {
  const sagaPublished = PUBLISHED.has("saga-pattern");
  return (
    <ConceptPage slug={SLUG}>
      <CapProvider>
        <blockquote className="max-w-2xl border-l-2 pl-4 text-muted-foreground">
          <p className="text-pretty">
            “The ‘2 of 3’ formulation was always misleading because it tended to oversimplify the tensions among
            properties.” <span className="text-sm">(Eric Brewer, CAP Twelve Years Later, 2012)</span>
          </p>
          <p className="mt-2 text-sm italic text-pretty">
            From the author of the theorem itself, which is why the useful question is “what happens during a
            partition?”, not “pick two”.
          </p>
        </blockquote>

        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div className="lg:order-2">
            <StickySim>
              <CapSim />
            </StickySim>
          </div>

          <div className="space-y-14 lg:order-1">
            <Section id="what-it-says" title="What CAP says">
              <p>
                CAP theorem says a distributed data system can only guarantee <strong>two out of three</strong>{" "}
                properties at the same time, whenever a network partition occurs:
              </p>
              <TermList items={CAP_PROPERTIES} />
              <p>
                The catch: <strong>partitions will happen</strong>. Cables get cut, switches fail, cross-region links
                drop. So P isn’t really optional in a real distributed system: the actual choice you’re making is{" "}
                <strong>C vs A when a partition occurs</strong>.
              </p>
              <p>
                The sim is a five-replica cluster where every pair of replicas is linked. Write on one replica and the
                value reaches every replica it can reach. Cut links to split it, then write and read on either side.
              </p>
            </Section>

            <Section id="partition" title="What “a network partition occurs” means">
              <p>
                A <strong>network partition</strong> is when nodes in a distributed system can’t communicate with each
                other because of a network failure, even though each node is individually still up and running.
                Nothing crashed: the nodes are alive, just cut off from each other. That’s different from a node
                failure, where one of the machines actually went down.
              </p>
              <p>
                <strong>Real-life example:</strong> a company runs a database cluster with one node in a US data
                center and a replica in a Europe data center, kept in sync over the internet link between them. The
                undersea fibre between the US and Europe goes down, or gets congested enough to time out. Both data
                centers are still powered on and serving traffic locally, but they can no longer talk to each other.
              </p>
              <FlowChain label="Two healthy groups split by a broken link" steps={US_EUROPE_LINK} />
              <p>
                Two healthy groups of nodes, split apart by a broken link, each left to decide on its own whether to
                keep answering with what it has, or to stop and wait until the link is restored. Other common causes:
              </p>
              <BulletList spacing="relaxed" items={PARTITION_CAUSES} />
            </Section>

            <Section id="analogy" title="A real-life analogy">
              <Analogy intro="You walk into Branch A and withdraw $100." items={BANK_BRANCHES} />
              <p>
                You can’t have both “always answer” and “always correct” while the phone line is down. That’s the whole
                theorem in one scenario. Try both in the sim:
              </p>
              <div className="flex flex-wrap gap-2">
                <ShowMeButton action={{ type: "preset", preset: "cp-split" }}>Show me: CP refuses on the minority side</ShowMeButton>
                <ShowMeButton action={{ type: "preset", preset: "ap-split" }}>Show me: AP answers with a stale value</ShowMeButton>
              </div>
              <p>
                In CP mode, R1 and R2 can only reach 2 of 5 replicas, short of the 3 a quorum needs, so they refuse
                reads and writes; R3–R5 still have a majority and keep working. In AP mode, both sides keep accepting
                writes, so R2 answers with <code>v2</code> while the other side already holds <code>v3</code>.
              </p>
            </Section>

            <Section id="p-is-different" title="Why P is the odd one out">
              <p>
                “Pick 2 of 3” invites you to treat C, A and P as three items on one menu. They aren’t the same kind of
                thing:
              </p>
              <DataTable caption="What each letter describes" columns={["", "What it describes", "Who decides it"]} rows={ODD_ONE_OUT_ROWS} />
              <p>
                C and A are policies. P is weather. The formal statement (Gilbert &amp; Lynch, 2002, who turned
                Brewer’s conjecture into a proof) is that{" "}
                <em>the network is allowed to lose arbitrarily many messages sent from one node to another</em>: a
                description of the environment, not a feature you build. No amount of code prevents an undersea fibre
                being cut, a top-of-rack switch dying, a firewall rule being fat-fingered, or a 4-second GC pause
                making a healthy node indistinguishable from a gone one. So CAP is not a menu, it’s a{" "}
                <strong>conditional</strong>:
              </p>
              <CodeBlock language="pseudocode" caption="CAP as a conditional" code={CAP_CONDITIONAL} />

              <SubHeading>“Tolerance” means handling a partition, not avoiding one</SubHeading>
              <p>
                Both CP and AP systems <strong>are</strong> partition tolerant. Neither gives up P; they tolerate
                partitions differently:
              </p>
              <TermList
                columns={2}
                items={[
                  { term: "CP tolerates it by", detail: "refusing service on the minority side, preserving correctness." },
                  { term: "AP tolerates it by", detail: "serving on both sides, sacrificing correctness." },
                ]}
              />
              <p>
                A system that genuinely lacks partition tolerance is one that corrupts data or falls over when the
                network splits. That isn’t a design choice; it’s an unhandled case.
              </p>

              <SubHeading>Which makes “CA” a category error</SubHeading>
              <p>
                “We’re a CA system” decodes to <em>“we have decided partitions will not happen”</em>: not a decision but
                a forecast, and the first of the classic fallacies of distributed computing (“the network is
                reliable”). The only honest CA system is one with <strong>no network between nodes</strong>: a single
                machine, which cannot partition from itself. Add a second node that must coordinate and P is imposed on
                you whether or not you planned for it.
              </p>
              <Analogy intro="Extending the branch analogy:" items={STORM} />
            </Section>

            <Section id="cp-vs-ap" title="CP vs AP in practice">
              <DataTable
                caption="CP, AP and CA during a partition"
                columns={["Choice", "Behaviour during a partition", "Example systems"]}
                rows={CP_AP_ROWS}
              />
              <p>
                After an AP partition, the two sides have to be reconciled. Restoring the links doesn’t do it by itself;
                something has to copy data across and pick a winner. The sim’s <strong>Heal</strong> does that with last
                write wins: the highest timestamp survives, and a write the winner never saw is silently overwritten.
              </p>
              <ShowMeButton action={{ type: "preset", preset: "ap-heal" }}>Show me: heal after an AP split</ShowMeButton>
              <p>
                Heal a CP split instead and nothing is lost: the minority never accepted a write, so
                anything overwritten is an old value the majority had already superseded.
              </p>
            </Section>
          </div>
        </div>

        <Section id="how-to-decide" title="How to decide: CP or AP for your system?">
          <p className="max-w-3xl">
            Ask these questions about the system’s requirements. The more answers land on one side, the stronger the
            case for it.
          </p>
          <DecisionTable options={[CP, AP]} rows={CP_AP_DECISION} />
          <div className="max-w-3xl space-y-3">
            <SubHeading>Worked examples</SubHeading>
            <TermList items={CP_AP_WORKED} columns={2} />
          </div>
        </Section>

        <div className="max-w-3xl space-y-14">
          <Section id="replication-vs-sharding" title="Does CAP apply to replication or to sharding?">
            <p>
              <strong>Replication.</strong> CAP’s dilemma exists only when{" "}
              <strong>the same data item lives on more than one node</strong>. That is the definition of replication,
              and Gilbert &amp; Lynch’s proof is stated over a single replicated register.
            </p>
            <ReplicationVsSharding />
            <DataTable
              caption="Replication vs sharding during a partition"
              columns={["", "Replication", "Sharding (on its own)"]}
              rows={REPLICATION_SHARDING_ROWS}
            />
            <p>
              With sharding alone there is no C-vs-A <em>choice</em> to make. You don’t get to “pick availability”,
              because there is no second copy that could answer. A partition just removes a slice of the keyspace:{" "}
              <strong>partial unavailability, not inconsistency.</strong>
            </p>

            <SubHeading>Real systems are both, so CAP applies per replica group</SubHeading>
            <p>
              Production clusters shard <em>and</em> replicate: each shard is its own replicated group with its own
              leader and failover. So the CAP choice is made <strong>independently, per shard</strong>:
            </p>
            <CodeBlock language="text" caption="One partition, three shards" code={PER_SHARD} />
            <ShardGroups />
            <p>Two practical consequences that “is the database CP or AP?” hides:</p>
            <BulletList
              spacing="relaxed"
              items={[
                <>
                  <strong>Availability is per-key, not global.</strong> A CP system in a partition isn’t “down”: it’s
                  refusing writes for the affected key ranges while the rest of the cluster is fine. Your error rate
                  goes to a few percent, not 100%.
                </>,
                <>
                  <strong>Sharding narrows the blast radius but widens the exposure.</strong> Each incident touches a
                  smaller fraction of the data, yet more nodes and links mean a higher chance that <em>some</em> shard
                  is affected at any moment.
                </>,
              ]}
            />

            <SubHeading>What sharding’s own consistency problem actually is</SubHeading>
            <p>
              Sharding does create a correctness problem, but it is <strong>not</strong> CAP. It’s{" "}
              <strong>atomicity across shards</strong>: a transaction touching shard A and shard C can’t be made atomic
              by either shard alone. That’s the <strong>A of ACID</strong>, not the A of CAP, and CAP’s single-item
              model has nothing to say about it. The tools there are two-phase commit or{" "}
              {sagaPublished ? (
                <Link href="/concepts/saga-pattern/" className="underline underline-offset-4 hover:text-flow-primary">
                  sagas with compensating transactions
                </Link>
              ) : (
                "sagas with compensating transactions"
              )}
              .
            </p>
            <Callout tone="side">
              Two-phase commit <em>does</em> have a CAP-flavoured failure: a partition between the coordinator and the
              participants leaves locks held while everyone waits, trading availability for correctness. But that’s
              multi-object atomicity, not the single-register question CAP models.
            </Callout>

            <SubHeading>One more place CAP hides in a sharded system</SubHeading>
            <p>
              The routing layer, the map of which shard owns which keys, is itself <strong>replicated state</strong>, so
              CAP applies to it. That’s usually where a sharded system makes its most deliberate CP choice: MongoDB’s
              config servers, Vitess’s topology in etcd, Kafka’s controller metadata. If clients disagreed about which
              shard owned a key during a partition, they’d write the same key to two different shards: exactly the
              divergence sharding was supposed to make impossible.
            </p>
            <Callout emphasis>
              CAP is a replication theorem. Sharding decides <em>how much</em> of your data a partition can affect;
              replication decides <em>what happens</em> to the affected part.
            </Callout>
          </Section>

          <Section id="pacelc" title="What if there is no partition? PACELC">
            <p>
              CAP is a statement about <strong>one specific moment</strong>: a partition. Partitions are rare: most
              systems spend well over 99.9% of their life with a healthy network. CAP’s answer for that time is
              “nothing”: with no partition you may have both C and A. But that is not the same as “no trade-off
              exists”. There is still one, and you pay it on <strong>every single request</strong>:
            </p>
            <CodeBlock language="text" caption="Why consistency is never free" code={COORDINATION_COST} />
            <p>
              <strong>PACELC</strong> (Daniel Abadi, 2010) extends CAP to say this explicitly:{" "}
              <em>
                if <strong>P</strong>artition, then <strong>A</strong>vailability vs <strong>C</strong>onsistency;{" "}
                <strong>E</strong>lse, <strong>L</strong>atency vs <strong>C</strong>onsistency.
              </em>
            </p>
            <div className="space-y-2">
              <FlowChain label="PACELC: if partition" steps={PACELC_PARTITION} />
              <FlowChain label="PACELC: else" steps={PACELC_ELSE} />
            </div>

            <SubHeading>Why consistency costs latency on a perfectly healthy network</SubHeading>
            <p>
              To guarantee a read sees the latest write, the system must confirm with other nodes before answering: a
              quorum acknowledgement, or a round trip to the leader. That confirmation is a network hop, and hops have a
              floor set by physics:
            </p>
            <DataTable caption="Typical round trips" columns={["Path", "Typical round trip"]} rows={RTT_ROWS} />
            <p>
              So a globally-replicated database configured for strong consistency makes{" "}
              <strong>every write wait for a distant region to answer</strong>, even when nothing is wrong. Relax it
              (acknowledge locally, replicate asynchronously, read the nearest replica) and the same write completes in
              a millisecond, at the cost of a staleness window. Nothing failed; you simply chose L over C.
            </p>
            <PacelcLatency />

            <SubHeading>The four PACELC classes</SubHeading>
            <PacelcGrid />
            <p>
              MongoDB moved classes when its defaults changed. Abadi’s original PACELC paper (2012) put it in PA/EC:
              with the old <code>w: 1</code> default a primary acknowledged writes alone, and a primary cut off from the
              majority could keep acknowledging writes that were rolled back after failover, so availability won. Since
              5.0 the default is <code>w: majority</code> and a primary that loses the majority steps down, which makes
              the default configuration PC/EC, and CP in the table above.
            </p>
            <p>
              CP/AP is only half a description. Two databases can both be “CP” and behave completely differently day to
              day, because one waits for a global quorum on every write and the other doesn’t.
            </p>

            <SubHeading>Why the E branch matters more in practice</SubHeading>
            <p>
              The P branch governs an event that might happen twice a year. The E branch governs{" "}
              <strong>every request your system will ever serve</strong>. Teams routinely spend a design review arguing
              CP vs AP and then ship a system whose actual problem is that each write waits 200 ms for a cross-ocean
              acknowledgement.
            </p>
            <Callout emphasis>CAP decides how you fail; PACELC’s E decides how you feel.</Callout>

            <SubHeading>The boundary is fuzzier than the diagram suggests</SubHeading>
            <p>
              No signal announces a partition. A node can’t tell “the other side is unreachable” from “the other side
              is slow”, so in practice a partition is <em>defined</em> as{" "}
              <strong>“didn’t respond within timeout T”</strong>. Your timeout configuration is where the CAP choice is
              actually made.
            </p>
            <TimeoutDial />
            <p>
              Set it aggressively and ordinary slowness (a long GC pause, a congested link, a noisy neighbour) is
              classified as a partition, and your CP system starts refusing perfectly serviceable requests. Set it
              generously and genuine partitions go undetected for longer, so an AP system serves stale data for longer
              than intended. The theory presents a clean binary; operations gets a dial with no correct setting.
            </p>

            <SubHeading>While we’re clearing up definitions</SubHeading>
            <p>Two things CAP is routinely misread as saying:</p>
            <BulletList
              spacing="relaxed"
              items={[
                <>
                  <strong>CAP’s “C” is linearizability</strong>, not the C in ACID. A single-node Postgres enforcing
                  foreign keys is “consistent” in the ACID sense, and the CAP theorem has nothing to say about it.
                </>,
                <>
                  <strong>CAP’s “A” is absolute</strong>: <em>every</em> non-failing node answers <em>every</em>{" "}
                  request. Real-world availability is a percentage in an SLA. That’s why “CP” doesn’t mean “often
                  down”: etcd and ZooKeeper are CP and still run at four or five nines, because the partitions that
                  would make them refuse requests are rare.
                </>,
              ]}
            />
          </Section>
        </div>

        <Section id="el-or-ec" title="How to decide: EL or EC when the network is healthy?">
          <DecisionTable options={[EC, EL]} rows={EL_EC_DECISION} />
          <div className="max-w-3xl">
            <Callout>
              <strong>The useful reframing:</strong> consistency is rarely a system-wide setting. Most real applications
              are EC on a small number of paths (payment, inventory, auth) and EL everywhere else (feeds, search,
              recommendations, counters), which is exactly why databases expose per-query consistency levels rather
              than one global switch.
            </Callout>
          </div>
        </Section>

        <div className="max-w-3xl space-y-14">
          <Section id="eventual-consistency" title="Eventual consistency: what giving up “C” leaves you">
            <p>
              <strong>Eventual consistency:</strong> if no new writes are made to a data item, all replicas eventually
              converge on the same value. It is <strong>the consistency model of the AP branch</strong>. When an AP
              system keeps answering on both sides of a partition, the two sides diverge; eventual consistency is the
              promise that they’ll reconcile once the partition heals. Choosing A doesn’t discard consistency, it{" "}
              <em>downgrades</em> it.
            </p>
            <p>Read the definition closely and notice how little it promises:</p>
            <BulletList
              spacing="relaxed"
              items={[
                <>
                  <strong>“Eventually”</strong> has <strong>no bound</strong>. In practice convergence takes
                  milliseconds; the guarantee permits hours.
                </>,
                <>
                  <strong>“If no new writes”</strong>: on a continuously-written key, the precondition never holds.
                </>,
                <>
                  It says <strong>nothing about what you read in the meantime</strong>. Plain eventual consistency
                  permits a read to return a value older than one you already saw.
                </>,
              ]}
            />
            <p>That last point is why raw eventual consistency is rarely what a product actually ships.</p>

            <SubHeading>CAP’s “C” is a binary; reality is a ladder</SubHeading>
            <p>
              CAP models consistency as one thing (linearizability) that you either have or don’t. Real systems pick a
              rung:
            </p>
            <ConsistencyLadder />
            <p>
              <strong>Causal consistency</strong> is the interesting theoretical ceiling: a well-known result (Mahajan,
              Alvisi &amp; Dahlin, 2011) is that causal consistency is essentially the strongest model achievable by a
              system that stays available during a partition. If you want to remain available, causal is as good as it
              gets: you cannot have linearizability <em>and</em> availability, which is CAP restated.
            </p>
            <p>
              <strong>Session guarantees</strong> are what users actually perceive. Terry et al. (1994) defined four
              (read-your-writes, monotonic reads, monotonic writes and writes-follow-reads); the three below are the anomalies
              users notice most under replication lag. Consistent prefix comes from Terry’s later work (2013) rather than the
              original four:
            </p>
            <SessionGuarantees />
            <p>
              An “eventually consistent” store plus session guarantees feels correct to a single user even while
              replicas disagree globally. That combination, not raw eventual consistency, is what most large systems
              run.
            </p>

            <SubHeading>Convergence isn’t automatic: something must resolve conflicts</SubHeading>
            <p>
              “Eventually converge” begs the question <em>converge on what?</em> Two replicas took different writes for
              the same key; someone must decide the winner:
            </p>
            <TermList items={CONFLICT_RULES} />
            <ConflictResolver />
            <Callout emphasis>Eventual consistency without a stated conflict-resolution rule isn’t a design; it’s a hope.</Callout>

            <SubHeading>It isn’t only about partitions</SubHeading>
            <p>
              Eventual consistency shows up just as often in PACELC’s <strong>E</strong> branch: a system that acks
              locally and replicates asynchronously is eventually consistent on a perfectly healthy network, purely to
              save latency (the EL bar in the latency visual above). Most “eventually consistent” behaviour users hit
              has nothing to do with a partition; it’s async replication doing its normal job.
            </p>
          </Section>
        </div>

        <Section id="which-level" title="Which level should this operation use?">
          <DecisionTable options={[STRONG, SESSION, EVENTUAL]} rows={LEVEL_DECISION} />
          <div className="max-w-3xl space-y-4">
            <p>
              <strong>The practical shape:</strong> consistency is chosen per operation, not per database. That
              per-request granularity exists precisely because one application contains both a payment path and a like
              counter:
            </p>
            <TermList items={PER_OPERATION_KNOBS} />
          </div>
        </Section>

        <div className="max-w-3xl space-y-14">
          <Section id="three-cs" title="Three different “C”s worth keeping apart">
            <DataTable caption="Three meanings of consistency" columns={["Term", "Means"]} rows={THREE_CS} />
            <p>
              A single-node Postgres is ACID-consistent and CAP has nothing to say about it. A Cassandra cluster can be
              eventually consistent while enforcing no invariants at all. Same word, three unrelated claims.
            </p>
          </Section>

          <Section id="why-it-matters" title="Why it matters">
            <TermList items={WHY_IT_MATTERS} />
          </Section>

          <Section id="mistakes" title="Common mistakes">
            <p>
              The misreadings of the theorem itself (<a href="#p-is-different" className="underline underline-offset-4 hover:text-flow-primary">“CA” systems</a>,{" "}
              <a href="#three-cs" className="underline underline-offset-4 hover:text-flow-primary">the three Cs</a>) are covered above. These are the
              mistakes that reach production:
            </p>
            <PitfallList items={PITFALLS} />
          </Section>

          <Section id="key-takeaways" title="Key takeaways">
            <Takeaways items={TAKEAWAYS} />
          </Section>
        </div>
      </CapProvider>
    </ConceptPage>
  );
}

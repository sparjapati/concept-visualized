import type { Metadata } from "next";
import Link from "next/link";
import { Analogy } from "@/components/concept/analogy";
import { BulletList } from "@/components/concept/bullet-list";
import { Callout } from "@/components/concept/callout";
import { CodeBlock } from "@/components/concept/code-block";
import { ConceptPage } from "@/components/concept/concept-page";
import { DataTable } from "@/components/concept/data-table";
import { DecisionTable } from "@/components/concept/decision-table";
import { InfoCard, InfoCardGrid } from "@/components/concept/info-card";
import { PitfallList } from "@/components/concept/pitfall-list";
import { Section } from "@/components/concept/section";
import { SubHeading } from "@/components/concept/sub-heading";
import { Takeaways } from "@/components/concept/takeaways";
import { TermList } from "@/components/concept/term-list";
import { GossipSim } from "@/components/sims/gossip-heartbeats-clocks/gossip-sim";
import { GossipClocksProvider, ShowMeGossip } from "@/components/sims/gossip-heartbeats-clocks/store";
import { FlowChain } from "@/components/viz/flow-chain";
import { StickySim } from "@/components/viz/sticky-sim";
import { getConcept } from "@/lib/concepts";
import {
  AKKA_CONF,
  CHAIN_ROWS,
  CLOCK_PROBLEMS,
  FD_DECIDE,
  FD_OPTIONS,
  FD_PROPERTIES,
  GOSSIP_TERMS,
  GOSSIP_USERS,
  HLC_RULES,
  INTERVIEW_ROWS,
  LAMPORT_RULES,
  MEMBERLIST_ROWS,
  MONOTONIC_KOTLIN,
  OFFICE_ANALOGY,
  ORDER_DECIDE,
  ORDER_OPTIONS,
  PHI_KOTLIN,
  PITFALLS,
  SWIM_STEPS,
  TAKEAWAYS,
  VECTOR_KOTLIN,
} from "./content";

const SLUG = "gossip-heartbeats-clocks";
const concept = getConcept(SLUG);

export const metadata: Metadata = {
  title: concept.title,
  description: concept.tagline,
};

const link = "underline underline-offset-4 hover:text-flow-primary";
const ext = { target: "_blank", rel: "noreferrer", className: link } as const;

function Row({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap gap-2">{children}</div>;
}

/** A link to a published concept page. */
function P({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className={link}>
      {children}
    </Link>
  );
}

export default function GossipHeartbeatsClocksPage() {
  return (
    <ConceptPage slug={SLUG}>
      <GossipClocksProvider>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div className="lg:order-2">
            <StickySim>
              <GossipSim />
            </StickySim>
          </div>

          <div className="space-y-14 lg:order-1">
            <Section id="the-problem" title="Three problems with no one in charge">
              <p>
                A cluster of peers, such as a Cassandra ring or a fleet of Consul agents, has no master that knows everything. Every node
                has to answer three questions for itself: <strong>who is alive</strong> (failure detection), <strong>how does news reach
                everyone</strong> (dissemination), and <strong>which of two events came first</strong> (ordering). Each has an obvious
                answer that breaks at scale or under real networks, and a better one that replaced it.
              </p>
              <p>
                The root difficulty is the same for all three: messages take an unknown time, and each machine’s clock is its own. A node
                that hasn’t replied might be dead, or slow, or behind a broken link; a timestamp from another machine might be seconds off.
                The sim shows each problem in its own mode.
              </p>
              <Analogy items={OFFICE_ANALOGY} />
            </Section>

            <Section id="failure-detection" title="Detecting failures: from a central monitor to timeouts">
              <p>
                A failure detector can never be certain, because in an asynchronous network a crashed node and a very slow one send the
                same thing: nothing. Chandra and Toueg (1996) framed detectors by two properties that pull against each other, and SWIM
                adds two practical ones:
              </p>
              <TermList items={FD_PROPERTIES} />
              <SubHeading>The successor chain</SubHeading>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>A central monitor</strong> pings every node. Its limitation: it is a single point of failure, its load grows
                    with n, and its view of the network is the only one. A link problem near the monitor makes healthy nodes look dead.
                  </>,
                  <>
                    <strong>All-to-all heartbeats</strong> remove the single point: every node sends a heartbeat to every other, and each
                    decides for itself. Their limitation is cost: n(n − 1) messages per interval, so 1,000 nodes at one heartbeat a second
                    send about a million messages a second.
                  </>,
                  <>
                    Either way, the verdict comes from a <strong>fixed timeout</strong>: silent for T means dead. One number can’t fit
                    every network. Too short and a garbage-collection pause or a network blip produces <strong>false positives</strong>,
                    and each triggers failover, rebalancing and re-replication. Too long and real crashes go unnoticed while requests
                    time out against a dead node.
                  </>,
                ]}
              />
              <Row>
                <ShowMeGossip action={{ type: "demoFd", patch: { network: "jittery", timeoutMs: 2000 } }}>
                  Show me: a 2 s timeout on a jittery network
                </ShowMeGossip>
                <ShowMeGossip action={{ type: "demoFd", patch: { network: "calm", timeoutMs: 5000 }, fault: "crash" }}>
                  A 5 s timeout is slow to see a crash
                </ShowMeGossip>
              </Row>
              <DataTable columns={["Approach", "How", "Cost", "Limitation"]} rows={CHAIN_ROWS} />
            </Section>

            <Section id="phi-accrual" title="Phi accrual: suspicion instead of a yes/no timeout">
              <p>
                Hayashibara, Défago, Yared and Katayama (2004) replaced the binary verdict with a <strong>suspicion level</strong> that
                rises continuously with silence. Each node keeps a sliding window of the gaps between heartbeats from a peer, estimates
                their distribution, and asks: given how this peer usually behaves, how unlikely is it that a heartbeat is still on its
                way?
              </p>
              <Callout emphasis>
                φ = −log₁₀(1 − F(t)), where t is the time since the last heartbeat and F the distribution of past gaps. φ = 1 means a 10%
                chance the next heartbeat is still coming, φ = 2 means 1%, φ = 8 means 10⁻⁸.
              </Callout>
              <p>
                The application picks a threshold, so the trade-off becomes a probability instead of a time. A steady peer on a calm
                network is suspected quickly after it goes quiet, a peer with erratic gaps is given more room, and the threshold adapts as
                conditions change. In the sim, the same detector catches a crash in under 2 s on the calm network and in a few seconds on
                the jittery one, without the false alarms a 2 s timeout raises there.
              </p>
              <Row>
                <ShowMeGossip action={{ type: "demoFd", patch: { network: "calm", timeoutMs: 5000 }, fault: "crash" }}>
                  Show me: phi catches a crash first
                </ShowMeGossip>
                <ShowMeGossip action={{ type: "demoFd", patch: { network: "jittery", timeoutMs: 5000 }, fault: "crash" }}>
                  Same crash, jittery network
                </ShowMeGossip>
              </Row>
              <p>
                Phi is not magic. A detector that has only ever seen 1-second gaps finds a 3-second GC pause wildly unlikely and convicts:
                in the calm network the pause below is a false positive for phi and not for the 5 s timeout. That is why Akka adds an{" "}
                <code>acceptable-heartbeat-pause</code> (3 s by default) to the mean, and why SWIM adds a suspicion stage the node can
                refute.
              </p>
              <Row>
                <ShowMeGossip action={{ type: "demoFd", patch: { network: "calm", timeoutMs: 5000 }, fault: "gc" }}>
                  Show me: a 3 s GC pause
                </ShowMeGossip>
              </Row>
              <SubHeading>In Cassandra and Akka</SubHeading>
              <p>
                Cassandra runs “a variant of the Phi Accrual Failure Detector” on the heartbeat state it receives through gossip. Its
                code assumes exponentially distributed gaps, which simplifies φ to t / (mean × ln 10), and convicts above{" "}
                <code>phi_convict_threshold</code>, 8 by default (commented out in <code>cassandra.yaml</code>, which notes that most users
                should never need to change it). With a 1 s mean that is about 18 s of silence. Akka and its Apache-licensed fork Pekko use
                the normal distribution, as the sim does, with a fast logistic approximation of its CDF; Akka’s docs suggest raising the
                threshold to 12 on noisy cloud networks such as EC2.
              </p>
              <CodeBlock language="hocon" caption="Pekko / Akka failure detector defaults" code={AKKA_CONF} />
              <CodeBlock language="kotlin" caption="The idea in Kotlin (illustrative; normalCdf omitted)" code={PHI_KOTLIN} />
            </Section>

            <Section id="swim" title="SWIM: probing at random, and asking for a second opinion">
              <p>
                Phi accrual still needs heartbeats from every node to every node that judges it, so the message count stays high, and a
                verdict is one node’s opinion. Das, Gupta and Motivala’s <strong>SWIM</strong> (Scalable Weakly-consistent
                Infection-style process group Membership, 2002) separates detecting a failure from spreading the news:
              </p>
              <FlowChain steps={SWIM_STEPS} label="One SWIM protocol period" />
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>Random probing.</strong> Every protocol period each member pings one member chosen at random (the paper uses a
                    shuffled round-robin so every member is probed within a bounded time). Each node sends a constant number of messages
                    whatever the cluster size, and the expected detection time doesn’t grow with n.
                  </>,
                  <>
                    <strong>Indirect probes.</strong> If no ack arrives in time, the member asks <strong>k</strong> others to ping the
                    target for it (<code>ping-req</code>). One bad link between two nodes no longer gets a healthy node declared dead.
                  </>,
                  <>
                    <strong>Suspicion.</strong> A target that fails both is marked <em>suspect</em>, not dead, and the suspicion spreads.
                    The suspect, on hearing it, refutes by announcing itself alive with a higher <strong>incarnation number</strong>; if no
                    refutation arrives before the suspicion timeout, it is declared dead.
                  </>,
                  <>
                    <strong>Piggybacked dissemination.</strong> Membership updates (joined, suspect, alive, dead) ride on the ping and ack
                    messages already being sent, infection style, so spreading them costs no extra messages.
                  </>,
                ]}
              />
              <SubHeading>Lifeguard, and memberlist’s defaults</SubHeading>
              <p>
                HashiCorp’s <strong>memberlist</strong>, the library under Serf, Consul and Nomad, implements SWIM with extensions from
                the Lifeguard paper (Dadgar, Phillips and Currey, 2017). Their observation: SWIM’s false positives often come from the{" "}
                <em>observer</em> being slow (CPU starvation, a long GC), which then misses acks and accuses healthy nodes. Lifeguard adds
                local health awareness (a node that is missing acks backs off its own probe rate and timeouts), dynamic suspicion
                timeouts that start long and shrink as independent members confirm the suspicion, and a buddy system that tells the suspect
                first so it can refute sooner. In the paper’s tests, full Lifeguard cut false positives to about 1.5% of plain SWIM’s.
              </p>
              <DataTable caption="memberlist DefaultLANConfig" columns={["Setting", "Default", "Meaning"]} rows={MEMBERLIST_ROWS} />
              <SubHeading>Agreeing that a node is dead: Redis Cluster</SubHeading>
              <p>
                Redis Cluster shows the same two stages under different names. A node that has had a ping unanswered for longer than{" "}
                <code>cluster-node-timeout</code> flags the peer <code>PFAIL</code>, a purely local opinion. Gossip sections in pings and
                pongs carry those opinions around; when a node collects <code>PFAIL</code> or <code>FAIL</code> reports for a master from a
                majority of masters within twice the node timeout, it marks it <code>FAIL</code> and broadcasts that, and a replica can
                start a failover.
              </p>
            </Section>

            <Section id="gossip" title="Gossip: spreading news like an epidemic">
              <p>
                The obvious way to tell everyone something is to <strong>broadcast</strong> it: the node that knows sends it to all n − 1
                others. Its limitations are the same as the central monitor’s: one node does O(n) work, and if it fails halfway, some
                nodes never hear. Demers et al. at Xerox PARC (1987), keeping the Clearinghouse name service’s replicas in step, borrowed
                from epidemiology instead: every node periodically contacts a random peer and they exchange what they know.
              </p>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>Push</strong>: a node that knows the update sends it. Fast at first, slow at the end: when almost everyone
                    knows, most pushes land on nodes that already knew.
                  </>,
                  <>
                    <strong>Pull</strong>: every node asks a random peer what’s new. Slow at first, fast at the end: if a fraction p of
                    nodes still doesn’t know, after one more round only about p² doesn’t (Demers et al.).
                  </>,
                  <>
                    <strong>Push-pull</strong>: both in one exchange; the fastest, and what anti-entropy usually does.
                  </>,
                  <>
                    <strong>Fanout</strong>: how many peers each node contacts per round. A bigger fanout means fewer rounds and more
                    messages per round.
                  </>,
                ]}
              />
              <Row>
                <ShowMeGossip action={{ type: "demoGossip", patch: { n: 16, fanout: 1, style: "push" } }}>Show me: push, fanout 1</ShowMeGossip>
                <ShowMeGossip action={{ type: "demoGossip", patch: { n: 16, fanout: 1, style: "pull" } }}>Pull</ShowMeGossip>
                <ShowMeGossip action={{ type: "demoGossip", patch: { n: 16, fanout: 3, style: "pushpull" } }}>Push-pull, fanout 3</ShowMeGossip>
              </Row>
              <p>
                <strong>Why O(log n) rounds.</strong> While few nodes know, each informed node informs about one new node per round, so the
                informed count roughly doubles: log₂ n rounds to reach half the cluster. Finishing off the last few takes longer, because
                random contacts keep hitting nodes that already know. Pittel (1987) showed push with fanout 1 needs log₂ n + ln n + O(1)
                rounds: about 7 for 16 nodes and 17 for 1,000. The sim’s “avg rounds” tile runs 200 seeded rumours for the current settings;
                with 16 nodes it comes out at 7.3 for push, 6.0 for pull and 4.1 for push-pull at fanout 1, and 2.4 for push-pull at
                fanout 3.
              </p>
              <p>
                <strong>Convergence is probabilistic.</strong> Gossip doesn’t guarantee a deadline, only that the chance some node hasn’t
                heard falls exponentially with every extra round. Per-node load stays constant (fanout messages per round), the total
                traffic is O(n) per round, and no node is special, so losing any of them, or a third of them, only slows the spread.
              </p>
              <TermList items={GOSSIP_TERMS} />
              <p>
                Demers et al. found rumour mongering alone leaves a residue of nodes that never hear (around 20% in their simplest variant
                with k = 1, falling quickly as k grows), which is why systems pair a fast rumour with a slow anti-entropy sweep. Comparing
                whole data sets cheaply is what Merkle trees are for, covered in{" "}
                <P href="/concepts/consistency-and-quorums/#convergence">how replicas catch up</P>.
              </p>
            </Section>

            <Section id="gossip-in-practice" title="Gossip in real systems">
              <DataTable columns={["System", "What it gossips", "Notes"]} rows={GOSSIP_USERS} />
              <p>
                In Cassandra each node’s state carries a <strong>generation</strong>, a timestamp fixed when the node starts, and a{" "}
                <strong>version</strong>, a logical clock that increments roughly every second. A receiver keeps whichever state has the
                higher (generation, version), so a restarted node’s fresh state beats anything gossiped about its previous life. Seed nodes
                are only special at bootstrap: a joining node needs someone to contact first. <code>nodetool gossipinfo</code> prints
                what a node currently believes about every endpoint.
              </p>
              <p>
                Membership is a prerequisite for <P href="/concepts/consistent-hashing/">consistent hashing</P>: every node must agree on
                the ring to route a key. Gossip gives eventually consistent membership, which is enough for routing in an AP store; a CP
                system that needs everyone to agree at once (who is leader, who holds a lock) uses consensus instead (
                <P href="/concepts/raft-leader-election/">Raft</P>, <P href="/concepts/zookeeper/">ZooKeeper</P>).
              </p>
            </Section>

            <Section id="wall-clocks" title="Why you can’t order events by wall clock">
              <p>
                Gossip and heartbeats move state around; the next question is how to order updates that come from different machines. The
                obvious answer is to stamp each event with the time of day. Physical clocks make that unreliable:
              </p>
              <TermList items={CLOCK_PROBLEMS} />
              <p>
                The data-loss version is <strong>last-write-wins</strong> (LWW): keep the value with the highest timestamp. If one
                client’s clock runs behind, its write can lose to an older one; if two clients write at once, one acknowledged write
                vanishes. Cassandra uses LWW per cell; the quorum view of the problem is on{" "}
                <P href="/concepts/consistency-and-quorums/#overlap-is-not-enough">consistency and quorums</P>. In the sim, P2’s clock runs
                250 ms behind, so a message P1 sends is received, by P2’s clock, before it was sent.
              </p>
              <Row>
                <ShowMeGossip action={{ type: "demoClocks", script: "skew" }}>Show me: a receive stamped before its send</ShowMeGossip>
              </Row>
              <CodeBlock language="kotlin" caption="Durations need a monotonic clock" code={MONOTONIC_KOTLIN} />
            </Section>

            <Section id="lamport" title="Lamport clocks: order without real time">
              <p>
                Lamport’s 1978 paper, “Time, Clocks, and the Ordering of Events in a Distributed System”, observed that what matters is not
                when events happened but whether one <em>could have influenced</em> another. That relation, happened-before, is defined
                only by process order and messages, and a simple counter can respect it:
              </p>
              <TermList items={LAMPORT_RULES} />
              <Row>
                <ShowMeGossip action={{ type: "demoClocks", script: "chain" }}>Show me: a causal chain</ShowMeGossip>
              </Row>
              <p>
                <strong>The limitation:</strong> the clock condition goes one way only. If L(a) &lt; L(b), either a → b or the two are
                concurrent, and the timestamps can’t tell you which. A busy process’s counter runs ahead, so its events look “later” than
                a quiet process’s events they never heard of. The total order Lamport clocks give is consistent with causality, but it
                also invents an order between events that were really independent, which is exactly the case where two replicas’ writes
                conflict.
              </p>
              <Row>
                <ShowMeGossip action={{ type: "demoClocks", script: "blind" }}>Show me: L(d) &lt; L(c), yet concurrent</ShowMeGossip>
              </Row>
              <p>
                Lamport-style counters are everywhere once you look: Raft terms, Kafka leader epochs and Redis Cluster’s{" "}
                <code>configEpoch</code> are counters that only grow, used to reject anything from an older one.
              </p>
            </Section>

            <Section id="vector-clocks" title="Vector clocks: seeing concurrency">
              <p>
                Fidge and Mattern (independently, 1988) gave each process a <strong>vector</strong> of counters, one per process. A process
                increments its own entry on each event; a message carries the sender’s vector, and the receiver takes the element-wise
                maximum and then increments its own entry. Now the comparison works both ways:
              </p>
              <Callout emphasis>
                a → b exactly when V(a) ≤ V(b) in every entry and they differ. If each has an entry larger than the other’s, a and b are
                concurrent.
              </Callout>
              <Row>
                <ShowMeGossip action={{ type: "demoClocks", script: "concurrent" }}>Show me: two concurrent writes</ShowMeGossip>
              </Row>
              <p>
                That is what a leaderless store needs. Dynamo (DeCandia et al. 2007) attaches a vector clock to each version; when a read
                finds versions that are concurrent, it returns them all as <strong>siblings</strong> and the application merges them (the
                shopping cart takes the union, so a deleted item can reappear). The cost is size: one entry per writer. Dynamo keyed
                entries by the coordinating node and truncated the oldest once there were more than about 10. Strictly, what databases
                store per value is a <strong>version vector</strong> (one entry per replica, versioning data), while a vector clock stamps
                every event; the comparison rule is the same.
              </p>
              <p>
                Keying the vector by server has its own flaw: two clients writing through the same server can produce versions the vector
                can’t tell apart, and siblings multiply (“sibling explosion”). <strong>Dotted version vectors</strong> (Preguiça, Baquero
                and others) add a single “dot”, the (replica, counter) of the write itself, which fixes that with little extra metadata.
                Riak 2.0 made them the default for bucket types you create.
              </p>
              <CodeBlock language="kotlin" caption="A vector clock in Kotlin (illustrative)" code={VECTOR_KOTLIN} />
            </Section>

            <Section id="hlc" title="Hybrid logical clocks: causal and close to real time">
              <p>
                Vector clocks grow with the number of writers and say nothing about real time, so they can’t answer “read as of 10:00”.
                Lamport clocks are small but just as detached from real time. Kulkarni, Demirbas and co-authors (2014) combined a
                physical clock with a Lamport counter: a <strong>hybrid logical clock</strong> timestamp is (l, c), where l is the largest
                physical time seen and c counts events that share it.
              </p>
              <CodeBlock language="text" caption="HLC update rules, from the paper" code={HLC_RULES} />
              <p>
                It keeps the clock condition (a → b implies HLC(a) &lt; HLC(b)), stays within the clock skew of physical time, and fits in a
                64-bit NTP-format timestamp. In the sim, its value sits next to the wall clock in the verdict panel: it never orders a receive before its send.
                What it can’t do is detect concurrency; that still needs version vectors.
              </p>
              <InfoCardGrid>
                <InfoCard title="CockroachDB">
                  <p>
                    HLC timestamps version every value. Nodes may differ by at most <code>--max-offset</code> (500 ms by default); a node
                    whose clock is off from at least half the others by more than 80% of that crashes itself. A read that finds a value
                    inside its uncertainty window pushes its timestamp and may restart.
                  </p>
                </InfoCard>
                <InfoCard title="Spanner and TrueTime">
                  <p>
                    Google bounds clock uncertainty with GPS and atomic clocks and waits it out at commit. It is covered with the other
                    strong-consistency systems on <P href="/concepts/consistency-and-quorums/#real-systems">consistency and quorums</P>.
                  </p>
                </InfoCard>
              </InfoCardGrid>
            </Section>
          </div>
        </div>

        <div className="max-w-3xl space-y-14">
          <Section id="in-interviews" title="Where it comes up in interviews">
            <DataTable columns={["Question", "Usual answer", "Why"]} rows={INTERVIEW_ROWS} />
          </Section>
        </div>

        <Section id="how-to-decide" title="How to decide">
          <SubHeading>Which failure detector?</SubHeading>
          <p className="max-w-3xl">Ask these questions about who watches whom and what a mistake costs:</p>
          <DecisionTable options={FD_OPTIONS} rows={FD_DECIDE} />
          <SubHeading>How to order events?</SubHeading>
          <p className="max-w-3xl">Ask what you need from the order, and what you can afford to lose:</p>
          <DecisionTable options={ORDER_OPTIONS} rows={ORDER_DECIDE} />
          <div className="max-w-3xl">
            <Callout emphasis>
              A handful of nodes: timeouts. A Cassandra-sized peer cluster: phi accrual over gossip. Thousands of members: SWIM with
              Lifeguard. For ordering: LWW only when losing a concurrent write is fine, vector clocks when it isn’t, HLC when the order
              must also be close to real time.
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
                  <P href="/concepts/consistency-and-quorums/">Consistency and quorums</P>: last-write-wins, sloppy quorums, Merkle trees
                  and TrueTime.
                </>,
                <>
                  <P href="/concepts/raft-leader-election/">Raft and leader election</P>: heartbeats and an election timeout, with terms as
                  a logical clock.
                </>,
                <>
                  <P href="/concepts/consistent-hashing/">Consistent hashing</P>: the ring every node must agree on, which gossip spreads.
                </>,
                <>
                  <P href="/concepts/cap-theorem/">CAP theorem</P>: gossip and vector clocks are AP tools; consensus is the CP one.
                </>,
                <>
                  <P href="/concepts/zookeeper/">ZooKeeper</P>: session timeouts and ephemeral nodes, a centralised alternative for
                  membership.
                </>,
                <>
                  <P href="/concepts/distributed-locks/">Distributed locks</P>: why a suspected-dead holder still needs a fencing token.
                </>,
                <>
                  <P href="/concepts/database-scaling/">Database scaling</P>: multi-leader and leaderless replication, where conflicts
                  come from.
                </>,
                <>
                  <P href="/concepts/kafka-delivery-guarantees/">Kafka and delivery guarantees</P>: leader epochs and consumer session
                  timeouts.
                </>,
              ]}
            />
          </Section>

          <Section id="sources" title="Sources">
            <BulletList
              spacing="tight"
              items={[
                <a key="lamport" href="https://lamport.azurewebsites.net/pubs/time-clocks.pdf" {...ext}>
                  Lamport, “Time, Clocks, and the Ordering of Events in a Distributed System”, CACM 21(7), 1978
                </a>,
                <span key="fidge">
                  Fidge, “Timestamps in Message-Passing Systems That Preserve the Partial Ordering”, Proc. 11th Australian Computer
                  Science Conference, 1988
                </span>,
                <a key="mattern" href="https://www.vs.inf.ethz.ch/publ/papers/VirtTimeGlobStates.pdf" {...ext}>
                  Mattern, “Virtual Time and Global States of Distributed Systems”, 1988
                </a>,
                <a key="demers" href="https://dl.acm.org/doi/10.1145/41840.41841" {...ext}>
                  Demers et al., “Epidemic Algorithms for Replicated Database Maintenance”, PODC 1987
                </a>,
                <a key="swim" href="https://www.cs.cornell.edu/projects/Quicksilver/public_pdfs/SWIM.pdf" {...ext}>
                  Das, Gupta & Motivala, “SWIM: Scalable Weakly-consistent Infection-style Process Group Membership Protocol”, DSN 2002
                </a>,
                <a key="phi" href="https://doi.org/10.1109/RELDIS.2004.1353004" {...ext}>
                  Hayashibara, Défago, Yared & Katayama, “The φ Accrual Failure Detector”, SRDS 2004
                </a>,
                <a key="lifeguard" href="https://arxiv.org/abs/1707.00788" {...ext}>
                  Dadgar, Phillips & Currey, “Lifeguard: Local Health Awareness for More Accurate Failure Detection”, 2017/2018
                </a>,
                <a key="hlc" href="https://cse.buffalo.edu/tech-reports/2014-04.pdf" {...ext}>
                  Kulkarni, Demirbas et al., “Logical Physical Clocks and Consistent Snapshots in Globally Distributed Databases”, 2014
                </a>,
                <a key="dynamo" href="https://www.allthingsdistributed.com/files/amazon-dynamo-sosp2007.pdf" {...ext}>
                  DeCandia et al., “Dynamo: Amazon’s Highly Available Key-value Store”, SOSP 2007
                </a>,
                <a key="cass" href="https://cassandra.apache.org/doc/latest/cassandra/architecture/dynamo.html" {...ext}>
                  Apache Cassandra docs: Dynamo architecture (gossip, failure detection); cassandra.yaml and gms/FailureDetector.java on
                  trunk
                </a>,
                <a key="pekko" href="https://github.com/apache/pekko/blob/main/cluster/src/main/resources/reference.conf" {...ext}>
                  Apache Pekko cluster reference.conf and PhiAccrualFailureDetector.scala; Akka 2.11 failure detector docs
                </a>,
                <a key="memberlist" href="https://github.com/hashicorp/memberlist/blob/master/config.go" {...ext}>
                  hashicorp/memberlist config.go (DefaultLANConfig)
                </a>,
                <a key="consul" href="https://developer.hashicorp.com/consul/docs/concept/gossip" {...ext}>
                  Consul docs: gossip protocol (LAN and WAN pools, Lifeguard)
                </a>,
                <a key="redis" href="https://redis.io/docs/latest/operate/oss_and_stack/reference/cluster-spec/" {...ext}>
                  Redis Cluster specification (cluster bus, heartbeats and gossip, PFAIL and FAIL)
                </a>,
                <a key="crdb" href="https://docs.cockroachlabs.com/docs/stable/architecture/transaction-layer" {...ext}>
                  CockroachDB docs: transaction layer (HLC, max offset) and cockroach start (--max-offset default)
                </a>,
                <a key="riak" href="https://docs.riak.com/riak/kv/2.0.9/learn/concepts/causal-context" {...ext}>
                  Riak KV docs: causal context (vector clocks, dotted version vectors)
                </a>,
                <a key="cloudflare" href="https://blog.cloudflare.com/how-and-why-the-leap-second-affected-cloudflare-dns/" {...ext}>
                  Cloudflare, “How and why the leap second affected Cloudflare DNS”, 2017
                </a>,
              ]}
            />
          </Section>
        </div>
      </GossipClocksProvider>
    </ConceptPage>
  );
}

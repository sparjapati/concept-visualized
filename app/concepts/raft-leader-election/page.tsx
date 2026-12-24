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
import { Section } from "@/components/concept/section";
import { SubHeading } from "@/components/concept/sub-heading";
import { Takeaways } from "@/components/concept/takeaways";
import { TermList } from "@/components/concept/term-list";
import { RaftSim } from "@/components/sims/raft-leader-election/raft-sim";
import { RaftProvider, ShowMeRaft } from "@/components/sims/raft-leader-election/store";
import { FlowChain } from "@/components/viz/flow-chain";
import { StickySim } from "@/components/viz/sticky-sim";
import { getConcept } from "@/lib/concepts";
import type { ScenarioName } from "@/lib/sim/raft-leader-election";
import {
  COMMITTEE_ANALOGY,
  DECIDE_OPTIONS,
  DECIDE_ROWS,
  ELECTION_KOTLIN,
  ETCD_FLAGS,
  INTERVIEW_ROWS,
  PITFALLS,
  RPC_ROWS,
  SAFETY_TERMS,
  SIZE_ROWS,
  TAKEAWAYS,
  USERS,
  WRITE_PATH,
} from "./content";

const SLUG = "raft-leader-election";
const concept = getConcept(SLUG);

export const metadata: Metadata = {
  title: concept.title,
  description: concept.tagline,
};

const link = "underline underline-offset-4 hover:text-flow-primary";
const ext = { target: "_blank", rel: "noreferrer", className: link } as const;

function Show({
  scenario,
  nodes,
  preVote,
  children,
}: {
  scenario?: ScenarioName;
  nodes?: 3 | 5;
  preVote?: boolean;
  children: React.ReactNode;
}) {
  const patch = { ...(nodes ? { nodes } : {}), ...(preVote !== undefined ? { preVote } : {}) };
  return <ShowMeRaft action={{ type: "demo", scenario, patch }}>{children}</ShowMeRaft>;
}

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

/** A link to a page in the series that may not be published yet. */
function L({ slug, children }: { slug: string; children: React.ReactNode }) {
  return (
    <ConceptLink slug={slug} className={link}>
      {children}
    </ConceptLink>
  );
}

export default function RaftLeaderElectionPage() {
  return (
    <ConceptPage slug={SLUG}>
      <RaftProvider>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div className="lg:order-2">
            <StickySim>
              <RaftSim />
            </StickySim>
          </div>

          <div className="space-y-14 lg:order-1">
            <Section id="why-consensus" title="Why consensus: one leader, agreed by a majority">
              <p>
                Many systems need exactly one node in charge: one primary taking writes, one controller assigning partitions, one
                scheduler firing jobs. A single fixed coordinator is a <strong>single point of failure</strong>: when it dies, everything
                waits for a person.
              </p>
              <p>
                The obvious fix is a <strong>primary and a backup</strong>: the backup pings the primary and takes over when the pings
                stop. Its limitation is that it can’t tell a dead primary from a broken network. Cut the link between them and the
                backup promotes itself while the primary, perfectly healthy, keeps serving the clients that can still reach it. Two
                leaders accept conflicting writes: <strong>split brain</strong>. Adding a third “witness” doesn’t help unless the rule is
                about counting.
              </p>
              <p>
                The rule that works is a <strong>majority quorum</strong>: a node may lead, and a decision may stand, only with the
                agreement of more than half the cluster. Two groups that don’t overlap can’t both hold more than half, so at most one side
                of any partition can act. The price: the minority side stops, which is the C over A choice in the{" "}
                <P href="/concepts/cap-theorem/">CAP theorem</P>, and quorum overlap is the same arithmetic as{" "}
                <P href="/concepts/consistency-and-quorums/">N, W and R quorums</P>.
              </p>
              <p>
                Getting a cluster to agree on a sequence of values despite crashes is the <strong>consensus</strong> problem. Fischer,
                Lynch and Paterson proved in 1985 (FLP) that no deterministic algorithm can guarantee it will finish in a fully
                asynchronous system if even one process may crash. Practical algorithms live with that by keeping{" "}
                <strong>safety</strong> independent of timing (never two different decisions) and using <strong>timeouts</strong> only
                for liveness (eventually making progress). Raft is exactly that: a slow network can delay it, never make it wrong.
              </p>
              <Analogy items={COMMITTEE_ANALOGY} />
            </Section>

            <Section id="paxos-to-raft" title="From Paxos to Raft">
              <p>
                Leslie Lamport’s <strong>Paxos</strong> (written up as “The Part-Time Parliament”, 1998, and “Paxos Made Simple”, 2001)
                was the standard answer for decades. Single-decree Paxos has proposers, acceptors and learners agree on{" "}
                <em>one</em> value in two phases: a proposer gets promises from a majority for a ballot number (prepare / promise), then
                asks them to accept a value (accept / accepted). A replicated log needs a sequence of decisions, <strong>Multi-Paxos</strong>,
                with a stable leader to skip the first phase.
              </p>
              <p>
                Its limitation was not correctness but use. Ongaro and Ousterhout (2014) argued Paxos is hard to understand and that
                Multi-Paxos was never fully specified, so every real system (they quote the Chubby team) ended up with an unproven
                variant. <strong>Raft was designed for understandability</strong>: it splits consensus into leader election, log
                replication and safety, and shrinks the state space. Logs can’t have holes, all writes flow from one strong leader, and
                elections use randomized timers. The paper shows it produces a result equivalent to Multi-Paxos and is as efficient; what it
                costs is flexibility, because everything goes through the one leader.
              </p>
            </Section>

            <Section id="elections" title="Roles, terms and elections">
              <p>
                Every server is in one of three roles: <strong>follower</strong> (passive, answers requests), <strong>candidate</strong>{" "}
                (asking for votes) or <strong>leader</strong> (handles all client writes). Time is divided into <strong>terms</strong>{" "}
                numbered 1, 2, 3…; each starts with an election and has at most one leader. Every message carries its sender’s term. A
                server that sees a higher term adopts it and becomes a follower; a request with a lower term is rejected. Terms are
                Raft’s logical clock: they expose stale leaders.
              </p>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>Election timeout.</strong> A follower that hears no heartbeat for its election timeout becomes a candidate.
                    Each server picks the timeout at random from a range, the paper’s example being <strong>150–300 ms</strong>, so usually
                    one server times out first and wins before anyone else wakes up. The sim draws these from a seed, so a run repeats.
                  </>,
                  <>
                    <strong>Candidate.</strong> It increments its term, votes for itself, and sends <code>RequestVote</code> to everyone.
                    It wins with votes from a majority, steps down if it hears from a leader with a term at least its own, and starts a
                    new election (new term, new random timeout) if the vote splits.
                  </>,
                  <>
                    <strong>One vote per term.</strong> A server votes for the first candidate that asks in a term, if that candidate’s
                    log is <strong>at least as up to date</strong> as its own: a higher last term, or the same last term and at least as
                    long a log. <code>currentTerm</code> and <code>votedFor</code> are written to disk before replying.
                  </>,
                  <>
                    <strong>Heartbeats.</strong> The leader sends empty <code>AppendEntries</code> regularly; each one resets the
                    followers’ timers (the orange arcs in the sim).
                  </>,
                ]}
              />
              <Row>
                <Show>Show me: elect a leader</Show>
                <Show nodes={3}>With 3 servers</Show>
                <Show scenario="kill-leader">The leader crashes</Show>
              </Row>
              <DataTable caption="Raft's two RPCs" columns={["RPC", "Sent by", "Carries", "Succeeds when"]} rows={RPC_ROWS} />
              <p>
                The timing has to satisfy <strong>broadcast time ≪ election timeout ≪ mean time between failures</strong>: messages
                must travel well within a timeout or followers keep electing, and the timeout must be short next to how often servers
                fail. The paper puts broadcast time at 0.5–20 ms and the election timeout somewhere between 10 and 500 ms; etcd defaults
                to a 100 ms heartbeat and a 1,000 ms election timeout.
              </p>
            </Section>

            <Section id="log-replication" title="Log replication and the commit rule">
              <p>
                The leader appends each client command to its log as an entry (index, term, command) and sends it to every follower in{" "}
                <code>AppendEntries</code>. With the new entries it sends the index and term of the entry just before them,{" "}
                <code>prevLogIndex</code> and <code>prevLogTerm</code>. A follower that doesn’t have that entry refuses; the leader
                steps that follower’s <code>nextIndex</code> back by one and retries until they agree, and the follower then{" "}
                <strong>deletes any entries that conflict</strong> and appends the leader’s. Logs can only ever converge on the
                leader’s.
              </p>
              <FlowChain steps={WRITE_PATH} label="One write in Raft" />
              <p>
                An entry is <strong>committed</strong> once the leader has it stored on a majority of servers, <em>and</em> it is from
                the leader’s current term. Committing an entry commits every entry before it. The leader puts its commit index into
                later <code>AppendEntries</code>, so followers learn it, and every server <strong>applies</strong> committed entries in
                order to its state machine (a key-value map, say). A write is acknowledged to the client only after that. Watch the log
                rows: dashed cells are stored but not committed, solid ones are committed.
              </p>
              <Row>
                <Show scenario="kill-leader">Show me: writes, then the leader crashes</Show>
              </Row>
              <p>
                The log is also what makes Raft durable: each server appends entries to disk before acknowledging, which is a{" "}
                <P href="/concepts/write-ahead-log/">write-ahead log</P> replicated across machines. A restarted server keeps its term,
                vote and log; its commit index starts at 0 and the leader’s next message brings it back up.
              </p>
            </Section>

            <Section id="partition" title="During a network partition">
              <p>
                Split a 5-server cluster with the leader on the 2-server side. The old leader keeps its role and term and accepts
                writes, but it can’t get a third copy, so <strong>nothing it receives commits</strong>, and its clients wait. The 3
                servers on the other side stop hearing heartbeats, one times out, wins a majority in a <strong>higher term</strong>, and
                commits new writes. When the network heals, the old leader sees the higher term in the first message it gets, steps
                down, and its uncommitted entries are overwritten by the new leader’s log.
              </p>
              <Row>
                <Show scenario="partition">Show me: split with the leader in the minority</Show>
                <Show scenario="partition" nodes={3}>
                  Same, 3 servers
                </Show>
              </Row>
              <p>
                Those overwritten writes were never acknowledged, so nothing promised was lost, but a client that timed out doesn’t know
                whether its write happened. Retry it with an <P href="/concepts/idempotency/">idempotency key</P>.
              </p>
              <DataTable caption="Cluster size and fault tolerance" columns={["Servers", "Quorum", "Failures tolerated", "Note"]} rows={SIZE_ROWS} />
              <p>
                With <strong>2f + 1</strong> servers a cluster survives <strong>f</strong> failures. An even size adds a server that
                must be counted without adding tolerance: 4 servers need 3 for a quorum and still survive only one failure, and a 2 / 2
                split leaves no side with a majority.
              </p>
            </Section>

            <Section id="figure-8" title="Figure 8: why counting copies isn’t enough">
              <p>
                The rule “commit once a majority has it” sounds complete. Figure 8 of the Raft paper shows it isn’t, for entries from an
                earlier term. Five servers, played in the sim exactly as in the paper:
              </p>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>(a)</strong> N1 leads term 2 and writes B at index 2, but only N2 receives it.
                  </>,
                  <>
                    <strong>(b)</strong> N1 crashes. N5 wins term 3 with votes from N3, N4 and itself, and writes C at index 2, then
                    crashes before sending it.
                  </>,
                  <>
                    <strong>(c)</strong> N1 restarts, wins term 4, and copies B to the others. B is now on a majority.
                  </>,
                  <>
                    <strong>(d)</strong> If N1 crashes now, N5 can win term 5: its last entry is from term 3, newer than term 2, so N2,
                    N3 and N4 vote for it. It overwrites B with C everywhere.
                  </>,
                ]}
              />
              <Row>
                <Show scenario="figure8">Show me: Figure 8 with Raft’s rule</Show>
                <Show scenario="figure8-unsafe">With “commit by counting” (unsafe)</Show>
              </Row>
              <p>
                With the naive rule, N1 commits and applies B in (c), and (d) then loses a committed entry: the sim’s safety tile turns
                red. Raft’s rule refuses to commit B by counting, because B is from term 2 and N1 leads term 4, so (d) overwrites an entry
                nobody ever applied. <strong>(e)</strong> The fix in practice: once N1 replicates an entry from its <em>own</em> term on a
                majority, that entry commits and B with it, and N5 can no longer win because its log is behind.
              </p>
              <Row>
                <Show scenario="figure8-fixed">Show me: (e) a term-4 entry commits B</Show>
              </Row>
              <Callout emphasis>
                A leader commits only entries from its current term by counting replicas; earlier entries are committed indirectly. That
                is why implementations append a blank no-op entry as soon as they are elected.
              </Callout>
            </Section>

            <Section id="safety" title="The five safety properties">
              <p>Raft guarantees these at all times, whatever the timing (the paper’s Figure 3):</p>
              <TermList items={SAFETY_TERMS} />
              <p>
                Together they mean every server applies the same commands in the same order. The sim checks Election Safety, Leader
                Completeness and State Machine Safety on every tick; only the unsafe Figure 8 button breaks them.
              </p>
            </Section>
          </div>
        </div>

        <div className="max-w-3xl space-y-14">
          <Section id="production" title="What production Raft adds">
            <SubHeading>Pre-vote and check-quorum</SubHeading>
            <p>
              Basic Raft has a weak spot. A follower cut off on its own keeps timing out and incrementing its term: 5, 6, 7… When it
              comes back, its higher term forces the healthy leader to step down and the cluster holds a needless election, even though
              the isolated server, with a stale log, can’t win. Ongaro’s thesis (section 9.6) adds a <strong>pre-vote</strong>: before
              incrementing its term, a candidate asks whether it <em>would</em> win, and servers that heard from a leader recently, or
              whose log is newer, say no. <strong>Check-quorum</strong> is the leader-side partner: a leader that hasn’t heard from a
              majority for an election timeout steps down by itself, so a minority leader stops accepting writes instead of hanging on.
            </p>
            <Row>
              <Show scenario="isolate-follower" preVote={false}>
                Show me: an isolated follower returns
              </Show>
              <Show scenario="isolate-follower" preVote>
                Same, with pre-vote
              </Show>
              <Show scenario="partition" preVote>
                Split with check-quorum
              </Show>
            </Row>
            <p>
              etcd turned <code>--pre-vote</code> on by default in 3.5 and always runs its Raft with check-quorum. Kafka’s KRaft added
              pre-vote in 4.0 (KIP-996).
            </p>
            <CodeBlock language="bash" caption="etcd's Raft-related flags (etcd 3.6 defaults)" code={ETCD_FLAGS} />

            <SubHeading>Linearizable reads</SubHeading>
            <p>
              Reading from the leader’s state machine looks safe, but a leader cut off in a minority doesn’t know it has been replaced
              and would serve stale data. The paper’s fix (section 8): a new leader first commits a blank no-op entry to learn what is
              committed, and before answering a read it confirms it is still leader with a round of heartbeats to a majority. The
              thesis calls this <strong>ReadIndex</strong>: record the commit index, confirm leadership, wait until that index is
              applied, then read. Followers can serve reads the same way by asking the leader for the read index. A{" "}
              <strong>leader lease</strong> skips the heartbeat round by assuming bounded clock drift: after a majority acknowledges a
              heartbeat, nobody else can be elected for at least an election timeout. It’s faster, and wrong if clocks misbehave.
              Consul’s default read mode accepts a small stale window after a leader change; its <code>consistent</code> mode does the
              quorum check. CockroachDB serves reads from a range’s leaseholder without a Raft round.
            </p>

            <SubHeading>Log compaction and snapshots</SubHeading>
            <p>
              A log that grows forever is slow to replay and fills the disk. Each server periodically writes a{" "}
              <strong>snapshot</strong> of its state machine, with the last included index and term, and discards the log before it.
              A follower so far behind that the leader has already discarded what it needs gets the snapshot through{" "}
              <code>InstallSnapshot</code> instead of entries.
            </p>

            <SubHeading>Membership changes</SubHeading>
            <p>
              Switching straight from an old configuration to a new one is unsafe: during the switch some servers count majorities of
              the old set and some of the new, and the two can elect two leaders in one term. The paper uses{" "}
              <strong>joint consensus</strong>: a transitional configuration in which every decision needs a majority of the old set{" "}
              <em>and</em> of the new. The thesis recommends the simpler <strong>single-server change</strong>, adding or removing one
              server at a time, since any majority of the old set then overlaps any majority of the new. A bug in that approach
              (found in 2015) is fixed by requiring a leader to commit an entry from its own term before it starts a change, one more
              reason for the no-op. New servers usually join as non-voting <strong>learners</strong> until they catch up, then get
              promoted (etcd learners since 3.4).
            </p>
            <InfoCardGrid>
              <InfoCard title="Leadership transfer">
                <p>
                  To restart a leader for maintenance without waiting for a timeout, it brings one follower fully up to date and tells
                  it to start an election now (thesis section 3.10; etcd supports it).
                </p>
              </InfoCard>
              <InfoCard title="Multi-Raft">
                <p>
                  One Raft group is limited by one leader. Databases shard the key space and run one group per shard (CockroachDB
                  ranges, TiKV regions), so leadership and load spread across the cluster.
                </p>
              </InfoCard>
            </InfoCardGrid>
          </Section>

          <Section id="who-uses-it" title="Who runs Raft, and who doesn’t">
            <DataTable columns={["System", "How it uses consensus", "Notes"]} rows={USERS} />
            <p>
              <P href="/concepts/zookeeper/">ZooKeeper</P> covers its own election recipe (ephemeral sequential znodes), which is an
              application using a consensus service rather than consensus itself. Kafka’s move to Raft is on{" "}
              <P href="/concepts/kafka-delivery-guarantees/#replication">Kafka and delivery guarantees</P>; note that Kafka’s partition
              data is replicated by its ISR protocol, not Raft. Spreading data over shards is a separate problem (
              <P href="/concepts/consistent-hashing/">consistent hashing</P>,{" "}
              <P href="/concepts/database-scaling/">database scaling</P>).
            </p>
          </Section>

          <Section id="building-block" title="Leader election as a building block">
            <p>
              You rarely implement Raft. You usually need “one instance of my service is active”, and the cheap way is to borrow a
              consensus system that already exists: take a <strong>lease</strong> in etcd or ZooKeeper, renew it while alive, and step
              down when renewal fails. Kubernetes controllers do this with Lease objects stored in etcd.
            </p>
            <p>
              A lease isn’t enough on its own: a leader paused by GC or a slow disk can wake up after its lease expired and someone else
              was elected, still believing it leads. The resource it writes to must reject it, using a <strong>fencing token</strong>{" "}
              that grows with every election, such as an etcd revision, a ZooKeeper zxid, or the Raft term itself. The full story is on{" "}
              <P href="/concepts/distributed-locks/">distributed locks</P>.
            </p>
            <CodeBlock language="kotlin" caption="Campaigning for leadership on etcd (fragment)" code={ELECTION_KOTLIN} />
            <SubHeading>When you don’t need consensus at all</SubHeading>
            <BulletList
              spacing="relaxed"
              items={[
                <>
                  <strong>Everything already shares one database.</strong> A row lock, an advisory lock or a unique constraint gives one
                  winner with no new infrastructure.
                </>,
                <>
                  <strong>Running twice is harmless.</strong> Make the job idempotent and let every instance run it.
                </>,
                <>
                  <strong>Availability matters more than one order.</strong> Leaderless replication with quorums and conflict resolution
                  keeps both sides of a partition writable.
                </>,
                <>
                  <strong>The work can be split.</strong> Partition it (by hash or by queue) so each instance owns a share, and nobody has
                  to be the one leader.
                </>,
              ]}
            />
            <p>
              Detecting that a node is dead (heartbeats, timeouts, gossip) is a related problem with its own trade-offs:{" "}
              <L slug="gossip-heartbeats-clocks">gossip, heartbeats and clocks</L>.
            </p>
          </Section>

          <Section id="in-interviews" title="Where it comes up in interviews">
            <DataTable columns={["Question", "Usual answer", "Why"]} rows={INTERVIEW_ROWS} />
          </Section>
        </div>

        <Section id="how-to-decide" title="How to decide">
          <p className="max-w-3xl">
            When a design needs “one node in charge”, the choice is between four approaches. Ask these questions about the system:
          </p>
          <DecisionTable options={DECIDE_OPTIONS} rows={DECIDE_ROWS} />
          <div className="max-w-3xl">
            <Callout emphasis>
              Need one active worker? Borrow etcd or ZooKeeper and fence your writes. Building a replicated database or log? Embed a
              proven Raft library. Need writes on both sides of a partition? Go leaderless.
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
                  <P href="/concepts/zookeeper/">ZooKeeper</P>: a coordination service built on Zab, and its election recipe.
                </>,
                <>
                  <P href="/concepts/consistency-and-quorums/">Consistency and quorums</P>: why majorities overlap, and what
                  linearizable means.
                </>,
                <>
                  <P href="/concepts/cap-theorem/">CAP theorem</P>: a Raft cluster is CP; its minority side stops.
                </>,
                <>
                  <P href="/concepts/distributed-locks/">Distributed locks</P>: leases and fencing tokens on top of etcd or ZooKeeper.
                </>,
                <>
                  <P href="/concepts/kafka-delivery-guarantees/">Kafka and delivery guarantees</P>: KRaft replaced ZooKeeper with a
                  Raft quorum.
                </>,
                <>
                  <P href="/concepts/write-ahead-log/">Write-ahead log</P>: the per-server log Raft replicates.
                </>,
                <>
                  <P href="/concepts/database-scaling/">Database scaling</P> and <P href="/concepts/consistent-hashing/">consistent hashing</P>:
                  sharding, where each shard can be its own Raft group.
                </>,
                <>
                  <L slug="gossip-heartbeats-clocks">Gossip, heartbeats and clocks</L>: failure detection and time in distributed
                  systems.
                </>,
              ]}
            />
          </Section>

          <Section id="sources" title="Sources">
            <BulletList
              spacing="tight"
              items={[
                <a key="raft" href="https://raft.github.io/raft.pdf" {...ext}>
                  Ongaro & Ousterhout, “In Search of an Understandable Consensus Algorithm (Extended Version)”, 2014 (Figures 2, 3 and 8;
                  sections 5–8)
                </a>,
                <a key="thesis" href="https://github.com/ongardie/dissertation" {...ext}>
                  Ongaro, “Consensus: Bridging Theory and Practice”, PhD thesis, Stanford, 2014 (membership changes, ReadIndex and
                  leases, pre-vote, leadership transfer)
                </a>,
                <a key="site" href="https://raft.github.io/" {...ext}>
                  raft.github.io: the Raft site and implementations list
                </a>,
                <a key="bug" href="https://groups.google.com/g/raft-dev/c/t4xj6dJTP6E" {...ext}>
                  Ongaro, “bug in single-server membership changes”, raft-dev, 2015
                </a>,
                <a key="paxos" href="https://lamport.azurewebsites.net/pubs/paxos-simple.pdf" {...ext}>
                  Lamport, “Paxos Made Simple”, 2001
                </a>,
                <a key="flp" href="https://groups.csail.mit.edu/tds/papers/Lynch/jacm85.pdf" {...ext}>
                  Fischer, Lynch & Paterson, “Impossibility of Distributed Consensus with One Faulty Process”, JACM 1985
                </a>,
                <a key="etcdraft" href="https://github.com/etcd-io/raft" {...ext}>
                  etcd-io/raft README (features: leader election, log compaction, ReadIndex-style and lease reads, leadership transfer,
                  users)
                </a>,
                <a key="etcdconf" href="https://etcd.io/docs/v3.6/op-guide/configuration/" {...ext}>
                  etcd 3.6 configuration flags; CHANGELOG-3.5 (pre-vote on by default); server source (CheckQuorum: true)
                </a>,
                <a key="consul" href="https://developer.hashicorp.com/consul/docs/concept/consensus" {...ext}>
                  Consul: consensus protocol and deployment table
                </a>,
                <a key="consulreads" href="https://developer.hashicorp.com/consul/api-docs/features/consistency" {...ext}>
                  Consul API: consistency modes (default, consistent, stale)
                </a>,
                <a key="crdb" href="https://docs.cockroachlabs.com/docs/stable/architecture/replication-layer" {...ext}>
                  CockroachDB: replication layer (Raft per range, leaseholders, leader leases)
                </a>,
                <a key="kip595" href="https://cwiki.apache.org/confluence/display/KAFKA/KIP-595%3A+A+Raft+Protocol+for+the+Metadata+Quorum" {...ext}>
                  KIP-595: A Raft Protocol for the Metadata Quorum
                </a>,
                <a key="kip996" href="https://cwiki.apache.org/confluence/display/KAFKA/KIP-996%3A+Pre-Vote" {...ext}>
                  KIP-996: Pre-Vote (Kafka 4.0)
                </a>,
                <a key="mongo" href="https://www.mongodb.com/docs/manual/core/replica-set-elections/" {...ext}>
                  MongoDB manual: replica set elections
                </a>,
                <a key="mongopaper" href="https://www.usenix.org/conference/nsdi21/presentation/zhou" {...ext}>
                  Zhou & Mu, “Fault-Tolerant Replication with Pull-Based Consensus in MongoDB”, NSDI ’21
                </a>,
                <a key="zab" href="https://zookeeper.apache.org/doc/current/zookeeperInternals.html" {...ext}>
                  ZooKeeper internals: Zab (ZooKeeper Atomic Broadcast)
                </a>,
              ]}
            />
          </Section>
        </div>
      </RaftProvider>
    </ConceptPage>
  );
}

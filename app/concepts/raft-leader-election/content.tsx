/** Text and data for the Raft and leader election page, kept apart from its layout in page.tsx. */
import type { AnalogyItem } from "@/components/concept/analogy";
import type { DataTableRow } from "@/components/concept/data-table";
import type { DecisionRow } from "@/components/concept/decision-table";
import type { Pitfall } from "@/components/concept/pitfall-list";
import type { Term } from "@/components/concept/term-list";
import type { FlowStep } from "@/components/viz/flow-chain";

const row = (key: string, ...cells: React.ReactNode[]): DataTableRow => ({ key, cells });

export const COMMITTEE_ANALOGY: AnalogyItem[] = [
  {
    analogy: "A committee of five can pass a motion only when three members agree",
    stands_for: "a majority quorum: 3 of 5, so two disjoint groups can never both pass motions",
  },
  {
    analogy: "Every sitting has a session number, and anything said by the chair of an older session is ignored",
    stands_for: "terms: a higher term always wins, and a stale leader’s messages are rejected",
  },
  {
    analogy: "When members hear nothing from the chair for a while, one of them stands for chair, each after their own random wait so they rarely stand at once",
    stands_for: "the randomized election timeout, and a follower becoming a candidate",
  },
  {
    analogy: "Each member backs at most one candidate per session, and only one whose minutes are at least as complete as their own",
    stands_for: "one vote per term, and RequestVote’s log up-to-date check",
  },
  {
    analogy: "The chair dictates the minutes; members copy them line by line, and a line is final once three members have written it",
    stands_for: "log replication through AppendEntries, and commit on a majority",
  },
  {
    analogy: "A member whose minutes disagree with the chair’s tears out the pages from the first disagreement and copies the chair’s",
    stands_for: "the prevLogIndex / prevLogTerm check and conflict truncation",
  },
  {
    analogy: "If a wall splits the room, only the side with three members can pass anything",
    stands_for: "a network partition: only the majority side can elect a leader and commit",
  },
];

export const RPC_ROWS: DataTableRow[] = [
  row(
    "rv",
    <code key="c">RequestVote</code>,
    "A candidate, to every other server",
    <>
      <code>term</code>, <code>candidateId</code>, <code>lastLogIndex</code>, <code>lastLogTerm</code>
    </>,
    "Granted if the candidate’s term is current, this server hasn’t voted for someone else in that term, and the candidate’s log is at least as up to date",
  ),
  row(
    "ae",
    <code key="c">AppendEntries</code>,
    "The leader, to every follower (empty = heartbeat)",
    <>
      <code>term</code>, <code>leaderId</code>, <code>prevLogIndex</code>, <code>prevLogTerm</code>, <code>entries[]</code>,{" "}
      <code>leaderCommit</code>
    </>,
    "Accepted if the term is current and the follower has an entry at prevLogIndex whose term is prevLogTerm; conflicting entries after it are deleted",
  ),
];

export const WRITE_PATH: FlowStep[] = [
  { label: "Client → leader", detail: "followers redirect" },
  { label: "Append to own log", detail: "index n, current term" },
  { label: "AppendEntries", detail: "to all followers" },
  { label: "Majority has it", detail: "and it is from this term" },
  { label: "Commit + apply", detail: "state machine" },
  { label: "Reply to client" },
];

export const SIZE_ROWS: DataTableRow[] = [
  row("1", "1", "1", "0", "Development only"),
  row("2", "2", "2", "0", "Worse than 1: two machines that can fail, and neither can act alone"),
  row("3", "3", "2", "1", "The usual minimum"),
  row("4", "4", "3", "1", "Same tolerance as 3, a bigger quorum to wait for"),
  row("5", "5", "3", "2", "Survives one planned and one unplanned outage at once"),
  row("6", "6", "4", "2", "Same tolerance as 5"),
  row("7", "7", "4", "3", "Rare: every write waits for 4 servers"),
];

export const SAFETY_TERMS: Term[] = [
  { term: "Election Safety", detail: "At most one leader can be elected in a given term. Each server votes once per term and a win needs a majority." },
  { term: "Leader Append-Only", detail: "A leader never overwrites or deletes entries in its own log; it only appends." },
  {
    term: "Log Matching",
    detail: "If two logs contain an entry with the same index and term, the logs are identical in every entry up to that index. The prevLogIndex / prevLogTerm check enforces it by induction.",
  },
  {
    term: "Leader Completeness",
    detail: "If an entry is committed in a term, it is in the log of every leader of a later term. The up-to-date check in RequestVote and the current-term commit rule give this.",
  },
  {
    term: "State Machine Safety",
    detail: "If a server has applied the entry at an index, no server ever applies a different entry at that index. The sim’s “safety” tile checks this one.",
  },
];

export const USERS: DataTableRow[] = [
  row(
    "etcd",
    <strong key="s">etcd</strong>,
    "One Raft group for the whole key space (the etcd-io/raft library)",
    "Kubernetes stores all cluster state in it. Pre-vote on by default since 3.5; check-quorum always on in the server",
  ),
  row(
    "consul",
    <strong key="s">Consul</strong>,
    "Raft among the 3 or 5 server agents",
    "Default reads can be stale for a moment after a leader change; consistent mode re-checks leadership with a quorum",
  ),
  row(
    "crdb",
    <strong key="s">CockroachDB</strong>,
    "One Raft group per range (a slice of the key space), thousands per cluster",
    "The leaseholder serves reads without a Raft round; since v25.2 leader leases tie the lease to Raft leadership",
  ),
  row("tikv", <strong key="s">TiKV</strong>, "One Raft group per Region (Multi-Raft), via raft-rs, a Rust port of etcd’s raft", "Storage under TiDB"),
  row(
    "kraft",
    <strong key="s">Kafka KRaft</strong>,
    "A Raft variant for the controller quorum’s metadata log (KIP-595): followers pull with Fetch instead of the leader pushing",
    "The only mode since Kafka 4.0. Dynamic quorum membership since 3.9 (KIP-853); pre-vote since 4.0 (KIP-996)",
  ),
  row(
    "mongo",
    <strong key="s">MongoDB replica sets</strong>,
    "Protocol version 1, a consensus protocol derived from Raft with pull-based replication (Zhou & Mu, NSDI ’21)",
    "Default election timeout 10 s, heartbeats every 2 s; a member needs the newest oplog it can see to become primary",
  ),
  row(
    "zk",
    <strong key="s">ZooKeeper</strong>,
    "Not Raft: Zab (ZooKeeper Atomic Broadcast)",
    "Same family: one leader, epochs much like terms, majority quorums. It predates Raft and differs in how a new leader syncs followers",
  ),
];

export const ETCD_FLAGS = `# etcd's own knobs (defaults shown): heartbeat and election timeout in ms
etcd --name infra0 \\
  --heartbeat-interval=100 \\
  --election-timeout=1000 \\
  --pre-vote=true \\
  --snapshot-count=10000   # compact the Raft log after this many applied entries`;

export const ELECTION_KOTLIN = `// Fragment (jetcd): leader election on etcd. The lease is the liveness check, the revision the fencing token.
val client = Client.builder().endpoints("http://etcd-0:2379", "http://etcd-1:2379", "http://etcd-2:2379").build()
val leaseId = client.leaseClient.grant(10).get().id           // 10 s TTL
client.leaseClient.keepAlive(leaseId, keepAliveObserver)        // stops renewing if this process stalls

val name = ByteSequence.from("/election/scheduler", Charsets.UTF_8)
val won = client.electionClient
    .campaign(name, leaseId, ByteSequence.from(instanceId, Charsets.UTF_8))
    .get()                                                      // completes once this instance leads

val fencingToken = won.leader.revision   // send with every write; the storage rejects anything lower than it has seen
scheduler.runAsLeader(fencingToken)`;

const MANUAL = "Single leader, manual failover";
const COORD = "Election via etcd / ZooKeeper";
const EMBED = "Embed Raft";
const LEADERLESS = "Leaderless quorums";
export const DECIDE_OPTIONS = [MANUAL, COORD, EMBED, LEADERLESS];

export const DECIDE_ROWS: DecisionRow[] = [
  {
    question: "How fast must writes resume when the leader dies?",
    answers: {
      [MANUAL]: "Minutes are fine; a person is paged",
      [COORD]: "Seconds: about one lease TTL",
      [EMBED]: "About one election timeout, typically well under a few seconds",
      [LEADERLESS]: "No failover at all: any replica takes writes",
    },
    examples: {
      [MANUAL]: "An internal reporting Postgres with a promotion runbook",
      [COORD]: "A Kubernetes controller keeping a Lease object (stored in etcd)",
      [EMBED]: "Kafka 4.x controllers electing a new active controller",
      [LEADERLESS]: "Cassandra taking sensor readings at QUORUM or ONE",
    },
  },
  {
    question: "What happens if two nodes both act as leader?",
    answers: {
      [MANUAL]: "Data corruption, unless the old primary is fenced (powered off) first",
      [COORD]: "Prevented only if the resource checks a fencing token",
      [EMBED]: "Harmless for the log: a stale leader can’t get a majority to commit",
      [LEADERLESS]: "There is no leader; concurrent writes are resolved by timestamps or versions",
    },
    examples: {
      [MANUAL]: "A DBA confirms the old primary is down before promoting a replica",
      [COORD]: "A billing job scheduler whose writes carry the etcd revision",
      [EMBED]: "A CockroachDB range: an old leader’s proposals never commit",
      [LEADERLESS]: "Last-write-wins on a profile field in Cassandra",
    },
  },
  {
    question: "What needs to be replicated?",
    answers: {
      [MANUAL]: "A whole database, by its own replication",
      [COORD]: "Nothing: you need one active worker; data lives elsewhere",
      [EMBED]: "Your own state machine or metadata log",
      [LEADERLESS]: "Key-value data where availability beats ordering",
    },
    examples: {
      [MANUAL]: "MySQL with async replicas",
      [COORD]: "One instance of a cron service sending invoices",
      [EMBED]: "A new distributed database or queue’s metadata",
      [LEADERLESS]: "A shopping-cart or session store",
    },
  },
  {
    question: "What should the minority side of a partition do?",
    answers: {
      [MANUAL]: "Whatever the operator decides",
      [COORD]: "Lose its lease and stop leading",
      [EMBED]: "Stop committing writes and stop serving linearizable reads",
      [LEADERLESS]: "Keep accepting writes and reconcile later (AP)",
    },
    examples: {
      [MANUAL]: "An on-call engineer choosing which data centre keeps the primary",
      [COORD]: "A ZooKeeper-elected HBase master on the wrong side steps down",
      [EMBED]: "etcd’s minority members refuse writes (CP)",
      [LEADERLESS]: "Riak or Cassandra accepting writes on both sides",
    },
  },
  {
    question: "How much can you build and run?",
    answers: {
      [MANUAL]: "Least: monitoring and a runbook",
      [COORD]: "A 3- or 5-node etcd or ZooKeeper you run or already have",
      [EMBED]: "A Raft library plus serious testing (fault injection, Jepsen-style)",
      [LEADERLESS]: "A database that already does it",
    },
    examples: {
      [MANUAL]: "A startup’s single Postgres with one standby",
      [COORD]: "Reusing the etcd that Kubernetes already runs",
      [EMBED]: "etcd-io/raft, hashicorp/raft, raft-rs or Apache Ratis inside your service",
      [LEADERLESS]: "Cassandra, ScyllaDB",
    },
  },
];

export const INTERVIEW_ROWS: DataTableRow[] = [
  row(
    "kv",
    "Design a strongly consistent key-value or config store",
    "Shard the key space; each shard is a Raft group of 3 or 5 replicas",
    "Majority commit gives linearizable writes and survives a minority of failures (CockroachDB, TiKV)",
  ),
  row(
    "sched",
    "Only one scheduler / cron runner may be active",
    "Leader election through etcd or ZooKeeper with a lease, plus a fencing token",
    "No need to build consensus; the token stops a paused ex-leader from writing",
  ),
  row(
    "log",
    "Design Kafka or a replicated log",
    "A leader per partition, and a Raft quorum for cluster metadata",
    "That is KRaft; the data path uses Kafka’s ISR, not Raft",
  ),
  row("why5", "Why 5 servers and not 4?", "2f+1: 5 tolerates 2 failures, 4 tolerates only 1", "Quorum of 4 is 3: one more server to wait for, no more failures tolerated"),
  row(
    "split",
    "What if the network splits the leader off?",
    "The majority elects a new leader with a higher term; the old one can’t commit and steps down on contact",
    "Its uncommitted writes are overwritten, so clients must retry those (idempotently)",
  ),
  row(
    "reads",
    "Can followers serve reads?",
    "Only stale ones, unless they ask the leader for a read index first",
    "Linearizable reads need ReadIndex or a leader lease (etcd, Consul’s consistent mode)",
  ),
];

export const PITFALLS: Pitfall[] = [
  {
    mistake: "Running 4 (or 2) servers “for extra safety”",
    consequence: "4 tolerates one failure, exactly like 3, but every write waits for 3 acknowledgements. Use 3 or 5.",
  },
  {
    mistake: "Putting 3 servers in 2 availability zones",
    consequence: "Losing the zone holding two of them loses the quorum. Spread over 3 zones so no single zone holds a majority.",
  },
  {
    mistake: "Committing an old-term entry because it is on a majority",
    consequence: "Figure 8: a later leader can still overwrite it. Commit only entries from the current term; older ones commit with them.",
  },
  {
    mistake: "Serving reads from whoever thinks it is leader",
    consequence: "A deposed leader in a minority answers with stale data. Use ReadIndex (confirm leadership with a majority) or a lease with bounded clock drift.",
  },
  {
    mistake: "Not persisting currentTerm and votedFor before replying",
    consequence: "A server that crashes and restarts can vote twice in one term, and two leaders can be elected.",
  },
  {
    mistake: "Treating “I was elected” as permission to write to an external system",
    consequence: "A paused leader wakes up still believing it leads. The external resource must check a fencing token (the term, or an etcd revision).",
  },
  {
    mistake: "An election timeout close to the network round trip",
    consequence: "Followers time out on healthy leaders and elections churn. The paper’s rule: broadcast time ≪ election timeout ≪ mean time between failures.",
  },
  {
    mistake: "Adding voters to scale reads",
    consequence: "Every extra voter makes the quorum bigger and writes slower. Add non-voting members instead (etcd learners, ZooKeeper observers).",
  },
];

export const TAKEAWAYS: React.ReactNode[] = [
  "Consensus exists to stop split brain: decisions need a majority, and two disjoint groups can’t both have one.",
  "Raft splits the problem into leader election, log replication and safety. Every server is a follower, candidate or leader, and time is divided into numbered terms.",
  "A follower that hears nothing for a randomized election timeout (150–300 ms in the paper’s example) becomes a candidate, bumps the term and asks for votes; each server votes once per term, only for a candidate whose log is at least as up to date.",
  "The leader replicates entries with AppendEntries; the prevLogIndex / prevLogTerm check makes a follower’s log match the leader’s, deleting conflicting entries.",
  "An entry commits when it is on a majority and is from the leader’s current term (Figure 8); older entries commit with it. Committed entries are never lost.",
  "2f+1 servers tolerate f failures. A minority leader can’t commit; the majority elects a higher term, and the old leader steps down when it hears it.",
  "Production Raft adds pre-vote and check-quorum, ReadIndex or leases for linearizable reads, snapshots, and membership changes.",
  "Most systems don’t need to embed Raft: a lease in etcd or ZooKeeper plus a fencing token gives you a single active leader.",
];

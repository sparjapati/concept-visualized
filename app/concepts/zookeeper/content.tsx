/** Text and data for the ZooKeeper and coordination page, kept apart from its layout in page.tsx. */
import type { AnalogyItem } from "@/components/concept/analogy";
import type { DataTableRow } from "@/components/concept/data-table";
import type { DecisionRow } from "@/components/concept/decision-table";

const row = (key: string, ...cells: React.ReactNode[]): DataTableRow => ({ key, cells });

export const FACTS = `Who is the leader right now?
Which nodes are alive?
Who currently holds this lock?
What is the current config?
Which node owns which shard?`;

export const RECEPTION_ANALOGY: AnalogyItem[] = [
  { analogy: "meeting rooms with no booking system, and two groups arguing in the same room", stands_for: "split brain" },
  { analogy: "the building hires one receptionist with one whiteboard", stands_for: "a coordination service" },
  { analogy: "your booking is written on a peg that falls off if you stop checking in", stands_for: "an ephemeral znode tied to your session heartbeat" },
  { analogy: "the whiteboard holds names and room numbers, never the meeting’s contents", stands_for: "coordination metadata, not application data" },
  { analogy: "if the receptionist can’t confirm with two colleagues, they say “come back in a minute” rather than guess", stands_for: "a quorum: refusing service rather than risking a double booking" },
];

export const ZNODE_TYPES: DataTableRow[] = [
  row("persistent", <strong key="s">Persistent</strong>, "Stays until explicitly deleted: config, static structure"),
  row("ephemeral", <strong key="s">Ephemeral</strong>, <><strong>Deleted automatically when the creating client’s session ends.</strong> The key primitive</>),
  row("sequential", <strong key="s">Sequential</strong>, <>ZooKeeper appends an increasing counter to the name: <code>lock-0000000001</code></>),
];

export const RECIPES: DataTableRow[] = [
  row("election", <strong key="s">Leader election</strong>, "Ephemeral sequential znodes; the lowest number wins"),
  row("lock", <strong key="s">Distributed lock</strong>, "The same, but the holder does its work and deletes its node"),
  row("membership", <strong key="s">Service discovery, membership</strong>, <>Each instance creates an ephemeral node under <code>/services/api/</code>; the children <em>are</em> the live set</>),
  row("config", <strong key="s">Configuration</strong>, "A persistent znode plus a watch, so every node learns of changes"),
  row("queues", <strong key="s">Barriers, queues</strong>, "Possible, but usually the wrong tool"),
];

export const CURATOR_CODE = `// Leader election via Curator: the library handles sessions, retries and reconnection.
val latch = LeaderLatch(curatorClient, "/election/scheduler", instanceId)

latch.addListener(object : LeaderLatchListener {
    override fun isLeader() {
        // Became leader. Everything here must be safe to stop abruptly:
        // losing the ZooKeeper session revokes leadership without warning.
        scheduler.start()
    }

    override fun notLeader() {
        // Lost leadership, possibly only because our session expired while we were fine.
        // Stop immediately; another instance may already be leading.
        scheduler.stop()
    }
})

latch.start()`;

export const QUORUM_SIZES: DataTableRow[] = [
  row("3", "3", "2", "1"),
  row("5", "5", "3", "2"),
  row("7", "7", "4", "3"),
];

export const SIDES = `Majority side (3 nodes)          Minority side (2 nodes)
├── has quorum                   ├── no quorum
├── elects or keeps a leader     ├── cannot elect a leader
├── accepts writes               ├── REFUSES writes
└── sessions stay alive          └── servers stop serving; clients must reconnect
                                     to a majority server or their sessions EXPIRE`;

export const FENCING_FAILURE = `1. Node A acquires the lock.
2. Node A hits a 30-second GC pause.
3. A's session expires; ZooKeeper releases the lock.
4. Node B acquires the lock and starts writing.
5. Node A wakes up, still believing it holds the lock, and writes too.`;

export const FENCING_CODE = `// The token makes a stale leader harmless at the point of writing.
val token = lock.acquire()          // monotonically increasing; never reused

storage.write(data, fencingToken = token)
// The storage rejects this if it has already accepted a higher token,
// so a leader that was paused and superseded can't corrupt anything.`;

export const NOT_FOR: DataTableRow[] = [
  row("db", "A database", "About 1 MB per znode, thousands of writes a second, the whole dataset in memory on every server"),
  row("queue", "A message queue", "Recipes exist, but watch semantics make it a poor one"),
  row("cache", "A cache", "The wrong performance profile entirely"),
  row("ha", "Highly available under partition", "Deliberately CP: the minority side stops"),
  row("path", "Something on the request path", "If ZooKeeper is down, your app should degrade, not stop"),
];

export const USED_BY: DataTableRow[] = [
  row("kafka", <strong key="s">Kafka (before KRaft)</strong>, "Broker membership, controller election, topic metadata"),
  row("hbase", <strong key="s">HBase</strong>, "Master election, region-server membership"),
  row("hadoop", <strong key="s">Hadoop, YARN</strong>, "NameNode and ResourceManager high availability"),
  row("others", <strong key="s">Solr, Druid, Flink, Vitess</strong>, "Cluster topology and coordination"),
];

export const ALTERNATIVES: DataTableRow[] = [
  row("zk", <strong key="s">ZooKeeper</strong>, "ZAB", "Mature, JVM, hierarchical model, Curator recipes"),
  row("etcd", <strong key="s">etcd</strong>, "Raft", "gRPC and HTTP, a simple key-value store with leases: what Kubernetes stores everything in"),
  row("consul", <strong key="s">Consul</strong>, "Raft", "Coordination plus service discovery, health checks and DNS"),
  row("embedded", <strong key="s">Embedded Raft</strong>, "Raft", "No separate cluster to run (KRaft, CockroachDB): the trend for new systems"),
];

export const USE_ONE = "Use a coordination service";
export const SKIP = "You don’t need one";
export const NEED_OPTIONS = [USE_ONE, SKIP];

export const NEED_ROWS: DecisionRow[] = [
  {
    question: "Would two nodes doing the same job at once cause damage?",
    answers: { [USE_ONE]: "Yes", [SKIP]: "No: the work is idempotent or partitioned" },
    examples: { [USE_ONE]: "Two schedulers both running the nightly billing, double-charging customers", [SKIP]: "Stateless API servers behind a load balancer" },
  },
  {
    question: "Must nodes agree on one changing fact?",
    answers: { [USE_ONE]: "Yes", [SKIP]: "No: it’s static config" },
    examples: { [USE_ONE]: "Which instance owns shard 7 right now", [SKIP]: "A fixed list of workers in a deploy manifest" },
  },
  {
    question: "Does your database already provide it?",
    answers: { [USE_ONE]: "No", [SKIP]: "Yes: use it" },
    examples: { [USE_ONE]: "A system spanning several stores with no shared transaction", [SKIP]: "A Postgres advisory lock or a unique-constraint insert in a single-database app" },
  },
  {
    question: "Is the fact small and rarely changing?",
    answers: { [USE_ONE]: "Yes", [SKIP]: "No: it’s high-volume application data" },
    examples: { [USE_ONE]: "Leader identity, the config version", [SKIP]: "Per-request state, which belongs in your datastore" },
  },
];

export const ZK = "ZooKeeper";
export const ETCD = "etcd";
export const CONSUL = "Consul";
export const WHICH_OPTIONS = [ZK, ETCD, CONSUL];

export const WHICH_ROWS: DecisionRow[] = [
  {
    question: "What does your stack already run?",
    answers: { [ZK]: "JVM ecosystem tools", [ETCD]: "Kubernetes", [CONSUL]: "A multi-datacenter fleet" },
    examples: {
      [ZK]: "An HBase, Solr or Flink platform where it’s already deployed",
      [ETCD]: "A Kubernetes operator needing leader election: etcd is already there",
      [CONSUL]: "Service discovery across VMs and datacenters",
    },
  },
  {
    question: "Do you need service discovery with health checks and DNS?",
    answers: { [ZK]: "Build it from recipes", [ETCD]: "Basic, via leases", [CONSUL]: "Yes, built in" },
    examples: { [ZK]: "Ephemeral nodes under /services", [ETCD]: "Simple registration with a lease", [CONSUL]: "Services registered with health-check endpoints" },
  },
  {
    question: "Will you run a separate cluster at all?",
    answers: { [ZK]: "Accepted", [ETCD]: "Accepted, or managed by the platform", [CONSUL]: "Accepted" },
    examples: {
      [ZK]: "An existing ensemble with ops experience",
      [ETCD]: "The cluster’s own etcd, run by the Kubernetes provider",
      [CONSUL]: "A team already running Consul agents on every VM",
    },
  },
  {
    question: "Are you building a new distributed system?",
    answers: { [ZK]: "Probably not", [ETCD]: "Maybe, as an external dependency", [CONSUL]: "Rarely" },
    examples: {
      [ZK]: "Kafka itself moved off it, to KRaft",
      [ETCD]: "Kubernetes-ecosystem tools that keep their state in etcd",
      [CONSUL]: "Embedding a Raft library, as KRaft and CockroachDB do, usually beats any external service",
    },
  },
];

export const MISTAKES: DataTableRow[] = [
  row("db", "Using it as a datastore", "Memory exhaustion and poor write throughput: every server holds everything in RAM"),
  row("stale", "Assuming reads are fresh", <>Reads are served locally and can be stale; call <code>sync()</code> when it matters</>),
  row("herd", "Watching the parent znode in an election", "The herd effect: every client wakes on every change"),
  row("session", "Ignoring session expiry", "A node keeps acting as leader after losing its session: split brain on top of ZooKeeper"),
  row("fencing", "Locking without fencing tokens", "A GC-paused holder wakes up and writes after another node took over"),
  row("even", "An even number of servers", "4 servers tolerate the same single failure as 3, with slower writes"),
  row("path", "Putting it on the request path", "Your app’s availability can no longer exceed ZooKeeper’s"),
  row("recipes", "Hand-rolling the recipes", "Use Curator; correct retry and reconnection handling is harder than it looks"),
  row("wan", "Spreading an ensemble across regions", "Every write pays a cross-region round trip, and a WAN blip costs quorum"),
];

export const TAKEAWAYS = [
  <>
    <strong>It’s an agreement service, not a database:</strong> small facts, agreed reliably.
  </>,
  <>
    <strong>Ephemeral sequential znodes</strong> make elections, locks and membership work, and clean themselves up when a client
    dies.
  </>,
  <>
    <strong>Writes are linearizable through the leader; reads are local and may be stale.</strong> More servers: faster reads, slower
    writes.
  </>,
  <>
    <strong>Majority quorum makes split brain impossible:</strong> two disjoint groups can’t both hold more than half.
  </>,
  <>
    <strong>Losing your session means losing leadership,</strong> immediately, however healthy your process feels.
  </>,
  <>
    <strong>A lock without a fencing token isn’t a safety guarantee:</strong> the resource must reject stale tokens.
  </>,
  <>
    <strong>Keep it off the request path,</strong> and don’t reach for it when one database already gives you the lock you need.
  </>,
];

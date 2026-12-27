import type { AnalogyItem } from "@/components/concept/analogy";
import type { DataTableRow } from "@/components/concept/data-table";
import type { DecisionRow } from "@/components/concept/decision-table";
import type { Pitfall } from "@/components/concept/pitfall-list";

export const LIBRARY_ANALOGY: AnalogyItem[] = [
  {
    analogy: "A library keeps one card catalogue at the front desk that says which shelf holds every volume of every book",
    stands_for: "the NameNode / GFS master holding the namespace and the block map",
  },
  {
    analogy: "A long book is bound as several volumes of the same thickness, and only the last one is thinner",
    stands_for: "a file split into fixed-size blocks, the last block holding what is left",
  },
  {
    analogy: "The library buys three copies of each volume and puts one in this reading room and two on different shelves in another room",
    stands_for: "replication factor 3 with rack awareness: one rack, then two nodes on a second rack",
  },
  {
    analogy: "You look the book up at the desk, then walk to the shelf and take it yourself; the librarian never carries books",
    stands_for: "the client gets locations from the NameNode and reads bytes straight from DataNodes",
  },
  {
    analogy: "Each shelf attendant checks in with the desk every few seconds; if one stops checking in for a long while, the desk orders fresh copies of everything on that shelf",
    stands_for: "heartbeats, the dead-node timeout and re-replication",
  },
  {
    analogy: "If the only catalogue burns, the books are still on the shelves but nobody can find them",
    stands_for: "the single NameNode as a single point of failure, fixed by HA standbys",
  },
];

export const TERMS: DataTableRow[] = [
  { key: "master", cells: ["Metadata server", "master", "NameNode (Active + Standby with HA)"] },
  { key: "data", cells: ["Data server", "chunkserver", "DataNode"] },
  { key: "unit", cells: ["Unit of placement", "chunk, 64 MB", "block, 128 MB since Hadoop 2 (64 MB in Hadoop 1)"] },
  { key: "copies", cells: ["Default copies", "3 replicas (configurable per namespace region)", "dfs.replication = 3"] },
  { key: "writes", cells: ["Write model", "random writes plus atomic record append; a lease picks a primary replica to order mutations", "strictly one writer per file; write-once except appends and truncates (no random writes)"] },
  { key: "log", cells: ["Metadata durability", "operation log, replicated, with checkpoints", "EditLog plus FsImage checkpoints; JournalNodes with HA"] },
];

export const DECIDE_OPTIONS = ["3× replication", "Erasure coding (RS-6-3)"];

export const DECIDE_ROWS: DecisionRow[] = [
  {
    question: "How often is the data read or rewritten?",
    answers: {
      "3× replication": "Hot data: three full copies give three places to read from and a cheap repair.",
      "Erasure coding (RS-6-3)": "Warm or cold data that is rarely read; spare read copies would sit idle.",
    },
    examples: {
      "3× replication": "Today’s click logs that dozens of Spark jobs scan every hour.",
      "Erasure coding (RS-6-3)": "Last year’s raw logs, kept for audits and an occasional backfill.",
    },
  },
  {
    question: "How big are the files?",
    answers: {
      "3× replication": "Any size; a small file still costs exactly 3× its bytes.",
      "Erasure coding (RS-6-3)": "Large files that fill whole stripes; a file smaller than one cell still pays for 3 parity cells.",
    },
    examples: {
      "3× replication": "Millions of 1 MB thumbnails (better: pack them, but EC would make each one cost 4×).",
      "Erasure coding (RS-6-3)": "Multi-gigabyte Parquet partitions of a data warehouse.",
    },
  },
  {
    question: "Does the writer need append, hflush or hsync?",
    answers: {
      "3× replication": "Yes: replicated files support append and durable flushes.",
      "Erasure coding (RS-6-3)": "No: on EC files hflush/hsync are no-ops and append/truncate throw.",
    },
    examples: {
      "3× replication": "An HBase write-ahead log that must be durable before each write is acknowledged.",
      "Erasure coding (RS-6-3)": "A nightly compaction job that writes a file once and closes it.",
    },
  },
  {
    question: "How big is the cluster?",
    answers: {
      "3× replication": "Works on 3 nodes; rack awareness needs 2 racks.",
      "Erasure coding (RS-6-3)": "Needs at least 9 DataNodes, and 3+ racks to survive a rack loss (ideally 9).",
    },
    examples: {
      "3× replication": "A 6-node cluster in two racks for a team’s analytics.",
      "Erasure coding (RS-6-3)": "A 200-node cluster across 20 racks storing petabytes of history.",
    },
  },
  {
    question: "What does a disk failure cost you?",
    answers: {
      "3× replication": "Copy one replica per lost block: low network and CPU.",
      "Erasure coding (RS-6-3)": "Read 6 cells and decode per lost cell: about 6× the network traffic plus CPU.",
    },
    examples: {
      "3× replication": "A cluster whose top-of-rack links are already busy with jobs.",
      "Erasure coding (RS-6-3)": "A storage-heavy cluster where saving half the disks outweighs slower repairs.",
    },
  },
];

export const STORE_OPTIONS = ["Distributed file system", "Object storage", "Block storage"];

export const STORE_ROWS: DecisionRow[] = [
  {
    question: "How does the application talk to it?",
    answers: {
      "Distributed file system": "A file-system API with directories, rename and streaming reads.",
      "Object storage": "HTTP PUT/GET of whole objects by key in a bucket.",
      "Block storage": "A raw disk attached to one machine, formatted with a local file system.",
    },
    examples: {
      "Distributed file system": "Spark jobs reading hdfs:// paths on the same nodes that store the data.",
      "Object storage": "A photo app storing uploads in S3 and serving them through a CDN.",
      "Block storage": "A PostgreSQL server’s data directory on an EBS volume.",
    },
  },
  {
    question: "Where does compute run?",
    answers: {
      "Distributed file system": "Next to the data: the scheduler places tasks on nodes holding the blocks.",
      "Object storage": "Anywhere: storage and compute scale separately over the network.",
      "Block storage": "On the single machine the volume is attached to.",
    },
    examples: {
      "Distributed file system": "An on-premises Hadoop cluster running MapReduce for data locality.",
      "Object storage": "A data lake on S3 queried by Athena or by short-lived Spark clusters.",
      "Block storage": "A VM running a database that needs low-latency random I/O.",
    },
  },
  {
    question: "What scale and access pattern?",
    answers: {
      "Distributed file system": "Huge files, sequential scans, write once read many.",
      "Object storage": "Any number of objects of any size, read whole or by range, rarely changed in place.",
      "Block storage": "Small random reads and writes at low latency.",
    },
    examples: {
      "Distributed file system": "Petabytes of web crawl or log data processed in batches.",
      "Object storage": "Backups, media files, model checkpoints, static website assets.",
      "Block storage": "Transactional database pages, a message broker’s log segments.",
    },
  },
];

export const PITFALLS: Pitfall[] = [
  {
    mistake: "Storing millions of tiny files",
    consequence:
      "Every file and block is an object in NameNode heap. 128 files of 1 MB are 256 objects; one 128 MB file is 2. Pack small files (SequenceFile, Parquet, HAR) or compact them.",
  },
  {
    mistake: "Leaving rack awareness unconfigured",
    consequence:
      "Without a topology script every node is in /default-rack, so all three replicas can land in one rack and one switch failure takes all of them.",
  },
  {
    mistake: "Turning on erasure coding for hot or appending data",
    consequence: "Reads lose the spare replicas, repairs cost about 6× the traffic, and hflush/hsync stop guaranteeing anything.",
  },
  {
    mistake: "Shortening the dead-node timeout to repair faster",
    consequence: "A node rebooting for a kernel patch now triggers a storm of re-replication, then a storm of excess-replica deletion when it returns.",
  },
  {
    mistake: "Running one NameNode in production",
    consequence: "Its crash stops the whole cluster even though every DataNode is fine. Run HA: Active + Standby NameNodes with 3+ JournalNodes and ZooKeeper failover.",
  },
  {
    mistake: "Treating object storage as a drop-in file system",
    consequence: "Directory rename on general-purpose S3 buckets is a copy of every object under the prefix, not an atomic metadata change, so jobs that commit by renaming need an S3-aware committer.",
  },
];

export const TAKEAWAYS: React.ReactNode[] = [
  "A DFS splits files into large blocks spread over many cheap machines and assumes they fail all the time.",
  "One master holds only metadata; bytes flow between clients and data nodes, never through the master.",
  "HDFS puts replica 1 on the writer, replicas 2 and 3 on one other rack: survives a rack loss with only one cross-rack copy on write.",
  "Failure detection is slow on purpose: with defaults a DataNode is declared dead after 630 s, and only then is it repaired.",
  "RS-6-3 erasure coding halves storage (1.5× vs 3×) and survives 3 failures, but costs 6× repair traffic, needs 9 nodes and suits large, cold, write-once files.",
  "The single master caps file count and is a single point of failure: HA standbys, federation and Colossus each fix one part of that.",
];

export const WRITE_CODE = `// Hadoop FileSystem API (illustrative paths). Kotlin.
val conf = Configuration()                       // reads core-site.xml / hdfs-site.xml
val fs = FileSystem.get(URI("hdfs://namenode:8020"), conf)

val path = Path("/logs/2026/12/27/clicks.log")
// overwrite, buffer, replication, block size: per-file overrides of dfs.replication / dfs.blocksize
fs.create(path, true, 4096, 3.toShort(), 128L * 1024 * 1024).use { out ->
    out.write("user=42 page=/home\\n".toByteArray())
    out.hsync()                                   // durable on all pipeline DataNodes
}

// Read: the NameNode returns block locations; bytes come from the nearest DataNode.
fs.open(path).bufferedReader().useLines { lines -> lines.forEach(::println) }

val status = fs.getFileStatus(path)
fs.getFileBlockLocations(status, 0, status.len).forEach { block ->
    println("offset=\${block.offset} hosts=\${block.hosts.joinToString()}")
}`;

export const EC_CODE = `// Erasure-code a cold directory (Hadoop 3.0+). New files written under it are striped;
// existing files keep their layout until rewritten (e.g. copied with distcp).
val dfs = FileSystem.get(URI("hdfs://namenode:8020"), Configuration()) as DistributedFileSystem
dfs.setErasureCodingPolicy(Path("/archive/2025"), "RS-6-3-1024k")
println(dfs.getErasureCodingPolicy(Path("/archive/2025"))?.name)

// Same from the shell:
//   hdfs ec -setPolicy -path /archive/2025 -policy RS-6-3-1024k`;

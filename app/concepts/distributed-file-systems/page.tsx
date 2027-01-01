import type { Metadata } from "next";
import { Analogy } from "@/components/concept/analogy";
import { BulletList } from "@/components/concept/bullet-list";
import { Callout } from "@/components/concept/callout";
import { CodeBlock } from "@/components/concept/code-block";
import { ConceptLink } from "@/components/concept/concept-link";
import { ConceptPage } from "@/components/concept/concept-page";
import { DataTable } from "@/components/concept/data-table";
import { DecisionTable } from "@/components/concept/decision-table";
import { PitfallList } from "@/components/concept/pitfall-list";
import { Section } from "@/components/concept/section";
import { SubHeading } from "@/components/concept/sub-heading";
import { Takeaways } from "@/components/concept/takeaways";
import { DfsProvider, DfsSim, ShowDfs } from "@/components/sims/dfs/dfs-sim";
import { FlowChain } from "@/components/viz/flow-chain";
import { StickySim } from "@/components/viz/sticky-sim";
import { conceptMetadata } from "@/lib/metadata";
import {
  DECIDE_OPTIONS,
  DECIDE_ROWS,
  EC_CODE,
  LIBRARY_ANALOGY,
  PITFALLS,
  STORE_OPTIONS,
  STORE_ROWS,
  TAKEAWAYS,
  TERMS,
  WRITE_CODE,
} from "./content";

const SLUG = "distributed-file-systems";

export const metadata: Metadata = conceptMetadata(SLUG);

const link = "underline underline-offset-4 hover:text-flow-primary";

function Row({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap gap-2">{children}</div>;
}

function Source({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a className={link} href={href}>
      {children}
    </a>
  );
}

export default function DistributedFileSystemsPage() {
  return (
    <ConceptPage slug={SLUG}>
      <DfsProvider>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div className="lg:order-2">
            <StickySim>
              <DfsSim />
            </StickySim>
          </div>

          <div className="space-y-14 lg:order-1">
            <Section id="why" title="Why a distributed file system?">
              <p>
                In 2003 Google needed to store web crawls and logs as files of many gigabytes, written once and then scanned by batch
                jobs, on thousands of cheap machines. Three facts shaped the design of the{" "}
                <Source href="https://research.google/pubs/the-google-file-system/">Google File System (GFS)</Source> and of HDFS,
                its open-source re-implementation in Hadoop:
              </p>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>Files are bigger than a disk.</strong> So a file is cut into large fixed-size pieces (GFS <em>chunks</em>,
                    HDFS <em>blocks</em>) spread over many machines.
                  </>,
                  <>
                    <strong>Failure is normal.</strong> The HDFS guide puts it as “hardware failure is the norm rather than the
                    exception”: with thousands of disks, some are always broken, so every piece is stored more than once and repaired
                    automatically.
                  </>,
                  <>
                    <strong>Throughput beats latency.</strong> Jobs read whole files sequentially, so the system is tuned for
                    streaming large reads, not for millisecond lookups or small random writes.
                  </>,
                ]}
              />
              <p>
                The sim is a 12-node HDFS cluster in 3 racks with a 1 GB file already written. Each coloured square is one copy of
                one block. The underlined node <code>r1n1</code> is where the client runs.
              </p>
              <Row>
                <ShowDfs action={{ type: "preset" }}>Show me: the file’s 8 blocks</ShowDfs>
              </Row>
            </Section>

            <Section id="architecture" title="One master for metadata, many nodes for data">
              <p>
                Both systems split the work in two. A single <strong>master</strong> (HDFS: <strong>NameNode</strong>) holds the
                namespace in memory: the directory tree, which blocks make up each file, and which nodes hold each block. Many{" "}
                <strong>data nodes</strong> (GFS chunkservers, HDFS DataNodes) store blocks as ordinary files on local disks.
              </p>
              <FlowChain
                label="Control and data paths"
                steps={[
                  { label: "Client", detail: "open /logs/clicks.log" },
                  { label: "NameNode", detail: "block IDs + locations", tone: "primary" },
                  { label: "Client", detail: "connects directly" },
                  { label: "DataNode", detail: "streams the bytes", tone: "success" },
                ]}
              />
              <p>
                The master never touches file contents. In the GFS paper, clients never read or write file data through the master;
                they ask it which chunkservers to contact, cache the answer, and talk to those directly. That keeps a single machine
                from becoming the bandwidth bottleneck: it answers small metadata requests while hundreds of data nodes move the
                bytes in parallel.
              </p>
              <Analogy items={LIBRARY_ANALOGY} />
              <DataTable columns={["", "GFS (2003 paper)", "HDFS (Hadoop 3.x)"]} rows={TERMS} />
            </Section>

            <Section id="blocks" title="Files become large blocks">
              <p>
                HDFS cuts a file into blocks of <code>dfs.blocksize</code>, 128 MB by default since Hadoop 2 (64 MB in Hadoop 1, the
                same as GFS chunks). Only the last block is smaller: a 500 MB file is three 128 MB blocks and one of 116 MB, and that
                last block uses 116 MB of disk, not 128.
              </p>
              <p>
                Large blocks mean few objects for the master to track and long sequential reads for the disks. A 1 GB file is 8
                block entries at 128 MB, 16 at 64 MB. The price: a file smaller than a block still costs a full metadata entry, which
                is where the small-files problem below comes from.
              </p>
              <Row>
                <ShowDfs action={{ type: "preset", config: { fileMB: 500 } }}>Show me: a 500 MB file</ShowDfs>
                <ShowDfs action={{ type: "preset", config: { blockMB: 64 } }}>Show me: 64 MB blocks</ShowDfs>
              </Row>
            </Section>

            <Section id="placement" title="Rack-aware replica placement">
              <p>
                Machines share a rack switch and often a power feed, so a whole rack can vanish at once. With the default
                replication of 3, HDFS’s placement rule is:
              </p>
              <BulletList
                items={[
                  <>Replica 1 on the writer’s own node if the client runs on a DataNode, otherwise on a random node.</>,
                  <>Replica 2 on a node in a different (remote) rack.</>,
                  <>Replica 3 on a different node in that same remote rack.</>,
                ]}
              />
              <p>
                Two racks hold every block, so losing any one rack leaves at least one copy. Two of the three copies share a rack, so
                a write crosses between racks only once; the HDFS guide notes this “cuts the inter-rack write traffic”. Reads can
                still use any of the three.
              </p>
              <Row>
                <ShowDfs action={{ type: "preset", config: { writer: "outside" } }}>Show me: a client outside the cluster</ShowDfs>
                <ShowDfs action={{ type: "preset", kill: ["r2n1", "r2n2", "r2n3", "r2n4"] }}>Show me: rack 2 fails</ShowDfs>
              </Row>
              <Callout tone="side">
                HDFS only knows racks if you tell it: without a topology script every node reports <code>/default-rack</code> and the
                rack rule cannot spread anything.
              </Callout>
            </Section>

            <Section id="write-read" title="The write pipeline and the read path">
              <SubHeading>Writing</SubHeading>
              <p>
                The client asks the NameNode to add a block and gets back three DataNodes chosen by the placement rule. It streams
                the block in small packets to the first, which stores each packet and forwards it to the second, which forwards it to
                the third. Acknowledgements travel back up the same chain. Each node uses its full outbound bandwidth once instead
                of the client sending three copies. GFS does the same, pushing data linearly along a chain of chunkservers,
                separately from the control messages.
              </p>
              <p>
                GFS also allowed concurrent writers: the master grants one replica a <strong>lease</strong> (initially 60 seconds)
                to act as primary and order all mutations, and <strong>record append</strong> let many producers append to one file
                atomically. HDFS chose a simpler model: strictly one writer per file, write-once except appends and truncates.
              </p>
              <SubHeading>Reading</SubHeading>
              <p>
                The client asks the NameNode for the block locations, which come back sorted by network distance from the reader.
                It reads from the nearest replica and verifies checksums; if a node does not answer or the checksum fails, it moves
                to the next location. Pick “Read” in the sim, then crash <code>r1n1</code>: the client first times out on it, then
                reads from another rack.
              </p>
              <Row>
                <ShowDfs action={{ type: "preset", view: "read" }}>Show me: the read path</ShowDfs>
                <ShowDfs action={{ type: "preset", view: "read", kill: ["r1n1"], running: false }}>Show me: a read after r1n1 dies</ShowDfs>
              </Row>
            </Section>

            <Section id="failures" title="Detecting failures and re-replicating">
              <p>
                Every DataNode sends the NameNode a heartbeat every 3 seconds (<code>dfs.heartbeat.interval</code>) and periodic
                block reports listing what it stores. When heartbeats stop, the NameNode waits:
              </p>
              <BulletList
                items={[
                  <>After 30 s without one the node is <strong>stale</strong> (<code>dfs.namenode.stale.datanode.interval</code>).</>,
                  <>
                    After <code>2 × recheck-interval + 10 × heartbeat</code> = 2 × 300 s + 10 × 3 s = <strong>630 s (10.5 min)</strong>{" "}
                    it is declared <strong>dead</strong>.
                  </>,
                  <>
                    Only then does every block it held count as under-replicated. Every 3 s the NameNode hands copy jobs to
                    DataNodes, blocks with the fewest live copies first, and each target copies from a surviving replica.
                  </>,
                ]}
              />
              <p>
                The wait is deliberate. Most outages are reboots and short network blips; re-replicating a node with 10 TB the moment
                it misses a heartbeat would flood the network, then waste more work deleting excess replicas when it comes back. The
                cost is a 10-minute window where the NameNode still believes in copies that are gone. In the sim, compare “NameNode
                sees short” with “Actually short” during that window.
              </p>
              <Row>
                <ShowDfs action={{ type: "preset", kill: ["r1n1"] }}>Show me: crash r1n1 and wait</ShowDfs>
                <ShowDfs action={{ type: "preset", killBlock: true }}>Show me: all three copies die</ShowDfs>
              </Row>
              <p>
                Three copies protect against any two failures before the repair finishes. Lose all three before then and the block
                is gone, which is why the repair window and correlated failures (one rack, one power feed, one bad firmware batch)
                matter more than the replica count alone.
              </p>
            </Section>

            <Section id="erasure-coding" title="Erasure coding: half the disks, harder repairs" collapsible>
              <p>
                Three copies cost 200% extra storage. Since Hadoop 3.0, HDFS can instead <strong>erasure-code</strong> a directory.
                The default policy, <code>RS-6-3-1024k</code>, cuts data into 1 MB cells, deals them round-robin across 6 data blocks
                and computes 3 Reed–Solomon parity cells per stripe of 6. The 9 internal blocks of a <em>block group</em> go to 9
                different DataNodes, spread across racks.
              </p>
              <BulletList
                items={[
                  <>
                    <strong>Storage:</strong> 9 cells stored per 6 of data = 1.5×, against 3× for replication.
                  </>,
                  <>
                    <strong>Durability:</strong> any 6 of the 9 rebuild the data, so it survives any 3 lost cells (replication
                    survives 2).
                  </>,
                  <>
                    <strong>Repair:</strong> rebuilding one lost cell block reads 6 surviving ones and decodes, about 6× the network
                    traffic of copying one replica, plus CPU.
                  </>,
                  <>
                    <strong>Reads:</strong> a client reads 6 nodes in parallel; if a data cell is missing it reads parity and decodes
                    (a degraded read).
                  </>,
                ]}
              />
              <Row>
                <ShowDfs action={{ type: "preset", config: { mode: "ec" } }}>Show me: RS-6-3 striping</ShowDfs>
                <ShowDfs action={{ type: "preset", config: { mode: "ec" }, kill: ["r1n1"], now: 640, running: false }}>
                  Show me: rebuild after a crash
                </ShowDfs>
                <ShowDfs action={{ type: "preset", config: { mode: "ec", fileMB: 1 } }}>Show me: a 1 MB file, erasure-coded</ShowDfs>
              </Row>
              <p>
                The last preset is the catch: a 1 MB file fills one data cell but still gets 3 parity cells, so it costs 4 MB, more
                than 3× replication. Erasure coding also needs at least 9 DataNodes (and 3+ racks to survive a rack loss), and on EC
                files <code>hflush</code>/<code>hsync</code> are no-ops while <code>append</code> and <code>truncate</code> throw. It
                is meant for large, warm or cold, write-once data.
              </p>
            </Section>
          </div>
        </div>
      </DfsProvider>

      <div className="max-w-3xl space-y-14">
        <Section id="single-master" title="The single master’s limits, and what replaced it">
          <p>
            One master keeps the design simple, consistent and easy to reason about. It also creates three limits, and each later
            design names the one it fixes.
          </p>
          <SubHeading>Memory caps the number of files</SubHeading>
          <p>
            The whole namespace lives in the master’s RAM. Every file, directory and block is an object in NameNode heap; Cloudera’s
            sizing guide uses about 150 bytes per object as a rule of thumb. 128 files of 1 MB are 256 objects (about 38 KB); one
            128 MB file is 2 objects (about 300 bytes). The same bytes cost over 100× more metadata as small files, and the sim’s
            “objects in memory” counter shows it. This is the <strong>small-files problem</strong>.
          </p>
          <SubHeading>One machine is a single point of failure</SubHeading>
          <p>
            Before Hadoop 2.0.0 the NameNode was a single point of failure: the data survived a crash, but nobody could find it
            until an operator restarted the NameNode. <strong>HDFS HA</strong> runs an Active and one or more Standby NameNodes (more
            than two since Hadoop 3.0). The Active writes every namespace change to a quorum of <strong>JournalNodes</strong> (at
            least 3; N of them tolerate (N − 1) / 2 failures), the Standby replays them, and DataNodes report blocks to both. A
            ZooKeeper Failover Controller on each NameNode host elects the Active and triggers failover.
          </p>
          <FlowChain
            label="HDFS high availability"
            steps={[
              { label: "Active NameNode", detail: "writes edits", tone: "primary" },
              { label: "3 JournalNodes", detail: "quorum log", tone: "side" },
              { label: "Standby NameNode", detail: "replays, ready to take over" },
            ]}
          />
          <p>
            This is the same pattern as a{" "}
            <ConceptLink slug="write-ahead-log" className={link}>
              write-ahead log
            </ConceptLink>{" "}
            replicated by quorum, with leader election by{" "}
            <ConceptLink slug="zookeeper" className={link}>
              ZooKeeper
            </ConceptLink>
            . HA fixes availability but not size: there is still one active namespace in one heap.
          </p>
          <SubHeading>One namespace caps scale</SubHeading>
          <p>
            <strong>HDFS Federation</strong> runs several independent NameNodes, each owning part of the namespace (say{" "}
            <code>/user</code> and <code>/logs</code>) and its own block pool, over one shared set of DataNodes. It scales metadata
            by splitting it, much as{" "}
            <ConceptLink slug="database-scaling" className={link}>
              sharding a database
            </ConceptLink>{" "}
            does, but each namespace still has the single-heap limit.
          </p>
          <p>
            Google hit the same wall. Its successor to GFS, <strong>Colossus</strong>, replaced the single master with many{" "}
            <em>Curators</em> that store file-system metadata in Bigtable, which Google says let it scale over 100× past the largest
            GFS clusters; data still flows directly between clients and the storage servers (
            <Source href="https://cloud.google.com/blog/products/storage-data-transfer/a-peek-behind-colossus-googles-file-system">
              Google Cloud blog, 2021
            </Source>
            ).
          </p>
        </Section>

        <Section id="object-storage" title="Distributed file systems vs object storage">
          <p>
            Many new data platforms keep their files in object storage such as Amazon S3 instead of HDFS. An object store drops the
            file-system parts: no directory tree (a “folder” is a key prefix), no append to an existing object in a general-purpose
            bucket, and objects are written whole with PUT or multipart upload over HTTP. In return storage and compute scale
            separately, durability and repair are the provider’s job, and there is no master heap to outgrow. The trade-off is
            locality: HDFS runs tasks on the nodes holding the blocks, while object storage always reads over the network.
          </p>
          <p>
            Object stores are covered in{" "}
            <ConceptLink slug="blobs-and-large-objects" className={link}>
              BLOBs and large objects
            </ConceptLink>
            . Many of them spread objects across nodes with{" "}
            <ConceptLink slug="consistent-hashing" className={link}>
              consistent hashing
            </ConceptLink>{" "}
            or a partitioned metadata service instead of one master.
          </p>
        </Section>
      </div>

      <Section id="how-to-decide" title="How to decide: replication or erasure coding?">
        <p className="max-w-3xl">Most clusters use both: replication for hot and appending data, erasure coding for large cold directories.</p>
        <DecisionTable options={DECIDE_OPTIONS} rows={DECIDE_ROWS} />
      </Section>

      <Section id="which-storage" title="How to decide: file system, object store or block storage?">
        <DecisionTable options={STORE_OPTIONS} rows={STORE_ROWS} />
      </Section>

      <div className="max-w-3xl space-y-14">
        <Section id="code" title="Using HDFS from code" collapsible>
          <p>
            The Hadoop <code>FileSystem</code> API hides the NameNode and the pipeline: <code>create</code> picks DataNodes and
            streams the pipeline, <code>open</code> fetches block locations and reads from the nearest node.
          </p>
          <CodeBlock language="kotlin" caption="Write, read and locate blocks (illustrative)" code={WRITE_CODE} />
          <CodeBlock language="kotlin" caption="Set an erasure-coding policy on a directory" code={EC_CODE} />
        </Section>

        <Section id="mistakes" title="Common mistakes">
          <PitfallList items={PITFALLS} />
        </Section>

        <Section id="sources" title="Sources" collapsible>
          <BulletList
            items={[
              <Source key="gfs" href="https://research.google/pubs/the-google-file-system/">Ghemawat, Gobioff, Leung: The Google File System (SOSP 2003)</Source>,
              <Source key="arch" href="https://hadoop.apache.org/docs/stable/hadoop-project-dist/hadoop-hdfs/HdfsDesign.html">HDFS Architecture guide</Source>,
              <Source key="defaults" href="https://hadoop.apache.org/docs/stable/hadoop-project-dist/hadoop-hdfs/hdfs-default.xml">hdfs-default.xml (current defaults)</Source>,
              <Source key="ec" href="https://hadoop.apache.org/docs/stable/hadoop-project-dist/hadoop-hdfs/HDFSErasureCoding.html">HDFS Erasure Coding</Source>,
              <Source key="ha" href="https://hadoop.apache.org/docs/stable/hadoop-project-dist/hadoop-hdfs/HDFSHighAvailabilityWithQJM.html">HDFS High Availability with the Quorum Journal Manager</Source>,
              <Source key="fed" href="https://hadoop.apache.org/docs/stable/hadoop-project-dist/hadoop-hdfs/Federation.html">HDFS Federation</Source>,
              <Source key="ns" href="https://docs.cloudera.com/runtime/7.3.1/hdfs-overview/topics/hdfs-disk-space-versus-namespace.html">Cloudera: disk space versus namespace</Source>,
            ]}
          />
          <p className="mt-4">
            Related:{" "}
            <ConceptLink slug="high-availability-and-fault-tolerance" className={link}>
              high availability and fault tolerance
            </ConceptLink>{" "}
            and{" "}
            <ConceptLink slug="gossip-heartbeats-clocks" className={link}>
              heartbeats and failure detection
            </ConceptLink>
            .
          </p>
        </Section>
        <Section id="key-takeaways" title="Key takeaways">
          <Takeaways items={TAKEAWAYS} />
        </Section>

      </div>
    </ConceptPage>
  );
}

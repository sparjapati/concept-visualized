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
import { PitfallList } from "@/components/concept/pitfall-list";
import { ProsCons } from "@/components/concept/pros-cons";
import { Section } from "@/components/concept/section";
import { SubHeading } from "@/components/concept/sub-heading";
import { Takeaways } from "@/components/concept/takeaways";
import { TermList } from "@/components/concept/term-list";
import { IndexSim } from "@/components/sims/database-indexing/index-sim";
import { LsmStepper } from "@/components/sims/database-indexing/lsm-stepper";
import type { IndexDemo } from "@/components/sims/database-indexing/state";
import { IndexProvider, ShowMeIndex } from "@/components/sims/database-indexing/store";
import { FlowChain } from "@/components/viz/flow-chain";
import { StickySim } from "@/components/viz/sticky-sim";
import { getConcept } from "@/lib/concepts";
import {
  AMPLIFICATION,
  BTREE_TERMS,
  B_VS_BPLUS,
  CLUSTER_ROWS,
  COMPACTION_ROWS,
  DECIDE_OPTIONS,
  DECIDE_ROWS,
  EXPLAIN_MYSQL_TERMS,
  EXPLAIN_PG,
  EXPLAIN_PG_OUT,
  EXPLAIN_TERMS,
  FANOUT_ILLUSTRATIVE,
  GROWTH_ROWS,
  HASH_ROWS,
  INDEX_ANALOGY,
  KOTLIN_ENTITY,
  PITFALLS,
  ROWS_PER_PAGE_ILLUSTRATIVE,
  SQL_COMPOSITE,
  SQL_CONCURRENTLY,
  SQL_COVERING,
  SQL_PARTIAL,
  SUCCESSION,
  SYSTEMS,
  TAKEAWAYS,
} from "./content";

const SLUG = "database-indexing";
const concept = getConcept(SLUG);

export const metadata: Metadata = {
  title: concept.title,
  description: concept.tagline,
};

const link = "underline underline-offset-4 hover:text-flow-primary";
const ext = { target: "_blank", rel: "noreferrer", className: link } as const;

function Show({ demo, children }: { demo: IndexDemo; children: React.ReactNode }) {
  return <ShowMeIndex action={{ type: "demo", demo }}>{children}</ShowMeIndex>;
}

function Row({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap gap-2">{children}</div>;
}

export default function DatabaseIndexingPage() {
  return (
    <ConceptPage slug={SLUG}>
      <IndexProvider>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div className="lg:order-2">
            <StickySim>
              <IndexSim />
            </StickySim>
          </div>

          <div className="space-y-14 lg:order-1">
            <Section id="what-it-is" title="What an index is">
              <p>
                An <strong>index</strong> is a second copy of one or more columns, kept sorted (or hashed), where each entry points
                back to the row it came from. A query that filters on those columns can find its rows by reading a few index pages
                instead of the whole table. The price is paid on every write: an insert, a delete, or an update that changes an indexed
                column has to change every affected index too.
              </p>
              <Analogy items={INDEX_ANALOGY} />
              <p>Each idea on this page replaced the one before because that one hit a wall:</p>
              <FlowChain steps={SUCCESSION} label="From full scans to LSM-trees" />
            </Section>

            <Section id="full-scan" title="Before indexes: the full table scan">
              <p>
                A database stores a table as fixed-size <strong>pages</strong> (8 KiB in PostgreSQL, 16 KiB in InnoDB), and it reads
                and writes whole pages, never single rows. With no index on the column in a <code>WHERE</code> clause, the only
                correct plan is to read <em>every</em> page and test every row: a <strong>full table scan</strong> (PostgreSQL calls it{" "}
                <code>Seq Scan</code>, MySQL’s EXPLAIN shows <code>type: ALL</code>).
              </p>
              <p>
                Even when the value is unique, the scan can’t stop at the first match: nothing tells it there isn’t another one further
                on. The cost grows linearly with the table: ten times the rows, ten times the pages, for every query. The sim’s table
                strip shows the table: 30 pages, all of which a scan reads.
              </p>
              <Show demo={{ op: { type: "query", lo: 41, hi: 41 } }}>Show me: find one key, index vs scan</Show>
            </Section>

            <Section id="sorted" title="Sorted data and binary search">
              <p>
                The first improvement is to keep the rows sorted by the column you search on. Then a <strong>binary search</strong>{" "}
                halves the candidate pages with each read: about log₂(pages) reads instead of all of them. That’s a big step, but it
                hit two walls:
              </p>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>Every probe is a separate random read</strong>, and log₂ is still large: a billion rows in 10 million
                    pages needs about 24 dependent reads, each waiting for the last.
                  </>,
                  <>
                    <strong>Inserts are terrible.</strong> Keeping a file sorted means shifting everything after the insert point.
                    And you can only sort a table one way, so a second search column gets nothing.
                  </>,
                ]}
              />
              <p>
                What we want is a sorted structure that is cheap to update and needs far fewer reads than log₂. That structure is the
                B-tree: compare the last two columns.
              </p>
              <DataTable
                columns={["Rows", "Table pages", "Binary search reads", `B+tree depth (fan-out ${FANOUT_ILLUSTRATIVE})`]}
                rows={GROWTH_ROWS}
                caption="Page reads by table size"
              />
              <p className="text-sm text-muted-foreground">
                Illustrative: {ROWS_PER_PAGE_ILLUSTRATIVE} rows per page and full B+tree pages with {FANOUT_ILLUSTRATIVE} children
                each. The depth is the smallest d with {FANOUT_ILLUSTRATIVE}
                <sup>d</sup> ≥ rows; real pages are partly empty, so add a level at worst.
              </p>
            </Section>

            <Section id="b-tree" title="The B+tree: a shallow tree of pages">
              <p>
                A <strong>B-tree</strong> (Rudolf Bayer and Edward McCreight, early 1970s) keeps keys sorted inside pages and arranges the pages in a tree.
                The variant every major relational database uses is the <strong>B+tree</strong>: all keys sit in the leaves, internal
                pages hold only separator keys that steer the search, and the leaves are linked left to right.
              </p>
              <TermList items={BTREE_TERMS} />
              <p>
                The sim draws a real B+tree with tiny pages so it stays readable. Change the order and the same 30 rows rebuild into a
                tree of a different depth: an order of 3 needs five levels, an order of 10 needs two. Real pages have an order in the
                hundreds, which is why real trees are three or four levels deep.
              </p>
              <Row>
                <Show demo={{ order: 3, op: { type: "query", lo: 41, hi: 41 } }}>Show me: order 3 (deep)</Show>
                <Show demo={{ order: 10, op: { type: "query", lo: 41, hi: 41 } }}>Order 10 (shallow)</Show>
              </Row>
              <SubHeading>Range scans walk the leaves</SubHeading>
              <p>
                To find every key from 40 to 48, the tree descends once to the leaf where 40 would be, then follows the leaf links
                until it passes 48. A range costs one descent plus the leaves it covers, which is why B-trees serve{" "}
                <code>BETWEEN</code>, <code>&lt;</code>, <code>ORDER BY</code> and <code>LIKE &apos;abc%&apos;</code>.
              </p>
              <Show demo={{ op: { type: "query", lo: 40, hi: 48 } }}>Show me: range 40–48</Show>
              <SubHeading>B-tree vs B+tree</SubHeading>
              <DataTable columns={["", "Classic B-tree", "B+tree"]} rows={B_VS_BPLUS} />
            </Section>

            <Section id="write-cost" title="Secondary indexes cost every write">
              <p>
                A table can have many indexes, one per access path. Each holds one entry per row, so an insert writes the table page{" "}
                <em>and</em> a leaf in every index, plus extra pages whenever a leaf splits. Set the sim to five indexes and insert a
                key: the table write is one page, the index writes multiply.
              </p>
              <Row>
                <Show demo={{ indexCount: 1, op: { type: "insert", key: 51 } }}>Show me: insert with 1 index</Show>
                <Show demo={{ indexCount: 5, op: { type: "insert", key: 51 } }}>With 5 indexes</Show>
                <Show demo={{ indexCount: 5, op: { type: "insert", key: 60 } }}>Insert causing a split</Show>
              </Row>
              <p>
                Updates and deletes pay too. In PostgreSQL an update writes a new row version, and every index needs an entry for it,
                unless the update is <strong>HOT</strong> (heap-only tuple): it changes no indexed column (BRIN, a summarizing index,
                doesn’t count) and the new version fits on the same page. That’s a concrete reason not to index columns that change
                often.
              </p>
              <ProsCons
                prosLabel="What an index buys"
                consLabel="What it costs"
                pros={
                  <BulletList
                    spacing="tight"
                    items={[
                      "Lookups and ranges in a few page reads",
                      "Sorted output without a sort step",
                      "Uniqueness enforcement (UNIQUE, PRIMARY KEY)",
                      "Index-only answers when the index covers the query",
                    ]}
                  />
                }
                cons={
                  <BulletList
                    spacing="tight"
                    items={[
                      "Extra pages written on every insert and delete",
                      "Writes on updates to indexed columns (and lost HOT updates)",
                      "Disk space and buffer-pool memory",
                      "More plans for the planner to weigh; more to maintain",
                    ]}
                  />
                }
              />
            </Section>

            <Section id="selectivity" title="Selectivity: when the planner ignores your index">
              <p>
                An index lookup reads the index and then fetches each matching row from wherever it lives in the table, usually a{" "}
                <em>random</em> page. A full scan reads pages in order, which disks and read-ahead handle far better. PostgreSQL’s
                planner weighs this with <code>random_page_cost = 4.0</code> against <code>seq_page_cost = 1.0</code> by default.
              </p>
              <p>
                So the index wins only while few rows match. Run a narrow range and the index is cheaper; widen it and the planner
                switches to a sequential scan, even though the index exists. The sim uses those two weights and counts nothing else.
              </p>
              <Row>
                <Show demo={{ op: { type: "query", lo: 40, hi: 48 } }}>Show me: narrow range (2 rows)</Show>
                <Show demo={{ op: { type: "query", lo: 30, hi: 55 } }}>Wide range (7 rows)</Show>
              </Row>
              <p>
                With 30 rows the switch comes early, around two or three matches; on a real table the threshold is set by the same
                arithmetic with real page counts, CPU costs and caching. The planner also considers a middle path: a{" "}
                <strong>bitmap scan</strong> collects matching row locations first and reads each table page once, in physical order.
              </p>
              <SubHeading>Low-cardinality columns</SubHeading>
              <p>
                A column with few distinct values (a boolean, a status, a country) is a poor index on its own: each value matches a
                large share of the table, so the planner scans. Two things help: put the column <em>after</em> a selective one in a
                composite index, or, when you only ever look for the rare value, index just those rows with a partial index.
              </p>
              <CodeBlock language="sql" caption="A partial index for a rare value" code={SQL_PARTIAL} />
              <p>
                Tiny tables are the extreme case: a table that fits in a page or two is always scanned, because the index would add
                reads, not save them.
              </p>
            </Section>
          </div>
        </div>

        <div className="max-w-3xl space-y-14">
          <Section id="clustered" title="Clustered vs non-clustered: where the row lives">
            <p>
              An index entry has to lead to the row, and the two big open-source databases do it differently. In{" "}
              <strong>InnoDB</strong> (MySQL) the table <em>is</em> a B-tree: rows are stored in the leaves of the primary-key index,
              the <strong>clustered index</strong>. In <strong>PostgreSQL</strong> rows sit in an unordered <strong>heap</strong>, and
              every index, the primary key’s included, is a separate structure pointing at a TID (page and slot).
            </p>
            <DataTable columns={["", "InnoDB (clustered)", "PostgreSQL (heap)"]} rows={CLUSTER_ROWS} />
            <p>
              So an InnoDB secondary-index lookup is two descents: the secondary index gives the primary key, then the clustered index
              gives the row. A PostgreSQL lookup is one descent plus a heap page. SQLite is clustered like InnoDB: each ordinary table is
              a b-tree keyed by its 64-bit rowid with the data in the leaves (a <code>WITHOUT ROWID</code> table is keyed by its
              primary key instead).
            </p>
          </Section>

          <Section id="covering" title="Covering indexes and index-only scans">
            <p>
              If every column a query needs is in the index, the database can answer from the index alone and skip the table. MySQL’s
              EXPLAIN reports this as <code>Using index</code>; PostgreSQL shows an <code>Index Only Scan</code>. In PostgreSQL the index
              holds no visibility information, so the scan still checks the <strong>visibility map</strong> and visits the heap for pages
              not marked all-visible: it pays off on tables that <code>VACUUM</code> keeps up with.
            </p>
            <p>
              Since PostgreSQL 11, <code>INCLUDE</code> adds payload columns to a B-tree’s leaves without making them part of the key
              (B-tree, GiST and SP-GiST support it). In InnoDB every secondary index already carries the primary key, so a query needing
              only the indexed columns and the primary key is covered for free.
            </p>
            <CodeBlock language="sql" caption="A covering index with INCLUDE" code={SQL_COVERING} />
          </Section>

          <Section id="composite" title="Composite indexes and the leftmost-prefix rule">
            <p>
              A composite index on <code>(customer_id, created_at)</code> sorts by <code>customer_id</code> first, then by{" "}
              <code>created_at</code> within each customer, like a phone book sorted by surname, then first name. It can seek on any
              leftmost prefix: <code>customer_id</code>, or <code>customer_id</code> and <code>created_at</code>. It can’t seek on{" "}
              <code>created_at</code> alone, just as a phone book can’t find everyone called “John”.
            </p>
            <p>
              PostgreSQL’s rule is precise: equality conditions on the leading columns, plus a range condition on the first column without
              an equality, limit the part of the index scanned. Conditions on later columns are checked but don’t narrow the scan. So the
              usual design is <strong>equality columns first, then the range or sort column</strong>.
            </p>
            <CodeBlock language="sql" caption="A composite index and which queries can seek with it" code={SQL_COMPOSITE} />
            <Callout tone="side">
              <strong>Skip scan</strong> softens the rule when the leading column has few distinct values: the database runs one small
              range scan per distinct leading value. MySQL has had it since 8.0.13 (<code>Using index for skip scan</code>, with
              conditions); PostgreSQL added B-tree skip scan in 18 (released September 2025). It is a fallback, not a reason to ignore
              column order.
            </Callout>
          </Section>

          <Section id="hash" title="Hash indexes">
            <p>
              A hash index stores a hash of the key in buckets, so an equality lookup is one probe whatever the table’s size. The
              limitation is the flip side: hashing destroys order.
            </p>
            <DataTable columns={["Query", "Hash index", "B-tree index"]} rows={HASH_ROWS} />
            <p>
              In PostgreSQL, <code>CREATE INDEX … USING HASH</code> handles only <code>=</code>, and has been WAL-logged and crash-safe
              since PostgreSQL 10. In MySQL, explicit hash indexes belong to the <code>MEMORY</code> engine; InnoDB’s{" "}
              <strong>adaptive hash index</strong> is built automatically in memory over hot B-tree pages, and is off by default since
              MySQL 8.4. In practice a B-tree is almost always good enough for equality too, so hash indexes are a niche choice.
            </p>
          </Section>

          <Section id="lsm" title="LSM-trees: when writes dominate">
            <p>
              A B-tree updates pages <strong>in place</strong>. Under a heavy stream of inserts to random keys that means random page
              reads and writes all over the tree, each changing a few bytes of a whole page, plus splits. On write-heavy workloads (event
              ingestion, metrics, messaging) that random I/O is the limit.
            </p>
            <p>
              The <strong>log-structured merge-tree</strong> (O’Neil, Cheng, Gawlick and O’Neil, 1996) defers and batches index changes
              instead: writes go to memory and are merged to disk in large sequential passes, much like a merge sort. Today’s LSM engines
              (LevelDB, RocksDB, Cassandra, ScyllaDB) all follow the same shape:
            </p>
            <BulletList
              spacing="relaxed"
              items={[
                <>
                  <strong>WAL + memtable.</strong> A write is appended to a log on disk (for crash recovery; see the{" "}
                  <Link href="/concepts/write-ahead-log/" className={link}>
                    write-ahead log
                  </Link>
                  ) and inserted into a sorted in-memory table. That’s the whole write path: one sequential append.
                </>,
                <>
                  <strong>Flush to an immutable SSTable.</strong> When the memtable is full it’s written out once, already sorted, as a
                  Sorted String Table that is never modified again. Updates and deletes are just newer entries; a delete writes a{" "}
                  <strong>tombstone</strong>.
                </>,
                <>
                  <strong>Read newest first.</strong> A read checks the memtable, then SSTables from newest to oldest; the first entry
                  found wins. To avoid opening every file, each SSTable carries a{" "}
                  <ConceptLink slug="bloom-filters" className={link}>
                    Bloom filter
                  </ConceptLink>{" "}
                  that answers “definitely not here” or “maybe”. The filters aren’t in the 1996 paper; Google’s Bigtable (2006)
                  described them, and LevelDB, RocksDB and Cassandra adopted them.
                </>,
                <>
                  <strong>Compaction.</strong> Background merges combine SSTables into new ones, keep only the newest version of each
                  key, drop tombstones once nothing older can hold the key, and delete the inputs.
                </>,
              ]}
            />
            <LsmStepper />
            <SubHeading>What it costs: the three amplifications</SubHeading>
            <TermList items={AMPLIFICATION} />
            <p>
              No design minimises all three. Compaction strategy chooses the trade-off, as RocksDB’s wiki puts it: leveled “minimizes
              space amplification at the cost of read and write amplification”, tiered “minimizes write amplification at the cost of read
              and space amplification”.
            </p>
            <DataTable columns={["Strategy", "How it merges", "Trade-off"]} rows={COMPACTION_ROWS} />
          </Section>

          <Section id="systems" title="Which systems use which">
            <DataTable columns={["System", "Main structure", "Notes"]} rows={SYSTEMS} />
            <p>
              Cassandra and ScyllaDB tables are designed around the partition key: queries look rows up by key, and a different
              access pattern usually means a different table rather than a secondary index. For text search, neither structure fits;
              that’s an{" "}
              <ConceptLink slug="search-inverted-index" className={link}>
                inverted index
              </ConceptLink>
              . See{" "}
              <Link href="/concepts/sql-vs-nosql/" className={link}>
                SQL vs NoSQL
              </Link>{" "}
              for the wider choice.
            </p>
          </Section>

          <Section id="explain" title="Reading EXPLAIN">
            <p>
              Never guess whether an index is used: ask the planner. <code>EXPLAIN</code> shows the chosen plan with estimates;{" "}
              <code>EXPLAIN ANALYZE</code> runs the query and adds actual times and row counts.
            </p>
            <CodeBlock language="sql" caption="PostgreSQL" code={EXPLAIN_PG} />
            <CodeBlock language="text" caption="Fragments: three plans from the PostgreSQL docs, same table, different filters" code={EXPLAIN_PG_OUT} />
            <p>
              The same table gets three different plans: 70% of rows (<code>unique1 &lt; 7000</code>) is a sequential scan, 1% is a
              bitmap scan, one row is a plain index scan. Selectivity decides, exactly as in the sim.
            </p>
            <TermList items={EXPLAIN_TERMS} />
            <SubHeading>MySQL’s EXPLAIN</SubHeading>
            <p>
              MySQL prints one row per table; the <code>type</code> and <code>Extra</code> columns say how each is accessed (
              <code>EXPLAIN FORMAT=TREE</code> and <code>EXPLAIN ANALYZE</code> give a tree view).
            </p>
            <TermList items={EXPLAIN_MYSQL_TERMS} />
          </Section>
        </div>

        <Section id="how-to-decide" title="How to decide: B-tree, LSM-tree, hash, or no index">
          <DecisionTable options={DECIDE_OPTIONS} rows={DECIDE_ROWS} />
          <div className="max-w-3xl">
            <Callout>
              Default to a B-tree index on the columns your frequent, selective queries filter and sort on, and nothing else. Reach for
              an LSM-based store when sustained write volume is the bottleneck and reads are by key. A hash index is a niche
              optimisation for pure equality. No index is the right answer for small tables, low-selectivity filters and write-only
              data.
            </Callout>
          </div>
        </Section>

        <div className="max-w-3xl space-y-14">
          <Section id="in-practice" title="In practice">
            <SubHeading>Adding and auditing indexes</SubHeading>
            <CodeBlock language="sql" caption="PostgreSQL: build online, then find unused indexes" code={SQL_CONCURRENTLY} />
            <p>
              Indexes don’t fix everything: when one database can’t keep up even with good indexes, the next steps are read replicas,
              partitioning and sharding (see{" "}
              <Link href="/concepts/database-scaling/" className={link}>
                database scaling
              </Link>
              ) or a cache in front (see{" "}
              <Link href="/concepts/caching-fundamentals/" className={link}>
                caching fundamentals
              </Link>
              ). Under concurrent writes, indexes also decide which rows and ranges get locked; that’s covered in{" "}
              <ConceptLink slug="contention-and-locking" className={link}>
                contention and locking
              </ConceptLink>
              .
            </p>
            <SubHeading>Declaring an index from Kotlin (JPA)</SubHeading>
            <CodeBlock language="kotlin" caption="An entity whose index matches its repository query" code={KOTLIN_ENTITY} />
            <p>
              The annotation documents intent and lets schema generation create the index; production schemas usually come from a
              migration tool, where you write the <code>CREATE INDEX</code> yourself.
            </p>
          </Section>

          <Section id="mistakes" title="Common mistakes">
            <PitfallList items={PITFALLS} />
          </Section>

          <Section id="key-takeaways" title="Key takeaways">
            <Takeaways items={TAKEAWAYS} />
          </Section>

          <Section id="sources" title="Sources">
            <BulletList
              spacing="tight"
              items={[
                <a key="pg-types" href="https://www.postgresql.org/docs/current/indexes-types.html" {...ext}>
                  PostgreSQL: Index Types
                </a>,
                <a key="pg-multi" href="https://www.postgresql.org/docs/current/indexes-multicolumn.html" {...ext}>
                  PostgreSQL: Multicolumn Indexes
                </a>,
                <a key="pg-ios" href="https://www.postgresql.org/docs/current/indexes-index-only-scans.html" {...ext}>
                  PostgreSQL: Index-Only Scans and Covering Indexes
                </a>,
                <a key="pg-explain" href="https://www.postgresql.org/docs/current/using-explain.html" {...ext}>
                  PostgreSQL: Using EXPLAIN
                </a>,
                <a key="pg-hot" href="https://www.postgresql.org/docs/current/storage-hot.html" {...ext}>
                  PostgreSQL: Heap-Only Tuples (HOT)
                </a>,
                <a key="pg-18" href="https://www.postgresql.org/docs/18/release-18.html" {...ext}>
                  PostgreSQL 18 release notes
                </a>,
                <a key="innodb" href="https://dev.mysql.com/doc/refman/8.4/en/innodb-index-types.html" {...ext}>
                  MySQL 8.4: Clustered and Secondary Indexes
                </a>,
                <a key="mysql-multi" href="https://dev.mysql.com/doc/refman/8.4/en/multiple-column-indexes.html" {...ext}>
                  MySQL 8.4: Multiple-Column Indexes
                </a>,
                <a key="mysql-hash" href="https://dev.mysql.com/doc/refman/8.4/en/index-btree-hash.html" {...ext}>
                  MySQL 8.4: Comparison of B-Tree and Hash Indexes
                </a>,
                <a key="sqlite" href="https://www.sqlite.org/fileformat2.html" {...ext}>
                  SQLite: Database File Format
                </a>,
                <a key="lsm" href="https://www.cs.umb.edu/~poneil/lsmtree.pdf" {...ext}>
                  O’Neil et al., The Log-Structured Merge-Tree (1996)
                </a>,
                <a key="leveldb" href="https://github.com/google/leveldb/blob/main/doc/impl.md" {...ext}>
                  LevelDB implementation notes
                </a>,
                <a key="rocks" href="https://github.com/facebook/rocksdb/wiki/Compaction" {...ext}>
                  RocksDB wiki: Compaction
                </a>,
                <a key="cass" href="https://cassandra.apache.org/doc/latest/cassandra/architecture/storage-engine.html" {...ext}>
                  Apache Cassandra: Storage Engine
                </a>,
              ]}
            />
          </Section>
        </div>
      </IndexProvider>
    </ConceptPage>
  );
}

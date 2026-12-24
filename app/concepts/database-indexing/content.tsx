/** Text and data for the database indexing page, kept apart from its layout in page.tsx. */
import type { AnalogyItem } from "@/components/concept/analogy";
import type { DataTableRow } from "@/components/concept/data-table";
import type { DecisionRow } from "@/components/concept/decision-table";
import type { Pitfall } from "@/components/concept/pitfall-list";
import type { Term } from "@/components/concept/term-list";
import type { FlowStep } from "@/components/viz/flow-chain";
import { binarySearchReads, depthFor } from "@/lib/sim/database-indexing";

export const INDEX_ANALOGY: AnalogyItem[] = [
  { analogy: "A 900-page textbook with no index", stands_for: "a table with no index on the column you search by" },
  {
    analogy: "To find every mention of “photosynthesis” you leaf through every page",
    stands_for: "a full table scan: every page read, whether it holds a match or not",
  },
  {
    analogy: "The index at the back lists terms alphabetically, each with page numbers",
    stands_for: "the index: keys kept in sorted order, each pointing at where its row lives",
  },
  {
    analogy: "You open the index near “P”, find the term in a few glances, then turn to pages 112 and 431",
    stands_for: "a lookup: a few index pages read, then one table page per matching row",
  },
  {
    analogy: "Every time the author adds a paragraph, the index has to be updated too",
    stands_for: "write cost: every insert or update also writes every index on the table",
  },
  {
    analogy: "An index entry for “the” would list every page, so nobody uses it: you’d just read the book",
    stands_for: "low selectivity: when most rows match, the planner ignores the index and scans",
  },
];

/** Illustrative: 100 rows per page and a B+tree fan-out of 500 keys per page. */
export const ROWS_PER_PAGE_ILLUSTRATIVE = 100;
export const FANOUT_ILLUSTRATIVE = 500;

export const GROWTH_ROWS: DataTableRow[] = [10_000, 1_000_000, 100_000_000, 1_000_000_000].map((rows) => {
  const pages = Math.ceil(rows / ROWS_PER_PAGE_ILLUSTRATIVE);
  return {
    key: String(rows),
    cells: [
      rows.toLocaleString("en-US"),
      pages.toLocaleString("en-US"),
      String(binarySearchReads(pages)),
      String(depthFor(rows, FANOUT_ILLUSTRATIVE)),
    ],
  };
});

export const SUCCESSION: FlowStep[] = [
  { label: "Full scan", detail: "read every page" },
  { label: "Sorted file", detail: "binary search, slow inserts" },
  { label: "B+tree", detail: "few pages per lookup", tone: "primary" },
  { label: "LSM-tree", detail: "for write-heavy loads", tone: "side" },
];

export const BTREE_TERMS: Term[] = [
  {
    term: "Page (node)",
    detail:
      "The unit the database reads and writes: 8 KiB in PostgreSQL by default, 16 KiB in InnoDB (innodb_page_size), 4 KiB in SQLite (the default since 3.12.0). One node of the tree is one page, so the tree’s cost is counted in page reads.",
  },
  {
    term: "Fan-out (order)",
    detail:
      "How many children an internal page points to. Keys are small, so one page holds hundreds of separator keys and child pointers. A high fan-out is what keeps the tree shallow.",
  },
  {
    term: "Depth",
    detail:
      "Levels from the root to a leaf: about log_fanout(N). With a fan-out of 500, three levels reach 125 million keys. The top levels are read so often that they stay in memory, so a lookup usually costs one or two real disk reads.",
  },
  {
    term: "Leaves, linked",
    detail:
      "In a B+tree every key lives in a leaf, internal pages hold only separators, and each leaf points to the next. A range query descends once, then walks sideways along the leaves.",
  },
  {
    term: "Split",
    detail:
      "When a full page gets one more key it splits in two and pushes a separator up to its parent. A root split is the only way the tree grows taller, so every leaf is always at the same depth.",
  },
];

export const B_VS_BPLUS: DataTableRow[] = [
  { key: "keys", cells: ["Where rows (or row pointers) live", "In every node, internal ones included", "Only in leaves; internal pages hold separators"] },
  { key: "fanout", cells: ["Fan-out", "Lower: internal nodes also carry data", "Higher: internal pages are only keys and pointers"] },
  { key: "range", cells: ["Range scan", "In-order walk up and down the tree", "Descend once, then follow the leaf chain"] },
  { key: "used", cells: ["Used by", "Mostly textbooks", "PostgreSQL, InnoDB, SQLite (all call it a “B-tree”)"] },
];

export const CLUSTER_ROWS: DataTableRow[] = [
  {
    key: "where",
    cells: [
      "Where the rows live",
      "In the leaves of the primary-key B-tree (the clustered index): the table is the index",
      "In a heap: pages in no particular order. Every index, the primary key’s included, is separate",
    ],
  },
  {
    key: "pointer",
    cells: [
      "What a secondary index entry points to",
      "The row’s primary key value, so a lookup does a second descent through the clustered index",
      "A TID (ctid): the heap page number and the slot on it, so the row is one page read away",
    ],
  },
  {
    key: "no-pk",
    cells: [
      "No primary key?",
      "The first UNIQUE index with all columns NOT NULL clusters it; otherwise a hidden 6-byte row id (GEN_CLUST_INDEX)",
      "No problem: the heap doesn’t need one (you still want one)",
    ],
  },
  {
    key: "range",
    cells: [
      "Range by primary key",
      "Fast: neighbouring keys are neighbouring rows on the same pages",
      "Depends on how well heap order matches key order (CLUSTER reorders once; it isn’t maintained)",
    ],
  },
  {
    key: "cost",
    cells: [
      "The catch",
      "A long primary key is copied into every secondary index (“it is advantageous to have a short primary key”), and random keys cause page splits all over the tree",
      "Updating a row writes a new version elsewhere, and every index needs an entry for it, unless the update qualifies as HOT",
    ],
  },
];

export const SYSTEMS: DataTableRow[] = [
  { key: "pg", cells: ["PostgreSQL", "B-tree (default for CREATE INDEX); also hash, GiST, SP-GiST, GIN, BRIN", "Heap table + separate indexes"] },
  { key: "innodb", cells: ["MySQL (InnoDB)", "B-tree", "Clustered by primary key; secondary indexes store the PK"] },
  { key: "sqlite", cells: ["SQLite", "B-tree", "One b-tree per table (data in the leaves) and per index"] },
  { key: "leveldb", cells: ["LevelDB", "LSM-tree", "Log + memtable, sorted tables in levels, each about 10× the last"] },
  { key: "rocks", cells: ["RocksDB", "LSM-tree", "Forked from LevelDB 1.5; leveled compaction plus universal and FIFO options"] },
  { key: "cass", cells: ["Apache Cassandra", "LSM-tree", "Commit log + memtable, immutable SSTables with a Bloom filter each"] },
  { key: "scylla", cells: ["ScyllaDB", "LSM-tree", "A C++ rewrite compatible with Cassandra, same SSTable model"] },
];

export const AMPLIFICATION: Term[] = [
  {
    term: "Write amplification",
    detail:
      "Bytes written to disk per byte the application wrote. An LSM-tree writes each entry to the WAL, again on flush, and again each time compaction rewrites it. A B-tree rewrites a whole page to change one row.",
  },
  {
    term: "Read amplification",
    detail:
      "Pages or files read per lookup. A B-tree reads one path. An LSM-tree may check the memtable and several SSTables; Bloom filters cut that for point lookups, not for range scans.",
  },
  {
    term: "Space amplification",
    detail:
      "Disk used per byte of live data. Old versions and tombstones sit in an LSM-tree until compaction drops them; B-tree pages are rarely full.",
  },
];

export const COMPACTION_ROWS: DataTableRow[] = [
  {
    key: "leveled",
    cells: ["Leveled (LevelDB, RocksDB’s default)", "Each level is one sorted run about 10× the size of the one above", "Low space and read amplification; higher write amplification"],
  },
  {
    key: "tiered",
    cells: ["Tiered / size-tiered (Cassandra’s default STCS, RocksDB “universal”)", "Merge several similar-sized SSTables into one bigger one, as in this page’s stepper", "Low write amplification; higher read and space amplification"],
  },
];

export const HASH_ROWS: DataTableRow[] = [
  { key: "eq", cells: ["WHERE email = ?", "Yes", "Yes"] },
  { key: "range", cells: ["WHERE created_at > ?", "No", "Yes"] },
  { key: "order", cells: ["ORDER BY name", "No", "Yes, read in index order"] },
  { key: "prefix", cells: ["Leftmost part of a composite key", "No: only whole keys", "Yes"] },
  { key: "like", cells: ["LIKE 'abc%'", "No", "Yes (a constant prefix with no leading wildcard)"] },
];

const OPT_BTREE = "B-tree index";
const OPT_LSM = "LSM-tree store";
const OPT_HASH = "Hash index";
const OPT_NONE = "No index";
export const DECIDE_OPTIONS = [OPT_BTREE, OPT_LSM, OPT_HASH, OPT_NONE];

export const DECIDE_ROWS: DecisionRow[] = [
  {
    question: "What do the queries look like?",
    answers: {
      [OPT_BTREE]: "Equality, ranges, sorting, prefixes: the general case.",
      [OPT_LSM]: "Mostly point reads and writes by key, plus scans of one key’s range.",
      [OPT_HASH]: "Only exact-match lookups on the whole key.",
      [OPT_NONE]: "Queries that read most of the table anyway, or rarely run.",
    },
    examples: {
      [OPT_BTREE]: "An orders table queried by customer and date range, newest first.",
      [OPT_LSM]: "A messaging app reading one conversation’s latest messages by partition key.",
      [OPT_HASH]: "A session store looking sessions up by token, never by range.",
      [OPT_NONE]: "A nightly report that aggregates every row of yesterday’s partition.",
    },
  },
  {
    question: "Is the load read-heavy or write-heavy?",
    answers: {
      [OPT_BTREE]: "Read-heavy or mixed: one path per read; each write updates pages in place.",
      [OPT_LSM]: "Write-heavy: writes are sequential appends; compaction pays later.",
      [OPT_HASH]: "Read-heavy equality lookups.",
      [OPT_NONE]: "Write-heavy with no selective reads: every index would be pure cost.",
    },
    examples: {
      [OPT_BTREE]: "A product catalogue: thousands of reads per edit.",
      [OPT_LSM]: "IoT sensor ingestion: millions of small writes a second, read back by device.",
      [OPT_HASH]: "A URL shortener resolving codes to URLs.",
      [OPT_NONE]: "An append-only audit log that’s only ever exported in bulk.",
    },
  },
  {
    question: "How selective is the filter?",
    answers: {
      [OPT_BTREE]: "Few rows match (a small fraction of the table), or the index covers the query.",
      [OPT_LSM]: "Lookups by the primary or partition key; secondary filters need their own design.",
      [OPT_HASH]: "Each value matches one row or very few.",
      [OPT_NONE]: "Most rows match, or the column has a handful of evenly spread values.",
    },
    examples: {
      [OPT_BTREE]: "WHERE email = ? on a users table: one row in millions.",
      [OPT_LSM]: "Cassandra: a table per query pattern, keyed by what you look up.",
      [OPT_HASH]: "WHERE api_key = ? on a keys table.",
      [OPT_NONE]: "WHERE is_active = true when 95% of users are active.",
    },
  },
  {
    question: "Do you need ranges or sorted output?",
    answers: {
      [OPT_BTREE]: "Yes: keys are in order, leaves are linked.",
      [OPT_LSM]: "Within a key’s order, yes (SSTables are sorted), with merging across files.",
      [OPT_HASH]: "No: hashing destroys order.",
      [OPT_NONE]: "The database sorts after scanning, which is fine for small results.",
    },
    examples: {
      [OPT_BTREE]: "“Transactions between 1 and 31 March, newest first.”",
      [OPT_LSM]: "A time series keyed by (device, timestamp), read as a window.",
      [OPT_HASH]: "Exact cache-key lookups with no order at all.",
      [OPT_NONE]: "Sorting the 40 rows of a small lookup table on every read.",
    },
  },
  {
    question: "How big is the table?",
    answers: {
      [OPT_BTREE]: "Large enough that a scan reads many pages.",
      [OPT_LSM]: "Very large, often spread across nodes; data far bigger than memory.",
      [OPT_HASH]: "Any size; one probe regardless.",
      [OPT_NONE]: "A few pages: a scan reads it in one go.",
    },
    examples: {
      [OPT_BTREE]: "A 200-million-row payments table.",
      [OPT_LSM]: "Petabytes of user activity in a Cassandra or ScyllaDB cluster.",
      [OPT_HASH]: "A PostgreSQL hash index on a long text token column.",
      [OPT_NONE]: "A countries table with 250 rows.",
    },
  },
];

export const EXPLAIN_PG = `
-- PostgreSQL: EXPLAIN shows the plan; ANALYZE runs it (and, since 18, includes BUFFERS)
EXPLAIN ANALYZE
SELECT * FROM orders WHERE customer_id = 42;
`;

export const EXPLAIN_PG_OUT = `
Seq Scan on tenk1  (cost=0.00..470.00 rows=7000 width=244)
  Filter: (unique1 < 7000)

Bitmap Heap Scan on tenk1  (cost=5.06..224.98 rows=100 width=244)
  Recheck Cond: (unique1 < 100)
  ->  Bitmap Index Scan on tenk1_unique1  (cost=0.00..5.04 rows=100 width=0)
        Index Cond: (unique1 < 100)

Index Scan using tenk1_unique1 on tenk1  (cost=0.29..8.30 rows=1 width=244)
  Index Cond: (unique1 = 42)
`;

export const EXPLAIN_TERMS: Term[] = [
  { term: "Seq Scan", detail: "Every page of the table, in order. Right for big fractions of the table; a red flag on a large table with a selective filter." },
  { term: "Index Scan", detail: "Descend the index, then fetch each matching row from the heap. Chosen for a few rows, or when index order saves a sort." },
  {
    term: "Bitmap Index Scan + Bitmap Heap Scan",
    detail: "Collect matching row locations from the index first, sort them by page, then read each heap page once. The middle ground for a moderate number of rows.",
  },
  { term: "Index Only Scan", detail: "Every column the query needs is in the index, and the visibility map says the page is all-visible, so the heap isn’t read." },
  {
    term: "cost=startup..total rows=… width=…",
    detail: "Estimates in arbitrary units (seq_page_cost = 1.0 by convention), estimated rows output and average row width in bytes. EXPLAIN ANALYZE adds the actual time and rows; a large gap between estimated and actual rows usually means stale statistics.",
  },
];

export const EXPLAIN_MYSQL_TERMS: Term[] = [
  { term: "type: const / eq_ref", detail: "At most one row via a PRIMARY KEY or UNIQUE index." },
  { term: "type: ref / range", detail: "Rows with matching index values (non-unique or leftmost prefix), or an index range." },
  { term: "type: index", detail: "The whole index is scanned instead of the table." },
  { term: "type: ALL", detail: "A full table scan; the manual calls it “usually very bad” unless the table is the first non-const one in a join." },
  { term: "Extra: Using index", detail: "Covering: the answer came from the index tree with no row lookup." },
  { term: "Extra: Using filesort", detail: "An extra sort pass, because no index delivers the requested order." },
];

export const SQL_COMPOSITE = `
-- PostgreSQL 18
CREATE TABLE orders (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  customer_id bigint      NOT NULL,
  status      text        NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  total_cents bigint      NOT NULL
);

-- Leftmost column = the one you always filter on by equality
CREATE INDEX orders_customer_created_idx ON orders (customer_id, created_at);

-- Uses the index: equality on customer_id, range on created_at, and its order
SELECT id, total_cents FROM orders
WHERE customer_id = 42 AND created_at >= now() - interval '30 days'
ORDER BY created_at DESC;

-- Skips the leftmost column: before PostgreSQL 18 this can't seek;
-- 18's skip scan may use it if customer_id has few distinct values
SELECT id FROM orders WHERE created_at >= now() - interval '1 day';
`;

export const SQL_COVERING = `
-- PostgreSQL: total_cents rides along in the leaves but isn't part of the key
CREATE INDEX orders_customer_created_cov_idx
  ON orders (customer_id, created_at) INCLUDE (total_cents);

-- Can be an Index Only Scan: every column it needs is in the index
SELECT created_at, total_cents FROM orders WHERE customer_id = 42;
`;

export const SQL_PARTIAL = `
-- PostgreSQL: index only the rows you search for
-- (a few 'pending' orders among millions of 'delivered' ones)
CREATE INDEX orders_pending_idx ON orders (created_at) WHERE status = 'pending';

SELECT id FROM orders WHERE status = 'pending' ORDER BY created_at LIMIT 50;
`;

export const SQL_CONCURRENTLY = `
-- PostgreSQL: build without blocking writes (slower; can't run in a transaction block)
CREATE INDEX CONCURRENTLY orders_status_idx ON orders (status);

-- Find indexes nothing reads (idx_scan counts scans since statistics were last reset)
SELECT relname, indexrelname, idx_scan
FROM pg_stat_user_indexes
ORDER BY idx_scan
LIMIT 20;
`;

export const KOTLIN_ENTITY = `
import jakarta.persistence.*
import java.time.Instant

// JPA: schema tools create these indexes; in production, write them in a migration
@Entity
@Table(
    name = "orders",
    indexes = [
        Index(name = "orders_customer_created_idx", columnList = "customer_id, created_at"),
    ],
)
class Order(
    @Column(name = "customer_id", nullable = false)
    val customerId: Long,
    @Column(name = "created_at", nullable = false)
    val createdAt: Instant,
    @Column(name = "total_cents", nullable = false)
    val totalCents: Long,
) {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    val id: Long? = null
}

interface OrderRepository : org.springframework.data.jpa.repository.JpaRepository<Order, Long> {
    // WHERE customer_id = ? AND created_at >= ? ORDER BY created_at DESC: matches the index's columns and order
    fun findByCustomerIdAndCreatedAtGreaterThanEqualOrderByCreatedAtDesc(customerId: Long, from: Instant): List<Order>
}
`;

export const PITFALLS: Pitfall[] = [
  {
    mistake: "Indexing every column “just in case”",
    consequence:
      "Each index is written on every insert, on every delete, and on every update that touches its columns, and takes disk and memory. Unused ones are pure cost: check pg_stat_user_indexes (or MySQL’s sys.schema_unused_indexes) before adding more.",
  },
  {
    mistake: "Composite index columns in the wrong order",
    consequence:
      "An index on (created_at, customer_id) can’t seek straight to one customer’s rows. Put the equality columns first and the range or sort column after them.",
  },
  {
    mistake: "Wrapping the indexed column in a function",
    consequence:
      "WHERE lower(email) = ? or WHERE date(created_at) = ? can’t use a plain index on the column. Rewrite as a range on the raw column, or create an expression (functional) index on the same expression.",
  },
  {
    mistake: "A leading wildcard: LIKE '%gmail.com'",
    consequence: "A B-tree can only use a constant prefix. Search inside text with a trigram or full-text index, or a search engine.",
  },
  {
    mistake: "Expecting an index on a low-cardinality column to help",
    consequence:
      "A boolean or a status where one value dominates matches too many rows; the planner scans instead. Use a partial index on the rare value, or put the column after a selective one in a composite.",
  },
  {
    mistake: "Random UUIDs (v4) as a clustered primary key",
    consequence:
      "Each insert lands on a random leaf, so pages split everywhere and the working set is the whole index. Time-ordered keys (an identity column, or UUIDv7; PostgreSQL 18 adds uuidv7()) append at the right edge.",
  },
  {
    mistake: "Building an index on a big live table with a plain CREATE INDEX",
    consequence:
      "In PostgreSQL a plain CREATE INDEX blocks writes to the table until it finishes. Use CREATE INDEX CONCURRENTLY (slower, can’t run inside a transaction).",
  },
  {
    mistake: "Trusting the plan without ANALYZE",
    consequence:
      "Plans come from statistics. After a bulk load the estimates can be badly off; run ANALYZE and compare estimated with actual rows in EXPLAIN ANALYZE.",
  },
];

export const TAKEAWAYS: React.ReactNode[] = [
  "An index is a second, sorted copy of some columns, with a pointer back to each row. It turns “read every page” into “read a few pages”, and every write pays to keep it current.",
  "B+trees win because pages are big: hundreds of keys per page means three or four levels cover hundreds of millions of rows, and the top levels stay in memory.",
  "The planner picks an index only when it reads fewer (weighted) pages than a scan. Low selectivity, tiny tables and functions on the column all push it to a sequential scan.",
  "Composite indexes follow the leftmost-prefix rule: equality columns first, then the range or sort column. Add INCLUDE columns or cover the query to skip the table entirely.",
  "InnoDB stores rows inside the primary-key B-tree and secondary indexes hold the primary key; PostgreSQL keeps rows in a heap and every index points at a TID.",
  "LSM-trees (RocksDB, Cassandra, ScyllaDB) turn random writes into sequential ones with a memtable, WAL and immutable SSTables, and pay in compaction and in reads, which Bloom filters soften.",
];

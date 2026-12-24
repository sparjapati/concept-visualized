/** Text and data for the search and inverted indexes page, kept apart from its layout in page.tsx. */
import type { AnalogyItem } from "@/components/concept/analogy";
import type { DataTableRow } from "@/components/concept/data-table";
import type { DecisionRow } from "@/components/concept/decision-table";
import type { Pitfall } from "@/components/concept/pitfall-list";
import type { Term } from "@/components/concept/term-list";
import type { FlowStep } from "@/components/viz/flow-chain";

const row = (key: string, ...cells: React.ReactNode[]): DataTableRow => ({ key, cells });

const Bad = ({ children }: { children: React.ReactNode }) => <span className="text-flow-failure">{children}</span>;
const Good = ({ children }: { children: React.ReactNode }) => <span className="text-flow-success">{children}</span>;
const Meh = ({ children }: { children: React.ReactNode }) => <span className="text-flow-side">{children}</span>;

export const BOOK_INDEX_ANALOGY: AnalogyItem[] = [
  {
    analogy: "Finding every page that mentions “mitochondria” by reading the book cover to cover",
    stands_for: "LIKE '%mitochondria%': a full scan of every row",
  },
  {
    analogy: "The alphabetical index at the back of the book: each word, then the page numbers it appears on",
    stands_for: "the inverted index: each term, then its postings list of document ids",
  },
  {
    analogy: "The indexer lists “cell” once, even though the text says “Cells”, “cell’s” and “cellular”",
    stands_for: "analysis: lowercasing and stemming fold word forms into one term",
  },
  {
    analogy: "Common words like “the” and “of” aren’t in the index at all",
    stands_for: "stop words, removed by the analyzer",
  },
  {
    analogy: "Looking up two words and keeping only the pages that appear under both",
    stands_for: "an AND query: intersecting two postings lists",
  },
  {
    analogy: "A page that mentions the word ten times in a short chapter is probably about it; one passing mention in a 40-page chapter is not",
    stands_for: "BM25: term frequency, saturated by k1, scaled by document length through b",
  },
  {
    analogy: "A word on every page (“the cell” in a biology book) tells you little; a rare word (“ribosome”) tells you a lot",
    stands_for: "inverse document frequency (IDF)",
  },
];

export const CHAIN_ROWS: DataTableRow[] = [
  row(
    "like",
    <code key="c">LIKE &apos;%shoe%&apos;</code>,
    "Reads every row and checks the substring",
    <Bad key="b">Full scan; no ranking; “shoe” also matches “horseshoe”, misses “Shoes” under a case-sensitive collation</Bad>,
  ),
  row(
    "btree",
    <span key="c">B-tree index</span>,
    "Sorted keys: a lookup is a walk down a shallow tree",
    <Bad key="b">Only prefixes (LIKE &apos;shoe%&apos;): the leading wildcard has no sorted position to start at; still no ranking</Bad>,
  ),
  row(
    "inv",
    <span key="c">Inverted index</span>,
    "term → postings list (doc ids, term frequencies, positions)",
    <Meh key="b">Finds any word in any position fast, but every match is equal until something ranks them</Meh>,
  ),
  row(
    "rank",
    <span key="c">TF-IDF → BM25</span>,
    "Score each match by how often and how rare the term is",
    <Meh key="b">One machine, one index: the corpus and query load outgrow a node</Meh>,
  ),
  row(
    "dist",
    <span key="c">Sharded search</span>,
    "Split the index into shards, ask all of them, merge the top hits",
    <Good key="b">Scales out; costs: per-shard statistics, fan-out latency, deep paging limits</Good>,
  ),
];

export const LIKE_SQL = `-- Full scan: a leading wildcard can't use a B-tree index
SELECT id, title FROM products WHERE title ILIKE '%running shoe%';

-- Can use a B-tree index (with text_pattern_ops unless the database uses the C collation)
CREATE INDEX products_title_prefix ON products (title text_pattern_ops);
SELECT id, title FROM products WHERE title LIKE 'Running%';`;

export const ANALYSIS_STEPS: FlowStep[] = [
  { label: "“Trail Running Shoes for Men”", detail: "the text" },
  { label: "Tokenizer", detail: "Trail · Running · Shoes · for · Men", tone: "primary" },
  { label: "Lowercase", detail: "trail · running · shoes · for · men", tone: "primary" },
  { label: "Stop words", detail: "for removed (its position kept)", tone: "side" },
  { label: "Stemmer", detail: "trail · run · shoe · men", tone: "primary" },
  { label: "Index", detail: "4 terms with positions 0, 1, 2, 4", tone: "success" },
];

export const ANALYZER_ROWS: DataTableRow[] = [
  row("tok", "Tokenizer", "Cuts text into tokens and records each one’s position", "Lucene’s StandardTokenizer follows Unicode word boundaries; whitespace, keyword (whole value), n-gram, edge n-gram tokenizers exist too"),
  row("lower", "Lowercase", "Makes “Shoes” and “shoes” the same term", "Almost always on for text fields"),
  row("stop", "Stop words", "Drops very common words (“the”, “for”)", "Off in Elasticsearch’s standard analyzer; on in the english analyzer. BM25’s IDF already gives them little weight, so removing them mainly saves space"),
  row("stem", "Stemming", "Chops suffixes by rule: running → run, shoes → shoe", "Porter (1980), Snowball, the lighter KStem; fast, no dictionary, sometimes wrong (“university” and “universe” both → univers)"),
  row("lemma", "Lemmatization", "Maps a word to its dictionary form using vocabulary and part of speech: better → good, mice → mouse", "More accurate, slower, needs a dictionary or model (Lucene has an OpenNLP lemmatizer filter); most search setups use stemming"),
  row("syn", "Synonyms", "Adds or rewrites equivalent terms: sneakers ↔ trainers", "Best applied at search time (synonym_graph) so changing the list needs no reindex"),
];

export const ANALYZER_MAPPING = `PUT /products
{
  "settings": {
    "analysis": {
      "filter": {
        "product_synonyms": { "type": "synonym_graph", "synonyms": ["sneakers, trainers, running shoes"] }
      },
      "analyzer": {
        "product_search": {
          "tokenizer": "standard",
          "filter": ["lowercase", "stop", "product_synonyms", "porter_stem"]
        },
        "product_index": {
          "tokenizer": "standard",
          "filter": ["lowercase", "stop", "porter_stem"]
        }
      }
    }
  },
  "mappings": {
    "properties": {
      "title":  { "type": "text", "analyzer": "product_index", "search_analyzer": "product_search" },
      "sku":    { "type": "keyword" },
      "brand":  { "type": "keyword" },
      "price":  { "type": "scaled_float", "scaling_factor": 100 }
    }
  }
}`;

export const ANALYZE_API = `POST /_analyze
{
  "analyzer": "english",
  "text": "Trail Running Shoes for Men"
}`;

export const TEXT_VS_KEYWORD: DataTableRow[] = [
  row("what", "What is indexed", "The analyzed terms (trail, run, shoe, men)", "The whole value, untouched (“Trail Running Shoes for Men”)"),
  row("for", "Use it for", "Full-text search, relevance ranking", "Exact filters, sorting, aggregations: SKU, status, email, tags, brand"),
  row("query", "Query with", <code key="q">match</code>, <code key="q">term</code>),
  row(
    "trap",
    "Typical mistake",
    <span key="t">
      A <code>term</code> query for “Running” on a text field finds nothing: the index holds “run”
    </span>,
    "Searching a keyword field for one word of a title finds nothing: only the whole value matches",
  ),
];

export const MATCH_QUERY = `GET /products/_search
{
  "query": {
    "bool": {
      "must":   [ { "match": { "title": { "query": "running shoes", "operator": "and" } } } ],
      "filter": [ { "term": { "brand": "acme" } }, { "range": { "price": { "lte": 120 } } } ]
    }
  }
}`;

export const PHRASE_QUERY = `GET /products/_search
{
  "query": { "match_phrase": { "title": { "query": "running shoes", "slop": 1 } } }
}`;

export const FUZZY_QUERY = `GET /products/_search
{
  "query": { "match": { "title": { "query": "runnign shoes", "fuzziness": "AUTO" } } }
}`;

export const FUZZY_ROWS: DataTableRow[] = [
  row("02", "0–2 characters", "0 (exact)", "“tv” must be spelled right"),
  row("35", "3–5 characters", "1", "“shoe” matches “shoes”, “sheo” (a transposition counts as 1 by default)"),
  row("6", "6 or more", "2", "“runnign” matches “running”"),
];

export const AUTOCOMPLETE_ROWS: DataTableRow[] = [
  row(
    "prefix",
    <code key="c">match_phrase_prefix</code>,
    "Expands the last word to terms that start with it, at query time",
    "Nothing to set up; can be slow or miss terms on a large index (it expands to a capped number of terms)",
  ),
  row(
    "edge",
    "Edge n-grams (or search_as_you_type)",
    "Index every prefix as a term: “shoe” → s, sh, sho, shoe",
    "Full queries and scoring on the prefixes; a bigger index, and the search side must not n-gram the query",
  ),
  row(
    "completion",
    <span key="c">
      <code>completion</code> suggester
    </span>,
    "A separate in-memory structure (Lucene builds it as a finite-state transducer) for “starts with”",
    "Fastest, made for as-you-type; costly to build, prefix-oriented, weight-ranked rather than BM25",
  ),
];

export const EDGE_NGRAM_MAPPING = `PUT /suggest_products
{
  "settings": {
    "analysis": {
      "filter": { "prefixes": { "type": "edge_ngram", "min_gram": 2, "max_gram": 15 } },
      "analyzer": {
        "autocomplete_index":  { "tokenizer": "standard", "filter": ["lowercase", "prefixes"] },
        "autocomplete_search": { "tokenizer": "standard", "filter": ["lowercase"] }
      }
    }
  },
  "mappings": {
    "properties": {
      "title": { "type": "text", "analyzer": "autocomplete_index", "search_analyzer": "autocomplete_search" }
    }
  }
}`;

export const COMPLETION_QUERY = `POST /products/_search
{
  "suggest": {
    "title-suggest": {
      "prefix": "runn",
      "completion": { "field": "suggest", "fuzzy": { "fuzziness": 1 } }
    }
  }
}`;

export const TFIDF_VS_BM25: DataTableRow[] = [
  row("tf", "Term frequency", <Bad key="a">Grows without limit (√tf in Lucene’s classic similarity): stuffing a word ten times keeps paying</Bad>, <Good key="b">Saturates: tf / (tf + k1·…) approaches 1, so the 10th repeat adds almost nothing</Good>),
  row("len", "Document length", <Meh key="a">A fixed 1/√length factor</Meh>, <Good key="b">Tunable with b: 0 ignores length, 1 fully normalises against the average length</Good>),
  row("idf", "Rarity", "log of N / df (variants)", "ln(1 + (N − df + 0.5) / (df + 0.5)), from the probabilistic model; never negative in Lucene"),
  row("default", "Default in", "Lucene before 6.0, Elasticsearch before 5.0", "Lucene 6.0+, Elasticsearch 5.0+, OpenSearch"),
];

export const BM25_FORMULA = `score(D, Q) = Σ over terms t in Q of
    idf(t) × tf(t, D) / ( tf(t, D) + k1 × (1 − b + b × |D| / avgdl) )

idf(t) = ln( 1 + (N − df(t) + 0.5) / (df(t) + 0.5) )

N      = documents in the index (the shard, by default)
df(t)  = documents that contain t
|D|    = terms in this document's field; avgdl = average over the index
k1 = 1.2, b = 0.75 (Lucene and Elasticsearch defaults)`;

export const SIMILARITY_SETTINGS = `PUT /products
{
  "settings": {
    "index": {
      "similarity": { "short_titles": { "type": "BM25", "k1": 1.2, "b": 0.3 } }
    }
  },
  "mappings": {
    "properties": { "title": { "type": "text", "similarity": "short_titles" } }
  }
}`;

export const EXPLAIN_QUERY = `GET /products/_search
{
  "explain": true,
  "query": { "match": { "title": "running shoes" } }
}`;

export const SCATTER_STEPS: FlowStep[] = [
  { label: "Client", detail: "GET /products/_search" },
  { label: "Coordinating node", detail: "sends the query to one copy of every shard", tone: "primary" },
  { label: "Query phase", detail: "each shard scores locally, returns top from+size ids + scores", tone: "primary" },
  { label: "Merge", detail: "coordinator sorts all of them, keeps the global top size", tone: "side" },
  { label: "Fetch phase", detail: "asks only the owning shards for those documents", tone: "success" },
];

export const DFS_QUERY = `GET /products/_search?search_type=dfs_query_then_fetch
{
  "query": { "match": { "title": "shoes" } }
}`;

export const SEARCH_AFTER = `GET /products/_search
{
  "size": 20,
  "query": { "match": { "title": "running shoes" } },
  "sort": [ { "_score": "desc" }, { "sku": "asc" } ],
  "search_after": [ 4.2178, "SKU-10442" ]
}`;

export const WRITE_PATH: FlowStep[] = [
  { label: "Index request", detail: "a new or changed document" },
  { label: "In-memory buffer + translog", detail: "translog fsynced before the ack (default)", tone: "primary" },
  { label: "Refresh (every 1 s)", detail: "buffer → new immutable segment, now searchable", tone: "success" },
  { label: "Flush", detail: "Lucene commit: segments fsynced, translog trimmed", tone: "side" },
  { label: "Merge", detail: "small segments → bigger ones; deleted docs dropped", tone: "neutral" },
];

export const SEGMENT_TERMS: Term[] = [
  {
    term: "Segment",
    detail: "A self-contained, immutable mini inverted index. A shard is a Lucene index made of many segments; a search runs over all of them and combines the results.",
  },
  {
    term: "Refresh",
    detail:
      "Writes the in-memory buffer out as a new segment and opens it for search, without an fsync. Elasticsearch refreshes every 1 s by default (5 s on Elastic Cloud Serverless), but only on indices searched in the last 30 s (index.search.idle.after) when refresh_interval isn’t set explicitly. That is why search is “near real-time”.",
  },
  {
    term: "Translog",
    detail:
      "Each shard’s write-ahead log. Every index and delete is appended and, by default (index.translog.durability: request), fsynced before the request is acknowledged, so an acknowledged write survives a crash before the next Lucene commit.",
  },
  {
    term: "Flush (Lucene commit)",
    detail:
      "fsyncs the segments and starts a fresh translog. Expensive, so it runs in the background (for example once the translog reaches index.translog.flush_threshold_size, default 10 GB).",
  },
  {
    term: "Delete",
    detail: "A segment can’t be changed, so a delete only marks the document in that segment’s live-docs bitmap (a tombstone). It stops matching at once, but its terms stay on disk until a merge.",
  },
  {
    term: "Update",
    detail: "A delete of the old version plus an add of the new one (Lucene’s IndexWriter.updateDocument does both atomically). A partial update in Elasticsearch still reindexes the whole document from _source.",
  },
  {
    term: "Merge",
    detail: "A background merge policy (Lucene’s TieredMergePolicy) combines small segments into larger ones and drops deleted documents, which is when deleted space is reclaimed.",
  },
];

export const SYNC_ROWS: DataTableRow[] = [
  row(
    "dual",
    "Dual write: the app writes the DB, then calls the search API",
    <Bad key="r">A crash or timeout between the two leaves them different forever; two concurrent updates can land in search in the wrong order</Bad>,
  ),
  row(
    "outbox",
    "Transactional outbox → relay → indexer",
    <Good key="r">The event commits with the row; the indexer retries until it succeeds. Needs an outbox table and relay</Good>,
  ),
  row(
    "cdc",
    "CDC (e.g. Debezium reading the binlog/WAL) → Kafka → indexer",
    <Good key="r">No app changes; every committed change, in commit order per row. Events are row-shaped, so the indexer often re-reads or joins to build the document</Good>,
  ),
  row(
    "batch",
    "Periodic batch reindex (e.g. rows where updated_at > last run)",
    <Meh key="r">Simple; minutes of staleness, misses hard deletes unless rows are soft-deleted</Meh>,
  ),
];

export const INDEXER_KOTLIN = `// Consumes product change events (from CDC or an outbox) and upserts them into the search index.
// External versioning: an older event arriving late is rejected instead of overwriting a newer one.
fun handle(event: ProductChanged) {
    try {
        if (event.deleted) {
            client.delete { it.index("products").id(event.id).version(event.version).versionType(VersionType.External) }
        } else {
            client.index<ProductDoc> {
                it.index("products").id(event.id)
                    .version(event.version).versionType(VersionType.External)   // e.g. the row's version column
                    .document(event.toDoc())
            }
        }
    } catch (e: ElasticsearchException) {
        if (e.status() != 409) throw e   // 409 = a newer version is already indexed: safe to skip
        log.info("skipped stale product event productId={} version={}", event.id, event.version)
    }
}`;

export const ALIAS_REINDEX = `POST /_reindex
{
  "source": { "index": "products_v1" },
  "dest":   { "index": "products_v2" }
}

POST /_aliases
{
  "actions": [
    { "remove": { "index": "products_v1", "alias": "products" } },
    { "add":    { "index": "products_v2", "alias": "products" } }
  ]
}`;

export const POSTGRES_FTS = `ALTER TABLE products
  ADD COLUMN search tsvector
  GENERATED ALWAYS AS (to_tsvector('english', coalesce(title, '') || ' ' || coalesce(description, ''))) STORED;

CREATE INDEX products_search_idx ON products USING GIN (search);

SELECT id, title, ts_rank(search, q) AS rank
FROM products, websearch_to_tsquery('english', 'running shoes -kids') AS q
WHERE search @@ q
ORDER BY rank DESC
LIMIT 20;`;

export const PG_VS_ES: DataTableRow[] = [
  row("consistency", "Consistency with your data", <Good key="p">Same transaction: a committed row is searchable at once</Good>, <Meh key="e">A separate copy: refresh delay plus sync pipeline lag</Meh>),
  row("ops", "Extra systems to run", <Good key="p">None</Good>, <Meh key="e">A cluster, the sync pipeline, reindexing</Meh>),
  row("rank", "Ranking", <Meh key="p">ts_rank / ts_rank_cd use only the document itself, no corpus statistics (no IDF)</Meh>, <Good key="e">BM25 with IDF, field boosts, function scores, learning to rank</Good>),
  row("features", "Fuzzy, autocomplete, facets", <Meh key="p">pg_trgm for similarity and LIKE &apos;%x%&apos;; facets are GROUP BY queries</Meh>, <Good key="e">Fuzziness, suggesters, n-grams, aggregations built in</Good>),
  row("scale", "Scale", <Meh key="p">One primary’s CPU; ranking reads each matching row’s tsvector, slow on huge match sets</Meh>, <Good key="e">Shards and replicas spread index and query load</Good>),
];

export const VECTOR_TERMS: Term[] = [
  {
    term: "Dense vectors (embeddings)",
    detail:
      "A model turns text into a vector of a few hundred to a few thousand numbers so that texts with similar meaning sit close together. “sneakers for jogging” lands near “running shoes” with no shared word and no synonym list.",
  },
  {
    term: "ANN with HNSW",
    detail:
      "Exact nearest-neighbour search compares the query with every vector. HNSW (Malkov & Yashunin) is a layered proximity graph walked greedily from the top layer down: approximate, sub-linear, tuned by m and ef_construction (Elasticsearch defaults 16 and 100). Lucene has had HNSW since 9.0.",
  },
  {
    term: "Quantization",
    detail:
      "Vectors are compressed to save memory. Elasticsearch’s default index type for float vectors changed across 9.x: int8_hnsw in 9.0; bbq_hnsw for 384+ dimensions in 9.1–9.3; bbq_disk where the license allows from 9.4.",
  },
  {
    term: "Hybrid search",
    detail:
      "Run BM25 and kNN and fuse the two ranked lists, commonly with reciprocal rank fusion (RRF: score = Σ 1 / (k + rank)). BM25 catches exact SKUs, names and rare words that embeddings blur; vectors catch paraphrases. Elasticsearch has an rrf retriever; OpenSearch has a hybrid query with score normalization.",
  },
];

export const KNN_QUERY = `POST /products/_search
{
  "retriever": {
    "rrf": {
      "retrievers": [
        { "standard": { "query": { "match": { "title": "sneakers for jogging" } } } },
        { "knn": { "field": "title_vector", "query_vector": [0.12, -0.03, 0.88], "k": 10, "num_candidates": 100 } }
      ]
    }
  }
}`;

export const INTERVIEW_ROWS: DataTableRow[] = [
  row("ecom", "Product search for an online shop", "Elasticsearch/OpenSearch index fed by CDC; text fields for titles, keyword fields for filters and facets", "Relevance, typo tolerance and facets over millions of items; the DB stays the source of truth"),
  row("tweet", "Search tweets/posts in near real time", "Inverted index sharded by time or id; refresh of about a second; query fans out and merges", "Writes are huge and append-only; a second of delay is acceptable"),
  row("auto", "Typeahead / autocomplete", "Completion suggester or edge n-grams, or a precomputed prefix → top-k map in a cache", "Must answer within tens of milliseconds per keystroke"),
  row("logs", "Search logs", "Time-based indices with rollover; delete or move old indices whole", "Deleting whole indices is cheap; deleting documents is tombstones and merges"),
  row("small", "Search a few thousand records in an internal tool", "PostgreSQL full-text search (tsvector + GIN)", "No second system and no sync pipeline to keep consistent"),
];

export const DECIDE_OPTIONS = ["LIKE / B-tree prefix", "PostgreSQL full-text", "Elasticsearch / OpenSearch", "Vector / hybrid"];

export const DECIDE_ROWS: DecisionRow[] = [
  {
    question: "What do users type, and what must match?",
    answers: {
      "LIKE / B-tree prefix": "An exact code or the start of a value",
      "PostgreSQL full-text": "Words in any order, with stemming",
      "Elasticsearch / OpenSearch": "Words with typos, synonyms, phrases, partial words",
      "Vector / hybrid": "Descriptions in their own words; meaning, not wording",
    },
    examples: {
      "LIKE / B-tree prefix": "An admin looks up an order by the first digits of its number",
      "PostgreSQL full-text": "A help desk searches ticket text for “password reset”",
      "Elasticsearch / OpenSearch": "A shopper types “nikee runing shoe” and still sees Nike running shoes",
      "Vector / hybrid": "“something to keep my coffee hot on a hike” finds insulated flasks",
    },
  },
  {
    question: "Does the order of results matter?",
    answers: {
      "LIKE / B-tree prefix": "No: a filter, sorted by a column",
      "PostgreSQL full-text": "Somewhat: ts_rank without corpus statistics is enough",
      "Elasticsearch / OpenSearch": "Yes: BM25, boosts by field, popularity, recency",
      "Vector / hybrid": "Yes, by meaning; fused with BM25 so exact names still win",
    },
    examples: {
      "LIKE / B-tree prefix": "Customers whose surname starts with “Mac”, alphabetical",
      "PostgreSQL full-text": "An internal wiki of a few thousand pages",
      "Elasticsearch / OpenSearch": "A marketplace ranking titles over descriptions and boosting best sellers",
      "Vector / hybrid": "A support bot retrieving the most relevant help articles for a question",
    },
  },
  {
    question: "How much data and query load?",
    answers: {
      "LIKE / B-tree prefix": "Any size for prefix lookups; small tables only for %x%",
      "PostgreSQL full-text": "Up to what one primary (plus read replicas) can handle",
      "Elasticsearch / OpenSearch": "Hundreds of millions of documents, many queries per second, across shards",
      "Vector / hybrid": "Memory-bound: vectors (or their quantized form) must largely fit in RAM for fast HNSW",
    },
    examples: {
      "LIKE / B-tree prefix": "A 500-row settings table searched with ILIKE",
      "PostgreSQL full-text": "A SaaS app searching each tenant’s 100k notes",
      "Elasticsearch / OpenSearch": "Searching 200 million listings",
      "Vector / hybrid": "Semantic search over 10 million documents with quantized vectors",
    },
  },
  {
    question: "Must a write be searchable immediately?",
    answers: {
      "LIKE / B-tree prefix": "Yes, same transaction",
      "PostgreSQL full-text": "Yes, same transaction",
      "Elasticsearch / OpenSearch": "No: about 1 s refresh plus pipeline lag (or refresh=wait_for on that write)",
      "Vector / hybrid": "No: an embedding call plus the index pipeline",
    },
    examples: {
      "LIKE / B-tree prefix": "A form that saves a record and immediately lists it",
      "PostgreSQL full-text": "A note-taking app where a new note must show in search at once",
      "Elasticsearch / OpenSearch": "A new product appearing in search a few seconds after it’s listed",
      "Vector / hybrid": "New articles embedded by a background job and searchable a minute later",
    },
  },
  {
    question: "What can the team operate?",
    answers: {
      "LIKE / B-tree prefix": "Nothing new",
      "PostgreSQL full-text": "Nothing new: an extra column and index",
      "Elasticsearch / OpenSearch": "A cluster (or a managed one), a sync pipeline, reindex-and-alias migrations",
      "Vector / hybrid": "All of that plus an embedding model, its versions and re-embedding when it changes",
    },
    examples: {
      "LIKE / B-tree prefix": "A two-person startup’s admin panel",
      "PostgreSQL full-text": "A small team that wants search without another on-call system",
      "Elasticsearch / OpenSearch": "A platform team running a managed OpenSearch domain with a Debezium pipeline",
      "Vector / hybrid": "A search team that measures relevance offline before switching models",
    },
  },
];

export const PITFALLS: Pitfall[] = [
  {
    mistake: "Using the search index as the source of truth",
    consequence:
      "It is a derived copy: lagging by the refresh interval and the pipeline, rebuilt from the database when the mapping changes. Store the data in the database and rebuild search from it.",
  },
  {
    mistake: "Dual writes from the application",
    consequence: "A timeout or crash between the DB write and the index call leaves them out of sync with nothing to repair it. Use an outbox or CDC with an idempotent, versioned indexer.",
  },
  {
    mistake: "A different analyzer at query time than at index time",
    consequence: "The query looks for “Running” while the index holds “run”: nothing matches. Use the same analyzer, or a search_analyzer that differs only on purpose (synonyms, no n-grams).",
  },
  {
    mistake: "Mapping IDs, emails and statuses as text",
    consequence: "They get tokenized, so exact filters, sorting and aggregations break or need fielddata. Use keyword for exact values; dynamic mapping gives text plus a .keyword subfield you probably wanted.",
  },
  {
    mistake: "Calling refresh after every write (or refresh=true on each request)",
    consequence: "Every refresh makes a tiny segment, so merges never catch up and indexing slows badly. Use refresh=wait_for for the rare write that must be visible, and raise refresh_interval (or -1) during bulk loads.",
  },
  {
    mistake: "Deep pagination with from/size",
    consequence: "Page 500 of 20 makes every shard return 10,000 hits to the coordinator; Elasticsearch refuses from + size above index.max_result_window (10,000). Use search_after with a point-in-time.",
  },
  {
    mistake: "Too many tiny shards, or one huge one",
    consequence: "Each shard costs memory and a thread per search; the primary count is fixed at creation (changing it means split, shrink or reindex). Size shards to tens of GB and use time-based indices for logs.",
  },
  {
    mistake: "Trusting scores across shards on small or skewed indices",
    consequence: "Each shard computes IDF from its own documents, so a term that is rare on one shard ranks its documents up. Fine at scale with random routing; use dfs_query_then_fetch or one shard when the data is small or routed unevenly.",
  },
  {
    mistake: "Reaching for vectors alone",
    consequence: "Embeddings blur exact tokens: SKUs, model numbers and names lose to “similar” items. Keep BM25 and fuse (hybrid), and measure relevance on real queries before and after.",
  },
];

export const TAKEAWAYS: React.ReactNode[] = [
  <>
    <strong>An inverted index maps each term to its postings</strong> (document ids, term frequencies, positions). A query looks up a few
    terms and intersects (AND) or unions (OR) their lists, instead of scanning every row.
  </>,
  <>
    <strong>Analysis decides what “a term” is</strong>: tokenize, lowercase, remove stop words, stem, add synonyms. The same analyzer
    must run on the documents and on the query, or nothing matches. Exact values go in keyword fields.
  </>,
  <>
    <strong>Positions make phrases work</strong>; edit distance (Levenshtein automata in Lucene, at most 2 edits) handles typos; edge
    n-grams or the completion suggester handle autocomplete.
  </>,
  <>
    <strong>BM25 ranks</strong>: rarer terms (IDF) weigh more, repeats saturate (k1 = 1.2), long documents are normalised (b = 0.75).
    It replaced TF-IDF as the default in Lucene 6 and Elasticsearch 5.
  </>,
  <>
    <strong>Distributed search is scatter-gather</strong>: every shard scores its own documents and returns its top hits, the
    coordinator merges, then fetches. Per-shard IDF can reorder results on small data; dfs_query_then_fetch fixes it at a cost.
  </>,
  <>
    <strong>Segments are immutable</strong>: a refresh (about 1 s) makes new writes searchable, the translog keeps them durable,
    deletes are tombstones, updates are delete + add, and merges clean up.
  </>,
  <>
    <strong>Search is a secondary index</strong>: fill it from the database with CDC or an outbox, never with dual writes. If PostgreSQL
    full-text search is enough, skip the second system.
  </>,
];

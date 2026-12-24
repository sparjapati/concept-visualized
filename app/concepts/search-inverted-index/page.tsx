import type { Metadata } from "next";
import Link from "next/link";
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
import { SearchSim } from "@/components/sims/search-inverted-index/search-sim";
import { SearchProvider, ShowMeSearch } from "@/components/sims/search-inverted-index/store";
import { FlowChain } from "@/components/viz/flow-chain";
import { StickySim } from "@/components/viz/sticky-sim";
import { getConcept } from "@/lib/concepts";
import type { SearchConfig } from "@/lib/sim/search-inverted-index";
import {
  ALIAS_REINDEX,
  ANALYSIS_STEPS,
  ANALYZE_API,
  ANALYZER_MAPPING,
  ANALYZER_ROWS,
  AUTOCOMPLETE_ROWS,
  BM25_FORMULA,
  BOOK_INDEX_ANALOGY,
  CHAIN_ROWS,
  COMPLETION_QUERY,
  DECIDE_OPTIONS,
  DECIDE_ROWS,
  DFS_QUERY,
  EDGE_NGRAM_MAPPING,
  EXPLAIN_QUERY,
  FUZZY_QUERY,
  FUZZY_ROWS,
  INDEXER_KOTLIN,
  INTERVIEW_ROWS,
  KNN_QUERY,
  LIKE_SQL,
  MATCH_QUERY,
  PG_VS_ES,
  PHRASE_QUERY,
  PITFALLS,
  POSTGRES_FTS,
  SCATTER_STEPS,
  SEARCH_AFTER,
  SEGMENT_TERMS,
  SIMILARITY_SETTINGS,
  SYNC_ROWS,
  TAKEAWAYS,
  TEXT_VS_KEYWORD,
  TFIDF_VS_BM25,
  VECTOR_TERMS,
  WRITE_PATH,
} from "./content";

const SLUG = "search-inverted-index";
const concept = getConcept(SLUG);

export const metadata: Metadata = {
  title: concept.title,
  description: concept.tagline,
};

const link = "underline underline-offset-4 hover:text-flow-primary";
const ext = { target: "_blank", rel: "noreferrer", className: link } as const;
const ES = "https://www.elastic.co/docs";
const NO_STEM = { lowercase: true, stopWords: true, stem: false };
const NO_LOWER = { lowercase: false, stopWords: true, stem: true };

function Show({ query, patch, children }: { query: string; patch?: Partial<SearchConfig>; children: React.ReactNode }) {
  return <ShowMeSearch action={{ type: "demo", query, patch }}>{children}</ShowMeSearch>;
}

function Row({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap gap-2">{children}</div>;
}

/** A link to a published concept page. */
function P({ slug, children }: { slug: string; children: React.ReactNode }) {
  return (
    <Link href={`/concepts/${slug}/`} className={link}>
      {children}
    </Link>
  );
}

export default function SearchInvertedIndexPage() {
  return (
    <ConceptPage slug={SLUG}>
      <SearchProvider>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div className="lg:order-2">
            <StickySim>
              <SearchSim />
            </StickySim>
          </div>

          <div className="space-y-14 lg:order-1">
            <Section id="like-to-inverted" title="From LIKE to an inverted index">
              <p>
                The first search box most apps get is <code>WHERE title LIKE &apos;%shoe%&apos;</code>. It works on a small table and
                fails in three ways as the table grows. It is a <strong>full scan</strong>: the database reads every row and checks the
                substring, so the time grows with the table. It has <strong>no ranking</strong>: a title that is all about shoes and one
                that mentions “horseshoe” are equally good matches. And it has <strong>no idea of words</strong>: “shoe” doesn’t find
                “Shoes” under a case-sensitive collation, and “running shoe” doesn’t find “shoes for running”.
              </p>
              <p>
                A <P slug="database-indexing">B-tree index</P> fixes the scan only for prefixes. Keys are sorted, so{" "}
                <code>LIKE &apos;Running%&apos;</code> can walk to the first key that starts with “Running” and read forward. A leading
                wildcard has no place in that order to start from, so <code>%shoe%</code> is back to a full scan, and there is still no
                ranking.
              </p>
              <CodeBlock language="sql" caption="PostgreSQL: what a B-tree can and can’t do for LIKE" code={LIKE_SQL} />
              <p>
                An <strong>inverted index</strong> turns the problem around. Instead of “document → its text”, it stores{" "}
                <strong>“term → the documents that contain it”</strong>: for each term, a sorted <strong>postings list</strong> of document
                ids, and with each id how many times the term occurs (term frequency) and at which positions. A query looks up its few
                terms and combines their lists: intersect them for AND, merge them for OR. The work depends on how long those lists
                are, not on how many documents there are.
              </p>
              <Analogy items={BOOK_INDEX_ANALOGY} />
              <p>
                The sim indexes eight product titles. The panel in the middle is the index itself: every term with its postings, written{" "}
                <code>d7:1,3</code> for “document 7, positions 1 and 3”. Type a query and the terms it turns into are looked up there;
                each hit lists how its score was built.
              </p>
              <Row>
                <Show query="running shoes">Show me: “running shoes” (OR)</Show>
                <Show query="running shoes" patch={{ operator: "and" }}>
                  Show me: the same with AND
                </Show>
              </Row>
              <p>
                With OR, six titles match: every one with “run” or “shoe”. With AND only d1 has both. Which list wins also says
                something about cost: an engine intersects by walking the shortest list and skipping ahead in the longer ones (Lucene
                stores skip data in its postings for this), so a rare term makes the whole query cheap.
              </p>
              <DataTable caption="Each step and the limit that motivated the next" columns={["Approach", "How it finds matches", "Its limit"]} rows={CHAIN_ROWS} />
            </Section>

            <Section id="analysis" title="Analysis: turning text into terms">
              <p>
                Before anything is indexed, an <strong>analyzer</strong> turns the text into terms: a <strong>tokenizer</strong> cuts it into
                tokens and notes each one’s position, then <strong>token filters</strong> change, drop or add tokens. What comes out is the
                vocabulary the index knows. The sim’s analyzer has three switches, like Elasticsearch’s <code>english</code> analyzer in
                miniature.
              </p>
              <FlowChain label="Analyzing one title" steps={ANALYSIS_STEPS} />
              <DataTable columns={["Step", "What it does", "Notes"]} rows={ANALYZER_ROWS} />
              <p>
                Turn the filters off one at a time to see what each one buys. Without lowercasing, “Running socks” is indexed as “Run”,
                a different term from “run”, so a lowercase query no longer finds d4. Without stemming, “shoe” only matches the one title
                that literally says “shoe”, not the three that say “shoes”.
              </p>
              <Row>
                <Show query="running" patch={{ analyzer: NO_LOWER }}>
                  Show me: no lowercasing
                </Show>
                <Show query="shoe" patch={{ analyzer: NO_STEM }}>
                  Show me: no stemming
                </Show>
                <Show query="the">Show me: a query of only stop words</Show>
              </Row>
              <p>
                A query made only of stop words has nothing left to look up, so it matches nothing (Elasticsearch’s{" "}
                <code>match</code> query returns no documents in that case unless <code>zero_terms_query</code> is set to{" "}
                <code>all</code>).
              </p>
              <SubHeading>The same analyzer at index time and at query time</SubHeading>
              <p>
                The query goes through analysis too, and it has to be the <strong>same</strong> analysis. The index holds “run”; if the
                query “Running” arrives untouched, it looks up a term that isn’t there and finds nothing, even though three titles say
                running.
              </p>
              <Row>
                <Show query="Running">Show me: query analyzed the same way</Show>
                <Show query="Running" patch={{ queryAnalyzer: "raw" }}>
                  Show me: query not analyzed
                </Show>
              </Row>
              <p>
                A deliberate difference is fine when it is one-sided by design: adding synonyms only at search time (so the list can
                change without reindexing), or n-gramming only at index time for autocomplete. In Elasticsearch that is a{" "}
                <code>search_analyzer</code> on the field.
              </p>
              <CodeBlock language="json" caption="An index with an index-time and a search-time analyzer" code={ANALYZER_MAPPING} />
              <CodeBlock language="json" caption="See exactly which terms an analyzer produces" code={ANALYZE_API} />
              <SubHeading>Text vs keyword fields</SubHeading>
              <p>
                Not every string should be analyzed. A SKU, an email, a status or a tag is one exact value: you filter, sort and count by
                it. Elasticsearch maps those as <code>keyword</code> (indexed whole, with doc values for sorting and aggregations) and prose
                as <code>text</code> (analyzed). Dynamic mapping gives every new string both: a <code>text</code> field and a{" "}
                <code>.keyword</code> subfield.
              </p>
              <DataTable columns={["", "text", "keyword"]} rows={TEXT_VS_KEYWORD} />
              <CodeBlock language="json" caption="Full-text on the title, exact filters on keyword and numeric fields" code={MATCH_QUERY} />
              <p>
                Clauses under <code>filter</code> only include or exclude: they don’t score, and Elasticsearch can cache them. Put the
                words the user typed in <code>must</code> and the facets they clicked in <code>filter</code>.
              </p>
            </Section>

            <Section id="phrase-fuzzy-prefix" title="Phrases, typos and autocomplete">
              <SubHeading>Phrases use positions</SubHeading>
              <p>
                Postings that keep positions answer phrase queries: “running shoes” matches only where “shoe” sits exactly one position
                after “run”. A removed stop word keeps its slot, so the phrase “shoes for men” becomes shoe at offset 0 and men at offset
                2, and matches d1, where they are at 2 and 4. <code>slop</code> allows that many position moves.
              </p>
              <Row>
                <Show query={'"running shoes"'}>Show me: the phrase “running shoes”</Show>
                <Show query={'"shoes for men"'}>Show me: a phrase with a stop word</Show>
              </Row>
              <CodeBlock language="json" caption="A phrase with one position of slack" code={PHRASE_QUERY} />
              <SubHeading>Typos: edit distance</SubHeading>
              <p>
                A fuzzy query matches terms within a <strong>Levenshtein edit distance</strong> (insertions, deletions, substitutions, and by
                default transpositions) of the query term. Comparing against every term in the dictionary would be slow, so Lucene builds
                a <strong>Levenshtein automaton</strong> for the query term (the Schulz–Mihov construction, since Lucene 4.0) and walks it
                against the sorted term dictionary, visiting only terms that can still be within the distance. Lucene supports at most 2
                edits. Elasticsearch’s <code>fuzziness: AUTO</code> picks the distance from the term’s length:
              </p>
              <DataTable columns={["Term length", "Edits allowed", "Example"]} rows={FUZZY_ROWS} />
              <CodeBlock language="json" caption="Tolerating a typo" code={FUZZY_QUERY} />
              <SubHeading>Autocomplete</SubHeading>
              <p>
                Typeahead has to answer on every keystroke, and “runn” isn’t a term in the index. Three ways to get there, from no setup
                to the fastest:
              </p>
              <DataTable columns={["Option", "How", "Trade-off"]} rows={AUTOCOMPLETE_ROWS} />
              <CodeBlock language="json" caption="Edge n-grams at index time only" code={EDGE_NGRAM_MAPPING} />
              <CodeBlock language="json" caption="The completion suggester (the suggest field is mapped as type completion)" code={COMPLETION_QUERY} />
            </Section>

            <Section id="ranking" title="Relevance: from TF-IDF to BM25">
              <p>
                An inverted index tells you which documents match, not which match best. The classic answer is <strong>TF-IDF</strong>: a
                term counts more the more often it appears in the document (term frequency) and the fewer documents contain it (inverse
                document frequency). It was Lucene’s default for years, and it has two weaknesses. Term frequency keeps paying: in
                Lucene’s classic similarity a term’s weight grows with √tf, so a title that repeats “shoes” five times keeps climbing.
                And document length is handled by a fixed 1/√length factor that you can’t tune to your data.
              </p>
              <p>
                <strong>BM25</strong> (Robertson and colleagues, from the Okapi system) keeps IDF and fixes both. Term frequency{" "}
                <strong>saturates</strong>: tf / (tf + k1·…) heads towards 1, so the second occurrence adds a lot and the tenth almost
                nothing; <strong>k1</strong> sets how fast. Length normalisation is tunable: <strong>b</strong> = 0 ignores length, b = 1
                scales fully by length relative to the average. Lucene made BM25 its default in 6.0 and Elasticsearch in 5.0.
              </p>
              <CodeBlock language="text" caption="BM25 as Lucene computes it" code={BM25_FORMULA} />
              <p>
                Since Lucene 8 the formula has no (k1 + 1) factor in the numerator; it was the same constant for every document, so
                dropping it lowered scores without changing their order. The sim uses this exact formula; you can check each hit’s line
                against it.
              </p>
              <DataTable columns={["", "TF-IDF (Lucene classic)", "BM25"]} rows={TFIDF_VS_BM25} />
              <p>
                Try k1 and b on the query “shoe”. d7 says shoe twice. With <strong>k1 = 0</strong> term frequency and length stop
                mattering and every match scores just its IDF; raise k1 and d7’s second “shoe” counts for more. With <strong>b = 0</strong>{" "}
                d1 (four terms) is no longer penalised against the three-term titles; with <strong>b = 1</strong> it is penalised fully.
              </p>
              <Row>
                <Show query="shoe" patch={{ k1: 0 }}>
                  Show me: k1 = 0
                </Show>
                <Show query="shoe" patch={{ k1: 3 }}>
                  Show me: k1 = 3
                </Show>
                <Show query="shoe" patch={{ b: 0 }}>
                  Show me: b = 0
                </Show>
                <Show query="shoe" patch={{ b: 1 }}>
                  Show me: b = 1
                </Show>
              </Row>
              <p>
                The defaults (k1 = 1.2, b = 0.75) are sensible for prose. For short fields such as titles, where length says little, a
                lower b is a common tweak; measure it on real queries. Real systems then add more signals on top: field boosts (title
                over description), popularity or recency through <code>function_score</code>, and learning-to-rank models.
              </p>
              <CodeBlock language="json" caption="A custom BM25 for one field" code={SIMILARITY_SETTINGS} />
              <CodeBlock language="json" caption="Ask Elasticsearch to show each hit’s score breakdown" code={EXPLAIN_QUERY} />
            </Section>

            <Section id="distributed" title="Distributed search: shards, replicas, scatter-gather">
              <p>
                One machine runs out of disk, memory or CPU. Elasticsearch and OpenSearch split an index into <strong>primary shards</strong>,
                each a full Lucene index over part of the documents, placed on different nodes. A document goes to a shard by a hash of
                its routing value (its <code>_id</code> by default), so the number of primaries is fixed when the index is created
                (Elasticsearch’s default has been 1 since 7.0; changing it means the split or shrink APIs, or a reindex). Each primary has{" "}
                <strong>replicas</strong> (default 1) on other nodes: copies for failover that also serve searches.
              </p>
              <p>
                A search can’t know which shard holds the best matches, so it is <strong>scatter-gather</strong>, in two phases:
              </p>
              <FlowChain label="Query then fetch" steps={SCATTER_STEPS} />
              <p>
                Elasticsearch picks which copy of each shard to ask by <strong>adaptive replica selection</strong> (the default): the copy
                on the node with the best recent response times and shortest search queue. The slowest shard sets the latency of the
                whole query, which is why tail latency matters so much here (see <P slug="latency-percentiles">latency percentiles</P>).
              </p>
              <SubHeading>Per-shard IDF</SubHeading>
              <p>
                In the default <code>query_then_fetch</code>, each shard scores with <strong>its own</strong> statistics: N, document
                frequency and average length of the documents it holds. Shards don’t talk to each other during the query phase; sharing
                statistics would cost an extra round trip on every search. With many documents spread randomly, every shard’s statistics
                are close to the global ones and it doesn’t matter. With few documents, or routing that groups similar ones, it does.
              </p>
              <p>
                Split the sim’s titles into two shards and search “shoes”. On shard 0 only d1 of four documents has “shoe”, so its IDF is
                high (1.20); on shard 1 three of four do, so it is low (0.36). d1 jumps from last to first, though nothing about d1
                changed.
              </p>
              <Row>
                <Show query="shoes" patch={{ shards: 2, idfScope: "shard" }}>
                  Show me: 2 shards, per-shard IDF
                </Show>
                <Show query="shoes" patch={{ shards: 2, idfScope: "global" }}>
                  Show me: 2 shards, global IDF (DFS)
                </Show>
              </Row>
              <p>
                <code>search_type=dfs_query_then_fetch</code> adds a first round trip that collects term and field statistics from all
                shards, so every shard scores with global numbers and the ranking matches a single index. It is slower; use it for
                small indices or tests, or keep small indices on one shard.
              </p>
              <CodeBlock language="json" caption="Global statistics for one search" code={DFS_QUERY} />
              <SubHeading>Deep pagination</SubHeading>
              <p>
                For page <em>p</em> every shard must return its top from + size hits, because any of them could be in the global page.
                Page 500 at 20 per page makes every shard sort and send 10,000 entries. Elasticsearch refuses from + size above{" "}
                <code>index.max_result_window</code> (10,000 by default). For deep or “infinite scroll” paging, use{" "}
                <code>search_after</code> with the last hit’s sort values (and a point-in-time so the pages are consistent).
              </p>
              <CodeBlock language="json" caption="The next page after the last hit (score, then a tiebreaker)" code={SEARCH_AFTER} />
            </Section>

            <Section id="segments" title="Inside a shard: immutable segments">
              <p>
                A sorted postings list is expensive to edit in place, so Lucene never does. New documents collect in memory and are
                written out as a new <strong>segment</strong>, a small, complete, <strong>immutable</strong> inverted index. Searches read
                all segments and merge the results; a background process merges small segments into bigger ones. It is the same shape as
                an <P slug="database-indexing">LSM-tree</P> (memtable → immutable sorted files → compaction), with the translog playing the
                part of the <P slug="write-ahead-log">write-ahead log</P>.
              </p>
              <FlowChain label="The write path of one document" steps={WRITE_PATH} />
              <TermList items={SEGMENT_TERMS} />
              <Callout tone="side">
                This is why search is <strong>near real-time</strong>: a document you just indexed is durable once acknowledged (in the
                translog) but not visible to searches until the next refresh. A get by id reads it immediately; a search may not. When one
                write must be searchable before you answer, index it with <code>refresh=wait_for</code>; never force a refresh after every
                write.
              </Callout>
              <p>
                Immutability has a price for updates. Changing one field of a product is a delete (a tombstone in the old segment) plus a
                full new copy in a new segment, so update-heavy data such as a stock counter or a view count makes indices churn. Keep
                fast-changing numbers out of the search document, or update them in batches.
              </p>
            </Section>

            <Section id="sync" title="Keeping search in sync with the database">
              <p>
                The search index is a <strong>secondary index</strong>: a derived, denormalised copy of data whose source of truth is the
                database. You will rebuild it whenever the mapping or analyzer changes, so everything in it must be reproducible from the
                database. The hard part is keeping the copy up to date.
              </p>
              <DataTable columns={["Approach", "What can go wrong"]} rows={SYNC_ROWS} />
              <p>
                The usual answer is the <P slug="outbox-inbox">transactional outbox</P> or change data capture (see{" "}
                <P slug="event-sourcing-cqrs">event sourcing, CQRS and CDC</P>), with the change events going through Kafka to an indexer.
                Delivery is at least once (see <P slug="kafka-delivery-guarantees">Kafka delivery guarantees</P>), so the indexer must be
                idempotent and must not let a late, older event overwrite a newer one. Indexing by document id makes a redelivered event
                harmless; external versioning makes an out-of-order one harmless.
              </p>
              <CodeBlock language="kotlin" caption="An idempotent, versioned indexer (Elasticsearch Java client, from Kotlin)" code={INDEXER_KOTLIN} />
              <p>
                For a mapping change, build a new index beside the old one, fill it (reindex or replay from the database), let the
                pipeline catch up, then switch an alias atomically. Clients always query the alias.
              </p>
              <CodeBlock language="json" caption="Zero-downtime mapping change: reindex, then move the alias" code={ALIAS_REINDEX} />
            </Section>

            <Section id="postgres" title="You may not need Elasticsearch: PostgreSQL full-text search">
              <p>
                PostgreSQL has an inverted index built in. <code>to_tsvector</code> analyzes text into lexemes with positions using a
                text search configuration (<code>english</code> lowercases, drops stop words and applies a Snowball stemmer), a{" "}
                <strong>GIN</strong> index maps each lexeme to its rows, and <code>@@</code> matches a <code>tsquery</code>.{" "}
                <code>websearch_to_tsquery</code> accepts search-box syntax: quotes for phrases, <code>OR</code>, and <code>-</code> to
                exclude.
              </p>
              <CodeBlock language="sql" caption="PostgreSQL full-text search with a generated column and a GIN index" code={POSTGRES_FTS} />
              <p>
                The trade-off is ranking and scale. <code>ts_rank</code> and <code>ts_rank_cd</code> look only at the document (how often
                and how close together the terms are, with optional length normalisation); the documentation says plainly that they use
                no global information, so there is no IDF. Ranking also reads the <code>tsvector</code> of every matching row, which gets
                slow when a query matches many rows. The <code>pg_trgm</code> extension adds trigram indexes for typo-tolerant
                similarity and for <code>LIKE &apos;%x%&apos;</code>.
              </p>
              <DataTable columns={["", "PostgreSQL full-text", "Elasticsearch / OpenSearch"]} rows={PG_VS_ES} />
            </Section>

            <Section id="vector" title="Vector and hybrid search, briefly">
              <p>
                Everything so far matches <strong>words</strong>. Even with stemming and synonyms, “sneakers for jogging” shares no term
                with “Trail running shoes”. Vector search matches <strong>meaning</strong> instead, at the cost of exactness and of running
                an embedding model.
              </p>
              <TermList items={VECTOR_TERMS} />
              <CodeBlock language="json" caption="Hybrid: BM25 and kNN fused with reciprocal rank fusion (query vector shortened, illustrative)" code={KNN_QUERY} />
              <p>
                Treat it as another retrieval signal, not a replacement: an inverted index is still the fastest way to find a SKU, a
                name or a quoted phrase, and filters, facets and sorting still run on ordinary fields.
              </p>
            </Section>

            <Section id="in-interviews" title="Where it comes up in interviews">
              <DataTable columns={["Scenario", "Usual answer", "Why"]} rows={INTERVIEW_ROWS} />
              <p>
                Say out loud that search is eventually consistent with the database, how the index is fed, how it is sharded and what a
                query costs (fan-out to every shard). A cache in front of popular queries (see{" "}
                <P slug="caching-fundamentals">caching fundamentals</P>) helps typeahead and the home page; the long tail goes to the index.
              </p>
            </Section>
          </div>
        </div>

        <Section id="how-to-decide" title="How to decide">
          <DecisionTable options={DECIDE_OPTIONS} rows={DECIDE_ROWS} />
          <div className="max-w-3xl">
            <Callout emphasis>
              Start with PostgreSQL full-text search if your data already lives there and the corpus is modest. Move to Elasticsearch or
              OpenSearch when you need BM25 ranking, typo tolerance, autocomplete, facets or scale, fed by CDC or an outbox. Add vectors
              for meaning, fused with BM25.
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
                  <P slug="database-indexing">Database indexing</P>: B-trees, why a leading wildcard can’t use one, and the LSM-tree that
                  Lucene’s segments resemble.
                </>,
                <>
                  <P slug="write-ahead-log">Write-ahead log</P>: what the translog is.
                </>,
                <>
                  <P slug="bloom-filters">Bloom filters</P>: another “is this key here?” structure used inside LSM storage engines.
                </>,
                <>
                  <P slug="database-scaling">Database scaling</P> and <P slug="consistent-hashing">consistent hashing</P>: sharding in
                  general, and why Elasticsearch’s fixed modulo routing makes the shard count permanent.
                </>,
                <>
                  <P slug="sql-vs-nosql">SQL vs NoSQL</P>: where a search engine sits among data stores.
                </>,
                <>
                  <P slug="event-sourcing-cqrs">Event sourcing, CQRS and CDC</P>, <P slug="outbox-inbox">outbox and inbox</P> and{" "}
                  <P slug="kafka-delivery-guarantees">Kafka delivery guarantees</P>: how the index is kept in sync.
                </>,
                <>
                  <P slug="caching-fundamentals">Caching fundamentals</P> and <P slug="latency-percentiles">latency percentiles</P>:
                  caching hot queries, and why fan-out makes tail latency matter.
                </>,
              ]}
            />
          </Section>

          <Section id="sources" title="Sources">
            <BulletList
              spacing="tight"
              items={[
                <a key="bm25" href="https://lucene.apache.org/core/10_3_0/core/org/apache/lucene/search/similarities/BM25Similarity.html" {...ext}>
                  Apache Lucene 10.3 javadoc: BM25Similarity (k1 = 1.2, b = 0.75, IDF formula)
                </a>,
                <a key="l8563" href="https://issues.apache.org/jira/browse/LUCENE-8563" {...ext}>
                  LUCENE-8563: remove k1 + 1 from the BM25 numerator (Lucene 8.0)
                </a>,
                <a key="rz" href="https://www.staff.city.ac.uk/~sbrp622/papers/foundations_bm25_review.pdf" {...ext}>
                  Robertson and Zaragoza (2009), The Probabilistic Relevance Framework: BM25 and Beyond
                </a>,
                <a key="porter" href="https://tartarus.org/martin/PorterStemmer/def.txt" {...ext}>
                  Porter (1980), An algorithm for suffix stripping (step 1 rules and examples)
                </a>,
                <a key="nrt" href={`${ES}/manage-data/data-store/near-real-time-search`} {...ext}>
                  Elasticsearch docs: Near real-time search (segments, refresh every second, 30 s search-idle)
                </a>,
                <a key="mod" href={`${ES}/reference/elasticsearch/index-settings/index-modules`} {...ext}>
                  Elasticsearch docs: Index settings (number_of_shards, number_of_replicas, refresh_interval, max_result_window)
                </a>,
                <a key="tl" href={`${ES}/reference/elasticsearch/index-settings/translog`} {...ext}>
                  Elasticsearch docs: Translog (durability, flush threshold)
                </a>,
                <a key="search" href={`${ES}/api/doc/elasticsearch/operation/operation-search`} {...ext}>
                  Elasticsearch API: Search (search_type query_then_fetch vs dfs_query_then_fetch, size, from)
                </a>,
                <a key="routing" href={`${ES}/reference/elasticsearch/rest-apis/search-shard-routing`} {...ext}>
                  Elasticsearch docs: Search shard routing (adaptive replica selection)
                </a>,
                <a key="fuzzy" href={`${ES}/reference/elasticsearch/rest-apis/common-options`} {...ext}>
                  Elasticsearch docs: Common options (fuzziness AUTO)
                </a>,
                <a key="sugg" href={`${ES}/reference/elasticsearch/rest-apis/search-suggesters`} {...ext}>
                  Elasticsearch docs: Suggesters (completion suggester)
                </a>,
                <a key="dv" href={`${ES}/reference/elasticsearch/mapping-reference/dense-vector`} {...ext}>
                  Elasticsearch docs: dense_vector (HNSW m and ef_construction, default index types by version)
                </a>,
                <a key="pg" href="https://www.postgresql.org/docs/current/textsearch-controls.html" {...ext}>
                  PostgreSQL docs: Controlling text search (ts_rank, websearch_to_tsquery, no global statistics)
                </a>,
                <a key="pgidx" href="https://www.postgresql.org/docs/current/indexes-types.html" {...ext}>
                  PostgreSQL docs: Index types (B-tree and anchored LIKE patterns, GIN)
                </a>,
                <a key="hnsw" href="https://arxiv.org/abs/1603.09320" {...ext}>
                  Malkov and Yashunin, Efficient and robust approximate nearest neighbor search using HNSW graphs
                </a>,
                <a key="os" href="https://docs.opensearch.org/latest/vector-search/ai-search/hybrid-search/index/" {...ext}>
                  OpenSearch docs: Hybrid search
                </a>,
              ]}
            />
          </Section>
        </div>
      </SearchProvider>
    </ConceptPage>
  );
}

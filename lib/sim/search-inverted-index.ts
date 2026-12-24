/**
 * A tiny full-text search engine: analysis (tokenize, lowercase, stop words, a Porter step-1
 * stemmer), an inverted index with term frequencies and positions, AND/OR and phrase matching,
 * Lucene's BM25 scoring, and a corpus split over two shards to show per-shard vs global IDF.
 */

export type ShardId = 0 | 1;
export type Doc = { id: number; title: string; shard: ShardId };

/** Illustrative product titles. Shard 1 holds most of the shoes, so "shoe" is common there and rare on shard 0. */
export const CORPUS: readonly Doc[] = [
  { id: 1, title: "Trail running shoes for men", shard: 0 },
  { id: 2, title: "Waterproof hiking boots", shard: 0 },
  { id: 3, title: "Wireless running headphones", shard: 0 },
  { id: 4, title: "Running socks, 3 pairs", shard: 0 },
  { id: 5, title: "Kids shoes with lights", shard: 1 },
  { id: 6, title: "Leather dress shoes", shard: 1 },
  { id: 7, title: "Gym shoes and shoe bags", shard: 1 },
  { id: 8, title: "Wireless charger for phones", shard: 1 },
];

/** Lucene's default English stop set (EnglishAnalyzer.ENGLISH_STOP_WORDS_SET), 33 words. */
export const ENGLISH_STOP_WORDS: ReadonlySet<string> = new Set([
  "a", "an", "and", "are", "as", "at", "be", "but", "by", "for", "if", "in", "into", "is", "it", "no", "not",
  "of", "on", "or", "such", "that", "the", "their", "then", "there", "these", "they", "this", "to", "was", "will", "with",
]);

export type AnalyzerOptions = { lowercase: boolean; stopWords: boolean; stem: boolean };
export const ENGLISH_ANALYZER: AnalyzerOptions = { lowercase: true, stopWords: true, stem: true };

// ---------------------------------------------------------------- Porter (1980), step 1 only

const isVowelAt = (w: string, i: number): boolean => {
  const c = w[i].toLowerCase();
  if ("aeiou".includes(c)) return true;
  // "y" is a vowel when it follows a consonant.
  return c === "y" && i > 0 && !isVowelAt(w, i - 1);
};

/** Porter's measure m: the number of vowel-consonant sequences ([C](VC)^m[V]). */
export function measure(stem: string): number {
  let m = 0;
  let i = 0;
  const n = stem.length;
  while (i < n && !isVowelAt(stem, i)) i++;
  while (i < n) {
    while (i < n && isVowelAt(stem, i)) i++;
    if (i >= n) break;
    while (i < n && !isVowelAt(stem, i)) i++;
    m++;
  }
  return m;
}

const hasVowel = (stem: string) => [...stem].some((_, i) => isVowelAt(stem, i));
const endsDoubleConsonant = (w: string) =>
  w.length >= 2 && w[w.length - 1].toLowerCase() === w[w.length - 2].toLowerCase() && !isVowelAt(w, w.length - 1);
/** Ends consonant-vowel-consonant where the last consonant is not w, x or y (e.g. "hop", not "how"). */
const endsCvc = (w: string) => {
  const n = w.length;
  if (n < 3) return false;
  if (isVowelAt(w, n - 3) || !isVowelAt(w, n - 2) || isVowelAt(w, n - 1)) return false;
  return !"wxy".includes(w[n - 1].toLowerCase());
};
const endsWith = (w: string, s: string) => w.toLowerCase().endsWith(s);

/**
 * Porter's step 1 (1a plurals, 1b -ed/-ing with its clean-up rules, 1c y→i). The full algorithm has
 * five steps; steps 2–5 (e.g. -ational→-ate, -ness, -ment) are left out, so "headphones" stems to
 * "headphone" here where full Porter gives "headphon".
 */
export function porterStep1(word: string): string {
  let w = word;
  if (w.length <= 2) return w;
  // 1a
  if (endsWith(w, "sses")) w = w.slice(0, -2);
  else if (endsWith(w, "ies")) w = w.slice(0, -2);
  else if (endsWith(w, "ss")) {
    /* unchanged */
  } else if (endsWith(w, "s")) w = w.slice(0, -1);
  // 1b
  let extra = false;
  if (endsWith(w, "eed")) {
    if (measure(w.slice(0, -3)) > 0) w = w.slice(0, -1);
  } else if (endsWith(w, "ed") && hasVowel(w.slice(0, -2))) {
    w = w.slice(0, -2);
    extra = true;
  } else if (endsWith(w, "ing") && hasVowel(w.slice(0, -3))) {
    w = w.slice(0, -3);
    extra = true;
  }
  if (extra) {
    if (endsWith(w, "at") || endsWith(w, "bl") || endsWith(w, "iz")) w = `${w}e`;
    else if (endsDoubleConsonant(w) && !"lsz".includes(w[w.length - 1].toLowerCase())) w = w.slice(0, -1);
    else if (measure(w) === 1 && endsCvc(w)) w = `${w}e`;
  }
  // 1c
  if (endsWith(w, "y") && hasVowel(w.slice(0, -1))) w = `${w.slice(0, -1)}i`;
  return w;
}

// ---------------------------------------------------------------- analysis

export type AnalyzedToken = {
  /** The token as the tokenizer cut it from the text. */
  original: string;
  /** What gets indexed or searched, or null when a filter removed it. */
  term: string | null;
  /** Lucene keeps a removed stop word's position, so phrase gaps stay right. */
  position: number;
  removedBy?: "stop";
};

/** Splits on anything that isn't a letter or digit (a simplification of Lucene's StandardTokenizer). */
export const tokenize = (text: string): string[] => text.split(/[^A-Za-z0-9]+/).filter(Boolean);

export function analyze(text: string, opts: AnalyzerOptions): AnalyzedToken[] {
  return tokenize(text).map((original, position) => {
    let t = original;
    if (opts.lowercase) t = t.toLowerCase();
    if (opts.stopWords && ENGLISH_STOP_WORDS.has(t)) return { original, term: null, position, removedBy: "stop" as const };
    if (opts.stem) t = porterStep1(t);
    return { original, term: t, position };
  });
}

// ---------------------------------------------------------------- the inverted index

export type Posting = { doc: number; tf: number; positions: number[] };

export type InvertedIndex = {
  /** term → postings list, sorted by doc id. */
  postings: Map<string, Posting[]>;
  /** Number of indexed terms per document (Lucene's field length; removed stop words don't count). */
  docLength: Map<number, number>;
  docCount: number;
  /** Total terms across all documents (Lucene's sumTotalTermFreq). */
  sumLength: number;
};

export function buildIndex(docs: readonly Doc[], opts: AnalyzerOptions): InvertedIndex {
  const postings = new Map<string, Posting[]>();
  const docLength = new Map<number, number>();
  let sumLength = 0;
  for (const doc of [...docs].sort((a, b) => a.id - b.id)) {
    const tokens = analyze(doc.title, opts).filter((t) => t.term !== null);
    docLength.set(doc.id, tokens.length);
    sumLength += tokens.length;
    for (const t of tokens) {
      const list = postings.get(t.term!) ?? [];
      let p = list.find((x) => x.doc === doc.id);
      if (!p) {
        p = { doc: doc.id, tf: 0, positions: [] };
        list.push(p);
      }
      p.tf++;
      p.positions.push(t.position);
      postings.set(t.term!, list);
    }
  }
  return { postings, docLength, docCount: docs.length, sumLength };
}

export const avgLength = (ix: InvertedIndex) => (ix.docCount === 0 ? 0 : ix.sumLength / ix.docCount);
export const docFreq = (ix: InvertedIndex, term: string) => ix.postings.get(term)?.length ?? 0;

// ---------------------------------------------------------------- BM25

export const DEFAULT_K1 = 1.2;
export const DEFAULT_B = 0.75;

/** Lucene's BM25 IDF: ln(1 + (N − df + 0.5) / (df + 0.5)). Never negative. */
export const bm25Idf = (docCount: number, df: number) => Math.log(1 + (docCount - df + 0.5) / (df + 0.5));

/** The length-normalised k1 term: k1 · (1 − b + b · dl / avgdl). */
export const lengthNorm = (dl: number, avgdl: number, k1: number, b: number) => k1 * (1 - b + (b * dl) / avgdl);

/** Lucene's BM25 for one term in one document (since Lucene 8, without the constant (k1 + 1) factor). */
export const bm25 = (tf: number, idf: number, dl: number, avgdl: number, k1: number, b: number) =>
  tf === 0 ? 0 : (idf * tf) / (tf + lengthNorm(dl, avgdl, k1, b));

// ---------------------------------------------------------------- search

export type Operator = "and" | "or";
export type IdfScope = "shard" | "global";

export type SearchConfig = {
  analyzer: AnalyzerOptions;
  /** "same": the query runs through the index analyzer; "raw": it is only tokenized (a mismatch). */
  queryAnalyzer: "same" | "raw";
  operator: Operator;
  k1: number;
  b: number;
  shards: 1 | 2;
  /** With 2 shards: score with each shard's own statistics (query_then_fetch) or global ones (dfs_query_then_fetch). */
  idfScope: IdfScope;
};

export const DEFAULT_SEARCH: SearchConfig = {
  analyzer: ENGLISH_ANALYZER,
  queryAnalyzer: "same",
  operator: "or",
  k1: DEFAULT_K1,
  b: DEFAULT_B,
  shards: 1,
  idfScope: "shard",
};

const RAW_ANALYZER: AnalyzerOptions = { lowercase: false, stopWords: false, stem: false };

export type ParsedQuery = {
  phrase: boolean;
  tokens: AnalyzedToken[];
  /** Distinct terms left after analysis, in query order. */
  terms: string[];
};

/** A query in double quotes is a phrase: its terms must sit at the same relative positions in a document. */
export function parseQuery(raw: string, cfg: Pick<SearchConfig, "analyzer" | "queryAnalyzer">): ParsedQuery {
  const trimmed = raw.trim();
  const phrase = trimmed.length > 1 && trimmed.startsWith('"') && trimmed.endsWith('"');
  const tokens = analyze(phrase ? trimmed.slice(1, -1) : trimmed, cfg.queryAnalyzer === "same" ? cfg.analyzer : RAW_ANALYZER);
  const terms = [...new Set(tokens.flatMap((t) => (t.term === null ? [] : [t.term])))];
  return { phrase, tokens, terms };
}

export type TermScore = {
  /** A term, or the quoted phrase. */
  label: string;
  /** Term frequency in the document (for a phrase, how many times the whole phrase occurs). */
  tf: number;
  df: number;
  docCount: number;
  idf: number;
  dl: number;
  avgdl: number;
  norm: number;
  score: number;
};

export type Hit = { doc: number; shard: ShardId; score: number; parts: TermScore[] };

export type SearchResult = {
  query: ParsedQuery;
  /** The whole-corpus index (what the sim draws). */
  index: InvertedIndex;
  /** One index per shard (a single one when shards = 1). */
  shardIndexes: InvertedIndex[];
  hits: Hit[];
};

/** How many times the phrase occurs: starts p where every term i is at p + (its offset in the query). */
export function phraseFreq(ix: InvertedIndex, doc: number, tokens: AnalyzedToken[]): number {
  const kept = tokens.filter((t) => t.term !== null);
  if (kept.length === 0) return 0;
  const lists = kept.map((t) => ix.postings.get(t.term!)?.find((p) => p.doc === doc)?.positions ?? []);
  if (lists.some((l) => l.length === 0)) return 0;
  const base = kept[0].position;
  return lists[0].filter((start) => kept.every((t, i) => lists[i].includes(start + (t.position - base)))).length;
}

function scoreDoc(doc: number, q: ParsedQuery, local: InvertedIndex, stats: InvertedIndex, cfg: SearchConfig): TermScore[] | null {
  const dl = local.docLength.get(doc) ?? 0;
  const avgdl = avgLength(stats);
  const docCount = stats.docCount;
  if (q.phrase) {
    const pf = phraseFreq(local, doc, q.tokens);
    if (pf === 0) return null;
    // Lucene's phrase weight sums the terms' IDFs and uses the phrase frequency as tf.
    const idf = q.terms.reduce((s, t) => s + bm25Idf(docCount, docFreq(stats, t)), 0);
    const df = Math.min(...q.terms.map((t) => docFreq(stats, t)));
    const norm = lengthNorm(dl, avgdl, cfg.k1, cfg.b);
    return [{ label: `"${q.terms.join(" ")}"`, tf: pf, df, docCount, idf, dl, avgdl, norm, score: bm25(pf, idf, dl, avgdl, cfg.k1, cfg.b) }];
  }
  const parts: TermScore[] = [];
  for (const term of q.terms) {
    const tf = local.postings.get(term)?.find((p) => p.doc === doc)?.tf ?? 0;
    if (tf === 0) {
      if (cfg.operator === "and") return null;
      continue;
    }
    const df = docFreq(stats, term);
    const idf = bm25Idf(docCount, df);
    const norm = lengthNorm(dl, avgdl, cfg.k1, cfg.b);
    parts.push({ label: term, tf, df, docCount, idf, dl, avgdl, norm, score: bm25(tf, idf, dl, avgdl, cfg.k1, cfg.b) });
  }
  return parts.length > 0 ? parts : null;
}

export function search(docs: readonly Doc[], raw: string, cfg: SearchConfig): SearchResult {
  const query = parseQuery(raw, cfg);
  const index = buildIndex(docs, cfg.analyzer);
  const groups: Doc[][] = cfg.shards === 1 ? [[...docs]] : [docs.filter((d) => d.shard === 0), docs.filter((d) => d.shard === 1)];
  const shardIndexes = groups.map((g) => buildIndex(g, cfg.analyzer));
  const hits: Hit[] = [];
  if (query.terms.length > 0) {
    groups.forEach((group, s) => {
      const local = shardIndexes[s];
      const stats = cfg.shards === 2 && cfg.idfScope === "global" ? index : local;
      for (const d of group) {
        const parts = scoreDoc(d.id, query, local, stats, cfg);
        if (parts) hits.push({ doc: d.id, shard: d.shard, score: parts.reduce((sum, p) => sum + p.score, 0), parts });
      }
    });
  }
  // The coordinating node merges every shard's hits by score (ties: lower doc id first).
  hits.sort((a, b) => b.score - a.score || a.doc - b.doc);
  return { query, index, shardIndexes, hits };
}

/** Index terms sorted alphabetically, for drawing the index. */
export const sortedTerms = (ix: InvertedIndex) => [...ix.postings.keys()].sort((a, b) => a.localeCompare(b));

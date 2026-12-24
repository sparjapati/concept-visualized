import { describe, expect, it } from "vitest";
import {
  CORPUS,
  DEFAULT_SEARCH,
  ENGLISH_ANALYZER,
  analyze,
  avgLength,
  bm25,
  bm25Idf,
  buildIndex,
  measure,
  parseQuery,
  porterStep1,
  search,
  type SearchConfig,
} from "@/lib/sim/search-inverted-index";

const cfg = (patch: Partial<SearchConfig> = {}): SearchConfig => ({ ...DEFAULT_SEARCH, ...patch });
const order = (raw: string, patch: Partial<SearchConfig> = {}) => search(CORPUS, raw, cfg(patch)).hits.map((h) => h.doc);

describe("Porter step 1", () => {
  it("computes Porter's measure", () => {
    expect(measure("tr")).toBe(0);
    expect(measure("tree")).toBe(0);
    expect(measure("trouble")).toBe(1);
    expect(measure("oats")).toBe(1);
    expect(measure("troubles")).toBe(2);
    expect(measure("private")).toBe(2);
  });

  it("follows the paper's step 1 examples", () => {
    const cases: Record<string, string> = {
      caresses: "caress",
      ponies: "poni",
      caress: "caress",
      cats: "cat",
      feed: "feed",
      agreed: "agree",
      plastered: "plaster",
      bled: "bled",
      motoring: "motor",
      sing: "sing",
      conflated: "conflate",
      troubled: "trouble",
      sized: "size",
      hopping: "hop",
      tanned: "tan",
      falling: "fall",
      hissing: "hiss",
      fizzed: "fizz",
      failing: "fail",
      filing: "file",
      happy: "happi",
      sky: "sky",
    };
    for (const [word, stem] of Object.entries(cases)) expect(porterStep1(word), word).toBe(stem);
  });

  it("stems the corpus words the sim relies on", () => {
    expect(porterStep1("running")).toBe("run");
    expect(porterStep1("shoes")).toBe("shoe");
    expect(porterStep1("hiking")).toBe("hike");
    expect(porterStep1("wireless")).toBe("wireless");
  });
});

describe("analysis", () => {
  it("lowercases, drops stop words but keeps their positions, and stems", () => {
    const t = analyze("Trail running shoes for men", ENGLISH_ANALYZER);
    expect(t.map((x) => x.term)).toEqual(["trail", "run", "shoe", null, "men"]);
    expect(t[3].removedBy).toBe("stop");
    expect(t[4].position).toBe(4);
  });

  it("with every filter off, only splits the text", () => {
    const t = analyze("Running socks, 3 pairs", { lowercase: false, stopWords: false, stem: false });
    expect(t.map((x) => x.term)).toEqual(["Running", "socks", "3", "pairs"]);
  });
});

describe("inverted index", () => {
  const ix = buildIndex(CORPUS, ENGLISH_ANALYZER);

  it("maps each term to the documents, frequencies and positions it occurs at", () => {
    expect(ix.postings.get("shoe")).toEqual([
      { doc: 1, tf: 1, positions: [2] },
      { doc: 5, tf: 1, positions: [1] },
      { doc: 6, tf: 1, positions: [2] },
      { doc: 7, tf: 2, positions: [1, 3] },
    ]);
    expect(ix.postings.get("run")?.map((p) => p.doc)).toEqual([1, 3, 4]);
  });

  it("counts field length without removed stop words", () => {
    expect(ix.docLength.get(1)).toBe(4);
    expect(ix.sumLength).toBe(27);
    expect(avgLength(ix)).toBeCloseTo(3.375, 10);
  });
});

describe("BM25", () => {
  it("uses Lucene's IDF", () => {
    expect(bm25Idf(8, 2)).toBeCloseTo(Math.log(3.6), 12);
    expect(bm25Idf(8, 8)).toBeGreaterThan(0);
  });

  it("matches a hand-computed score", () => {
    // "wireless": d3 and d8, both 3 terms long. N = 8, df = 2, avgdl = 27 / 8 = 3.375.
    // idf = ln(1 + 6.5 / 2.5) = ln 3.6 = 1.280934
    // norm = 1.2 · (0.25 + 0.75 · 3 / 3.375) = 1.1;  score = 1.280934 · 1 / (1 + 1.1) = 0.609969
    const r = search(CORPUS, "wireless", cfg());
    expect(r.hits.map((h) => h.doc)).toEqual([3, 8]);
    expect(r.hits[0].parts[0].norm).toBeCloseTo(1.1, 10);
    expect(r.hits[0].score).toBeCloseTo(0.609969, 5);
    expect(bm25(1, Math.log(3.6), 3, 3.375, 1.2, 0.75)).toBeCloseTo(0.609969, 5);
  });

  it("saturates term frequency through k1 and normalises length through b", () => {
    const idf = 1;
    expect(bm25(2, idf, 4, 4, 1.2, 0.75) / bm25(1, idf, 4, 4, 1.2, 0.75)).toBeLessThan(2);
    expect(bm25(1, idf, 8, 4, 1.2, 0)).toBeCloseTo(bm25(1, idf, 2, 4, 1.2, 0), 12);
    expect(bm25(1, idf, 8, 4, 1.2, 1)).toBeLessThan(bm25(1, idf, 2, 4, 1.2, 1));
  });
});

describe("search", () => {
  it("OR adds up the terms a document has; AND requires them all", () => {
    expect(order("running shoes")).toEqual([1, 3, 7, 4, 5, 6]);
    expect(order("running shoes", { operator: "and" })).toEqual([1]);
  });

  it("needs the same analyzer at query time", () => {
    expect(order("Running")).toEqual([3, 1, 4]);
    // Raw "Running" is never in the index: the index holds "run".
    expect(order("Running", { queryAnalyzer: "raw" })).toEqual([]);
  });

  it("misses plurals without stemming", () => {
    expect(order("shoe", { analyzer: { ...ENGLISH_ANALYZER, stem: false } })).toEqual([7]);
    expect(order("shoe")).toEqual([7, 5, 6, 1]);
  });

  it("finds nothing when only stop words are left", () => {
    const r = search(CORPUS, "for the", cfg());
    expect(r.query.terms).toEqual([]);
    expect(r.hits).toEqual([]);
  });

  it("matches a phrase only at consecutive positions", () => {
    expect(parseQuery('"running shoes"', cfg()).phrase).toBe(true);
    expect(order('"running shoes"')).toEqual([1]);
    expect(order('"shoes running"')).toEqual([]);
    // The removed stop word keeps its slot: "shoes for men" matches "shoes … men" with a gap of one.
    expect(order('"shoes for men"')).toEqual([1]);
    expect(order('"shoes men"')).toEqual([]);
  });

  it("per-shard IDF can reorder results; global (DFS) statistics match one shard", () => {
    // "shoe" is in 1 of shard 0's 4 docs but 3 of shard 1's 4: d1 looks rare and wins.
    expect(order("shoes", { shards: 2, idfScope: "shard" })).toEqual([1, 7, 5, 6]);
    expect(order("shoes", { shards: 2, idfScope: "global" })).toEqual([7, 5, 6, 1]);
    expect(order("shoes", { shards: 1 })).toEqual([7, 5, 6, 1]);
    const perShard = search(CORPUS, "shoes", cfg({ shards: 2 })).hits;
    expect(perShard[0].score).toBeCloseTo(Math.log(1 + 3.5 / 1.5) / (1 + 1.2 * (0.25 + (0.75 * 4) / 3.5)), 10);
    const global = search(CORPUS, "shoes", cfg({ shards: 2, idfScope: "global" })).hits;
    const single = search(CORPUS, "shoes", cfg({ shards: 1 })).hits;
    global.forEach((h, i) => expect(h.score).toBeCloseTo(single[i].score, 12));
  });
});

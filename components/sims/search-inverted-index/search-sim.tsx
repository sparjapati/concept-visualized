"use client";

import { useId, useMemo } from "react";
import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { singleValue } from "@/components/ui/slider-value";
import { Toggle } from "@/components/ui/toggle";
import { Legend } from "@/components/viz/legend";
import { OptionPicker } from "@/components/viz/option-picker";
import { entityColour } from "@/components/viz/palette";
import { SimFrame } from "@/components/viz/sim-frame";
import {
  CORPUS,
  search,
  sortedTerms,
  type AnalyzerOptions,
  type Hit,
  type IdfScope,
  type Operator,
  type Posting,
  type TermScore,
} from "@/lib/sim/search-inverted-index";
import { cn } from "@/lib/utils";
import { useSearch } from "./store";

const TRY = [
  { label: "running shoes", query: "running shoes" },
  { label: "Running", query: "Running" },
  { label: "\"shoes for men\"", query: "\"shoes for men\"" },
  { label: "shoe", query: "shoe" },
];

const FILTERS: { key: keyof AnalyzerOptions; label: string }[] = [
  { key: "lowercase", label: "Lowercase" },
  { key: "stopWords", label: "Stop words" },
  { key: "stem", label: "Stem" },
];

const f2 = (n: number) => n.toFixed(2);
const shardColour = (s: number) => entityColour(s === 0 ? 0 : 2);

function SliderField({ label, value, min, max, step, onChange }: { label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void }) {
  const id = useId();
  return (
    <div className="min-w-36 flex-1 space-y-1.5">
      <p id={id} className="flex justify-between text-xs font-medium">
        <span>{label}</span>
        <span className="font-mono tabular-nums" aria-hidden>
          {f2(value)}
        </span>
      </p>
      <Slider aria-labelledby={id} aria-valuetext={f2(value)} min={min} max={max} step={step} value={value} onValueChange={(v) => onChange(singleValue(v))} />
    </div>
  );
}

function PostingChip({ p, shard, twoShards }: { p: Posting; shard: number; twoShards: boolean }) {
  return (
    <span
      className="rounded border px-1 font-mono"
      style={twoShards ? { borderColor: shardColour(shard) } : undefined}
      title={`doc ${p.doc}: tf ${p.tf}, positions ${p.positions.join(", ")}`}
    >
      d{p.doc}:{p.positions.join(",")}
    </span>
  );
}

function PartLine({ part, twoShards, shard }: { part: TermScore; twoShards: boolean; shard: number }) {
  return (
    <li className="font-mono text-[11px] leading-4 text-muted-foreground">
      <span className="font-medium text-foreground">{part.label}</span>{" "}
      {part.label.startsWith('"') ? "(Σ idf)" : `df ${part.df}/${part.docCount}`}
      {twoShards && part.docCount < CORPUS.length && <span> s{shard}</span>} · idf {f2(part.idf)} · tf {part.tf} · len {part.dl}/{f2(part.avgdl)} →{" "}
      <span className="text-foreground" title={`${f2(part.idf)} × ${part.tf} / (${part.tf} + ${f2(part.norm)})`}>
        {f2(part.score)}
      </span>
    </li>
  );
}

function HitRow({ hit, rank, twoShards }: { hit: Hit; rank: number; twoShards: boolean }) {
  const doc = CORPUS.find((d) => d.id === hit.doc)!;
  return (
    <li className="py-1">
      <div className="flex items-baseline gap-2 text-xs">
        <span className="w-4 shrink-0 font-mono text-muted-foreground">#{rank}</span>
        <span className="min-w-0 flex-1">
          <span className="font-mono text-muted-foreground">d{doc.id}</span> {doc.title}
        </span>
        {twoShards && (
          <span className="font-mono text-[10px]" style={{ color: shardColour(hit.shard) }}>
            s{hit.shard}
          </span>
        )}
        <span className="font-mono font-medium tabular-nums">{hit.score.toFixed(3)}</span>
      </div>
      <ul className="pl-6">
        {hit.parts.map((p) => (
          <PartLine key={p.label} part={p} twoShards={twoShards} shard={hit.shard} />
        ))}
      </ul>
    </li>
  );
}

/** A small corpus, its inverted index, a query's analysed terms, and the BM25 breakdown of each hit. */
export function SearchSim() {
  const { state, dispatch, simRef } = useSearch();
  const { query, cfg } = state;
  const inputId = useId();
  const r = useMemo(() => search(CORPUS, query, cfg), [query, cfg]);
  const twoShards = cfg.shards === 2;
  const rankOf = new Map(r.hits.map((h, i) => [h.doc, i + 1]));
  const queryTerms = new Set(r.query.terms);
  const terms = sortedTerms(r.index);
  const ordered = [...terms.filter((t) => queryTerms.has(t)), ...terms.filter((t) => !queryTerms.has(t))];
  const missing = r.query.terms.filter((t) => !r.index.postings.has(t));
  const shardOf = (doc: number) => CORPUS.find((d) => d.id === doc)!.shard;
  const columns = [CORPUS.filter((d) => d.shard === 0), CORPUS.filter((d) => d.shard === 1)];

  const controls = (
    <>
      <div className="flex flex-wrap items-end gap-x-5 gap-y-2">
        <div className="space-y-1.5">
          <p className="text-xs font-medium" id={`${inputId}-an`}>
            Analyzer
          </p>
          <div role="group" aria-labelledby={`${inputId}-an`} className="flex flex-wrap gap-1">
            {FILTERS.map((f) => (
              <Toggle
                key={f.key}
                variant="outline"
                size="sm"
                pressed={cfg.analyzer[f.key]}
                onPressedChange={(on) => dispatch({ type: "analyzer", patch: { [f.key]: on } })}
              >
                {f.label}
              </Toggle>
            ))}
          </div>
        </div>
        <OptionPicker
          label="Query analyzed"
          options={[
            { value: "same", label: "Same" },
            { value: "raw", label: "Not" },
          ]}
          value={cfg.queryAnalyzer}
          onChange={(queryAnalyzer) => dispatch({ type: "set", patch: { queryAnalyzer } })}
        />
      </div>
      <div className="flex flex-wrap items-end gap-x-5 gap-y-2">
        <OptionPicker<Operator>
          label="Match"
          options={[
            { value: "or", label: "OR" },
            { value: "and", label: "AND" },
          ]}
          value={cfg.operator}
          onChange={(operator) => dispatch({ type: "set", patch: { operator } })}
        />
        <OptionPicker
          label="Shards"
          options={[
            { value: "1", label: "1" },
            { value: "2", label: "2" },
          ]}
          value={String(cfg.shards)}
          onChange={(v) => dispatch({ type: "set", patch: { shards: v === "2" ? 2 : 1 } })}
        />
        {twoShards && (
          <OptionPicker<IdfScope>
            label="IDF from"
            options={[
              { value: "shard", label: "Shard" },
              { value: "global", label: "Global" },
            ]}
            value={cfg.idfScope}
            onChange={(idfScope) => dispatch({ type: "set", patch: { idfScope } })}
          />
        )}
      </div>
      <div className="flex flex-wrap items-end gap-x-5 gap-y-2">
        <SliderField label="k1 (tf saturation)" value={cfg.k1} min={0} max={3} step={0.1} onChange={(k1) => dispatch({ type: "set", patch: { k1 } })} />
        <SliderField label="b (length norm)" value={cfg.b} min={0} max={1} step={0.05} onChange={(b) => dispatch({ type: "set", patch: { b } })} />
        <Button variant="ghost" size="icon-sm" aria-label="Reset" onClick={() => dispatch({ type: "reset" })}>
          <RotateCcw aria-hidden />
        </Button>
      </div>
    </>
  );

  return (
    <SimFrame
      ref={simRef}
      label="Product search"
      meta={`${r.hits.length} of ${CORPUS.length} match`}
      controls={controls}
      footnote={
        <>
          <Legend
            items={[
              { label: "query term", colour: "var(--flow-primary)", shape: "square" },
              { label: "removed", colour: "var(--flow-failure)", shape: "square" },
              ...(twoShards
                ? [
                    { label: "shard 0", colour: shardColour(0), shape: "ring" as const },
                    { label: "shard 1", colour: shardColour(1), shape: "ring" as const },
                  ]
                : []),
            ]}
          />
          <p className="mt-1">
            norm = k1·(1 − b + b·len/avg). Exact lengths (Lucene stores them lossily); stemmer is Porter’s step 1 only; titles illustrative.
          </p>
        </>
      }
    >
      <label htmlFor={inputId} className="sr-only">
        Query
      </label>
      <input
        id={inputId}
        value={query}
        maxLength={60}
        placeholder="Type a query; quotes for a phrase"
        onChange={(e) => dispatch({ type: "query", query: e.target.value })}
        spellCheck={false}
        autoCapitalize="off"
        autoCorrect="off"
        autoComplete="off"
        className="mt-2 w-full rounded-md border bg-background px-2 py-1.5 font-mono text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      />
      <div role="group" aria-label="Example queries" className="mt-1.5 flex flex-wrap items-center gap-1">
        <span className="text-[10px] text-muted-foreground">Try</span>
        {TRY.map((t) => (
          <button
            key={t.query}
            type="button"
            aria-pressed={t.query === query}
            onClick={() => dispatch({ type: "query", query: t.query })}
            className={cn(
              "rounded-md border px-1.5 py-0.5 font-mono text-[10px] transition-colors outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 motion-reduce:transition-none",
              t.query === query && "border-foreground bg-muted font-medium",
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* A fixed-height line, so the panels below don't jump as the query changes. */}
      <div className="mt-2 flex min-h-6 flex-wrap items-center gap-1 text-xs" aria-live="polite">
        <span className="text-muted-foreground">Terms:</span>
        {r.query.tokens.length === 0 && <span className="text-muted-foreground">none</span>}
        {r.query.tokens.map((t) => (
          <span
            key={t.position}
            className={cn(
              "rounded border px-1 font-mono",
              t.term === null ? "border-flow-failure/50 text-flow-failure line-through" : "border-flow-primary/60 bg-flow-primary/10",
              t.term !== null && missing.includes(t.term) && "border-dashed",
            )}
            title={t.term === null ? "stop word removed (its position is kept)" : `${t.original} → ${t.term}`}
          >
            {t.term === null ? t.original : t.term !== t.original ? `${t.original}→${t.term}` : t.term}
          </span>
        ))}
        {r.query.phrase && <span className="text-muted-foreground">(phrase)</span>}
        {!r.query.phrase && r.query.terms.length > 1 && <span className="text-muted-foreground">({cfg.operator.toUpperCase()})</span>}
        {missing.length > 0 && <span className="text-flow-failure">not in index: {missing.join(", ")}</span>}
      </div>

      <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-0.5 text-[11px] leading-4">
        {columns.map((col, s) => (
          <ul key={s} className={cn("min-w-0 space-y-0.5", twoShards && "rounded border-l-2 pl-1.5")} style={twoShards ? { borderLeftColor: shardColour(s) } : undefined}>
            {twoShards && <li className="font-mono text-[10px] text-muted-foreground uppercase">Shard {s}</li>}
            {col.map((d) => {
              const rank = rankOf.get(d.id);
              return (
                <li key={d.id} className={cn(rank ? "text-foreground" : "text-muted-foreground/70")}>
                  <span className="font-mono">d{d.id}</span> {d.title}
                  {rank && <span className="ml-1 font-mono text-flow-success">#{rank}</span>}
                </li>
              );
            })}
          </ul>
        ))}
      </div>

      <p className="mt-2 text-xs font-medium">
        Inverted index <span className="font-normal text-muted-foreground">({terms.length} terms → doc:positions)</span>
      </p>
      <ul className="mt-1 h-20 space-y-0.5 overflow-y-auto rounded-md border p-1.5 text-[11px] leading-4" aria-label="Inverted index">
        {ordered.map((t) => (
          <li key={t} className={cn("flex gap-2 rounded px-1", queryTerms.has(t) && "bg-flow-primary/10")}>
            <span className={cn("w-20 shrink-0 truncate font-mono", queryTerms.has(t) && "font-medium text-flow-primary")} title={t}>
              {t}
            </span>
            <span className="flex min-w-0 flex-wrap gap-1">
              {r.index.postings.get(t)!.map((p) => (
                <PostingChip key={p.doc} p={p} shard={shardOf(p.doc)} twoShards={twoShards} />
              ))}
            </span>
          </li>
        ))}
      </ul>

      <p className="mt-2 text-xs font-medium">
        Results <span className="font-normal text-muted-foreground">(Σ idf·tf/(tf + norm))</span>
      </p>
      <div className="mt-1 h-28 overflow-y-auto rounded-md border px-1.5">
        {r.hits.length === 0 ? (
          <p className="py-2 text-xs text-muted-foreground">
            {r.query.terms.length === 0 ? "No terms left after analysis, so nothing can match." : "No document has these terms."}
          </p>
        ) : (
          <ol className="divide-y">
            {r.hits.map((h, i) => (
              <HitRow key={h.doc} hit={h} rank={i + 1} twoShards={twoShards} />
            ))}
          </ol>
        )}
      </div>
    </SimFrame>
  );
}

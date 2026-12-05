"use client";

import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Legend } from "@/components/viz/legend";
import { SimFrame } from "@/components/viz/sim-frame";
import { binStats, thresholdFor, type Bin, type MapState } from "@/lib/sim/hashmap";
import { cn } from "@/lib/utils";
import { useHashMap, type Operation } from "./store";

const hex = (n: number) => `0x${(n >>> 0).toString(16).padStart(8, "0")}`;

type Tone = "empty" | "one" | "chain" | "tree";

function toneOf(bin: Bin): Tone {
  if (bin.tree) return "tree";
  if (bin.entries.length === 0) return "empty";
  return bin.entries.length === 1 ? "one" : "chain";
}

const TONE: Record<Tone, string> = {
  empty: "border-border bg-background",
  one: "border-flow-primary/50 bg-flow-primary/10",
  chain: "border-flow-side/60 bg-flow-side/15",
  tree: "border-flow-success/60 bg-flow-success/15",
};

/** The bucket an operation touched: where the key landed (after any resize) or was looked up. */
function touchedIndex(op: Operation | null): number | null {
  if (!op) return null;
  if (op.kind === "put") return op.result.finalIndex;
  return op.result.index >= 0 ? op.result.index : null;
}

function describe(op: Operation | null, map: MapState): string {
  if (!op) return "Put a key, or pick a bucket, to see how it was placed.";
  if (op.kind === "get") {
    const r = op.result;
    if (r.index < 0) return `get("${op.key}"): the table doesn’t exist yet, so there is nothing to find.`;
    if (!r.found) return `get("${op.key}"): bucket ${r.index} holds no equal key after ${r.comparisons} comparison${r.comparisons === 1 ? "" : "s"}, so null.`;
    return `get("${op.key}"): jumped to bucket ${r.index} and found it after ${r.comparisons} ${r.tree ? "tree step" : "comparison"}${r.comparisons === 1 ? "" : "s"}.`;
  }
  const r = op.result;
  const parts: string[] = [];
  if (r.outcome === "replaced") parts.push(`bucket ${r.index} already holds an equal key, so its value was replaced and the size didn’t change.`);
  else if (r.comparisons === 0) parts.push(`bucket ${r.index} was empty, so the entry went straight in.`);
  else parts.push(`collision: bucket ${r.index} already held ${r.comparisons} entr${r.comparisons === 1 ? "y" : "ies"}, none equal, so the new entry was appended to the chain.`);
  for (const rs of r.resizes) {
    if (rs.reason === "first put") parts.push("The table was allocated lazily, 16 buckets.");
    else if (rs.reason === "load factor") parts.push(`Size passed ${thresholdFor(rs.from)}, so the table doubled from ${rs.from} to ${rs.to}.`);
    else parts.push(`The bin had 8 entries but the table has only ${rs.from} buckets (under 64), so it doubled to ${rs.to} instead of becoming a tree.`);
    if (rs.untreeified > 0) parts.push(`${rs.untreeified} tree bin${rs.untreeified === 1 ? "" : "s"} shrank back to a list.`);
  }
  if (r.treeified) parts.push(`The bin passed 8 entries in a table of ${map.capacity} buckets, so it became a red-black tree.`);
  if (op.batch > 1) parts.push(`(Last of ${op.batch} keys added.)`);
  return parts.join(" ");
}

/** A HashMap with real hash math: put keys, watch the bucket they land in, and watch it resize and treeify. */
export function HashMapSim() {
  const { state, dispatch, simRef } = useHashMap();
  const { map, op, resize } = state;
  const [text, setText] = useState("");
  const inputId = useId();
  const stats = binStats(map);
  const touched = touchedIndex(op);
  const shown = state.selected ?? touched;
  const shownBin = shown !== null && shown < map.bins.length ? map.bins[shown] : null;
  const cols = map.capacity <= 16 ? 4 : map.capacity <= 64 ? 8 : 16;
  const roomy = map.capacity <= 16;
  const key = op?.key;
  const putOp = op?.kind === "put" ? op : null;
  const hashOp = op?.result;
  // the table the key was hashed against: before a resize it was smaller than it is now
  const hashedAgainst = putOp ? (putOp.result.resizes.find((r) => r.reason !== "first put")?.from ?? map.capacity) : map.capacity;
  const mask = Math.max(hashedAgainst - 1, 0);
  const low = hashOp && hashedAgainst > 0 ? (hashOp.spread & mask).toString(2).padStart(Math.log2(hashedAgainst), "0") : "";

  const submit = (kind: "put" | "get") => {
    const k = text.trim();
    if (!k) return;
    dispatch(kind === "put" ? { type: "put", keys: [k] } : { type: "get", key: k });
  };

  return (
    <SimFrame
      ref={simRef}
      label="A HashMap, bucket by bucket"
      meta={map.capacity === 0 ? "no table yet" : `${map.size} entries · ${map.capacity} buckets · resize above ${thresholdFor(map.capacity)}`}
      controls={
        <>
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              submit("put");
            }}
          >
            <div className="min-w-32 flex-1 space-y-1.5">
              <label htmlFor={inputId} className="text-xs font-medium">
                Key (a String)
              </label>
              <input
                id={inputId}
                value={text}
                onChange={(e) => setText(e.target.value)}
                autoComplete="off"
                spellCheck={false}
                placeholder="e.g. orange"
                className="h-8 w-full rounded-lg border bg-background px-2.5 font-mono text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
              />
            </div>
            <Button type="submit" size="sm" disabled={!text.trim()}>
              Put
            </Button>
            <Button type="button" variant="outline" size="sm" disabled={!text.trim()} onClick={() => submit("get")}>
              Get
            </Button>
          </form>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={() => dispatch({ type: "preset", family: "words", count: 4 })}>
              Add 4 more words
            </Button>
            <Button variant="outline" size="sm" onClick={() => dispatch({ type: "preset", family: "same-hash", count: 1 })}>
              Add a same-hashCode key
            </Button>
            <Button variant="ghost" size="sm" onClick={() => dispatch({ type: "reset" })}>
              Reset
            </Button>
            <Button variant="ghost" size="sm" onClick={() => dispatch({ type: "clear" })}>
              Empty map
            </Button>
          </div>
        </>
      }
      footnote="Hash codes are the real String.hashCode of each key. Buckets are the real (n − 1) & spread index. Click a bucket to inspect its chain."
    >
      <div className="mt-3 rounded-lg border bg-muted/30 px-2.5 py-2 font-mono text-[11px] leading-5">
        {hashOp && key !== undefined ? (
          <dl>
            <div className="flex gap-2">
              <dt className="w-20 shrink-0 text-muted-foreground">hashCode</dt>
              <dd className="min-w-0 truncate">
                “{key}” → {hashOp.hash} <span className="text-muted-foreground">({hex(hashOp.hash)})</span>
              </dd>
            </div>
            <div className="flex gap-2">
              <dt className="w-20 shrink-0 text-muted-foreground">spread</dt>
              <dd>
                h ^ (h {">>>"} 16) = {hex(hashOp.spread)}
              </dd>
            </div>
            <div className="flex gap-2">
              <dt className="w-20 shrink-0 text-muted-foreground">index</dt>
              <dd>
                {hashedAgainst > 0 ? (
                  <>
                    ({hashedAgainst} − 1) &amp; spread = 0b{low} = <strong className="text-flow-primary">{hashOp.index}</strong>
                  </>
                ) : (
                  "no table yet"
                )}
              </dd>
            </div>
          </dl>
        ) : (
          <p className="text-muted-foreground">Put or get a key to see its hash, its spread and its bucket index worked out.</p>
        )}
      </div>
      <p className="mt-2 min-h-[4.5rem] text-sm leading-5 text-pretty" aria-live="polite">
        {describe(op, map)}
      </p>

      <div className="max-h-60 overflow-y-auto">
        <div className="grid gap-1" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
          {map.bins.map((bin, i) => {
            const tone = toneOf(bin);
            const n = bin.entries.length;
            const isTouched = i === touched;
            return (
              <button
                key={i}
                type="button"
                aria-pressed={i === shown}
                aria-label={`Bucket ${i}: ${n === 0 ? "empty" : `${bin.tree ? "tree of " : ""}${n} ${n === 1 ? "entry" : "entries"}, ${bin.entries.map((e) => e.key).join(", ")}`}`}
                onClick={() => dispatch({ type: "select", index: i })}
                className={cn(
                  "min-w-0 rounded-md border p-1 text-left transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50 motion-reduce:transition-none",
                  TONE[tone],
                  roomy ? "min-h-14" : "h-6",
                  isTouched && "ring-2 ring-foreground",
                  i === shown && "outline-2 outline-offset-1 outline-flow-primary",
                )}
              >
                <span className="flex items-center justify-between gap-1 font-mono text-[9px] leading-3 text-muted-foreground">
                  <span>{i}</span>
                  {!roomy && n > 0 && <span className="font-medium text-foreground">{n}</span>}
                </span>
                {roomy && (
                  <span className="mt-0.5 block space-y-0.5">
                    {bin.entries.slice(0, 3).map((e) => (
                      <span key={e.key} className="block truncate rounded-sm bg-background/70 px-1 font-mono text-[10px] leading-4">
                        {e.key}
                      </span>
                    ))}
                    {n > 3 && <span className="block font-mono text-[10px] leading-4 text-muted-foreground">+{n - 3} more</span>}
                  </span>
                )}
              </button>
            );
          })}
          {map.capacity === 0 && <p className="col-span-full py-6 text-center text-sm text-muted-foreground">The table isn’t allocated until the first put.</p>}
        </div>
      </div>

      <Legend
        className="mt-2"
        items={[
          { label: "one entry", colour: "var(--flow-primary)", shape: "square" },
          { label: "collision chain", colour: "var(--flow-side)", shape: "square" },
          { label: "tree bin", colour: "var(--flow-success)", shape: "square" },
          { label: "just touched", colour: "var(--foreground)", shape: "ring" },
        ]}
      />

      <div className="mt-2 rounded-lg border px-2.5 py-2 text-xs leading-5" aria-live="polite">
        {shownBin && shown !== null ? (
          shownBin.entries.length === 0 ? (
            <p>Bucket {shown} is empty.</p>
          ) : (
            <>
              <p className="font-medium">
                Bucket {shown}: {shownBin.tree ? "red-black tree" : "linked list"} of {shownBin.entries.length}
              </p>
              <p className="font-mono text-[11px] break-words">
                {shownBin.entries.map((e, i) => (
                  <span key={e.key}>
                    {i > 0 && (shownBin.tree ? " · " : " → ")}
                    {e.key}
                  </span>
                ))}
              </p>
              {shownBin.entries.length > 1 && new Set(shownBin.entries.map((e) => e.spread)).size === 1 && (
                <p className="text-muted-foreground">All share one hash ({hex(shownBin.entries[0].spread)}), so no resize can separate them.</p>
              )}
            </>
          )
        ) : (
          <p className="text-muted-foreground">Pick a bucket to see its chain.</p>
        )}
        <p className="mt-1 text-muted-foreground">
          Longest bucket: {stats.longest} · buckets used: {stats.nonEmpty} of {map.capacity}
          {stats.trees > 0 ? ` · trees: ${stats.trees}` : ""}
        </p>
      </div>

      {resize && resize.moves.length > 0 && (
        <details className="mt-2 rounded-lg border px-2.5 py-2 text-xs">
          <summary className="cursor-pointer font-medium">
            Last resize {resize.from} → {resize.to}: {resize.moves.filter((m) => m.bit === 0).length} stayed, {resize.moves.filter((m) => m.bit === 1).length} moved up by {resize.from}
          </summary>
          <ul className="mt-1 max-h-20 space-y-0.5 overflow-y-auto font-mono text-[11px]">
            {resize.moves.map((m) => (
              <li key={m.key}>
                {m.key}: bucket {m.oldIndex} → {m.newIndex} <span className="text-muted-foreground">(spread &amp; {resize.from} = {m.bit})</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </SimFrame>
  );
}

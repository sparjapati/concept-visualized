"use client";

import { useId, useMemo, useRef, useState } from "react";
import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Legend } from "@/components/viz/legend";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { useReducedMotion } from "@/hooks/use-reduced-motion";
import { useSimClock } from "@/hooks/use-sim-clock";
import { useStopOnLeave } from "@/hooks/use-stop-on-leave";
import {
  KEY_MAX,
  KEY_MIN,
  MAX_KEYS,
  ORDERS,
  RANDOM_PAGE_COST,
  SEQ_PAGE_COST,
  buildTree,
  heapPageOf,
  levels,
  nodeCount,
  tablePages,
  type BNode,
  type Order,
} from "@/lib/sim/database-indexing";
import { cn } from "@/lib/utils";
import { revealSteps, revealed, type IndexSimState } from "./state";
import { useIndexSim } from "./store";

const INPUT =
  "h-8 w-16 rounded-lg border bg-background px-2 font-mono text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

/** A B+tree index beside its table: lookups, range scans and inserts, counted in pages. */
export function IndexSim() {
  const { state, dispatch, simRef } = useIndexSim();
  const reduced = useReducedMotion();
  const lastFrame = useRef<number | null>(null);
  const [key, setKey] = useState("41");
  const [lo, setLo] = useState("40");
  const [hi, setHi] = useState("48");
  const keyId = useId();
  const loId = useId();
  const hiId = useId();

  const running = state.animating && !reduced;
  useSimClock(
    (frameMs) => {
      const prev = lastFrame.current;
      lastFrame.current = frameMs;
      if (prev !== null) dispatch({ type: "tick", dtMs: frameMs - prev });
    },
    { running, target: simRef },
  );

  useStopOnLeave({
    running,
    stop: () => dispatch({ type: "settle" }),
    resume: () => undefined,
    settle: () => dispatch({ type: "settle" }),
  });

  const tree = useMemo(() => buildTree(state.keys, state.order), [state.keys, state.order]);
  const shown = reduced ? revealSteps(state.last) : revealed(state);
  const num = (s: string) => Number.parseInt(s, 10);
  const valid = (s: string) => Number.isFinite(num(s)) && num(s) >= KEY_MIN && num(s) <= KEY_MAX;
  const full = state.keys.length >= MAX_KEYS;

  const controls = (
    <>
      <OptionPicker
        label="Order: most children per page (keys = order − 1)"
        options={ORDERS.map((o) => ({ value: String(o), label: String(o) }))}
        value={String(state.order)}
        onChange={(o) => dispatch({ type: "setOrder", order: Number(o) as Order })}
      />
      <form
        className="flex flex-wrap items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (valid(key)) dispatch({ type: "query", lo: num(key), hi: num(key) });
        }}
      >
        <div className="flex items-center gap-1.5">
          <label htmlFor={keyId} className="text-xs font-medium">
            Key
          </label>
          <input id={keyId} type="number" min={KEY_MIN} max={KEY_MAX} value={key} onChange={(e) => setKey(e.target.value)} className={INPUT} />
        </div>
        <Button type="submit" size="sm" disabled={!valid(key)}>
          Find
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={!valid(key) || full || state.keys.includes(num(key))}
          onClick={() => dispatch({ type: "insert", key: num(key) })}
        >
          Insert
        </Button>
        <Button type="button" variant="outline" size="sm" disabled={full} onClick={() => dispatch({ type: "insertRandom", count: 5 })}>
          Insert 5 random
        </Button>
      </form>
      <form
        className="flex flex-wrap items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (valid(lo) && valid(hi)) dispatch({ type: "query", lo: num(lo), hi: num(hi) });
        }}
      >
        <div className="flex items-center gap-1.5">
          <label htmlFor={loId} className="text-xs font-medium">
            From
          </label>
          <input id={loId} type="number" min={KEY_MIN} max={KEY_MAX} value={lo} onChange={(e) => setLo(e.target.value)} className={INPUT} />
        </div>
        <div className="flex items-center gap-1.5">
          <label htmlFor={hiId} className="text-xs font-medium">
            to
          </label>
          <input id={hiId} type="number" min={KEY_MIN} max={KEY_MAX} value={hi} onChange={(e) => setHi(e.target.value)} className={INPUT} />
        </div>
        <Button type="submit" size="sm" disabled={!valid(lo) || !valid(hi)}>
          Range scan
        </Button>
      </form>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <OptionPicker
          label="Indexes on the table"
          options={["1", "2", "3", "4", "5"].map((n) => ({ value: n, label: n }))}
          value={String(state.indexCount)}
          onChange={(n) => dispatch({ type: "setIndexCount", count: Number(n) })}
        />
        <Button variant="ghost" size="sm" onClick={() => dispatch({ type: "reset" })}>
          <RotateCcw aria-hidden />
          Reset rows
        </Button>
      </div>
    </>
  );

  return (
    <SimFrame
      ref={simRef}
      label="A B+tree index"
      meta={`${state.keys.length} rows · depth ${levels(tree).length}`}
      controls={controls}
      footnote={`Illustrative: tiny pages and one row per table page; real 8 KiB (PostgreSQL) or 16 KiB (InnoDB) pages hold hundreds of keys. The planner counts pages only, with PostgreSQL’s default weights: ${RANDOM_PAGE_COST} per random page, ${SEQ_PAGE_COST} per page read in order. Keys ${KEY_MIN}–${KEY_MAX}, up to ${MAX_KEYS} rows.`}
    >
      <TreeView tree={tree} state={state} shown={shown} />
      <TableStrip state={state} shown={shown} />
      <Readout state={state} tree={tree} shown={shown} />
      <Legend
        className="mt-2"
        items={[
          { label: "page read", colour: "var(--flow-primary)", shape: "square" },
          { label: "matching key / row", colour: "var(--flow-success)", shape: "square" },
          { label: "page written", colour: "var(--flow-side)", shape: "square" },
        ]}
      />
    </SimFrame>
  );
}

// ---------------------------------------------------------------------------------------------

const W = 340;
const LEVEL_H = 32;
const NODE_H = 17;
const KEY_W = 11;

type Placed = { node: BNode; x: number; y: number; w: number; level: number };

/** Leaves spread evenly across the width; each parent centred over its children. */
function layout(root: BNode): { placed: Map<string, Placed>; height: number } {
  const lv = levels(root);
  const placed = new Map<string, Placed>();
  const leafRow = lv.at(-1)!;
  const slot = W / leafRow.length;
  const y = (level: number) => 4 + level * LEVEL_H;
  leafRow.forEach((n, i) => {
    placed.set(n.id, { node: n, x: (i + 0.5) * slot, y: y(lv.length - 1), w: Math.min(slot - 3, Math.max(n.keys.length, 1) * KEY_W + 6), level: lv.length - 1 });
  });
  for (let level = lv.length - 2; level >= 0; level--) {
    const row = lv[level];
    const xs = row.map((n) => {
      const first = placed.get(n.children[0].id)!;
      const last = placed.get(n.children.at(-1)!.id)!;
      return (first.x + last.x) / 2;
    });
    row.forEach((n, i) => {
      const gapL = i > 0 ? xs[i] - xs[i - 1] : Infinity;
      const gapR = i < row.length - 1 ? xs[i + 1] - xs[i] : Infinity;
      const room = Math.min(gapL, gapR, W) - 3;
      placed.set(n.id, { node: n, x: xs[i], y: y(level), w: Math.min(room, n.keys.length * KEY_W + 6), level });
    });
  }
  return { placed, height: y(lv.length - 1) + NODE_H + 6 };
}

function TreeView({ tree, state, shown }: { tree: BNode; state: IndexSimState; shown: number }) {
  const { placed, height } = useMemo(() => layout(tree), [tree]);
  const last = state.last;
  const path = last ? last.result.indexPath.slice(0, shown) : [];
  const read = new Set(path);
  const matches = new Set(last?.type === "query" && shown >= last.result.indexPath.length ? last.result.matches : []);
  const written = last?.type === "insert" && shown >= last.result.indexPath.length ? last.result.indexPath.at(-1) : undefined;
  const newKey = last?.type === "insert" ? last.result.key : undefined;
  const leafRow = levels(tree).at(-1)!;

  const label =
    `B+tree of order ${state.order}: ${levels(tree).length} levels, ${nodeCount(tree)} pages, ${leafRow.length} leaves.` +
    (path.length ? ` Pages read so far: ${path.length}.` : "");

  return (
    <svg viewBox={`0 0 ${W} ${height}`} className="mt-3 block w-full" role="img" aria-label={label}>
      {[...placed.values()].flatMap((p) =>
        p.node.children.map((c) => {
          const cp = placed.get(c.id)!;
          const hot = read.has(p.node.id) && read.has(c.id);
          return (
            <line
              key={`${p.node.id}-${c.id}`}
              x1={p.x}
              y1={p.y + NODE_H}
              x2={cp.x}
              y2={cp.y}
              strokeWidth={hot ? 1.6 : 0.6}
              className={hot ? "stroke-flow-primary" : "stroke-muted-foreground/50"}
            />
          );
        }),
      )}
      {leafRow.slice(1).map((n, i) => {
        const a = placed.get(leafRow[i].id)!;
        const b = placed.get(n.id)!;
        const hot = read.has(a.node.id) && read.has(n.id);
        return (
          <line
            key={`chain-${n.id}`}
            x1={a.x + a.w / 2}
            y1={a.y + NODE_H / 2}
            x2={b.x - b.w / 2}
            y2={b.y + NODE_H / 2}
            strokeWidth={hot ? 1.6 : 0.6}
            strokeDasharray={hot ? undefined : "2 2"}
            className={hot ? "stroke-flow-primary" : "stroke-muted-foreground/60"}
          />
        );
      })}
      {[...placed.values()].map((p) => {
        const isRead = read.has(p.node.id);
        const isWritten = written === p.node.id;
        const step = p.node.keys.length > 0 ? (p.w - 4) / p.node.keys.length : 0;
        // Shrink the keys to fit a narrow page; below a readable size, draw the page without them.
        const fontSize = Math.min(8.5, step / 1.25);
        const fits = fontSize >= 5.5;
        return (
          <g key={p.node.id}>
            <rect
              x={p.x - p.w / 2}
              y={p.y}
              width={Math.max(p.w, 3)}
              height={NODE_H}
              rx={3}
              strokeWidth={isRead || isWritten ? 1.4 : 0.7}
              className={cn(
                isWritten ? "fill-flow-side/20 stroke-flow-side" : isRead ? "fill-flow-primary/15 stroke-flow-primary" : "fill-card stroke-muted-foreground/60",
              )}
            />
            {fits &&
              p.node.keys.map((k, i) => {
                const hit = (p.node.leaf && matches.has(k)) || (p.node.leaf && k === newKey && isWritten);
                return (
                  <text
                    key={k}
                    x={p.x - p.w / 2 + 2 + step * (i + 0.5)}
                    y={p.y + NODE_H / 2 + fontSize / 3}
                    textAnchor="middle"
                    style={{ fontSize }}
                    className={cn(
                      "font-mono",
                      hit ? (k === newKey ? "fill-flow-side font-bold" : "fill-flow-success font-bold") : p.node.leaf ? "fill-foreground" : "fill-muted-foreground",
                    )}
                  >
                    {k}
                  </text>
                );
              })}
          </g>
        );
      })}
    </svg>
  );
}

/** The table's pages, in insertion order (a heap): lit up when the lookup fetches a row from them. */
function TableStrip({ state, shown }: { state: IndexSimState; shown: number }) {
  const last = state.last;
  const pages = tablePages(state.keys.length);
  const tableStepShown = last !== null && shown >= revealSteps(last) && revealSteps(last) > last.result.indexPath.length;
  const fetched = new Set<number>();
  if (last?.type === "query" && tableStepShown) for (const k of last.result.matches) fetched.add(heapPageOf(state.keys.indexOf(k)));
  const written = last?.type === "insert" && tableStepShown ? heapPageOf(state.keys.indexOf(last.result.key)) : -1;
  const cell = W / Math.max(pages, MAX_KEYS);
  return (
    <div className="mt-2">
      <p className="text-xs text-muted-foreground">Table pages (rows in insertion order, not key order)</p>
      <svg viewBox={`0 0 ${W} 14`} className="mt-1 block w-full" role="img" aria-label={`Table: ${pages} pages; ${fetched.size} fetched by the last lookup.`}>
        {Array.from({ length: pages }, (_, i) => (
          <rect
            key={i}
            x={i * cell + 0.5}
            y={1}
            width={cell - 1.5}
            height={12}
            rx={1.5}
            strokeWidth={0.6}
            className={cn(
              written === i ? "fill-flow-side stroke-flow-side" : fetched.has(i) ? "fill-flow-success stroke-flow-success" : "fill-muted stroke-muted-foreground/40",
            )}
          />
        ))}
      </svg>
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: React.ReactNode; tone?: "primary" | "success" | "side" | "failure" }) {
  return (
    <div className="rounded-lg border px-2 py-1.5">
      <dt className="text-[0.7rem] text-muted-foreground">{label}</dt>
      <dd
        className={cn(
          "font-mono text-sm tabular-nums",
          tone === "primary" && "text-flow-primary",
          tone === "success" && "text-flow-success",
          tone === "side" && "text-flow-side",
          tone === "failure" && "text-flow-failure",
        )}
      >
        {value}
      </dd>
    </div>
  );
}

function Readout({ state, tree, shown }: { state: IndexSimState; tree: BNode; shown: number }) {
  const last = state.last;
  const done = last !== null && shown >= revealSteps(last);
  const depth = levels(tree).length;

  let caption: React.ReactNode = "Find a key, scan a range or insert one. Every box is one page; every page read counts.";
  let stats: React.ReactNode = (
    <>
      <Stat label="Depth (pages per lookup)" value={depth} tone="primary" />
      <Stat label="Index pages" value={nodeCount(tree)} />
      <Stat label="Full scan reads" value={`${tablePages(state.keys.length)} pages`} />
      <Stat label="Indexes on the table" value={state.indexCount} />
    </>
  );

  if (last?.type === "query") {
    const r = last.result;
    const what = r.kind === "point" ? `Find ${r.lo}` : `Range ${r.lo}–${r.hi}`;
    const indexLeaves = r.indexPath.length - depth + 1;
    caption = done ? (
      <>
        {what}: {r.matches.length === 0 ? "no match" : `${r.matches.length} row${r.matches.length === 1 ? "" : "s"}`}.{" "}
        {r.kind === "range" && indexLeaves > 1 ? `Down ${depth} levels, then ${indexLeaves - 1} more leaf page${indexLeaves === 2 ? "" : "s"} along the chain. ` : `Down ${depth} levels, one page each. `}
        The planner picks{" "}
        <strong className={r.plan === "Seq Scan" ? "text-flow-side" : "text-flow-success"}>{r.plan}</strong> ({r.indexCost} vs {r.scanCost}).
      </>
    ) : (
      `${what}: reading page ${Math.min(shown, r.indexPath.length)} of the path…`
    );
    stats = (
      <>
        <Stat label="Index lookup reads" value={done ? `${r.indexPath.length} + ${r.heapPages} = ${r.indexPages}` : "…"} tone="primary" />
        <Stat label="Full scan reads" value={r.scanPages} />
        <Stat label="Index cost (× 4 random)" value={done ? r.indexCost : "…"} tone={done && r.plan === "Index Scan" ? "success" : undefined} />
        <Stat label="Scan cost (× 1 in order)" value={r.scanCost} tone={done && r.plan === "Seq Scan" ? "success" : undefined} />
      </>
    );
  } else if (last?.type === "insert") {
    const r = last.result;
    caption = done ? (
      <>
        Inserted {r.key}:{" "}
        {r.splits === 0 ? "it fit in its leaf." : `${r.splits} page split${r.splits === 1 ? "" : "s"}${r.rootSplit ? ", including the root, so the tree grew a level" : ""}.`}{" "}
        Every one of the {r.indexCount} index{r.indexCount === 1 ? "" : "es"} pays the same.
      </>
    ) : (
      `Inserting ${r.key}: finding its leaf…`
    );
    stats = (
      <>
        <Stat label="Pages written per index" value={done ? r.pagesPerIndex : "…"} tone="side" />
        <Stat label="Indexes" value={r.indexCount} />
        <Stat label="Pages written in all" value={done ? `1 + ${r.indexCount} × ${r.pagesPerIndex} = ${r.totalPages}` : "…"} tone={done && r.indexCount > 1 ? "failure" : "side"} />
        <Stat label="Depth" value={depth} tone="primary" />
      </>
    );
  }

  return (
    <div className="mt-3 space-y-2">
      <p className="min-h-[3.75rem] text-sm text-pretty" aria-live="polite">
        {caption}
      </p>
      <dl className="grid grid-cols-2 gap-2">{stats}</dl>
    </div>
  );
}

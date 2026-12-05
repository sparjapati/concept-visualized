"use client";

import { Button } from "@/components/ui/button";
import { Legend } from "@/components/viz/legend";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import {
  MODES,
  OBJECTS,
  POINTERS,
  refCounts,
  statuses,
  usage,
  type Mode,
  type Pointer,
  type Status,
} from "@/lib/sim/garbage-collection";
import { cn } from "@/lib/utils";
import { useReclaim } from "./store";

const MODE_LABEL: Record<Mode, string> = { manual: "By hand (delete)", refcount: "Reference counting", tracing: "Tracing GC (Java)" };

const HINT: Record<Mode, string> = {
  manual: "Click an object to free it (again for a double free). Click the × on a pointer to drop it.",
  refcount: "Click the × on a pointer to drop it. An object is freed the moment its count reaches 0.",
  tracing: "Click the × on a pointer to drop it, then run the collector.",
};

/** Node centres (viewBox 0 0 400 300). */
const POS: Record<string, { x: number; y: number }> = {
  order: { x: 70, y: 96 },
  items: { x: 70, y: 168 },
  item1: { x: 34, y: 246 },
  item2: { x: 120, y: 246 },
  cache: { x: 205, y: 96 },
  report: { x: 205, y: 168 },
  parent: { x: 340, y: 96 },
  child: { x: 340, y: 192 },
};
const ROOT_X: Record<string, number> = { "root:order": 70, "root:cache": 205, "root:view": 340 };
const W = 66;
const H = 34;

const FILL: Record<Status, string> = {
  live: "fill-flow-primary/15 stroke-flow-primary",
  garbage: "fill-flow-side/20 stroke-flow-side",
  leaked: "fill-flow-failure/15 stroke-flow-failure",
  freed: "fill-muted stroke-border",
  dangling: "fill-flow-failure/30 stroke-flow-failure",
};

const STATUS_TEXT: Record<Status, string> = {
  live: "live",
  garbage: "unreachable, waiting for the collector",
  leaked: "leaked: unreachable but never freed",
  freed: "freed",
  dangling: "freed, but still pointed at: use-after-free",
};

type Line = { x1: number; y1: number; x2: number; y2: number; mx: number; my: number };

/** The line a pointer is drawn along: from a root pill or an object's edge to the target's edge. */
function lineOf(p: Pointer): Line {
  const to = POS[p.to];
  if (p.from === null) {
    const x = ROOT_X[p.id];
    return { x1: x, y1: 50, x2: to.x, y2: to.y - H / 2, mx: (x + to.x) / 2, my: (50 + to.y - H / 2) / 2 };
  }
  const from = POS[p.from];
  const dx = p.id === "parent>child" ? 12 : p.id === "child>parent" ? -12 : 0;
  const down = to.y > from.y;
  const x1 = from.x + dx;
  const y1 = down ? from.y + H / 2 : from.y - H / 2;
  const x2 = to.x + dx;
  const y2 = down ? to.y - H / 2 : to.y + H / 2;
  return { x1, y1, x2, y2, mx: (x1 + x2) / 2, my: (y1 + y2) / 2 };
}

function onKey(fn: () => void) {
  return (e: React.KeyboardEvent) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      fn();
    }
  };
}

/** The same small object graph reclaimed by hand, by reference counting, or by tracing from the roots. */
export function ReclaimSim() {
  const { state, dispatch, simRef } = useReclaim();
  const st = statuses(state);
  const counts = refCounts(state);
  const u = usage(state);
  const manual = state.mode === "manual";
  const recent = state.log.slice(-3);
  const verdict =
    u.danglingCount > 0
      ? `Use-after-free: ${u.danglingCount} freed object${u.danglingCount === 1 ? " is" : "s are"} still pointed at.`
      : u.leakedKb > 0
        ? `Leak: ${u.leakedKb} KB can never be reached and will never be freed.`
        : u.garbageKb > 0
          ? `${u.garbageKb} KB of garbage is waiting for the next collection.`
          : "Nothing leaked, nothing dangling.";

  return (
    <SimFrame
      ref={simRef}
      label="Who frees this memory?"
      meta={`${u.liveKb} KB live`}
      controls={
        <>
          <OptionPicker
            label="Memory is reclaimed"
            options={MODES.map((m) => ({ value: m, label: MODE_LABEL[m] }))}
            value={state.mode}
            onChange={(mode) => dispatch({ type: "reset", mode })}
          />
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" disabled={state.mode !== "tracing"} onClick={() => dispatch({ type: "collect" })}>
              Run the garbage collector
            </Button>
            <Button variant="ghost" size="sm" onClick={() => dispatch({ type: "reset" })}>
              Reset
            </Button>
            <span className="text-xs text-muted-foreground">{HINT[state.mode]}</span>
          </div>
        </>
      }
      footnote="Roots (the pills on top) are local variables and static fields. Every arrow is a reference stored in a variable or a field."
    >
      <svg viewBox="0 0 400 290" className="mt-2 block w-full" role="group" aria-label="Object graph with three roots">
        <defs>
          <marker id="gc-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M0 0 L8 4 L0 8 z" className="fill-muted-foreground" />
          </marker>
        </defs>

        {POINTERS.filter((p) => p.from === null).map((p) => (
          <g key={p.id}>
            <rect x={ROOT_X[p.id] - 44} y={18} width={88} height={22} rx={11} className="fill-card stroke-border" />
            <text x={ROOT_X[p.id]} y={33} textAnchor="middle" className="fill-muted-foreground font-mono text-[9px]">
              {p.label.replace(/`/g, "")}
            </text>
          </g>
        ))}

        {POINTERS.map((p) => {
          const l = lineOf(p);
          const cut = state.cut.includes(p.id);
          const gone = p.from !== null && state.freed.includes(p.from);
          if (gone) return null;
          return (
            <g key={p.id}>
              <line
                x1={l.x1}
                y1={l.y1}
                x2={l.x2}
                y2={l.y2}
                className={cn("stroke-muted-foreground", cut && "opacity-30")}
                strokeWidth={1.4}
                strokeDasharray={cut ? "3 3" : undefined}
                markerEnd={cut ? undefined : "url(#gc-arrow)"}
              />
              {!cut && (
                <g
                  role="button"
                  tabIndex={0}
                  aria-label={`Drop the pointer ${p.label}`}
                  className="cursor-pointer outline-none [&:focus-visible>circle]:stroke-foreground [&:focus-visible>circle]:stroke-2"
                  onClick={() => dispatch({ type: "cut", pointer: p.id })}
                  onKeyDown={onKey(() => dispatch({ type: "cut", pointer: p.id }))}
                >
                  <circle cx={l.mx} cy={l.my} r={7.5} className="fill-card stroke-border hover:fill-muted" />
                  <text x={l.mx} y={l.my + 3.4} textAnchor="middle" className="pointer-events-none fill-foreground font-mono text-[10px]">
                    ×
                  </text>
                </g>
              )}
            </g>
          );
        })}

        {OBJECTS.map((o) => {
          const { x, y } = POS[o.id];
          const status = st[o.id];
          const clickable = manual; // a second click on a freed object is a double free
          return (
            <g
              key={o.id}
              role={manual ? "button" : "img"}
              tabIndex={clickable ? 0 : undefined}
              aria-label={`${o.label}, ${o.kb} KB, ${STATUS_TEXT[status]}${manual ? ". Press to free it (freeing twice is a double free)." : ""}${state.mode === "refcount" && status !== "freed" && status !== "dangling" ? `, reference count ${counts[o.id]}` : ""}`}
              className={cn("outline-none", clickable && "cursor-pointer [&:focus-visible>rect]:stroke-foreground [&:focus-visible>rect]:stroke-2")}
              onClick={clickable ? () => dispatch({ type: "free", object: o.id }) : undefined}
              onKeyDown={clickable ? onKey(() => dispatch({ type: "free", object: o.id })) : undefined}
            >
              <rect
                x={x - W / 2}
                y={y - H / 2}
                width={W}
                height={H}
                rx={7}
                strokeWidth={status === "dangling" ? 2.2 : 1.3}
                strokeDasharray={status === "freed" || status === "garbage" ? "4 3" : undefined}
                className={cn(FILL[status], "transition-colors motion-reduce:transition-none")}
              />
              <text x={x} y={y - 2} textAnchor="middle" className={cn("font-medium text-[10px]", status === "freed" ? "fill-muted-foreground" : "fill-foreground")}>
                {o.label}
              </text>
              <text x={x} y={y + 10} textAnchor="middle" className="fill-muted-foreground font-mono text-[8px]">
                {status === "freed" ? "freed" : status === "dangling" ? "freed!" : `${o.kb} KB`}
              </text>
              {state.mode === "refcount" && status !== "freed" && status !== "dangling" && (
                <g>
                  <circle cx={x + W / 2 - 2} cy={y - H / 2 + 2} r={7.5} className="fill-card stroke-foreground" strokeWidth={1} />
                  <text x={x + W / 2 - 2} y={y - H / 2 + 5.2} textAnchor="middle" className="fill-foreground font-mono text-[9px] font-medium">
                    {counts[o.id]}
                  </text>
                </g>
              )}
            </g>
          );
        })}
      </svg>

      <Legend
        items={[
          { label: "live", colour: "var(--flow-primary)", shape: "square" },
          { label: "unreachable, awaiting GC", colour: "var(--flow-side)", shape: "square" },
          { label: "leaked / dangling", colour: "var(--flow-failure)", shape: "square" },
          { label: "freed", colour: "var(--border)", shape: "square" },
        ]}
      />
      <div
        className={cn(
          "mt-2 rounded-lg border px-2.5 py-2 text-sm",
          u.danglingCount > 0 || u.leakedKb > 0 ? "border-flow-failure/50 bg-flow-failure/10" : u.garbageKb > 0 ? "border-flow-side/50 bg-flow-side/10" : "border-flow-success/50 bg-flow-success/10",
        )}
        aria-live="polite"
      >
        <p className="font-medium">{verdict}</p>
        <p className="mt-0.5 text-xs text-muted-foreground">
          Live {u.liveKb} KB · garbage {u.garbageKb} KB · leaked {u.leakedKb} KB · freed {u.freedKb} KB{state.doubleFrees > 0 ? ` · double frees ${state.doubleFrees}` : ""}
        </p>
        <ul className="mt-1 min-h-12 space-y-0.5 font-mono text-[11px]">
          {recent.length === 0 ? <li className="text-muted-foreground">Nothing has happened yet.</li> : recent.map((line, i) => <li key={`${state.log.length - recent.length + i}`}>{line}</li>)}
        </ul>
      </div>
    </SimFrame>
  );
}

"use client";

import { useId } from "react";
import { Legend } from "@/components/viz/legend";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import {
  PRINCIPLES,
  SCENARIOS,
  compareSides,
  describeRadius,
  reasonsToChange,
  type Design,
  type Module,
  type Principle,
  type Radius,
  type Side,
} from "@/lib/sim/solid";
import { cn } from "@/lib/utils";
import { useBlast } from "./store";

export const PRINCIPLE_LABELS: Record<Principle, string> = {
  srp: "S · Single responsibility",
  ocp: "O · Open/closed",
  lsp: "L · Liskov",
  isp: "I · Interface segregation",
  dip: "D · Dependency inversion",
};

const W = 112;
const H = 36;
const GAP_X = 6;
const GAP_Y = 22;
const px = (col: number) => 2 + col * (W + GAP_X);
const py = (row: number) => 2 + row * (H + GAP_Y);

type State = "broken" | "edited" | "forced" | "new" | "rebuilt" | "retested" | "idle" | "external" | "ghost";

const NODE_STYLE: Record<State, string> = {
  broken: "fill-flow-failure/35 stroke-flow-failure",
  edited: "fill-flow-failure/20 stroke-flow-failure",
  forced: "fill-flow-failure/10 stroke-flow-failure",
  new: "fill-flow-success/20 stroke-flow-success",
  rebuilt: "fill-flow-side/20 stroke-flow-side",
  retested: "fill-flow-side/10 stroke-flow-side",
  idle: "fill-card stroke-border",
  external: "fill-muted/40 stroke-border",
  ghost: "fill-transparent stroke-border opacity-40",
};

const STATE_TAG: Record<State, string> = {
  broken: "broken, must patch",
  edited: "edited",
  forced: "forced to follow",
  new: "new",
  rebuilt: "recompiled",
  retested: "retested",
  idle: "untouched",
  external: "vendor library",
  ghost: "would be new",
};

function stateOf(m: Module, r: Radius): State {
  if (m.addedBy) return r.added.includes(m.id) ? "new" : "ghost";
  if (m.kind === "external") return "external";
  if (m.id in r.broken) return "broken";
  if (r.forced.includes(m.id)) return "forced";
  if (r.edited.includes(m.id)) return "edited";
  if (r.recompiled.includes(m.id)) return "rebuilt";
  if (r.retested.includes(m.id)) return "retested";
  return "idle";
}

/** Where a line from the centre of one box to another leaves the first box. */
function clip(from: { x: number; y: number }, to: { x: number; y: number }, pad = 0) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const t = Math.min(dx === 0 ? Infinity : (W / 2 + pad) / Math.abs(dx), dy === 0 ? Infinity : (H / 2 + pad) / Math.abs(dy));
  return { x: from.x + dx * t, y: from.y + dy * t };
}

function Graph({ design, radius, reasons, label }: { design: Design; radius: Radius; reasons: Record<string, number>; label: string }) {
  const uid = useId();
  const rows = Math.max(...design.modules.map((m) => m.at[1])) + 1;
  const height = rows * (H + GAP_Y) - GAP_Y + 4;
  const centre = (m: Module) => ({ x: px(m.at[0]) + W / 2, y: py(m.at[1]) + H / 2 });
  const byId = new Map(design.modules.map((m) => [m.id, m]));
  const live = (m: Module) => !m.addedBy || radius.added.includes(m.id);

  return (
    <svg viewBox={`0 0 ${3 * W + 2 * GAP_X + 4} ${height}`} role="img" aria-label={label} className="mt-2 w-full">
      <defs>
        <marker id={`${uid}-use`} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto">
          <path d="M0 0 L8 4 L0 8 z" className="fill-muted-foreground" />
        </marker>
        <marker id={`${uid}-impl`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto">
          <path d="M0 0 L10 5 L0 10 z" className="fill-card stroke-muted-foreground" strokeWidth="1.2" />
        </marker>
      </defs>
      {design.edges.map((e) => {
        const a = byId.get(e.from)!;
        const b = byId.get(e.to)!;
        const ghost = !live(a) || !live(b);
        const ca = centre(a);
        const cb = centre(b);
        const p = clip(ca, cb);
        const q = clip(cb, ca, 3);
        const implementing = e.kind === "implements";
        return (
          <line
            key={`${e.from}-${e.to}`}
            x1={p.x}
            y1={p.y}
            x2={q.x}
            y2={q.y}
            className={cn("stroke-muted-foreground", ghost && "opacity-25")}
            strokeWidth="1.2"
            strokeDasharray={implementing ? "4 3" : undefined}
            markerEnd={`url(#${uid}-${implementing ? "impl" : "use"})`}
          />
        );
      })}
      {design.modules.map((m) => {
        const s = stateOf(m, radius);
        const n = reasons[m.id] ?? 0;
        return (
          <g key={m.id} className="transition-opacity motion-reduce:transition-none">
            <rect
              x={px(m.at[0])}
              y={py(m.at[1])}
              width={W}
              height={H}
              rx={m.kind === "interface" ? 17 : 6}
              strokeWidth={s === "idle" || s === "external" ? 1 : 1.8}
              strokeDasharray={s === "ghost" || s === "external" || s === "forced" ? "4 3" : undefined}
              className={NODE_STYLE[s]}
            />
            <text x={px(m.at[0]) + W / 2} y={py(m.at[1]) + 15} textAnchor="middle" className={cn("fill-foreground text-[9.5px] font-medium", s === "ghost" && "opacity-50")}>
              {m.kind === "interface" ? `«${m.name}»` : m.name}
            </text>
            <text x={px(m.at[0]) + W / 2} y={py(m.at[1]) + 27} textAnchor="middle" className={cn("fill-muted-foreground text-[8px]", s === "ghost" && "opacity-50")}>
              {STATE_TAG[s]}
              {n >= 2 ? ` · ${n} reasons` : ""}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

function Tile({ label, before, after, side }: { label: string; before: number; after: number; side: Side }) {
  return (
    <div className="rounded-lg border px-2 py-1.5">
      <p className="text-[10px] leading-3 tracking-wider text-muted-foreground uppercase">{label}</p>
      <p className="mt-0.5 font-mono text-sm tabular-nums">
        <span className={side === "before" ? "font-bold" : "text-muted-foreground"}>{before}</span>
        <span aria-hidden className="mx-1 text-muted-foreground">
          →
        </span>
        <span className={side === "after" ? "font-bold" : "text-muted-foreground"}>{after}</span>
      </p>
    </div>
  );
}

/** A change request applied to a before and an after design: the blast radius, computed over the dependency graph. */
export function BlastSim() {
  const { state, dispatch, simRef } = useBlast();
  const scenario = SCENARIOS[state.principle];
  const selected = state.selected[state.principle];
  const radii = compareSides(scenario, selected);
  const design = scenario[state.side];
  const r = radii[state.side];
  const reasons = reasonsToChange(design, scenario.changes);
  const lines = describeRadius(design, r);
  const meta = `${r.touched} of ${r.total} existing modules touched`;

  return (
    <SimFrame
      ref={simRef}
      label="Blast radius of a change"
      meta={meta}
      controls={
        <>
          <OptionPicker
            label="Principle"
            options={PRINCIPLES.map((p) => ({ value: p, label: PRINCIPLE_LABELS[p] }))}
            value={state.principle}
            onChange={(principle) => dispatch({ type: "set", principle })}
          />
          <OptionPicker
            label="Design"
            options={[
              { value: "before" as const, label: "Before" },
              { value: "after" as const, label: "After" },
            ]}
            value={state.side}
            onChange={(side) => dispatch({ type: "set", side })}
          />
          <fieldset className="space-y-1.5">
            <legend className="text-xs font-medium">Change requests (pick any)</legend>
            <div className="flex flex-wrap gap-1.5">
              {scenario.changes.map((c) => {
                const on = selected.includes(c.id);
                return (
                  <button
                    key={c.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => dispatch({ type: "toggle", id: c.id })}
                    className={cn(
                      "rounded-lg border px-2.5 py-1 text-xs transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50 motion-reduce:transition-none",
                      on ? "border-flow-primary bg-flow-primary/10 font-medium" : "text-muted-foreground hover:bg-muted",
                    )}
                  >
                    {c.label}
                  </button>
                );
              })}
            </div>
          </fieldset>
        </>
      }
      footnote={`${scenario.afterNote} Edited counts include modules forced to follow an interface change; each tile reads before → after.`}
    >
      <p className="mt-2 text-sm leading-5 text-pretty">
        <strong>{scenario.title}.</strong> {scenario.question}
      </p>

      <Graph
        design={design}
        radius={r}
        reasons={reasons}
        label={`${scenario.title}, ${state.side} design: ${r.touched} of ${r.total} existing modules touched`}
      />

      <Legend
        className="mt-1"
        items={[
          { label: "edited", colour: "var(--flow-failure)", shape: "square" },
          { label: "new", colour: "var(--flow-success)", shape: "square" },
          { label: "rebuilt or retested", colour: "var(--flow-side)", shape: "square" },
          { label: "solid arrow: uses; dashed: implements", colour: "var(--muted-foreground)", shape: "ring" },
        ]}
      />

      <div className="mt-3 grid grid-cols-3 gap-1.5">
        <Tile label="Edited" before={radii.before.edited.length} after={radii.after.edited.length} side={state.side} />
        <Tile label="New" before={radii.before.added.length} after={radii.after.added.length} side={state.side} />
        <Tile label="Recompiled" before={radii.before.recompiled.length} after={radii.after.recompiled.length} side={state.side} />
        <Tile label="Retested" before={radii.before.retested.length} after={radii.after.retested.length} side={state.side} />
        <Tile label="Teams colliding" before={radii.before.collisions.length} after={radii.after.collisions.length} side={state.side} />
        <Tile label="Unasked code at risk" before={radii.before.collateral} after={radii.after.collateral} side={state.side} />
      </div>

      <div className="mt-3 min-h-[5.5rem] space-y-1 text-xs leading-5 text-pretty" aria-live="polite">
        {selected.length === 0 ? <p>Pick a change request to see what it reaches.</p> : lines.map((l, i) => <p key={i}>{l}</p>)}
      </div>
    </SimFrame>
  );
}

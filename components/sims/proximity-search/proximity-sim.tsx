"use client";

import { useId, useMemo, useRef } from "react";
import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { singleValue } from "@/components/ui/slider-value";
import { Legend } from "@/components/viz/legend";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import {
  DRIVERS,
  MAP_H,
  MAP_W,
  geohashBounds,
  geohashCellDeg,
  geohashCellKm,
  quadLeaves,
  search,
  toLatLng,
  toXY,
  type Bounds,
  type GeohashScope,
  type IndexKind,
  type QuadNode,
  type SearchResult,
} from "@/lib/sim/proximity-search";
import { cn } from "@/lib/utils";
import { useProximity } from "./store";

/** SVG units per km. */
const S = 40;
const VW = MAP_W * S;
const VH = MAP_H * S;
const sx = (x: number) => x * S;
const sy = (y: number) => (MAP_H - y) * S;

const INDEXES: { value: IndexKind; label: string }[] = [
  { value: "scan", label: "Scan" },
  { value: "btree", label: "B-tree box" },
  { value: "geohash", label: "Geohash" },
  { value: "quadtree", label: "Quadtree" },
];

const km = (v: number) => (v < 1 ? `${Math.round(v * 1000)} m` : `${v.toFixed(1)} km`);

/** A lat/lng rectangle drawn on the map. */
function boundsRect(b: Bounds) {
  const a = toXY({ lat: b.latMax, lng: b.lngMin });
  const c = toXY({ lat: b.latMin, lng: b.lngMax });
  return { x: sx(a.x), y: sy(a.y), width: sx(c.x) - sx(a.x), height: sy(c.y) - sy(a.y) };
}

function GeohashGrid({ precision }: { precision: number }) {
  // Above precision 6 the cells are ~150 m: lines every 5 px would be noise, so only the searched cells are drawn.
  if (precision > 6) return null;
  const { dLat, dLng } = geohashCellDeg(precision);
  const sw = toLatLng({ x: 0, y: 0 });
  const ne = toLatLng({ x: MAP_W, y: MAP_H });
  const xs: number[] = [];
  for (let lng = Math.ceil((sw.lng + 180) / dLng) * dLng - 180; lng < ne.lng; lng += dLng) xs.push(sx(toXY({ lat: sw.lat, lng }).x));
  const ys: number[] = [];
  for (let lat = Math.ceil((sw.lat + 90) / dLat) * dLat - 90; lat < ne.lat; lat += dLat) ys.push(sy(toXY({ lat, lng: sw.lng }).y));
  return (
    <g className="stroke-muted-foreground/25" strokeWidth={1} aria-hidden>
      {xs.map((x) => (
        <line key={`x${x}`} x1={x} x2={x} y1={0} y2={VH} />
      ))}
      {ys.map((y) => (
        <line key={`y${y}`} x1={0} x2={VW} y1={y} y2={y} />
      ))}
    </g>
  );
}

function QuadLayer({ tree, visited }: { tree: QuadNode; visited: QuadNode[] }) {
  const seen = new Set(visited);
  const leaves = quadLeaves(tree);
  return (
    <g aria-hidden>
      {leaves.map((l, i) => (
        <rect
          key={i}
          x={sx(l.x0)}
          y={sy(l.y1)}
          width={sx(l.x1) - sx(l.x0)}
          height={sy(l.y0) - sy(l.y1)}
          className={cn(seen.has(l) ? "fill-flow-primary/15 stroke-flow-primary/60" : "fill-none stroke-muted-foreground/30")}
          strokeWidth={1}
        />
      ))}
    </g>
  );
}

function caption(r: SearchResult, index: IndexKind, precision: number, scope: GeohashScope, radiusKm: number, capacity: number) {
  const n = DRIVERS.length;
  switch (index) {
    case "scan":
      return `Computes the distance to all ${n} drivers, wherever the rider is: O(n) per search.`;
    case "btree": {
      const b = r.box!;
      return `Latitude band: ${b.latRows} rows; longitude band: ${b.lngRows}. One index reads the narrower band (${r.checked.size} rows) and filters; only ${b.bothRows} are in the box, ${r.truth.size} in the circle.`;
    }
    case "geohash": {
      const own = r.cells![scope === "own" ? 0 : 4];
      const { w, h } = geohashCellKm(precision);
      if (scope === "own" && r.missed.size > 0)
        return `Own cell ${own} only: ${r.missed.size} driver${r.missed.size > 1 ? "s" : ""} within ${km(radiusKm)} sit in a neighbouring cell and are missed.`;
      if (r.cellTooSmall)
        return `Cells (${km(w)} × ${km(h)}) are smaller than the ${km(radiusKm)} radius, so even 3×3 doesn’t cover the circle: ${r.missed.size} missed. Use a shorter hash.`;
      return `Cell ${own} (${km(w)} × ${km(h)})${scope === "block" ? " and its 8 neighbours" : ""}: ${r.checked.size} drivers in those cells are checked by distance.`;
    }
    case "quadtree": {
      const leaves = r.visited!.filter((v) => !v.children).length;
      return `Leaves split above ${capacity} drivers. The query visited ${r.cellsVisited} nodes (${leaves} leaves) and checked their ${r.checked.size} drivers.`;
    }
  }
}

function Stat({ label, value, tone }: { label: string; value: number | string; tone?: "good" | "bad" }) {
  return (
    <div className="min-w-0 flex-1 rounded-md border px-2 py-1">
      <p className="truncate text-[10px] text-muted-foreground uppercase">{label}</p>
      <p className={cn("font-mono text-sm font-medium tabular-nums", tone === "good" && "text-flow-success", tone === "bad" && "text-flow-failure")}>
        {value}
      </p>
    </div>
  );
}

function SliderField({
  label,
  value,
  text,
  min,
  max,
  step,
  onChange,
}: {
  label: string;
  value: number;
  text: string;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
}) {
  const id = useId();
  return (
    <div className="min-w-36 flex-1 space-y-1.5">
      <p id={id} className="flex justify-between text-xs font-medium">
        <span>{label}</span>
        <span className="font-mono tabular-nums" aria-hidden>
          {text}
        </span>
      </p>
      <Slider aria-labelledby={id} aria-valuetext={text} min={min} max={max} step={step} value={value} onValueChange={(v) => onChange(singleValue(v))} />
    </div>
  );
}

/** Drivers on an illustrative city map; the rider searches a radius through one of four indexes. */
export function ProximitySim() {
  const { state, dispatch, simRef } = useProximity();
  const { rider, cfg } = state;
  const r = useMemo(() => search(DRIVERS, rider, cfg), [rider, cfg]);
  const svgRef = useRef<SVGSVGElement>(null);
  const dragging = useRef(false);

  const moveTo = (e: React.PointerEvent) => {
    const svg = svgRef.current;
    if (!svg) return;
    const box = svg.getBoundingClientRect();
    const x = ((e.clientX - box.left) / box.width) * MAP_W;
    const y = MAP_H - ((e.clientY - box.top) / box.height) * MAP_H;
    dispatch({ type: "move", rider: { x, y } });
  };

  const onKey = (e: React.KeyboardEvent) => {
    const step = e.shiftKey ? 0.5 : 0.1;
    const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] }[e.key];
    if (!d) return;
    e.preventDefault();
    dispatch({ type: "nudge", dx: d[0], dy: d[1] });
  };

  const colourOf = (id: number) => {
    if (r.found.has(id)) return "fill-flow-success";
    if (r.missed.has(id)) return "fill-flow-failure";
    if (r.checked.has(id)) return "fill-flow-primary";
    return "fill-muted-foreground/35";
  };

  const ownIdx = cfg.scope === "own" ? 0 : 4;
  const cellsLabel = cfg.index === "quadtree" ? "Nodes" : "Cells";

  const controls = (
    <>
      <OptionPicker<IndexKind> label="Index" options={INDEXES} value={cfg.index} onChange={(index) => dispatch({ type: "set", patch: { index } })} />
      <div className="flex flex-wrap items-end gap-x-5 gap-y-3">
        <SliderField
          label="Radius"
          value={cfg.radiusKm}
          text={km(cfg.radiusKm)}
          min={0.1}
          max={2.5}
          step={0.1}
          onChange={(radiusKm) => dispatch({ type: "set", patch: { radiusKm: Math.round(radiusKm * 10) / 10 } })}
        />
        {cfg.index === "quadtree" && (
          <SliderField
            label="Leaf capacity"
            value={cfg.capacity}
            text={String(cfg.capacity)}
            min={1}
            max={32}
            step={1}
            onChange={(capacity) => dispatch({ type: "set", patch: { capacity } })}
          />
        )}
        <Button variant="ghost" size="icon-sm" aria-label="Reset" onClick={() => dispatch({ type: "reset" })}>
          <RotateCcw aria-hidden />
        </Button>
      </div>
      {cfg.index === "geohash" && (
        <div className="flex flex-wrap items-end gap-x-5 gap-y-3">
          <OptionPicker
            label="Precision"
            options={[
              { value: "5", label: "5" },
              { value: "6", label: "6" },
              { value: "7", label: "7" },
            ]}
            value={String(cfg.precision)}
            onChange={(v) => dispatch({ type: "set", patch: { precision: Number(v) } })}
          />
          <OptionPicker<GeohashScope>
            label="Search"
            options={[
              { value: "block", label: "Cell + 8" },
              { value: "own", label: "Own cell" },
            ]}
            value={cfg.scope}
            onChange={(scope) => dispatch({ type: "set", patch: { scope } })}
          />
        </div>
      )}
    </>
  );

  return (
    <SimFrame
      ref={simRef}
      label="Nearby drivers"
      meta={`${r.found.size} of ${r.truth.size} found`}
      controls={controls}
      footnote={
        <>
          <Legend
            items={[
              { label: "rider", colour: "var(--flow-side)" },
              { label: "checked", colour: "var(--flow-primary)" },
              { label: "found", colour: "var(--flow-success)" },
              { label: "missed", colour: "var(--flow-failure)" },
            ]}
          />
          <p className="mt-1">
            Illustrative 10 × 8 km city near 40° N, drawn as a flat rectangle; geohash cells and distances (haversine) are real. Drag the rider or use
            the arrow keys.
          </p>
        </>
      }
    >
      <div className="mt-2 flex gap-1.5">
        <Stat label="Checked" value={r.checked.size} />
        <Stat label="In radius" value={r.truth.size} />
        <Stat label="Missed" value={r.missed.size} tone={r.missed.size > 0 ? "bad" : undefined} />
        <Stat label={cellsLabel} value={cfg.index === "geohash" || cfg.index === "quadtree" ? r.cellsVisited : "–"} />
      </div>

      <svg
        ref={svgRef}
        viewBox={`0 0 ${VW} ${VH}`}
        className="mt-2 w-full touch-none rounded-md border bg-muted/20 outline-none select-none focus-visible:ring-3 focus-visible:ring-ring/50"
        tabIndex={0}
        role="application"
        aria-label={`City map. Rider at ${rider.x.toFixed(1)} km east, ${rider.y.toFixed(1)} km north. Arrow keys move the rider.`}
        onKeyDown={onKey}
        onPointerDown={(e) => {
          dragging.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          moveTo(e);
        }}
        onPointerMove={(e) => dragging.current && moveTo(e)}
        onPointerUp={() => (dragging.current = false)}
        onPointerCancel={() => (dragging.current = false)}
      >
        {cfg.index === "geohash" && (
          <>
            <GeohashGrid precision={cfg.precision} />
            {r.cells!.map((h, i) => (
              <rect
                key={h}
                {...boundsRect(geohashBounds(h))}
                className={cn(i === ownIdx ? "fill-flow-primary/20 stroke-flow-primary" : "fill-flow-primary/10 stroke-flow-primary/50")}
                strokeWidth={i === ownIdx ? 2 : 1}
              />
            ))}
          </>
        )}
        {cfg.index === "quadtree" && <QuadLayer tree={r.tree!} visited={r.visited!} />}
        {cfg.index === "btree" && r.box && (
          <g aria-hidden>
            {(() => {
              const b = boundsRect(r.box.bounds);
              return (
                <>
                  <rect x={0} y={b.y} width={VW} height={b.height} className="fill-flow-side/10" />
                  <rect x={b.x} y={0} width={b.width} height={VH} className="fill-flow-side/10" />
                  <rect {...b} className="fill-none stroke-flow-side" strokeWidth={1.5} />
                </>
              );
            })()}
          </g>
        )}

        <circle
          cx={sx(rider.x)}
          cy={sy(rider.y)}
          r={cfg.radiusKm * S}
          className="fill-flow-success/5 stroke-foreground/60"
          strokeWidth={1.25}
          strokeDasharray="4 3"
        />

        <g aria-hidden>
          {DRIVERS.map((d) => (
            <circle key={d.id} cx={sx(d.x)} cy={sy(d.y)} r={r.found.has(d.id) || r.missed.has(d.id) ? 3 : 2.25} className={colourOf(d.id)} />
          ))}
        </g>

        <g aria-hidden transform={`translate(${sx(rider.x)} ${sy(rider.y)})`}>
          <circle r={6} className="fill-flow-side stroke-background" strokeWidth={2} />
        </g>

        {/* 1 km scale bar */}
        <g aria-hidden className="fill-muted-foreground stroke-muted-foreground">
          <line x1={8} x2={8 + S} y1={VH - 8} y2={VH - 8} strokeWidth={2} />
          <text x={8} y={VH - 13} fontSize={10} stroke="none">
            1 km
          </text>
        </g>
      </svg>

      {/* Reserved for three lines, so the controls below don't jump as the caption changes. */}
      <p className="mt-2 min-h-12 text-xs leading-4 text-muted-foreground" aria-live="polite">
        {caption(r, cfg.index, cfg.precision, cfg.scope, cfg.radiusKm, cfg.capacity)}
      </p>
    </SimFrame>
  );
}

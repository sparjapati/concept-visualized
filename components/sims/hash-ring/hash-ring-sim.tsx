"use client";

import { useRef, useState } from "react";
import { Plus, RotateCcw, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { useReducedMotion } from "@/hooks/use-reduced-motion";
import { useSimClock } from "@/hooks/use-sim-clock";
import { RING_SIZE, hash, ownerNodeOf, type HashRing } from "@/lib/sim/hash-ring";
import { useHashRing } from "./context";
import {
  KEYS,
  KEY_COUNT,
  MAX_VNODES,
  MIN_VNODES,
  SERVER_NAMES,
  movesByRoute,
  nextServerName,
  type Assignment,
} from "./state";

/** Identity colours per server: mid-lightness so they read on both light and dark backgrounds. */
const SERVER_COLOURS: Record<string, string> = {
  N1: "oklch(0.64 0.16 255)",
  N2: "oklch(0.7 0.15 75)",
  N3: "oklch(0.62 0.18 315)",
  N4: "oklch(0.7 0.13 185)",
  N5: "oklch(0.66 0.19 355)",
  N6: "oklch(0.7 0.16 135)",
};
const UNOWNED = "var(--muted-foreground)";

const TRAVEL_MS = 900;
const HIGHLIGHT_MS = 1500;
const FADE_MS = 400;
/** Old → new owner routes listed under the ring; the rest are summarised as "+N more". */
const MAX_ROUTES = 3;

const VIEW = 400;
const CENTRE = VIEW / 2;
const RING_R = 150;
const KEY_R = 122;
const LABEL_R = 177;

function colourOf(server: string | null | undefined): string {
  return (server && SERVER_COLOURS[server]) || UNOWNED;
}

/** Ring position → angle in radians, 0 at 12 o'clock, increasing clockwise. */
function angleOf(position: number): number {
  return (position / RING_SIZE) * 2 * Math.PI - Math.PI / 2;
}

/** Rounded to 0.01 so server and browser render identical attributes (their Math.cos can differ in the last bits). */
function point(radius: number, angle: number): [number, number] {
  const round = (n: number) => Math.round(n * 100) / 100;
  return [round(CENTRE + radius * Math.cos(angle)), round(CENTRE + radius * Math.sin(angle))];
}

/** Clockwise arc from `from` to `to` (radians, `to` >= `from`). */
function arcPath(radius: number, from: number, to: number): string {
  const sweep = to - from;
  if (sweep >= 2 * Math.PI - 1e-6) {
    const [x0, y0] = point(radius, from);
    const [x1, y1] = point(radius, from + Math.PI);
    return `M ${x0} ${y0} A ${radius} ${radius} 0 1 1 ${x1} ${y1} A ${radius} ${radius} 0 1 1 ${x0} ${y0}`;
  }
  const [x0, y0] = point(radius, from);
  const [x1, y1] = point(radius, to);
  return `M ${x0} ${y0} A ${radius} ${radius} 0 ${sweep > Math.PI ? 1 : 0} 1 ${x1} ${y1}`;
}

/** The shared Slider is typed for ranges too; this one always has a single thumb. */
function sliderValue(value: number | readonly number[]): number {
  return typeof value === "number" ? value : value[0];
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
}

function countByServer(ring: HashRing, assignment: Assignment): Record<string, number> {
  const counts: Record<string, number> = Object.fromEntries(ring.servers.map((s) => [s, 0]));
  for (const owner of Object.values(assignment)) if (owner) counts[owner] += 1;
  return counts;
}

const KEY_ANGLES: Record<string, number> = Object.fromEntries(KEYS.map((k) => [k, angleOf(hash(k))]));

export function HashRingSim() {
  const { state, dispatch, simRef } = useHashRing();
  const { ring, assignment, change } = state;
  const reducedMotion = useReducedMotion();
  // A removed server's chip (and its focused remove button) unmounts, so focus moves here instead of to <body>.
  const addButtonRef = useRef<HTMLButtonElement>(null);

  // Elapsed time of the current change's animation, tagged with the change it belongs to.
  const [clock, setClock] = useState<{ changeId: number; start: number; elapsed: number } | null>(null);
  const elapsed = change && clock?.changeId === change.id ? clock.elapsed : 0;
  const animating = change !== null && elapsed < HIGHLIGHT_MS;

  useSimClock(
    (now) => {
      if (!change) return;
      setClock((prev) =>
        prev?.changeId === change.id
          ? { ...prev, elapsed: now - prev.start }
          : { changeId: change.id, start: now, elapsed: 0 },
      );
    },
    { running: animating, target: simRef },
  );

  // Slider shows its value live while dragging; the ring is rebuilt when the value is committed.
  const [dragVnodes, setDragVnodes] = useState<number | null>(null);
  const shownVnodes = dragVnodes ?? ring.vnodesPerServer;

  const counts = countByServer(ring, assignment);
  const moved = animating ? new Set(change.moved) : new Set<string>();
  const travel = reducedMotion ? 1 : easeInOutCubic(Math.min(1, elapsed / TRAVEL_MS));
  const haloOpacity = Math.min(1, (HIGHLIGHT_MS - elapsed) / FADE_MS);
  const routes = change ? movesByRoute(change, assignment) : [];
  const canAdd = nextServerName(ring) !== null;
  const canRemove = ring.servers.length > 1;
  const labelled = ring.vnodesPerServer === 1;
  const movedPct = change ? Math.round((change.moved.length / KEY_COUNT) * 100) : 0;

  return (
    <div
      ref={simRef}
      className="scroll-mt-20 rounded-2xl border bg-card p-4 shadow-sm sm:p-5"
      role="group"
      aria-label="Consistent hashing ring simulation"
    >
      <div className="flex items-center justify-between gap-3">
        <p className="font-mono text-xs font-medium tracking-widest text-muted-foreground uppercase">
          Hash ring
        </p>
        <p className="font-mono text-xs text-muted-foreground">
          {ring.servers.length} servers × {ring.vnodesPerServer} vnode{ring.vnodesPerServer === 1 ? "" : "s"}
        </p>
      </div>

      <svg
        viewBox={`0 0 ${VIEW} ${VIEW}`}
        className="mx-auto mt-2 block w-full max-w-[340px] select-none"
        role="img"
        aria-label={`Ring with ${ring.nodes.length} virtual nodes for ${ring.servers.length} servers and ${KEY_COUNT} keys, each key coloured by the server that owns it.`}
      >
        {/* key track */}
        <circle cx={CENTRE} cy={CENTRE} r={KEY_R} fill="none" className="stroke-border" strokeDasharray="2 4" />

        {/* each arc (previous vnode, this vnode] is owned by this vnode's server */}
        {ring.nodes.map((node, i) => {
          const prev = i === 0 ? ring.nodes[ring.nodes.length - 1].position - RING_SIZE : ring.nodes[i - 1].position;
          return (
            <path
              key={`arc-${node.server}-${node.replica}`}
              d={arcPath(RING_R, angleOf(prev), angleOf(node.position))}
              fill="none"
              stroke={colourOf(node.server)}
              strokeWidth={12}
              strokeOpacity={0.85}
            />
          );
        })}

        {/* vnode tokens: a notch through the ring plus a marker */}
        {ring.nodes.map((node) => {
          const a = angleOf(node.position);
          const [nx0, ny0] = point(RING_R - 9, a);
          const [nx1, ny1] = point(RING_R + 9, a);
          const [mx, my] = point(RING_R, a);
          const [lx, ly] = point(LABEL_R, a);
          return (
            <g key={`node-${node.server}-${node.replica}`}>
              <line x1={nx0} y1={ny0} x2={nx1} y2={ny1} className="stroke-card" strokeWidth={2.5} />
              {labelled ? (
                <>
                  <circle cx={mx} cy={my} r={8} fill={colourOf(node.server)} className="stroke-card" strokeWidth={3} />
                  <text
                    x={lx}
                    y={ly}
                    textAnchor="middle"
                    dominantBaseline="central"
                    className="fill-foreground font-mono text-[13px] font-semibold"
                  >
                    {node.server}
                  </text>
                </>
              ) : (
                <circle
                  cx={point(RING_R + 12, a)[0]}
                  cy={point(RING_R + 12, a)[1]}
                  r={2.2}
                  fill={colourOf(node.server)}
                />
              )}
            </g>
          );
        })}

        {/* moved keys: a trail walking clockwise from the key to its new owner's vnode */}
        {!reducedMotion &&
          travel < 1 &&
          change?.moved.map((key) => {
            const owner = ownerNodeOf(ring, key);
            if (!owner) return null;
            const from = KEY_ANGLES[key];
            const delta = (((angleOf(owner.position) - from) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
            const to = from + delta * travel;
            const [hx, hy] = point(KEY_R, to);
            return (
              <g key={`trail-${key}`}>
                {delta * travel > 0.001 && (
                  <path
                    d={arcPath(KEY_R, from, to)}
                    fill="none"
                    stroke={colourOf(owner.server)}
                    strokeWidth={2.5}
                    strokeLinecap="round"
                  />
                )}
                <circle cx={hx} cy={hy} r={3.5} fill={colourOf(owner.server)} className="stroke-card" strokeWidth={1} />
              </g>
            );
          })}

        {/* keys at their hash position, coloured by owner (the old owner until the trail arrives) */}
        {KEYS.map((key) => {
          const [x, y] = point(KEY_R, KEY_ANGLES[key]);
          const isMoved = moved.has(key);
          const owner = isMoved && travel < 1 ? change?.before[key] : assignment[key];
          return (
            <g key={key}>
              {isMoved && (
                <circle
                  cx={x}
                  cy={y}
                  r={7.5}
                  fill="none"
                  className="stroke-foreground"
                  strokeWidth={1.5}
                  strokeOpacity={haloOpacity}
                />
              )}
              <circle cx={x} cy={y} r={4} fill={colourOf(owner)} className="stroke-card" strokeWidth={1} />
            </g>
          );
        })}

        {/* centre readout */}
        {change ? (
          <>
            <text x={CENTRE} y={CENTRE - 14} textAnchor="middle" className="fill-foreground text-[46px] font-semibold tabular-nums">
              {change.moved.length}
            </text>
            <text x={CENTRE} y={CENTRE + 14} textAnchor="middle" className="fill-muted-foreground text-[13px]">
              of {KEY_COUNT} keys moved ({movedPct}%)
            </text>
            <text x={CENTRE} y={CENTRE + 36} textAnchor="middle" className="fill-muted-foreground font-mono text-[11px]">
              {change.label}
            </text>
          </>
        ) : (
          <>
            <text x={CENTRE} y={CENTRE - 6} textAnchor="middle" className="fill-foreground text-[46px] font-semibold tabular-nums">
              {KEY_COUNT}
            </text>
            <text x={CENTRE} y={CENTRE + 22} textAnchor="middle" className="fill-muted-foreground text-[13px]">
              keys on the ring
            </text>
          </>
        )}
      </svg>

      <p aria-live="polite" className="mt-1 min-h-10 text-center text-sm text-muted-foreground text-pretty">
        {change ? (
          <>
            <span className="sr-only">
              {change.label}: {change.moved.length} of {KEY_COUNT} keys moved.{" "}
            </span>
            {routes.length === 0 ? (
              "No key changed owner."
            ) : (
              <span className="flex flex-wrap justify-center gap-x-4 gap-y-1">
                {routes.slice(0, MAX_ROUTES).map((r) => (
                  <span key={`${r.from}-${r.to}`} className="inline-flex items-center gap-1 whitespace-nowrap">
                    <ServerName server={r.from} />→<ServerName server={r.to} />
                    <span className="tabular-nums">×{r.count}</span>
                  </span>
                ))}
                {routes.length > MAX_ROUTES && (
                  <span className="whitespace-nowrap">+{routes.length - MAX_ROUTES} more routes</span>
                )}
              </span>
            )}
          </>
        ) : (
          "Change the ring below and watch which keys move."
        )}
      </p>

      {/* share of keys per server */}
      <div className="mt-3 flex h-2.5 overflow-hidden rounded-full bg-muted" aria-hidden>
        {ring.servers.map((server) => (
          <div
            key={server}
            className="h-full transition-[width] duration-500 ease-out"
            style={{ width: `${(counts[server] / KEY_COUNT) * 100}%`, backgroundColor: colourOf(server) }}
          />
        ))}
      </div>

      <ul className="mt-3 grid grid-cols-2 gap-2" aria-label="Servers">
        {ring.servers.map((server) => (
          <li
            key={server}
            className="flex items-center gap-2 rounded-lg border bg-background py-1 pr-1 pl-2.5 text-sm dark:bg-input/20"
          >
            <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: colourOf(server) }} />
            <span className="font-mono font-semibold">{server}</span>
            <span className="ml-auto text-xs whitespace-nowrap text-muted-foreground tabular-nums">
              {counts[server]}
              <span className="sr-only"> keys</span>
              <span aria-hidden> · {Math.round((counts[server] / KEY_COUNT) * 100)}%</span>
            </span>
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label={`Remove ${server}`}
              disabled={!canRemove}
              onClick={() => {
                dispatch({ type: "remove", server });
                // after the re-render, when the Add button is enabled again if the fleet was full
                requestAnimationFrame(() => addButtonRef.current?.focus());
              }}
              className="text-muted-foreground hover:text-flow-failure"
            >
              <X />
            </Button>
          </li>
        ))}
      </ul>

      <div className="mt-4 space-y-4 border-t pt-4">
        <div className="flex flex-wrap gap-2">
          <Button ref={addButtonRef} variant="outline" disabled={!canAdd} onClick={() => dispatch({ type: "add" })}>
            <Plus aria-hidden />
            {canAdd ? `Add server ${nextServerName(ring)}` : `Max ${SERVER_NAMES.length} servers`}
          </Button>
          <Button variant="ghost" onClick={() => dispatch({ type: "reset" })} className="ml-auto">
            <RotateCcw aria-hidden />
            Reset
          </Button>
        </div>
        <div className="space-y-3">
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span id="vnodes-label" className="font-medium">
              Virtual nodes per server
            </span>
            <span className="font-mono tabular-nums">{shownVnodes}</span>
          </div>
          <Slider
            aria-labelledby="vnodes-label"
            min={MIN_VNODES}
            max={MAX_VNODES}
            step={1}
            value={shownVnodes}
            onValueChange={(value) => setDragVnodes(sliderValue(value))}
            onValueCommitted={(value) => {
              setDragVnodes(null);
              dispatch({ type: "setVnodes", n: sliderValue(value) });
            }}
          />
          <div className="flex justify-between font-mono text-xs text-muted-foreground" aria-hidden>
            <span>{MIN_VNODES}</span>
            <span>{MAX_VNODES}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

function ServerName({ server }: { server: string | null }) {
  return (
    <span className="inline-flex items-center gap-1 font-mono font-medium text-foreground">
      <span aria-hidden className="size-2 rounded-full" style={{ backgroundColor: colourOf(server) }} />
      {server ?? "none"}
    </span>
  );
}

"use client";

import { useRef, useState } from "react";
import { Plus, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { singleValue } from "@/components/ui/slider-value";
import { clockwiseSweep } from "@/components/viz/polar";
import { ShareBar } from "@/components/viz/share-bar";
import { SimFrame } from "@/components/viz/sim-frame";
import { useReducedMotion } from "@/hooks/use-reduced-motion";
import { useSimClock } from "@/hooks/use-sim-clock";
import { useStopOnLeave } from "@/hooks/use-stop-on-leave";
import { hash, ownerNodeOf, type HashRing } from "@/lib/sim/hash-ring";
import { CENTRE, VIEW, angleOf, arcPath, colourOf, point } from "./geometry";
import { MoveSummary } from "./move-summary";
import { RingArcs } from "./ring-arcs";
import { ServerChips } from "./server-chips";
import { useHashRing } from "./store";
import {
  KEYS,
  KEY_COUNT,
  MAX_VNODES,
  MIN_VNODES,
  SERVER_NAMES,
  nextServerName,
  type Assignment,
} from "./state";

const TRAVEL_MS = 900;
const HIGHLIGHT_MS = 1500;
const FADE_MS = 400;

const RING_R = 150;
const KEY_R = 122;
const LABEL_R = 177;

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
}

function countByServer(ring: HashRing, assignment: Assignment): Record<string, number> {
  const counts: Record<string, number> = Object.fromEntries(ring.servers.map((s) => [s, 0]));
  for (const owner of Object.values(assignment)) if (owner) counts[owner] += 1;
  return counts;
}

type AnimClock = { changeId: number; start: number | null; elapsed: number; frozen: boolean };

const KEY_ANGLES: Record<string, number> = Object.fromEntries(KEYS.map((k) => [k, angleOf(hash(k))]));

export function HashRingSim() {
  const { state, dispatch, simRef } = useHashRing();
  const { ring, assignment, change } = state;
  const reducedMotion = useReducedMotion();
  // A removed server's chip (and its focused remove button) unmounts, so focus moves here instead of to <body>.
  const addButtonRef = useRef<HTMLButtonElement>(null);

  // Elapsed time of the current change's animation, tagged with the change it belongs to.
  // `frozen` holds it mid-way after the reader left; `start: null` re-anchors it on the next frame.
  const [clock, setClock] = useState<AnimClock | null>(null);
  const ownClock = change && clock?.changeId === change.id ? clock : null;
  const elapsed = ownClock?.elapsed ?? 0;
  const animating = change !== null && elapsed < HIGHLIGHT_MS;
  const ticking = animating && !ownClock?.frozen;

  useSimClock(
    (now) => {
      if (!change) return;
      setClock((prev) => {
        if (prev?.changeId !== change.id) return { changeId: change.id, start: now, elapsed: 0, frozen: false };
        if (prev.start === null) return { ...prev, start: now - prev.elapsed };
        return { ...prev, elapsed: now - prev.start };
      });
    },
    { running: ticking, target: simRef },
  );

  // Leaving the page freezes the keys' move; coming back finishes it (resume off) or continues it (on).
  useStopOnLeave({
    running: ticking,
    stop: () => {
      if (!change) return;
      setClock((prev) => ({
        changeId: change.id,
        start: null,
        elapsed: prev?.changeId === change.id ? prev.elapsed : 0,
        frozen: true,
      }));
    },
    resume: () => setClock((prev) => prev && { ...prev, start: null, frozen: false }),
    settle: () => setClock((prev) => prev && { ...prev, elapsed: HIGHLIGHT_MS, frozen: false }),
  });

  // Slider shows its value live while dragging; the ring is rebuilt when the value is committed.
  const [dragVnodes, setDragVnodes] = useState<number | null>(null);
  const shownVnodes = dragVnodes ?? ring.vnodesPerServer;

  const counts = countByServer(ring, assignment);
  const moved = animating ? new Set(change.moved) : new Set<string>();
  const travel = reducedMotion ? 1 : easeInOutCubic(Math.min(1, elapsed / TRAVEL_MS));
  const haloOpacity = Math.min(1, (HIGHLIGHT_MS - elapsed) / FADE_MS);
  const canAdd = nextServerName(ring) !== null;
  const canRemove = ring.servers.length > 1;
  const labelled = ring.vnodesPerServer === 1;
  const movedPct = change ? Math.round((change.moved.length / KEY_COUNT) * 100) : 0;

  const controls = (
    <>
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
          onValueChange={(value) => setDragVnodes(singleValue(value))}
          onValueCommitted={(value) => {
            setDragVnodes(null);
            dispatch({ type: "setVnodes", n: singleValue(value) });
          }}
        />
        <div className="flex justify-between font-mono text-xs text-muted-foreground" aria-hidden>
          <span>{MIN_VNODES}</span>
          <span>{MAX_VNODES}</span>
        </div>
      </div>
    </>
  );

  return (
    <SimFrame
      ref={simRef}
      label="Hash ring"
      meta={`${ring.servers.length} servers × ${ring.vnodesPerServer} vnode${ring.vnodesPerServer === 1 ? "" : "s"}`}
      controls={controls}
    >

      <svg
        viewBox={`0 0 ${VIEW} ${VIEW}`}
        className="mx-auto mt-2 block w-full max-w-[340px] select-none"
        role="img"
        aria-label={`Ring with ${ring.nodes.length} virtual nodes for ${ring.servers.length} servers and ${KEY_COUNT} keys, each key coloured by the server that owns it.`}
      >
        {/* key track */}
        <circle cx={CENTRE} cy={CENTRE} r={KEY_R} fill="none" className="stroke-border" strokeDasharray="2 4" />

        <RingArcs ring={ring} radius={RING_R} strokeWidth={12} opacity={0.85} />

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
            const delta = clockwiseSweep(from, angleOf(owner.position));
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

      <MoveSummary change={change} assignment={assignment} />
      <div className="mt-3 space-y-3">
        <ShareBar
          total={KEY_COUNT}
          segments={ring.servers.map((server) => ({ id: server, value: counts[server], colour: colourOf(server) }))}
        />
        <ServerChips
          servers={ring.servers}
          counts={counts}
          total={KEY_COUNT}
          canRemove={canRemove}
          onRemove={(server) => dispatch({ type: "remove", server })}
          focusAfterRemove={addButtonRef}
        />
      </div>
    </SimFrame>
  );
}

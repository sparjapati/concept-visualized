"use client";

import { fractionToAngle, polarPoint } from "@/components/viz/polar";
import { hasQuorum, type Versioned } from "@/lib/sim/cap-cluster";
import { cn } from "@/lib/utils";
import { replicaName, type CapSimState, type EventTone } from "./state";

const W = 320;
const H = 262;
const CX = W / 2;
const CY = 140;
const R = 96;
const NODE_R = 26;

const TONE_STROKE: Record<EventTone, string> = {
  success: "var(--flow-success)",
  failure: "var(--flow-failure)",
  side: "var(--flow-side)",
};

function newestTs(data: (Versioned | null)[]): number {
  return Math.max(0, ...data.map((d) => d?.ts ?? 0));
}

/**
 * Five replicas in a pentagon, every pair linked. Each link is a button that cuts or restores it;
 * each replica shows the value and timestamp it holds.
 */
export function ClusterDiagram({
  state,
  onToggleLink,
  highlight,
}: {
  state: CapSimState;
  onToggleLink: (a: number, b: number) => void;
  /** The replica the latest operation ran on, outlined in that result's colour. */
  highlight: { at: number; tone: EventTone } | null;
}) {
  const { cluster } = state;
  const points = Array.from({ length: cluster.size }, (_, i) => polarPoint(CX, CY, R, fractionToAngle(i / cluster.size)));
  const newest = newestTs(cluster.data);
  const links: [number, number][] = [];
  for (let a = 0; a < cluster.size; a++) for (let b = a + 1; b < cluster.size; b++) links.push([a, b]);

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="mx-auto block w-full max-w-[320px] select-none" aria-label="Five replicas, every pair linked">
      {links.map(([a, b]) => {
        const cut = cluster.cut.includes(`${a}-${b}`);
        const [x1, y1] = points[a];
        const [x2, y2] = points[b];
        return (
          <line
            key={`line-${a}-${b}`}
            x1={x1}
            y1={y1}
            x2={x2}
            y2={y2}
            strokeWidth={cut ? 2 : 1.5}
            strokeDasharray={cut ? "5 4" : undefined}
            style={{ stroke: cut ? "var(--flow-failure)" : "var(--muted-foreground)", opacity: cut ? 0.9 : 0.45 }}
          />
        );
      })}

      {links.map(([a, b]) => {
        const cut = cluster.cut.includes(`${a}-${b}`);
        const [x1, y1] = points[a];
        const [x2, y2] = points[b];
        const mx = Math.round(((x1 + x2) / 2) * 100) / 100;
        const my = Math.round(((y1 + y2) / 2) * 100) / 100;
        const name = `link ${replicaName(a)}–${replicaName(b)}`;
        const toggle = () => onToggleLink(a, b);
        return (
          <g
            key={`hit-${a}-${b}`}
            role="button"
            tabIndex={0}
            aria-label={`${cut ? "Restore" : "Cut"} ${name}`}
            aria-pressed={cut}
            className="group cursor-pointer outline-none"
            onClick={toggle}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                toggle();
              }
            }}
          >
            <title>{`${cut ? "Restore" : "Cut"} ${name}`}</title>
            <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="transparent" strokeWidth={12} />
            <circle
              cx={mx}
              cy={my}
              r={6}
              strokeWidth={1.5}
              className="fill-card transition-[stroke-width] group-hover:stroke-[2.5] group-focus-visible:stroke-[3]"
              style={{ stroke: cut ? "var(--flow-failure)" : "var(--muted-foreground)" }}
            />
            {cut && (
              <path
                d={`M ${mx - 3} ${my - 3} L ${mx + 3} ${my + 3} M ${mx + 3} ${my - 3} L ${mx - 3} ${my + 3}`}
                strokeWidth={1.5}
                style={{ stroke: "var(--flow-failure)" }}
              />
            )}
            <circle
              cx={mx}
              cy={my}
              r={10}
              fill="none"
              strokeWidth={2}
              className="opacity-0 group-focus-visible:opacity-100"
              style={{ stroke: "var(--ring)" }}
            />
          </g>
        );
      })}

      {points.map(([x, y], i) => {
        const held = cluster.data[i];
        const refusing = cluster.mode === "CP" && !hasQuorum(cluster, i);
        const behind = (held?.ts ?? 0) < newest;
        const lit = highlight?.at === i ? highlight : null;
        const labelBelow = y > CY;
        return (
          <g key={`node-${i}`} aria-hidden>
            {lit && <circle cx={x} cy={y} r={NODE_R + 5} fill="none" strokeWidth={3} style={{ stroke: TONE_STROKE[lit.tone] }} />}
            <circle
              cx={x}
              cy={y}
              r={NODE_R}
              strokeWidth={2}
              strokeDasharray={refusing ? "4 3" : undefined}
              className="fill-card"
              style={{ stroke: refusing ? "var(--flow-failure)" : "var(--flow-primary)" }}
            />
            <text x={x} y={y - 4} textAnchor="middle" className={cn("font-mono text-[13px] font-semibold", behind ? "fill-flow-side" : "fill-foreground")}>
              {held?.value ?? "–"}
            </text>
            <text x={x} y={y + 11} textAnchor="middle" className="fill-muted-foreground font-mono text-[9px]">
              {held ? `ts ${held.ts}` : "empty"}
            </text>
            <text
              x={x}
              y={labelBelow ? y + NODE_R + 14 : y - NODE_R - 7}
              textAnchor="middle"
              className="fill-foreground text-[11px] font-medium"
            >
              {replicaName(i)}
              {refusing && <tspan className="fill-flow-failure text-[9px]"> no quorum</tspan>}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

"use client";

import { useId } from "react";
import { isLockMode, waitForGraph, type GraphNode, type SimState } from "@/lib/sim/java-deadlock";

const W = 320;
const H = 150;

type Point = { x: number; y: number };

/** Ring layout for the lock modes: thread, the lock it reaches for next, next thread, … */
function ringLayout(nodes: GraphNode[]): Map<string, Point> {
  const n = nodes.length;
  const start = -90 - 180 / n;
  const pos = new Map<string, Point>();
  nodes.forEach((node, i) => {
    const a = ((start + (i * 360) / n) * Math.PI) / 180;
    pos.set(node.id, { x: W / 2 + 118 * Math.cos(a), y: H / 2 + 52 * Math.sin(a) });
  });
  return pos;
}

/** Pool layout: the pool on top, workers down the left, the tasks they wait for on the right. */
function poolLayout(nodes: GraphNode[]): Map<string, Point> {
  const pos = new Map<string, Point>();
  pos.set("pool", { x: W / 2, y: 20 });
  const workers = nodes.filter((n) => n.kind === "thread");
  const rowY = (i: number) => (workers.length === 1 ? 95 : 62 + (i * 78) / Math.max(1, workers.length - 1));
  workers.forEach((w, i) => pos.set(w.id, { x: 52, y: rowY(i) }));
  nodes
    .filter((n) => n.kind === "task")
    .forEach((t) => {
      const worker = workers.findIndex((w) => w.id === `W${t.id.slice(1)}`);
      pos.set(t.id, { x: 262, y: rowY(Math.max(0, worker)) });
    });
  return pos;
}

/** Distance from a node's centre to its edge along a direction, so arrows stop at the border. */
function inset(node: GraphNode, dx: number, dy: number): number {
  if (node.kind === "thread") return 17;
  const [hw, hh] = node.kind === "lock" ? [14, 14] : node.kind === "pool" ? [36, 12] : [30, 12];
  const len = Math.hypot(dx, dy) || 1;
  const ux = Math.abs(dx / len);
  const uy = Math.abs(dy / len);
  return Math.min(ux ? hw / ux : Infinity, uy ? hh / uy : Infinity) + 2;
}

export function WaitForGraph({ sim }: { sim: SimState }) {
  const uid = useId().replace(/:/g, "");
  const { nodes, edges } = waitForGraph(sim);
  const pos = isLockMode(sim.mode) ? ringLayout(nodes) : poolLayout(nodes);
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const blocked = new Set(sim.threads.filter((t) => t.waitingFor).map((t) => t.id));
  const waitingWorkers = new Set(
    sim.workers.filter((w) => w.task && sim.tasks.find((t) => t.id === w.task)?.state === "waiting").map((w) => w.id),
  );

  const colour = (kind: "holds" | "waits", inCycle: boolean) =>
    inCycle ? "var(--flow-failure)" : kind === "holds" ? "var(--flow-primary)" : "var(--flow-side)";
  const marker = (kind: "holds" | "waits", inCycle: boolean) => `${uid}-${inCycle ? "f" : kind === "holds" ? "p" : "s"}`;

  const description =
    edges.length === 0
      ? "Wait-for graph: nobody holds or waits for anything."
      : `Wait-for graph: ${edges
          .map((e) => (e.kind === "holds" ? `${e.from} is held by ${e.to}` : `${e.from} waits for ${byId.get(e.to)?.label ?? e.to}`))
          .join("; ")}.${sim.cycle.length ? " The edges form a cycle." : ""}`;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="mt-3 h-auto w-full" role="img" aria-label={description}>
      <defs>
        {(
          [
            ["p", "var(--flow-primary)"],
            ["s", "var(--flow-side)"],
            ["f", "var(--flow-failure)"],
          ] as const
        ).map(([k, c]) => (
          <marker key={k} id={`${uid}-${k}`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M0,0 L10,5 L0,10 z" fill={c} />
          </marker>
        ))}
      </defs>
      {edges.map((e) => {
        const a = pos.get(e.from);
        const b = pos.get(e.to);
        const from = byId.get(e.from);
        const to = byId.get(e.to);
        if (!a || !b || !from || !to) return null;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const len = Math.hypot(dx, dy) || 1;
        const s = inset(from, dx, dy);
        const t = inset(to, dx, dy);
        return (
          <line
            key={`${e.from}-${e.to}`}
            x1={a.x + (dx / len) * s}
            y1={a.y + (dy / len) * s}
            x2={b.x - (dx / len) * t}
            y2={b.y - (dy / len) * t}
            stroke={colour(e.kind, e.inCycle)}
            strokeWidth={e.inCycle ? 2.5 : 1.75}
            strokeDasharray={e.kind === "waits" ? "5 3" : undefined}
            markerEnd={`url(#${marker(e.kind, e.inCycle)})`}
          />
        );
      })}
      {nodes.map((n) => {
        const p = pos.get(n.id);
        if (!p) return null;
        const stuck = blocked.has(n.id) || waitingWorkers.has(n.id);
        const stroke = n.inCycle ? "var(--flow-failure)" : n.kind === "thread" ? (stuck ? "var(--muted-foreground)" : "var(--flow-primary)") : "var(--border)";
        const fill = n.inCycle ? "color-mix(in oklab, var(--flow-failure) 14%, var(--card))" : stuck ? "var(--muted)" : "var(--card)";
        if (n.kind === "thread") {
          return (
            <g key={n.id}>
              <circle cx={p.x} cy={p.y} r={16} style={{ fill, stroke }} strokeWidth={2} />
              <text x={p.x} y={p.y + 4} textAnchor="middle" className="fill-foreground font-mono text-[11px] font-medium">
                {n.label}
              </text>
            </g>
          );
        }
        const [hw, hh] = n.kind === "lock" ? [14, 14] : n.kind === "pool" ? [36, 12] : [30, 12];
        return (
          <g key={n.id}>
            <rect x={p.x - hw} y={p.y - hh} width={hw * 2} height={hh * 2} rx={n.kind === "lock" ? 5 : 6} style={{ fill, stroke }} strokeWidth={n.inCycle ? 2 : 1.5} />
            <text x={p.x} y={p.y + 4} textAnchor="middle" className="fill-foreground font-mono text-[10px]">
              {n.kind === "lock" ? n.label.toLowerCase() : n.label}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

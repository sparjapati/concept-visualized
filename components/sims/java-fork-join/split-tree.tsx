"use client";

import { useState } from "react";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";

const N = 16;
type Node = { lo: number; hi: number; depth: number; side: "root" | "forked" | "computed" };

function tree(threshold: number): Node[] {
  const out: Node[] = [];
  const walk = (lo: number, hi: number, depth: number, side: Node["side"]) => {
    out.push({ lo, hi, depth, side });
    if (hi - lo <= threshold) return;
    const mid = (lo + hi) >> 1;
    walk(lo, mid, depth + 1, "forked");
    walk(mid, hi, depth + 1, "computed");
  };
  walk(0, N, 0, "root");
  return out;
}

const W = 340;
const LEVEL = 22;

/** compute() on 16 elements: what gets forked, what runs in place, and how the threshold sets the leaf count. */
export function SplitTree() {
  const [threshold, setThreshold] = useState("4");
  const nodes = tree(Number(threshold));
  const depth = Math.max(...nodes.map((n) => n.depth));
  const H = (depth + 1) * LEVEL + 6;
  const x = (i: number) => 4 + (i / N) * (W - 8);
  const leaves = nodes.filter((n) => n.hi - n.lo <= Number(threshold)).length;
  return (
    <SimFrame
      label="The split tree"
      meta={`${nodes.length} tasks · ${leaves} leaves`}
      controls={
        <OptionPicker
          label="Threshold (elements summed sequentially)"
          options={["1", "2", "4", "8", "16"].map((v) => ({ value: v, label: v }))}
          value={threshold}
          onChange={setThreshold}
        />
      }
      footnote="Dashed: fork()ed onto the deque (stealable). Solid: computed in place by the same thread. Shaded: a leaf, summed in a plain loop."
    >
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-3 block w-full" role="img" aria-label={`Threshold ${threshold}: ${nodes.length} tasks, ${leaves} leaves.`}>
        {nodes.map((n) => {
          const leaf = n.hi - n.lo <= Number(threshold);
          const y = 3 + n.depth * LEVEL;
          return (
            <g key={`${n.lo}-${n.hi}`}>
              <rect
                x={x(n.lo) + 1}
                y={y}
                width={x(n.hi) - x(n.lo) - 2}
                height={LEVEL - 6}
                rx={3}
                fill={leaf ? "color-mix(in oklab, var(--flow-primary) 22%, transparent)" : "var(--card)"}
                stroke={n.side === "forked" ? "var(--flow-side)" : "var(--flow-primary)"}
                strokeDasharray={n.side === "forked" ? "3 2" : undefined}
              />
              {x(n.hi) - x(n.lo) > 26 && (
                <text x={(x(n.lo) + x(n.hi)) / 2} y={y + 11} textAnchor="middle" className="fill-foreground font-mono text-[7px]">
                  [{n.lo},{n.hi})
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </SimFrame>
  );
}

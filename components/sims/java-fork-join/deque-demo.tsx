"use client";

import { useRef } from "react";
import { entityColour } from "@/components/viz/palette";
import { SimFrame } from "@/components/viz/sim-frame";
import { StepPlayer, useStepPlayer } from "@/components/viz/step-player";

type Frame = {
  /** Deque contents, base first. */
  w0: string[];
  w1: string[];
  w0Does: string;
  w1Does: string;
  /** Which end of which deque the step touched. */
  mark?: { who: "w0" | "w1"; end: "top" | "base" };
  note: string;
};

/** w0 sums [0, 1M) with threshold 125k; w1 starts idle. A hand-written sequence that follows the javadoc's rules. */
const FRAMES: Frame[] = [
  { w0: [], w1: [], w0Does: "compute [0,1M)", w1Does: "idle", note: "w0 runs the root task. w1 has nothing to do and nothing to steal yet." },
  { w0: ["[0,500k)"], w1: [], w0Does: "compute [500k,1M)", w1Does: "idle", mark: { who: "w0", end: "top" }, note: "Too big: w0 fork()s the left half, pushing it on the top of its own deque, and carries on with the right half itself." },
  { w0: ["[0,500k)", "[500k,750k)"], w1: [], w0Does: "compute [750k,1M)", w1Does: "idle", mark: { who: "w0", end: "top" }, note: "Still too big: another push on the top. The oldest, biggest piece is at the base." },
  { w0: ["[500k,750k)"], w1: [], w0Does: "compute [750k,1M)", w1Does: "compute [0,500k)", mark: { who: "w0", end: "base" }, note: "w1 wakes and steals from the base: it gets [0,500k), half the whole job, in one steal. Owner and thief work at opposite ends, so they rarely collide." },
  { w0: ["[500k,750k)", "[750k,875k)"], w1: ["[0,250k)"], w0Does: "sum [875k,1M)", w1Does: "compute [250k,500k)", mark: { who: "w1", end: "top" }, note: "Both keep splitting into their own deques. w0’s right piece is now ≤ the threshold, so it sums it in a plain loop." },
  { w0: ["[500k,750k)"], w1: ["[0,250k)", "[250k,375k)"], w0Does: "join → sum [750k,875k)", w1Does: "sum [375k,500k)", mark: { who: "w0", end: "top" }, note: "w0 join()s its newest fork. It is still on top of w0’s deque, so w0 pops it and runs it itself: last in, first out." },
  { w0: [], w1: ["[0,250k)", "[250k,375k)"], w0Does: "join → compute [500k,750k)", w1Does: "sum [375k,500k)", mark: { who: "w0", end: "top" }, note: "Same again for [500k,750k): popped from the top, run by the owner. No other thread was involved." },
  { w0: [], w1: ["[250k,375k)"], w0Does: "join [0,500k): help [0,250k)", w1Does: "join → sum [250k,375k)", mark: { who: "w1", end: "base" }, note: "Last, w0 must join [0,500k), which w1 stole. Rather than just block, w0 helps: it takes [0,250k), a subtask of the stolen task, from the base of w1’s deque. w1 pops its own top." },
  { w0: [], w1: [], w0Does: "done: 1M summed", w1Does: "done", note: "Both halves are complete; w0 adds the partial sums. Nothing waited on a lock, and join() kept the joining thread busy." },
];

const W = 340;
const H = 92;
const CELL_W = 58;

/** One worker's deque, step by step: push and pop at the top by its owner, steal at the base by another worker. */
export function DequeDemo() {
  const ref = useRef<HTMLDivElement>(null);
  const player = useStepPlayer(FRAMES.length - 1, { target: ref, initialStep: 0, intervalMs: 2200 });
  const f = FRAMES[player.step];

  const row = (who: "w0" | "w1", y: number, items: string[], does: string, colour: string) => (
    <g>
      <rect x={2} y={y} width={6} height={22} rx={1.5} fill={colour} />
      <text x={12} y={y + 9} className="fill-foreground font-mono text-[8px]">
        {who}
      </text>
      <text x={12} y={y + 19} className="fill-muted-foreground font-mono text-[6.5px]">
        {does}
      </text>
      <text x={112} y={y - 3} className="fill-muted-foreground font-mono text-[6px]">
        base (thieves steal here)
      </text>
      <text x={W - 4} y={y - 3} textAnchor="end" className="fill-muted-foreground font-mono text-[6px]">
        top (owner pushes / pops)
      </text>
      <rect x={110} y={y} width={W - 114} height={22} rx={4} fill="none" stroke="var(--border)" />
      {items.map((label, i) => (
        <g key={label}>
          <rect x={114 + i * (CELL_W + 3)} y={y + 3} width={CELL_W} height={16} rx={3} fill="var(--card)" stroke="var(--flow-primary)" />
          <text x={114 + i * (CELL_W + 3) + CELL_W / 2} y={y + 13.5} textAnchor="middle" className="fill-foreground font-mono text-[7px]">
            {label}
          </text>
        </g>
      ))}
      {f.mark?.who === who && (
        <rect
          x={f.mark.end === "base" ? 110 : W - 10}
          y={y}
          width={6}
          height={22}
          rx={2}
          fill={f.mark.end === "base" ? "var(--flow-side)" : "var(--flow-success)"}
        />
      )}
    </g>
  );

  return (
    <SimFrame ref={ref} label="One worker’s deque" controls={<StepPlayer player={player} />} footnote="Illustrative sequence (threshold 125k). Orange marks a steal at the base, green a push or pop at the top.">
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-3 block w-full" role="img" aria-label={`w0 deque: ${f.w0.join(", ") || "empty"}; w1 deque: ${f.w1.join(", ") || "empty"}. ${f.note}`}>
        {row("w0", 12, f.w0, f.w0Does, entityColour(0))}
        {row("w1", 60, f.w1, f.w1Does, entityColour(1))}
      </svg>
      <p className="mt-2 min-h-[4.5rem] rounded-lg bg-muted px-2.5 py-2 text-xs leading-5" aria-live="polite">
        {f.note}
      </p>
    </SimFrame>
  );
}

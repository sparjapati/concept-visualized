"use client";

import { useId, useState } from "react";
import { Slider } from "@/components/ui/slider";
import { singleValue } from "@/components/ui/slider-value";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { ENSEMBLE_SIZES, split } from "@/lib/sim/zookeeper";
import { cn } from "@/lib/utils";

/** A ZooKeeper ensemble cut in two by a network partition: which side, if any, keeps a quorum. */
export function QuorumSplit() {
  const [size, setSize] = useState(5);
  const [left, setLeft] = useState(3);
  const sliderId = useId();
  const l = Math.min(left, size);
  const r = split(size, l);
  const noOne = !r.writable[0] && !r.writable[1];

  return (
    <SimFrame
      label="Splitting the ensemble"
      meta={`quorum ${r.quorum} of ${size}`}
      controls={
        <>
          <OptionPicker
            label="Ensemble size"
            options={ENSEMBLE_SIZES.map((n) => ({ value: String(n), label: String(n) }))}
            value={String(size)}
            onChange={(v) => setSize(Number(v))}
          />
          <div className="flex items-center gap-3 text-sm">
            <span id={sliderId} className="shrink-0 font-medium">
              Servers on the left
            </span>
            <Slider
              aria-labelledby={sliderId}
              aria-valuetext={`${l} of ${size} on the left`}
              className="min-w-16 flex-1"
              min={0}
              max={size}
              step={1}
              value={l}
              onValueChange={(v) => setLeft(singleValue(v))}
            />
            <span className="w-10 shrink-0 text-right font-mono text-xs tabular-nums" aria-hidden>
              {l} | {size - l}
            </span>
          </div>
        </>
      }
      footnote={`Quorum is more than half: ${r.quorum} of ${size}. The ensemble survives ${r.tolerates} failed server${r.tolerates === 1 ? "" : "s"}.`}
    >
      <div className="mt-3 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-stretch gap-2">
        {[0, 1].map((side) => (
          <div
            key={side}
            className={cn(
              "rounded-lg border p-2",
              side === 1 && "col-start-3",
              r.writable[side] ? "border-flow-success/50 bg-flow-success/10" : "border-flow-failure/40 bg-flow-failure/5",
            )}
          >
            <div className="flex flex-wrap gap-1">
              {Array.from({ length: r.sides[side] }, (_, i) => (
                <span key={i} className={cn("size-4 rounded-full border", r.writable[side] ? "border-flow-success bg-flow-success/30" : "border-flow-failure/60 bg-flow-failure/10")} />
              ))}
              {r.sides[side] === 0 && <span className="text-xs text-muted-foreground">no servers</span>}
            </div>
            <p className="mt-1.5 text-xs font-medium">{r.writable[side] ? "Has quorum: elects a leader, accepts writes" : "No quorum: refuses writes"}</p>
          </div>
        ))}
        <span className="col-start-2 row-start-1 w-0.5 self-stretch bg-flow-failure/70" aria-hidden />
      </div>
      <p className="mt-2 text-sm text-pretty" aria-live="polite">
        {l === 0 || l === size
          ? `All ${size} servers can still reach each other: no partition, so the ensemble keeps its quorum and carries on.`
          : noOne
            ? `Neither side has ${r.quorum}, so the whole ensemble stops accepting writes. That’s why even sizes are a poor choice: ${size} servers tolerate no more failures than ${size - 1}.`
            : `Only the side with ${r.quorum} or more can elect a leader. Two disjoint groups can’t both hold more than half, so split brain is impossible; the other side stops rather than guess.`}
      </p>
    </SimFrame>
  );
}

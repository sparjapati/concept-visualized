"use client";

import { useRef, useState } from "react";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { StepPlayer, useStepPlayer } from "@/components/viz/step-player";
import {
  EVICTION_CAPACITY,
  EVICTION_POLICIES,
  EVICTION_TRACE,
  simulateEviction,
  type EvictionPolicy,
  type Slot,
} from "@/lib/sim/caching";
import { cn } from "@/lib/utils";

const LABELS: Record<EvictionPolicy, string> = { lru: "LRU", lfu: "LFU", fifo: "FIFO" };

const RULE: Record<EvictionPolicy, string> = {
  lru: "evicts what hasn’t been touched for longest",
  lfu: "evicts what has been used least often overall",
  fifo: "evicts whatever went in first, however much it’s used",
};

/** What each policy looks at for a slot. */
function stat(policy: EvictionPolicy, s: Slot): string {
  if (policy === "lru") return `last used #${s.lastUsed + 1}`;
  if (policy === "lfu") return `used ${s.uses}×`;
  return `in at #${s.inserted + 1}`;
}

/** The same reads through a three-slot cache under LRU, LFU or FIFO. */
export function Eviction() {
  const [policy, setPolicy] = useState<EvictionPolicy>("lru");
  const ref = useRef<HTMLDivElement>(null);
  const steps = simulateEviction(policy);
  const player = useStepPlayer(steps.length, { sequence: policy, intervalMs: 1100, initialStep: 0, target: ref });
  const current = player.step > 0 ? steps[player.step - 1] : null;
  const slots = current?.slots ?? [];

  return (
    <SimFrame
      ref={ref}
      label={`A cache with ${EVICTION_CAPACITY} slots`}
      meta={`${LABELS[policy]}: ${current?.hits ?? 0} hits`}
      controls={
        <>
          <OptionPicker
            label="Policy"
            options={EVICTION_POLICIES.map((p) => ({ value: p, label: LABELS[p] }))}
            value={policy}
            onChange={setPolicy}
          />
          <StepPlayer player={player} label="Read" />
        </>
      }
      footnote={`A is read again and again; E, F and G are a one-off scan. ${LABELS[policy]} ${RULE[policy]}.`}
    >
      <ol className="mt-3 flex flex-wrap gap-1 font-mono text-xs" aria-label="Reads, in order">
        {EVICTION_TRACE.map((key, i) => {
          const done = i < player.step;
          const s = steps[i];
          return (
            <li
              key={i}
              className={cn(
                "flex size-7 items-center justify-center rounded border",
                !done && "border-dashed text-muted-foreground",
                done && (s.hit ? "border-flow-success/60 bg-flow-success/10 text-flow-success" : "border-flow-side/60 bg-flow-side/10 text-flow-side"),
                i === player.step - 1 && "ring-2 ring-flow-primary/50",
              )}
            >
              {key}
              {done && <span className="sr-only">{s.hit ? " hit" : " miss"}</span>}
            </li>
          );
        })}
      </ol>
      <ul className="mt-3 grid grid-cols-3 gap-2">
        {Array.from({ length: EVICTION_CAPACITY }, (_, i) => {
          const s = slots[i];
          return (
            <li key={i} className={cn("rounded-lg border p-2 text-center", !s && "border-dashed")}>
              <p className="font-mono text-lg leading-6">{s?.key ?? "·"}</p>
              <p className="text-[11px] text-muted-foreground">{s ? stat(policy, s) : "empty"}</p>
            </li>
          );
        })}
      </ul>
      <p className="mt-3 min-h-10 text-sm text-pretty" aria-live="polite">
        {current === null
          ? "Press Play, or step through the reads."
          : current.hit
            ? `Read ${current.key}: a hit.`
            : current.evicted
              ? `Read ${current.key}: a miss, and the cache is full, so ${LABELS[policy]} evicts ${current.evicted}.`
              : `Read ${current.key}: a miss; it goes into a free slot.`}
      </p>
    </SimFrame>
  );
}

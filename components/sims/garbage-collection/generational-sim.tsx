"use client";

import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { singleValue } from "@/components/ui/slider-value";
import { Legend } from "@/components/viz/legend";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import {
  DEFAULT_TENURING,
  MAX_TENURING,
  allocate,
  countIn,
  fullGc,
  isLive,
  minorGc,
  newHeap,
  setTenuring,
  type HeapState,
  type Region,
  type YoungSize,
} from "@/lib/sim/garbage-collection";
import { cn } from "@/lib/utils";

const SIZES: { value: YoungSize; label: string }[] = [
  { value: "small", label: "Small young gen" },
  { value: "medium", label: "Medium" },
  { value: "large", label: "Large" },
];

function Space({ label, region, state, slots, cols }: { label: string; region: Region; state: HeapState; slots: number; cols: number }) {
  const objects = state.objects.filter((o) => o.region === region);
  return (
    <div>
      <p className="mb-1 flex justify-between font-mono text-[10px] tracking-wider text-muted-foreground uppercase">
        <span>{label}</span>
        <span className="tabular-nums">
          {objects.length} / {slots}
        </span>
      </p>
      <div className="grid gap-0.5" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }} role="img" aria-label={`${label}: ${objects.length} of ${slots} slots used, ${objects.filter((o) => !isLive(o, state.clock)).length} of them garbage`}>
        {Array.from({ length: slots }, (_, i) => {
          const o = objects[i];
          const live = o ? isLive(o, state.clock) : false;
          return (
            <span
              key={i}
              className={cn(
                "flex h-4 items-center justify-center rounded-[3px] border font-mono text-[9px] leading-none transition-colors motion-reduce:transition-none",
                !o && "border-border bg-background",
                o && live && "border-flow-primary/60 bg-flow-primary/25",
                o && !live && "border-dashed border-flow-failure/60 bg-flow-failure/15",
              )}
            >
              {o && region !== "eden" ? o.age : ""}
            </span>
          );
        })}
      </div>
    </div>
  );
}

/** Eden, a survivor space and the old generation: allocate, collect, and watch objects age into Old. */
export function GenerationalSim() {
  const [young, setYoung] = useState<YoungSize>("medium");
  const [state, setState] = useState<HeapState>(() => newHeap("medium", DEFAULT_TENURING));
  const sliderId = useId();
  const { stats, config } = state;
  const garbage = state.objects.filter((o) => !isLive(o, state.clock)).length;

  const restart = (size: YoungSize) => {
    setYoung(size);
    setState(newHeap(size, state.config.tenuring));
  };

  return (
    <SimFrame
      label="Aging through the generations"
      meta={`${state.clock} objects allocated`}
      controls={
        <>
          <OptionPicker label="Young generation size (restarts the heap)" options={SIZES} value={young} onChange={restart} />
          <div className="flex items-center gap-3 text-sm">
            <span id={sliderId} className="shrink-0 font-medium">
              Promote at age
            </span>
            <Slider
              aria-labelledby={sliderId}
              className="min-w-16 flex-1"
              min={1}
              max={MAX_TENURING}
              step={1}
              value={config.tenuring}
              onValueChange={(v) => setState((s) => setTenuring(s, singleValue(v)))}
            />
            <span className="w-6 shrink-0 text-right font-mono text-xs tabular-nums" aria-hidden>
              {config.tenuring}
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" disabled={state.oom} onClick={() => setState((s) => allocate(s, 10))}>
              Allocate 10
            </Button>
            <Button variant="outline" size="sm" disabled={state.oom} onClick={() => setState((s) => allocate(s, 500))}>
              Allocate 500
            </Button>
            <Button variant="outline" size="sm" disabled={state.oom || state.objects.length === 0} onClick={() => setState(minorGc)}>
              Minor GC
            </Button>
            <Button variant="outline" size="sm" disabled={state.oom || state.objects.length === 0} onClick={() => setState(fullGc)}>
              Full GC
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setState(newHeap(young, config.tenuring))}>
              Reset
            </Button>
          </div>
        </>
      }
      footnote="Slots are scaled down: a real Eden holds millions of objects, and a real tenuring age goes up to 15. Lifetimes are a fixed mix: 80% die within 4 allocations, 15% last 20 to 40, 5% last 150 or more."
    >
      <div className="mt-3 space-y-2.5">
        <Space label="Eden" region="eden" state={state} slots={config.edenSlots} cols={12} />
        <Space label="Survivor (number = age)" region="survivor" state={state} slots={config.survivorSlots} cols={12} />
        <Space label="Old generation (number = age)" region="old" state={state} slots={config.oldSlots} cols={12} />
      </div>
      <Legend
        className="mt-2"
        items={[
          { label: "in use", colour: "var(--flow-primary)", shape: "square" },
          { label: `garbage (${garbage}), not yet collected`, colour: "var(--flow-failure)", shape: "square" },
        ]}
      />
      <dl className="mt-3 grid grid-cols-3 gap-2 text-center" aria-live="polite">
        {[
          ["Minor GCs", stats.minor],
          ["Full GCs", stats.full],
          ["Promoted by age", stats.promoted],
          ["Promoted early", stats.prematurelyPromoted],
          ["Total pause work", stats.pauseWork],
          ["Worst pause", stats.worstPause],
        ].map(([label, value]) => (
          <div key={label} className="rounded-lg border px-1 py-1.5">
            <dd className="font-mono text-base font-medium tabular-nums">{value}</dd>
            <dt className="text-[10px] leading-3 text-muted-foreground">{label}</dt>
          </div>
        ))}
      </dl>
      <p className="mt-2 min-h-10 text-xs leading-5 text-muted-foreground" aria-live="polite">
        {state.oom ? "OutOfMemoryError: the old generation is full of live objects." : (state.log.at(-1) ?? "Allocate some objects: Eden fills, then a minor GC copies the survivors out.")}{" "}
        {countIn(state, "old") > 0 && !state.oom ? `Old holds ${countIn(state, "old")}.` : ""}
      </p>
    </SimFrame>
  );
}

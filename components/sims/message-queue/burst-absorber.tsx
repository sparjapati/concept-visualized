"use client";

import { useId, useState } from "react";
import { Slider } from "@/components/ui/slider";
import { singleValue } from "@/components/ui/slider-value";
import { SimFrame } from "@/components/viz/sim-frame";
import { BASE_RATE, BURST_RATE, BURST_SECONDS, HORIZON_SECONDS, WORKER_COUNTS, WORKER_RATE, burst } from "@/lib/sim/message-queue-vs-pubsub";
import { cn } from "@/lib/utils";

const fmt = (n: number) => Math.round(n).toLocaleString("en-IN");
/** Fixed y-axis: the deepest backlog any worker count reaches, so bars compare across the slider. */
const Y_MAX = Math.max(...WORKER_COUNTS.map((w) => burst(w).peak));

/** A 10-second burst into a queue: how deep it gets and how long it takes to drain, for a given number of workers. */
export function BurstAbsorber() {
  const [index, setIndex] = useState(2);
  const sliderId = useId();
  const workers = WORKER_COUNTS[index];
  const r = burst(workers);

  return (
    <SimFrame
      label="A queue absorbing a burst"
      meta={`${fmt(r.capacity)} orders/s capacity`}
      controls={
        <div className="flex items-center gap-3 text-sm">
          <span id={sliderId} className="shrink-0 font-medium">
            Workers
          </span>
          <Slider
            aria-labelledby={sliderId}
            aria-valuetext={`${workers} workers`}
            className="min-w-16 flex-1"
            min={0}
            max={WORKER_COUNTS.length - 1}
            step={1}
            value={index}
            onValueChange={(v) => setIndex(singleValue(v))}
          />
          <span className="w-6 shrink-0 text-right font-mono text-xs tabular-nums" aria-hidden>
            {workers}
          </span>
        </div>
      }
      footnote={`${fmt(BURST_RATE)} orders/s for ${BURST_SECONDS} s, then ${BASE_RATE}/s. Each worker handles ${WORKER_RATE}/s. Bars: orders waiting at the end of each second.`}
    >
      <div className="mt-3 grid grid-cols-3 gap-2">
        {[
          { label: "Peak backlog", value: fmt(r.peak) },
          { label: "Longest wait", value: r.peak === 0 ? "none" : `${Math.round(r.worstWaitSeconds)} s` },
          { label: "Empty again", value: r.peak === 0 ? "never backed up" : r.drainedAt === null ? `after ${HORIZON_SECONDS} s` : `at ${r.drainedAt} s` },
        ].map((t) => (
          <div key={t.label} className="rounded-lg border px-2 py-1.5">
            <p className="text-[10px] leading-3 text-muted-foreground">{t.label}</p>
            <p className="mt-0.5 font-mono text-sm tabular-nums">{t.value}</p>
          </div>
        ))}
      </div>

      <div
        className="mt-3 flex h-28 items-end gap-px border-b"
        role="img"
        aria-label={`Backlog over ${HORIZON_SECONDS} seconds, peaking at ${fmt(r.peak)} orders.`}
      >
        {r.depth.map((d, s) => (
          <span
            key={s}
            className={cn("flex-1 rounded-t-[1px] transition-[height] motion-reduce:transition-none", s < BURST_SECONDS ? "bg-flow-side/70" : "bg-flow-primary/60")}
            style={{ height: `${(d / Y_MAX) * 100}%` }}
          />
        ))}
      </div>
      <div className="relative mt-1 h-3 font-mono text-[9px] text-muted-foreground">
        <span className="absolute left-0">0 s</span>
        <span className="absolute border-l border-muted-foreground/60 pl-1" style={{ left: `${(BURST_SECONDS / HORIZON_SECONDS) * 100}%` }}>
          burst ends, {BURST_SECONDS} s
        </span>
        <span className="absolute right-0">{HORIZON_SECONDS} s</span>
      </div>

      <p className="mt-2 text-sm text-pretty" aria-live="polite">
        {r.peak === 0
          ? "Enough workers to take the burst as it comes: nothing waits. That capacity sits idle the rest of the time."
          : r.drainedAt === null
            ? `Nothing is dropped, but at ${fmt(r.capacity)}/s against a ${fmt(BASE_RATE)}/s baseline, the backlog is still draining a minute later.`
            : `Nothing is dropped: the queue holds ${fmt(r.peak)} orders and drains by ${r.drainedAt} s. The price is latency: the last order of the burst waits about ${Math.round(r.worstWaitSeconds)} s.`}
      </p>
    </SimFrame>
  );
}

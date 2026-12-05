"use client";

import { useState } from "react";
import { Legend } from "@/components/viz/legend";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { entityColour } from "@/components/viz/palette";
import { COLLECTORS, RELATIVE_THROUGHPUT, worstPauseMs, type Collector } from "@/lib/sim/garbage-collection";

const NAMES: Record<Collector, string> = { serial: "Serial", parallel: "Parallel", g1: "G1", zgc: "ZGC" };
const LIVE_GB = ["0.25", "1", "4", "16", "64", "256"] as const;
const CORES = ["2", "8", "32"] as const;
const MAX_MS = 300_000;

function formatMs(ms: number): string {
  if (ms < 1000) return `${ms < 10 ? ms.toFixed(1) : Math.round(ms)} ms`;
  return `${(ms / 1000).toFixed(ms < 10_000 ? 1 : 0)} s`;
}

/** How long each collector can stop the application, against how much throughput it gives up. */
export function CollectorSim() {
  const [live, setLive] = useState<(typeof LIVE_GB)[number]>("16");
  const [cores, setCores] = useState<(typeof CORES)[number]>("8");
  const pauses = COLLECTORS.map((c) => worstPauseMs(c, Number(live), Number(cores)));
  const scale = (ms: number) => Math.max(4, (Math.log10(ms * 10) / Math.log10(MAX_MS * 10)) * 100);

  return (
    <SimFrame
      label="Pause versus throughput"
      meta="illustrative model"
      controls={
        <>
          <OptionPicker label="Live data on the heap" options={LIVE_GB.map((g) => ({ value: g, label: `${g} GB` }))} value={live} onChange={setLive} />
          <OptionPicker label="CPU cores" options={CORES.map((c) => ({ value: c, label: c }))} value={cores} onChange={setCores} />
        </>
      }
      footnote="Order-of-magnitude model, not a benchmark: single-thread copying at about 1 s per GB of live data, parallel threads at 70% efficiency, G1 capped by its 200 ms pause goal, ZGC at about 1 ms whatever the heap. Pause bars are on a log scale. Throughput is rough, relative to Parallel = 100; measure your own workload."
    >
      <ul className="mt-3 space-y-3" aria-live="polite">
        {COLLECTORS.map((c, i) => (
          <li key={c}>
            <div className="flex items-baseline justify-between gap-2 text-sm">
              <span className="font-medium">{NAMES[c]}</span>
              <span className="font-mono text-xs tabular-nums">
                longest pause {formatMs(pauses[i])} · throughput ~{RELATIVE_THROUGHPUT[c]}
              </span>
            </div>
            <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-muted" role="img" aria-label={`${NAMES[c]} longest pause ${formatMs(pauses[i])}`}>
              <div className="h-full rounded-full transition-[width] motion-reduce:transition-none" style={{ width: `${scale(pauses[i])}%`, backgroundColor: entityColour(i) }} />
            </div>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted" role="img" aria-label={`${NAMES[c]} relative throughput ${RELATIVE_THROUGHPUT[c]}`}>
              <div className="h-full rounded-full bg-flow-success/60" style={{ width: `${RELATIVE_THROUGHPUT[c]}%` }} />
            </div>
          </li>
        ))}
      </ul>
      <Legend
        className="mt-3"
        items={[
          { label: "longest pause (log scale)", colour: "var(--entity-1)", shape: "square" },
          { label: "throughput, Parallel = 100", colour: "var(--flow-success)", shape: "square" },
        ]}
      />
    </SimFrame>
  );
}

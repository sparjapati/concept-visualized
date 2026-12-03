"use client";

import { useId, useState } from "react";
import { Slider } from "@/components/ui/slider";
import { singleValue } from "@/components/ui/slider-value";
import { SimFrame } from "@/components/viz/sim-frame";
import { BOX_GB, DATASET_GB, cowPeakGb } from "@/lib/sim/redis-persistence";
import { cn } from "@/lib/utils";

/** Memory during a BGSAVE: the shared dataset plus every page the parent copied by writing to it. */
export function CowMemory() {
  const [touchedPct, setTouchedPct] = useState(20);
  const sliderId = useId();
  const { peakGb, copiedGb, oom } = cowPeakGb(touchedPct / 100);
  const scale = 2 * DATASET_GB;
  const pct = (gb: number) => `${(gb / scale) * 100}%`;

  return (
    <SimFrame
      label="Memory during a snapshot"
      meta={`${+peakGb.toFixed(1)} GB of ${BOX_GB} GB`}
      controls={
        <div className="flex items-center gap-3 text-sm">
          <span id={sliderId} className="shrink-0 font-medium">
            Pages written during the save
          </span>
          <Slider
            aria-labelledby={sliderId}
            className="min-w-16 flex-1"
            min={0}
            max={100}
            step={5}
            value={touchedPct}
            onValueChange={(v) => setTouchedPct(singleValue(v))}
          />
          <span className="w-10 shrink-0 font-mono text-xs tabular-nums" aria-hidden>
            {touchedPct}%
          </span>
        </div>
      }
      footnote={`An ${DATASET_GB} GB dataset on a ${BOX_GB} GB box. Parent and child share every page until the parent writes to one, which copies it.`}
    >
      <div className="relative mt-4 h-8 rounded-sm bg-muted/40" role="img" aria-label={`Peak memory ${peakGb.toFixed(1)} GB; the box has ${BOX_GB} GB.`}>
        <span className="absolute inset-y-0 left-0 flex items-center rounded-l-sm bg-flow-primary/60 pl-1.5 font-mono text-[10px] text-background" style={{ width: pct(DATASET_GB) }}>
          shared {DATASET_GB} GB
        </span>
        {copiedGb > 0 && (
          <span
            className={cn("absolute inset-y-0 rounded-r-sm", oom ? "bg-flow-failure/70" : "bg-flow-side/70")}
            style={{ left: pct(DATASET_GB), width: pct(copiedGb) }}
          />
        )}
        <span className="absolute -inset-y-1 w-0.5 bg-foreground" style={{ left: pct(BOX_GB) }} aria-hidden />
      </div>
      <div className="relative mt-1 h-4 font-mono text-[9px] text-muted-foreground">
        <span className="absolute left-0">0</span>
        <span className="absolute -translate-x-1/2" style={{ left: pct(BOX_GB) }}>
          box: {BOX_GB} GB
        </span>
        <span className="absolute right-0">{scale} GB</span>
      </div>
      <p className={cn("mt-2 rounded-lg border px-2.5 py-1.5 text-sm", oom ? "border-flow-failure/50 bg-flow-failure/10" : "border-border")} aria-live="polite">
        {oom
          ? `Copies add ${+copiedGb.toFixed(1)} GB: the box runs out of memory mid-snapshot, the classic way Redis gets OOM-killed during a BGSAVE.`
          : copiedGb === 0
            ? "Nothing written during the save: the snapshot costs almost no extra memory."
            : `Copies add ${+copiedGb.toFixed(1)} GB. It fits, with ${+(BOX_GB - peakGb).toFixed(1)} GB to spare.`}
      </p>
    </SimFrame>
  );
}

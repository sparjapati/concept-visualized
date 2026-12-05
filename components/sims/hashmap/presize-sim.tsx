"use client";

import { useId, useState } from "react";
import { Slider } from "@/components/ui/slider";
import { singleValue } from "@/components/ui/slider-value";
import { SimFrame } from "@/components/viz/sim-frame";
import { capacityFor, entriesCopied, finalCapacity, resizesToHold } from "@/lib/sim/hashmap";

/** Growing a default HashMap to n entries versus sizing it up front with HashMap.newHashMap(n). */
export function PresizeSim() {
  const [n, setN] = useState(1000);
  const labelId = useId();
  const sized = capacityFor(n);
  const rows = [
    { name: "HashMap()", cap: finalCapacity(n, 16), resizes: resizesToHold(n, 16), copied: entriesCopied(n, 16) },
    { name: `HashMap.newHashMap(${n})`, cap: sized, resizes: resizesToHold(n, sized), copied: entriesCopied(n, sized) },
  ];

  return (
    <SimFrame
      label="Sizing a map up front"
      meta={`${n} entries`}
      controls={
        <div className="flex items-center gap-3 text-sm">
          <span id={labelId} className="shrink-0 font-medium">
            Entries to store
          </span>
          <Slider
            aria-labelledby={labelId}
            className="min-w-16 flex-1"
            min={1}
            max={5000}
            step={1}
            value={n}
            onValueChange={(v) => setN(singleValue(v))}
          />
        </div>
      }
      footnote="“Entries copied” counts every entry moved into a bigger table while growing, summed over all resizes."
    >
      <div className="mt-3 grid gap-2 sm:grid-cols-2" aria-live="polite">
        {rows.map((r, i) => (
          <div key={r.name} className={i === 1 ? "rounded-lg border border-flow-success/50 bg-flow-success/10 p-3" : "rounded-lg border p-3"}>
            <p className="font-mono text-xs font-medium">{r.name}</p>
            <dl className="mt-1.5 space-y-0.5 text-sm">
              <div className="flex justify-between gap-2">
                <dt className="text-muted-foreground">Final buckets</dt>
                <dd className="font-mono tabular-nums">{r.cap}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-muted-foreground">Resizes</dt>
                <dd className="font-mono tabular-nums">{r.resizes}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-muted-foreground">Entries copied</dt>
                <dd className="font-mono tabular-nums">{r.copied}</dd>
              </div>
            </dl>
          </div>
        ))}
      </div>
    </SimFrame>
  );
}

"use client";

import { useId, useState } from "react";
import { Slider } from "@/components/ui/slider";
import { singleValue } from "@/components/ui/slider-value";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { AVAILABILITIES, MAX_CHAIN, chainAvailability, formatMinutes } from "@/lib/sim/monolith-vs-microservices";
import { cn } from "@/lib/utils";

const pct = (a: number) => `${+(a * 100).toFixed(a > 0.999 ? 3 : 2)}%`;

/** How availability compounds when one request needs several services, synchronously, in a chain. */
export function AvailabilityChain() {
  const [services, setServices] = useState(5);
  const [each, setEach] = useState<number>(0.999);
  const sliderId = useId();
  const r = chainAvailability(services, each);

  return (
    <SimFrame
      label="Availability compounds"
      meta={`${services} service${services === 1 ? "" : "s"} in the chain`}
      controls={
        <>
          <div className="flex items-center gap-3 text-sm">
            <span id={sliderId} className="shrink-0 font-medium">
              Services the request needs
            </span>
            <Slider
              aria-labelledby={sliderId}
              aria-valuetext={`${services} services`}
              className="min-w-16 flex-1"
              min={1}
              max={MAX_CHAIN}
              step={1}
              value={services}
              onValueChange={(v) => setServices(singleValue(v))}
            />
            <span className="w-6 shrink-0 text-right font-mono text-xs tabular-nums" aria-hidden>
              {services}
            </span>
          </div>
          <OptionPicker
            label="Each service is up"
            options={AVAILABILITIES.map((a) => ({ value: String(a), label: pct(a) }))}
            value={String(each)}
            onChange={(v) => setEach(Number(v))}
          />
        </>
      }
      footnote="Assumes failures are independent and every call is synchronous. A 30-day month."
    >
      <div className="mt-3 flex items-center gap-1" aria-hidden>
        {Array.from({ length: MAX_CHAIN }, (_, i) => (
          <span
            key={i}
            className={cn(
              "h-6 flex-1 rounded border transition-colors motion-reduce:transition-none",
              i < services ? "border-flow-primary/60 bg-flow-primary/15" : "border-dashed border-border",
            )}
          />
        ))}
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2">
        <div className="rounded-lg border px-2 py-1.5">
          <p className="text-[10px] leading-3 text-muted-foreground">One service</p>
          <p className="mt-0.5 font-mono text-sm tabular-nums">{pct(each)}</p>
          <p className="text-[11px] text-muted-foreground">down {formatMinutes(r.singleDowntimeMinutes)} a month</p>
        </div>
        <div className={cn("rounded-lg border px-2 py-1.5", services > 1 && "border-flow-side/50 bg-flow-side/10")}>
          <p className="text-[10px] leading-3 text-muted-foreground">The whole request</p>
          <p className="mt-0.5 font-mono text-sm tabular-nums">{pct(r.availability)}</p>
          <p className="text-[11px] text-muted-foreground">fails {formatMinutes(r.downtimeMinutes)} a month</p>
        </div>
      </div>

      <p className="mt-2 text-sm text-pretty" aria-live="polite">
        {services === 1
          ? "One service: the request is exactly as available as it is."
          : `The request needs all ${services} to be up at once, so it fails about ${services}× as often as any one of them. Each synchronous dependency you remove, or make asynchronous, takes a factor out.`}
      </p>
    </SimFrame>
  );
}

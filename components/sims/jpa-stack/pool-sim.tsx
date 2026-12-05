"use client";

import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { singleValue } from "@/components/ui/slider-value";
import { SimFrame } from "@/components/viz/sim-frame";
import { DEFAULT_POOL_SIZE, poolPressure } from "@/lib/sim/jpa-stack";
import { cn } from "@/lib/utils";

const STATE = {
  healthy: { label: "healthy: connections free", bar: "bg-flow-success", card: "border-flow-success/50 bg-flow-success/10" },
  busy: { label: "busy: little headroom", bar: "bg-flow-side", card: "border-flow-side/50 bg-flow-side/10" },
  saturated: { label: "saturated: requests queue, then time out", bar: "bg-flow-failure", card: "border-flow-failure/50 bg-flow-failure/10" },
} as const;

function Row({ label, value, unit, min, max, step, onChange }: { label: string; value: number; unit: string; min: number; max: number; step: number; onChange: (n: number) => void }) {
  const id = useId();
  return (
    <div className="flex items-center gap-3 text-sm">
      <span id={id} className="w-24 shrink-0 font-medium">
        {label}
      </span>
      <Slider aria-labelledby={id} aria-valuetext={`${value} ${unit}`} className="min-w-16 flex-1" min={min} max={max} step={step} value={value} onValueChange={(v) => onChange(singleValue(v))} />
      <span className="w-16 shrink-0 text-right font-mono text-xs tabular-nums" aria-hidden>
        {value} {unit}
      </span>
    </div>
  );
}

/** HikariCP's pool as a ceiling: how long a transaction holds its connection decides how many requests per second it can serve. */
export function PoolSim() {
  const [size, setSize] = useState(DEFAULT_POOL_SIZE);
  const [holdMs, setHoldMs] = useState(50);
  const [rate, setRate] = useState(100);
  const p = poolPressure(size, holdMs, rate);
  const look = STATE[p.state];

  return (
    <SimFrame
      label="How long you hold a connection"
      meta={look.label}
      controls={
        <>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={() => setHoldMs(50)}>
              Tight transaction (50 ms)
            </Button>
            <Button variant="outline" size="sm" onClick={() => setHoldMs(400)}>
              HTTP call inside it (400 ms)
            </Button>
          </div>
          <Row label="Pool size" value={size} unit="conn" min={2} max={30} step={1} onChange={setSize} />
          <Row label="Held per request" value={holdMs} unit="ms" min={10} max={1000} step={10} onChange={setHoldMs} />
          <Row label="Arrivals" value={rate} unit="req/s" min={5} max={300} step={5} onChange={setRate} />
        </>
      }
      footnote={`Capacity = pool size ÷ hold time. HikariCP defaults to ${DEFAULT_POOL_SIZE} connections; a caller that finds none free waits up to connectionTimeout (30 s by default), then fails.`}
    >
      <div className={cn("mt-3 rounded-lg border px-2.5 py-2", look.card)} aria-live="polite">
        <p className="text-sm font-medium">
          The pool can serve {p.capacityPerSec.toFixed(p.capacityPerSec < 10 ? 1 : 0)} req/s; {rate} arrive
        </p>
        <p className="text-xs">
          About {p.inUse.toFixed(1)} of {size} connections busy on average.
        </p>
      </div>
      <div className="mt-2" role="img" aria-label={`Load is ${Math.round(p.utilisation * 100)} percent of capacity`}>
        <div className="h-2 overflow-hidden rounded-full bg-muted">
          <div className={cn("h-full transition-[width] motion-reduce:transition-none", look.bar)} style={{ width: `${Math.min(100, p.utilisation * 100)}%` }} />
        </div>
        <p className="mt-1 text-right font-mono text-[10px] text-muted-foreground">{Math.round(p.utilisation * 100)}% of capacity</p>
      </div>
    </SimFrame>
  );
}

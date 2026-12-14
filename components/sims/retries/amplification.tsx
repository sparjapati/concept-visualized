"use client";

import { useId, useState } from "react";
import { Slider } from "@/components/ui/slider";
import { singleValue } from "@/components/ui/slider-value";
import { FlowChain, type FlowStep } from "@/components/viz/flow-chain";
import { SimFrame } from "@/components/viz/sim-frame";
import { amplification } from "@/lib/sim/retries";
import { cn } from "@/lib/utils";

/** Every layer of a call chain retrying on its own: the attempts multiply down the stack. */
export function Amplification() {
  const [layers, setLayers] = useState(3);
  const [attempts, setAttempts] = useState(3);
  const total = amplification(layers, attempts);
  const steps: FlowStep[] = [
    { label: "User", detail: "1 request" },
    ...Array.from({ length: layers }, (_, i) => ({
      label: `Layer ${i + 1}`,
      detail: `${amplification(i + 1, attempts)} call${amplification(i + 1, attempts) === 1 ? "" : "s"} out`,
      tone: "side" as const,
    })),
    { label: "Database", detail: `${total} call${total === 1 ? "" : "s"} in`, tone: total > 9 ? ("failure" as const) : ("neutral" as const) },
  ];
  return (
    <SimFrame
      label="Retry amplification"
      meta={`${total}× the load`}
      controls={
        <div className="space-y-3">
          <Control label="Layers that retry" value={layers} min={1} max={5} onChange={setLayers} />
          <Control label="Attempts per layer" value={attempts} min={1} max={5} onChange={setAttempts} />
        </div>
      }
      footnote="Worst case, when the database is down: every layer makes all its attempts, and each attempt of the layer above starts a full set below. Attempts include the first call."
    >
      <FlowChain className="mt-3" label={`A user request through ${layers} retrying layers to the database`} steps={steps} />
      <p className={cn("mt-3 font-mono text-sm", total > 9 && "text-flow-failure")}>
        {attempts}
        <sup>{layers}</sup> = {total} calls reach the database for one user request
      </p>
    </SimFrame>
  );
}

function Control({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (v: number) => void }) {
  const id = useId();
  return (
    <div className="flex items-center gap-3 text-sm">
      <span id={id} className="w-36 font-medium">
        {label}
      </span>
      <Slider aria-labelledby={id} className="min-w-16 flex-1" min={min} max={max} step={1} value={value} onValueChange={(v) => onChange(singleValue(v))} />
      <span className="w-4 text-right font-mono text-xs tabular-nums" aria-hidden>
        {value}
      </span>
    </div>
  );
}

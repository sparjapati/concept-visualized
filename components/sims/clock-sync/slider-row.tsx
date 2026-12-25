"use client";

import { useId } from "react";
import { Slider } from "@/components/ui/slider";
import { singleValue } from "@/components/ui/slider-value";

/** A labelled slider over a fixed list of values; snaps to the nearest stop when the value is not one of them. */
export function SliderRow({
  label,
  options,
  value,
  onValue,
  format,
}: {
  label: string;
  options: readonly number[];
  value: number;
  onValue: (v: number) => void;
  format: (n: number) => string;
}) {
  const id = useId();
  const index = nearestIndex(options, value);
  return (
    <div className="flex items-center gap-3 text-sm">
      <span id={id} className="w-24 shrink-0 text-xs font-medium">
        {label}
      </span>
      <Slider
        aria-labelledby={id}
        aria-valuetext={format(value)}
        className="min-w-16 flex-1"
        min={0}
        max={options.length - 1}
        step={1}
        value={index}
        onValueChange={(v) => onValue(options[singleValue(v)])}
      />
      <span className="w-16 shrink-0 whitespace-nowrap text-right font-mono text-xs tabular-nums" aria-hidden>
        {format(value)}
      </span>
    </div>
  );
}

function nearestIndex(options: readonly number[], value: number): number {
  let best = 0;
  for (let i = 1; i < options.length; i++) if (Math.abs(options[i] - value) < Math.abs(options[best] - value)) best = i;
  return best;
}

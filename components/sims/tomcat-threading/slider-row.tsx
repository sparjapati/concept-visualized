"use client";

import { useId } from "react";
import { Slider } from "@/components/ui/slider";
import { singleValue } from "@/components/ui/slider-value";

/** A labelled slider over a fixed list of options (the value is an index into `options`). */
export function SliderRow({
  label,
  options,
  index,
  onIndex,
  format,
}: {
  label: string;
  options: readonly number[];
  index: number;
  onIndex: (i: number) => void;
  format: (n: number) => string;
}) {
  const id = useId();
  const value = options[index];
  return (
    <div className="flex items-center gap-3 text-sm">
      <span id={id} className="w-24 shrink-0 font-medium">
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
        onValueChange={(v) => onIndex(singleValue(v))}
      />
      <span className="w-20 shrink-0 text-right font-mono text-xs tabular-nums" aria-hidden>
        {format(value)}
      </span>
    </div>
  );
}

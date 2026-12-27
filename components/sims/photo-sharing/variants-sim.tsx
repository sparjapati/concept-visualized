"use client";

import { useId, useState } from "react";
import { Slider } from "@/components/ui/slider";
import { singleValue } from "@/components/ui/slider-value";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { cn } from "@/lib/utils";
import { BYTES_PER_PIXEL, pickVariant, variants } from "@/lib/sim/photo-sharing";

const ORIGINAL = { width: 4032, height: 3024 };
const VARIANTS = variants(ORIGINAL.width, ORIGINAL.height);
const ORIGINAL_BYTES = Math.round(ORIGINAL.width * ORIGINAL.height * BYTES_PER_PIXEL);
const DPRS = [{ value: "1", label: "1×" }, { value: "2", label: "2×" }, { value: "3", label: "3×" }] as const;

const kb = (b: number) => (b >= 1e6 ? `${(b / 1e6).toFixed(2)} MB` : `${Math.round(b / 1e3)} KB`);

/** Which stored variant a device fetches: the smallest at least display width × DPR pixels wide. */
export function VariantsSim() {
  const [width, setWidth] = useState(390);
  const [dpr, setDpr] = useState<"1" | "2" | "3">("3");
  const sliderId = useId();
  const pick = pickVariant(VARIANTS, width, Number(dpr));
  const needed = width * Number(dpr);
  return (
    <SimFrame label="Image variants" meta={`original ${ORIGINAL.width}×${ORIGINAL.height}`}
      controls={
        <div className="flex flex-wrap items-end gap-4">
          <div className="min-w-40 flex-1 space-y-1.5">
            <p id={sliderId} className="flex justify-between gap-2 text-xs font-medium">
              <span>Image width on screen (CSS px)</span>
              <span className="font-mono tabular-nums" aria-hidden>{width}</span>
            </p>
            <Slider aria-labelledby={sliderId} aria-valuetext={`${width} CSS pixels`} min={100} max={1000} step={10}
              value={width} onValueChange={(v) => setWidth(singleValue(v))} />
          </div>
          <OptionPicker label="Device pixel ratio" value={dpr} options={DPRS} onChange={setDpr} />
        </div>
      }
      footnote={<>Sizes assume about {BYTES_PER_PIXEL} bytes per pixel after compression, an illustrative figure; real sizes depend on format, quality and the photo itself.</>}>
      <div className="mt-3 space-y-2 text-sm">
        <p className="text-xs">
          Needs {width} × {dpr} = <strong>{needed} px</strong> across → fetch the <strong>{pick.width} px</strong> variant ({kb(pick.bytes)}),{" "}
          {Math.round(ORIGINAL_BYTES / pick.bytes)}× smaller than the original ({kb(ORIGINAL_BYTES)}).
        </p>
        <ul className="space-y-1">
          {VARIANTS.map((v) => (
            <li key={v.width} className={cn("flex items-center gap-2 text-xs", v === pick && "font-medium text-flow-primary")}>
              <span className="w-20 shrink-0 font-mono">{v.width}×{v.height}</span>
              <span className="h-2 rounded-full bg-current" style={{ width: `${Math.max(2, (100 * v.bytes) / VARIANTS[VARIANTS.length - 1].bytes)}%` }} aria-hidden />
              <span className="font-mono">{kb(v.bytes)}</span>
            </li>
          ))}
        </ul>
      </div>
    </SimFrame>
  );
}

"use client";

import { useId } from "react";
import { Slider } from "@/components/ui/slider";
import { singleValue } from "@/components/ui/slider-value";
import { Switch } from "@/components/ui/switch";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { ALIGNMENTS, breakEvenHeapGb, compressedLimitGb, objectsThatFit, oopsMode, sampleLayout, sampleObject, type Alignment, type OopsMode } from "@/lib/sim/java-memory";
import { cn } from "@/lib/utils";
import { useOops } from "./store";

const MODE_TEXT: Record<OopsMode, string> = {
  unscaled: "unscaled: the 32-bit value is the address",
  "zero-based": "zero-based: one shift, no add",
  "base+shift": "base + shift: add the heap base, then shift",
  off: "off: references are full 8-byte pointers",
};
const SEGMENT_STYLE: Record<string, string> = {
  header: "bg-flow-primary/25",
  customer: "bg-flow-success/25",
  items: "bg-flow-success/25",
  padding: "bg-muted",
};

const millions = (n: number) => `${(n / 1e6).toLocaleString("en-US", { maximumFractionDigits: 0 })} M`;

/** Raise -Xmx past the compressed-oops limit and watch every reference, and the object that holds them, grow. */
export function OopsSim() {
  const { state, dispatch, simRef } = useOops();
  const heapId = useId();
  const opts = { heapGb: state.heapGb, alignment: state.alignment, compactHeaders: state.compact };
  const mode = oopsMode(state.heapGb, state.alignment);
  const obj = sampleObject(opts);
  const layout = sampleLayout(opts);
  const fit = objectsThatFit(opts);
  const limit = compressedLimitGb(state.alignment);
  const justUnder = limit - 1;
  const fitUnder = objectsThatFit({ ...opts, heapGb: justUnder });
  const breakEven = breakEvenHeapGb(justUnder, state.alignment, state.compact);

  return (
    <SimFrame
      ref={simRef}
      label="The compressed-oops cliff"
      meta={`-Xmx${state.heapGb}g`}
      controls={
        <>
          <div className="flex items-center gap-3 text-sm">
            <span id={heapId} className="shrink-0 font-medium">
              Max heap
            </span>
            <Slider
              aria-labelledby={heapId}
              aria-valuetext={`${state.heapGb} gigabytes`}
              className="min-w-16 flex-1"
              min={1}
              max={64}
              step={1}
              value={state.heapGb}
              onValueChange={(v) => dispatch({ type: "set", heapGb: singleValue(v) })}
            />
            <span className="w-12 shrink-0 text-right font-mono text-xs tabular-nums" aria-hidden>
              {state.heapGb} GB
            </span>
          </div>
          <OptionPicker
            label="Object alignment (-XX:ObjectAlignmentInBytes)"
            options={ALIGNMENTS.map((a) => ({ value: String(a), label: `${a} bytes` }))}
            value={String(state.alignment)}
            onChange={(a) => dispatch({ type: "set", alignment: Number(a) as Alignment })}
          />
          <label className="flex items-center gap-2 text-sm font-medium">
            <Switch checked={state.compact} onCheckedChange={(compact) => dispatch({ type: "set", compact })} />
            Compact object headers (JDK 25, opt-in)
          </label>
        </>
      }
      footnote={`The sample object is class Order(qty: Int, id: Long, customer: Customer, items: List), padded to ${state.alignment} bytes. The mode boundaries are approximate; check yours with -Xlog:gc+heap+coops. Objects-that-fit ignores everything else on the heap.`}
    >
      <p className={cn("mt-3 rounded-md border px-2 py-1 font-mono text-xs", mode === "off" ? "border-flow-failure bg-flow-failure/15" : "border-flow-success bg-flow-success/15")}>
        compressed oops: {MODE_TEXT[mode]}
      </p>

      <div className="mt-3" role="img" aria-label={`Object layout, ${obj.size} bytes: ${layout.map((p) => `${p.label} ${p.bytes}`).join(", ")}`}>
        <div className="flex h-9 overflow-hidden rounded-md border text-[9px] leading-3">
          {layout.map((p, i) => (
            <div
              key={`${p.label}-${i}`}
              style={{ flexGrow: p.bytes, flexBasis: 0 }}
              className={cn("flex min-w-0 flex-col items-center justify-center border-r last:border-r-0 px-0.5 text-center", SEGMENT_STYLE[p.label] ?? "bg-flow-side/20")}
            >
              <span className="max-w-full truncate">{p.label}</span>
              <span className="font-mono tabular-nums">{p.bytes} B</span>
            </div>
          ))}
        </div>
        <p className="mt-1 font-mono text-[10px] text-muted-foreground">
          one object: {obj.size} bytes (header {obj.header} B, each reference {obj.refBytes} B)
        </p>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2">
        <div className="rounded-lg border px-2 py-1.5">
          <p className="text-[10px] leading-3 text-muted-foreground">Objects this heap holds</p>
          <p className="mt-0.5 font-mono text-sm tabular-nums">{millions(fit)}</p>
          <p className="text-[10px] leading-3 text-muted-foreground">at {state.heapGb} GB</p>
        </div>
        <div className="rounded-lg border px-2 py-1.5">
          <p className="text-[10px] leading-3 text-muted-foreground">Same objects at {justUnder} GB</p>
          <p className="mt-0.5 font-mono text-sm tabular-nums">{millions(fitUnder)}</p>
          <p className="text-[10px] leading-3 text-muted-foreground">just under the limit</p>
        </div>
      </div>

      <p className="mt-3 min-h-[4.5rem] text-sm leading-5 text-pretty" aria-live="polite">
        {mode === "off"
          ? fit > fitUnder
            ? `At ${state.heapGb} GB the references are 8 bytes again, but the heap is now large enough to hold more objects than ${justUnder} GB did (break-even was about ${breakEven.toFixed(1)} GB).`
            : `Above ${limit} GB every reference doubles to 8 bytes, so this ${state.heapGb} GB heap holds fewer objects than ${justUnder} GB did. It needs about ${breakEven.toFixed(1)} GB just to break even.`
          : `Under ${limit} GB every reference is 4 bytes: a 32-bit value shifted left ${state.alignment === 8 ? 3 : 4} bits gives the address, because object addresses are always multiples of ${state.alignment}.`}
      </p>
    </SimFrame>
  );
}

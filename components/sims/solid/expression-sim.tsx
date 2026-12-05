"use client";

import { useState } from "react";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { expressionCost, type Growth, type VariantStyle } from "@/lib/sim/solid";
import { cn } from "@/lib/utils";

const COUNTS = ["2", "3", "5", "8"] as const;

/** Interface or sealed + when: which axis is cheap to grow? The expression problem, counted. */
export function ExpressionSim() {
  const [style, setStyle] = useState<VariantStyle>("interface");
  const [growth, setGrowth] = useState<Growth>("variant");
  const [variants, setVariants] = useState("3");
  const [operations, setOperations] = useState("3");
  const cost = expressionCost(style, Number(variants), Number(operations), growth);
  const cheap = cost.edited.length === 0;

  return (
    <SimFrame
      label="Which axis grows cheaply?"
      meta={cheap ? "nothing existing edited" : `${cost.edited.length} existing files edited`}
      controls={
        <>
          <OptionPicker
            label="Model the variants as"
            options={[
              { value: "interface" as const, label: "Interface + classes" },
              { value: "sealed" as const, label: "Sealed type + when" },
            ]}
            value={style}
            onChange={setStyle}
          />
          <OptionPicker
            label="The new requirement is"
            options={[
              { value: "variant" as const, label: "A new variant (a payment type)" },
              { value: "operation" as const, label: "A new operation (a fee, a label…)" },
            ]}
            value={growth}
            onChange={setGrowth}
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <OptionPicker label="Existing variants" options={COUNTS.map((c) => ({ value: c, label: c }))} value={variants} onChange={setVariants} />
            <OptionPicker label="Existing operations" options={COUNTS.map((c) => ({ value: c, label: c }))} value={operations} onChange={setOperations} />
          </div>
        </>
      }
      footnote="The two styles are mirror images: one makes new variants free, the other makes new operations free. Pick the axis that actually grows."
    >
      <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
        <div className={cn("rounded-lg border px-2.5 py-2", cost.edited.length ? "border-flow-failure/50 bg-flow-failure/10" : "")}>
          <p className="text-[10px] leading-3 tracking-wider text-muted-foreground uppercase">Existing, edited</p>
          <p className="mt-1 font-mono text-lg tabular-nums">{cost.edited.length}</p>
        </div>
        <div className={cn("rounded-lg border px-2.5 py-2", cost.added.length ? "border-flow-success/50 bg-flow-success/10" : "")}>
          <p className="text-[10px] leading-3 tracking-wider text-muted-foreground uppercase">New</p>
          <p className="mt-1 font-mono text-lg tabular-nums">{cost.added.length}</p>
        </div>
      </div>
      <p className="mt-2 text-xs leading-5 text-pretty" aria-live="polite">
        {cost.edited.length > 0 && <>Edit: {cost.edited.join(", ")}. </>}
        {cost.added.length > 0 && <>Add: {cost.added.join(", ")}. </>}
        {style === "sealed" && growth === "variant" && "The compiler flags every when that now misses the case, so none can be forgotten."}
        {style === "interface" && growth === "operation" && "Every implementation must gain the method; the compiler flags each one."}
      </p>
    </SimFrame>
  );
}

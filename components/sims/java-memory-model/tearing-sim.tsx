"use client";

import { useState } from "react";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { tearingOutcomes } from "@/lib/sim/java-memory-model";
import { cn } from "@/lib/utils";

/** A writer stores all ones over zero; what can a reader of a plain or a volatile long see? */
export function TearingSim() {
  const [kind, setKind] = useState<"plain" | "volatile">("plain");
  const outcomes = tearingOutcomes(kind === "volatile");
  const torn = outcomes.filter((o) => o.torn);
  return (
    <SimFrame
      label="Reading a 64-bit value"
      meta={`${outcomes.reduce((s, o) => s + o.executions, 0)} executions`}
      controls={
        <OptionPicker
          label="The shared long is"
          options={[
            { value: "plain", label: "A plain long" },
            { value: "volatile", label: "A volatile long" },
          ]}
          value={kind}
          onChange={setKind}
        />
      }
      footnote="One thread writes 0xFFFFFFFFFFFFFFFF over zero while another reads it. A plain long may be written and read as two 32-bit halves, in either order."
    >
      <ul className="mt-3 space-y-1 font-mono text-xs">
        {outcomes.map((o) => (
          <li key={o.hex} className={cn("flex items-center justify-between rounded-lg border px-2.5 py-1.5", o.torn ? "border-flow-failure/60 bg-flow-failure/10" : "border-flow-success/50")}>
            <span>{o.hex}</span>
            <span className="text-muted-foreground">
              {o.torn ? "torn: half old, half new" : o.hex.endsWith("ffffffff") && o.hex.startsWith("0xffffffff") ? "the new value" : "the old value"} · {o.executions}
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-sm leading-5 text-pretty" aria-live="polite">
        {torn.length > 0 ? (
          <>
            <strong className="text-flow-failure">The reader can see a value nobody wrote:</strong> {torn.map((o) => o.hex).join(" or ")}. This is the one place Java allows tearing; it still never invents
            values out of thin air, since each half was really written.
          </>
        ) : (
          <>
            <strong className="text-flow-success">All or nothing:</strong> a volatile long is read and written atomically, so only the old and the new value exist.
          </>
        )}
      </p>
    </SimFrame>
  );
}

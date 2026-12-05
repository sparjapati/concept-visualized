"use client";

import { useId, useState } from "react";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { FILTER_PRESETS, GADGET_PAYLOADS, LEGIT_PAYLOAD, deserialize, type FilterPreset } from "@/lib/sim/serialization";
import { cn } from "@/lib/utils";

type PayloadKey = "legit" | "invoker" | "instantiate";

const PAYLOADS = {
  legit: { label: "Your own User", chain: LEGIT_PAYLOAD },
  invoker: { label: "Gadget chain A (InvokerTransformer)", chain: GADGET_PAYLOADS.invoker },
  instantiate: { label: "Gadget chain B (InstantiateTransformer)", chain: GADGET_PAYLOADS.instantiate },
} as const;

const PRESET_LABEL: Record<FilterPreset, string> = {
  none: "No filter",
  allowlist: "Allowlist + !*",
  "allowlist-no-reject": "Allowlist, forgot !*",
  denylist: "Deny only InvokerTransformer",
};

const STATUS_STYLE = {
  ALLOWED: "border-flow-success/50 bg-flow-success/10 text-flow-success",
  UNDECIDED: "border-flow-side/50 bg-flow-side/10 text-flow-side",
  REJECTED: "border-flow-failure/50 bg-flow-failure/10 text-flow-failure",
  "NO FILTER": "border-muted-foreground/30 bg-muted/40 text-muted-foreground",
} as const;

/** Feed a stream's class list to readObject with and without a JEP 290 filter: which classes get instantiated, and does the chain finish? */
export function FilterSim() {
  const [payload, setPayload] = useState<PayloadKey>("invoker");
  const [filter, setFilter] = useState<string>(FILTER_PRESETS.none);
  const inputId = useId();
  const out = deserialize(PAYLOADS[payload].chain, filter);
  const preset: FilterPreset | "custom" = (Object.keys(FILTER_PRESETS) as FilterPreset[]).find((k) => FILTER_PRESETS[k] === filter) ?? "custom";

  return (
    <SimFrame
      label="readObject and an ObjectInputFilter"
      meta={out.codeExecuted ? "code ran" : out.blockedAt !== null ? "blocked" : "ok"}
      controls={
        <>
          <OptionPicker label="Bytes arriving" options={Object.entries(PAYLOADS).map(([value, p]) => ({ value: value as PayloadKey, label: p.label }))} value={payload} onChange={setPayload} />
          <OptionPicker
            label="Filter"
            options={[...(Object.keys(FILTER_PRESETS) as FilterPreset[]).map((k) => ({ value: k, label: PRESET_LABEL[k] })), { value: "custom" as const, label: "Your own (edit below)" }]}
            value={preset}
            onChange={(k) => {
              if (k !== "custom") setFilter(FILTER_PRESETS[k]);
            }}
          />
          <div>
            <label htmlFor={inputId} className="text-xs font-medium">
              Pattern (jdk.serialFilter syntax; first match wins, no match means undecided, which is allowed)
            </label>
            <input
              id={inputId}
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              spellCheck={false}
              autoComplete="off"
              placeholder="(empty: no filter)"
              className="mt-1 h-8 w-full rounded-lg border bg-background px-2.5 font-mono text-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
            />
          </div>
        </>
      }
      footnote="The stream names each class as the reader reaches it, so the filter can refuse one before it is instantiated. It has to be installed before readObject is called."
    >
      <ol className="mt-3 space-y-1.5">
        {out.steps.map((s, i) => (
          <li key={s.cls} className={cn("flex items-start gap-2 text-xs leading-5", !s.loaded && "opacity-45")}>
            <span className={cn("mt-0.5 w-[4.6rem] shrink-0 rounded border px-1 text-center font-mono text-[10px] leading-4", STATUS_STYLE[s.status])}>{s.status}</span>
            <span className="min-w-0">
              <span className="break-all font-mono">{s.cls}</span>
              <span className="block text-muted-foreground">
                {s.loaded ? `${i + 1}. instantiated; its readObject: ${s.role}` : "never reached: the stream was refused earlier"}
              </span>
            </span>
          </li>
        ))}
      </ol>
      <p
        aria-live="polite"
        className={cn(
          "mt-3 rounded-lg border px-2.5 py-2 text-sm leading-5",
          out.codeExecuted ? "border-flow-failure/50 bg-flow-failure/10" : out.blockedAt !== null ? "border-flow-success/50 bg-flow-success/10" : "bg-muted/30",
        )}
      >
        {out.summary}
      </p>
    </SimFrame>
  );
}

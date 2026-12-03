"use client";

import { useState } from "react";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { DEDUP_MODES, dedupCharges, type DedupMode } from "@/lib/sim/idempotency";
import { cn } from "@/lib/utils";

const LABELS: Record<DedupMode, string> = {
  "event-id": "Event ID (inbox)",
  "business-key": "Order ID (UNIQUE)",
  both: "Both",
};

/** One order arriving three times at Payment Service, deduplicated by event ID, by business key, or both. */
export function DedupLevels() {
  const [mode, setMode] = useState<DedupMode>("event-id");
  const results = dedupCharges(mode);
  const charges = results.filter((r) => r.outcome === "charged").length;

  return (
    <SimFrame
      label="Payment Service, order 42"
      meta={`${charges} charge${charges === 1 ? "" : "s"}`}
      controls={<OptionPicker label="Deduplicate by" options={DEDUP_MODES.map((m) => ({ value: m, label: LABELS[m] }))} value={mode} onChange={setMode} />}
    >
      <ol className="mt-3 space-y-1.5" aria-live="polite">
        {results.map((r, i) => (
          <li
            key={i}
            className={cn(
              "flex flex-wrap items-baseline justify-between gap-x-2 rounded-lg border px-2.5 py-1.5 text-sm",
              r.outcome === "charged" && i > 0 && "border-flow-failure/50 bg-flow-failure/10",
            )}
          >
            <span>
              <code className="text-xs">
                {r.message.eventId} · order {r.message.orderId}
              </code>{" "}
              <span className="text-xs text-muted-foreground">{r.message.note}</span>
            </span>
            <span
              className={cn(
                "font-mono text-xs",
                r.outcome === "charged" ? (i > 0 ? "text-flow-failure" : "text-flow-success") : "text-muted-foreground",
              )}
            >
              {r.outcome}
            </span>
          </li>
        ))}
      </ol>
    </SimFrame>
  );
}

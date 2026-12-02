"use client";

import { useId, useState } from "react";
import { Slider } from "@/components/ui/slider";
import { singleValue } from "@/components/ui/slider-value";
import { Switch } from "@/components/ui/switch";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { retryTraffic } from "@/lib/sim/load-balancing";
import { Bar } from "./bar";

/** The budget: retries may add at most this share of normal traffic. */
const BUDGET = 0.1;
const RETRIES = ["1", "2", "3"] as const;

/** How much traffic a failing fleet receives when callers retry, with and without a budget. */
export function RetryBudget() {
  const [failurePct, setFailurePct] = useState(50);
  const [retries, setRetries] = useState<(typeof RETRIES)[number]>("2");
  const [budget, setBudget] = useState(false);
  const failureId = useId();
  const budgetId = useId();
  const multiple = retryTraffic(failurePct / 100, Number(retries), budget ? BUDGET : null);
  const max = 1 + Number(RETRIES[RETRIES.length - 1]);

  return (
    <SimFrame
      label="Traffic a struggling fleet receives"
      meta={`${multiple.toFixed(2)}× normal`}
      controls={
        <>
          <div className="flex items-center gap-3 text-sm">
            <span id={failureId} className="shrink-0 font-medium">
              Attempts failing
            </span>
            <Slider
              aria-labelledby={failureId}
              className="min-w-16 flex-1"
              min={0}
              max={100}
              step={5}
              value={failurePct}
              onValueChange={(v) => setFailurePct(singleValue(v))}
            />
            <span className="w-10 shrink-0 font-mono text-xs tabular-nums" aria-hidden>
              {failurePct}%
            </span>
          </div>
          <OptionPicker
            label="Retries per request"
            options={RETRIES.map((r) => ({ value: r, label: r }))}
            value={retries}
            onChange={setRetries}
          />
          <label htmlFor={budgetId} className="flex items-center gap-2 text-sm font-medium">
            <Switch id={budgetId} checked={budget} onCheckedChange={setBudget} />
            Retry budget: at most {Math.round(BUDGET * 100)}% extra
          </label>
        </>
      }
    >
      <div className="mt-3 space-y-2" aria-live="polite">
        <Bar label="Normal" value={1} max={max} display="1.00×" colour="var(--flow-primary)" />
        <Bar
          label="With retries"
          value={multiple - 1}
          max={max}
          base={1}
          display={`${multiple.toFixed(2)}×`}
          colour={multiple > 1 + BUDGET + 1e-9 ? "var(--flow-failure)" : "var(--flow-success)"}
        />
      </div>
    </SimFrame>
  );
}

"use client";

import { useId, useState } from "react";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { Slider } from "@/components/ui/slider";
import { singleValue } from "@/components/ui/slider-value";
import { deleteStatementCount } from "@/lib/sim/derived-queries";
import { cn } from "@/lib/utils";

type Mode = "derived" | "bulk";
const MODES: { value: Mode; label: string }[] = [
  { value: "derived", label: "deleteByStatus (derived)" },
  { value: "bulk", label: "@Modifying @Query" },
];
const MAX_SHOWN = 12;

/** How many statements a derived delete sends compared with one bulk delete, for N matching rows. */
export function DeleteSim() {
  const [rows, setRows] = useState(5);
  const [mode, setMode] = useState<Mode>("derived");
  const sliderId = useId();
  const total = deleteStatementCount(rows, mode);
  const shown = mode === "bulk" ? 0 : Math.min(rows, MAX_SHOWN);

  return (
    <SimFrame
      label="One delete, or one per row?"
      meta={`${total} statement${total === 1 ? "" : "s"}`}
      controls={
        <>
          <OptionPicker label="Delete with" options={MODES} value={mode} onChange={setMode} />
          <div className="flex items-center gap-3 text-sm">
            <span id={sliderId} className="shrink-0 font-medium">
              Matching rows
            </span>
            <Slider aria-labelledby={sliderId} aria-valuetext={`${rows} rows`} className="min-w-16 flex-1" min={0} max={50} step={1} value={rows} onValueChange={(v) => setRows(singleValue(v))} />
            <span className="w-8 shrink-0 text-right font-mono text-xs tabular-nums" aria-hidden>
              {rows}
            </span>
          </div>
        </>
      }
      footnote="The derived delete loads each entity so lifecycle callbacks and cascades run; the bulk query skips the persistence context."
    >
      <ul className="mt-3 space-y-1 font-mono text-[11px] leading-4" aria-live="polite">
        {mode === "derived" ? (
          <>
            <li className="rounded border border-flow-primary/50 bg-flow-primary/10 px-1.5 py-1">select … from users u1_0 where u1_0.status=?  <span className="text-muted-foreground">→ {rows} row{rows === 1 ? "" : "s"}</span></li>
            {Array.from({ length: shown }, (_, i) => (
              <li key={i} className={cn("rounded border border-flow-failure/50 bg-flow-failure/10 px-1.5 py-1")}>
                delete from users where id=? <span className="text-muted-foreground">(row {i + 1})</span>
              </li>
            ))}
            {rows > MAX_SHOWN && <li className="px-1.5 text-muted-foreground">… and {rows - MAX_SHOWN} more deletes</li>}
          </>
        ) : (
          <li className="rounded border border-flow-success/50 bg-flow-success/10 px-1.5 py-1">delete from users where status=?  <span className="text-muted-foreground">→ {rows} row{rows === 1 ? "" : "s"}, one statement</span></li>
        )}
      </ul>
    </SimFrame>
  );
}

"use client";

import { useState } from "react";
import { RotateCcw, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SimFrame } from "@/components/viz/sim-frame";
import { replayCancel } from "@/lib/sim/idempotency";
import { cn } from "@/lib/utils";

const MAX = 6;

/** The same "cancel order 42" event delivered again and again, against three ways of writing the handler. */
export function ReplayCancel() {
  const [deliveries, setDeliveries] = useState(1);
  const s = replayCancel(deliveries);
  const rows = [
    { code: "UPDATE orders SET status = 'CANCELLED'", value: s.status, ok: true, note: "set to X: the same every time" },
    { code: "UPDATE inventory SET stock = stock + 1", value: `stock ${s.stock}`, ok: s.stock === 10, note: "change by X: should be 10" },
    { code: "status = 'CANCELLED'; refund()", value: `${s.blindRefunds} refund${s.blindRefunds === 1 ? "" : "s"}`, ok: s.blindRefunds === 1, note: "blind overwrite, side effect each run" },
    {
      code: "… WHERE status = 'PENDING' → refund() if 1 row",
      value: `${s.guardedRefunds} refund`,
      ok: true,
      note: "conditional write: a no-op after the first",
    },
  ];

  return (
    <SimFrame
      label="Cancel order 42, delivered again"
      meta={`${deliveries} deliver${deliveries === 1 ? "y" : "ies"}`}
      controls={
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => setDeliveries((d) => Math.min(MAX, d + 1))} disabled={deliveries >= MAX}>
            <Send aria-hidden />
            Deliver it again
          </Button>
          <Button variant="ghost" size="icon-sm" aria-label="Back to one delivery" onClick={() => setDeliveries(1)} disabled={deliveries === 1}>
            <RotateCcw aria-hidden />
          </Button>
        </div>
      }
      footnote="Stock started at 9 with one unit reserved for order 42; cancelling releases it."
    >
      <ul className="mt-3 space-y-1.5" aria-live="polite">
        {rows.map((r) => (
          <li key={r.code} className={cn("rounded-lg border px-2.5 py-1.5", !r.ok && "border-flow-failure/50 bg-flow-failure/10")}>
            <div className="flex flex-wrap items-baseline justify-between gap-x-2">
              <code className="min-w-0 text-xs break-words">{r.code}</code>
              <span className={cn("shrink-0 font-mono text-xs tabular-nums", r.ok ? "text-flow-success" : "text-flow-failure")}>{r.value}</span>
            </div>
            <p className="text-xs text-muted-foreground">{r.note}</p>
          </li>
        ))}
      </ul>
    </SimFrame>
  );
}

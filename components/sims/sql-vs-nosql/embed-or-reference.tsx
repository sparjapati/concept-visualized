"use client";

import { useId, useState } from "react";
import { Slider } from "@/components/ui/slider";
import { singleValue } from "@/components/ui/slider-value";
import { SimFrame } from "@/components/viz/sim-frame";
import { DOC_LIMIT_BYTES, ORDER_BYTES, ORDER_COUNTS, PAGE_ORDERS, USER_BYTES, embedCost, maxEmbeddedOrders } from "@/lib/sim/sql-vs-nosql";
import { cn } from "@/lib/utils";

const KB = 1024;
const MB = 1024 * KB;
/** A log axis from 1 KB to 32 MB, so a 2 KB read and a 20 MB document fit on one bar. */
const AXIS_MIN = KB;
const AXIS_MAX = 32 * MB;
const logPct = (bytes: number) => `${(Math.log(Math.max(bytes, AXIS_MIN) / AXIS_MIN) / Math.log(AXIS_MAX / AXIS_MIN)) * 100}%`;

export const bytes = (b: number) => (b >= MB ? `${+(b / MB).toFixed(1)} MB` : `${+(b / KB).toFixed(1)} KB`);

/** A user’s order history embedded in their document vs kept in its own collection, as the history grows. */
export function EmbedOrReference() {
  const [index, setIndex] = useState(2);
  const sliderId = useId();
  const orders = ORDER_COUNTS[index];
  const r = embedCost(orders);

  const bars = [
    { label: "Embedded: the whole user document", value: r.readEmbedded, bad: r.overLimit, colour: r.overLimit ? "bg-flow-failure/70" : "bg-flow-side/70" },
    { label: `Referenced: user + latest ${PAGE_ORDERS} orders`, value: r.readReferenced, colour: "bg-flow-success/70" },
  ];

  return (
    <SimFrame
      label="Embed or reference?"
      meta={`${orders.toLocaleString("en-IN")} order${orders === 1 ? "" : "s"}`}
      controls={
        <div className="flex items-center gap-3 text-sm">
          <span id={sliderId} className="shrink-0 font-medium">
            Orders per user
          </span>
          <Slider
            aria-labelledby={sliderId}
            aria-valuetext={`${orders} orders`}
            className="min-w-16 flex-1"
            min={0}
            max={ORDER_COUNTS.length - 1}
            step={1}
            value={index}
            onValueChange={(v) => setIndex(singleValue(v))}
          />
          <span className="w-14 shrink-0 text-right font-mono text-xs tabular-nums" aria-hidden>
            {orders.toLocaleString("en-IN")}
          </span>
        </div>
      }
      footnote={`Rough sizes: ${bytes(USER_BYTES)} for the user’s own fields, ${ORDER_BYTES} bytes per order. The profile page shows the latest ${PAGE_ORDERS}. Log scale.`}
    >
      <p className="mt-3 font-mono text-[10px] tracking-wider text-muted-foreground uppercase">Read to render the profile page</p>
      <div className="mt-1 space-y-2">
        {bars.map((b) => (
          <div key={b.label}>
            <div className="flex justify-between gap-2 text-xs">
              <span className="min-w-0">{b.label}</span>
              <span className={cn("shrink-0 font-mono tabular-nums", b.bad && "text-flow-failure")}>{bytes(b.value)}</span>
            </div>
            <div className="relative mt-0.5 h-4 rounded-sm bg-muted/40" role="img" aria-label={`${b.label}: ${bytes(b.value)}`}>
              <span className={cn("absolute inset-y-0 left-0 rounded-sm", b.colour)} style={{ width: logPct(b.value) }} />
              <span className="absolute -inset-y-0.5 w-0.5 bg-flow-failure" style={{ left: logPct(DOC_LIMIT_BYTES) }} aria-hidden />
            </div>
          </div>
        ))}
        <div className="relative h-4 font-mono text-[9px] text-muted-foreground">
          <span className="absolute left-0">1 KB</span>
          <span className="absolute -translate-x-1/2 whitespace-nowrap text-flow-failure" style={{ left: logPct(DOC_LIMIT_BYTES) }}>
            16 MB cap
          </span>
        </div>
      </div>

      <p className={cn("mt-2 rounded-lg border px-2.5 py-1.5 text-sm text-pretty", r.overLimit && "border-flow-failure/50 bg-flow-failure/10")} aria-live="polite">
        {r.overLimit
          ? `Past about ${maxEmbeddedOrders.toLocaleString("en-IN")} orders the document can’t exist: MongoDB rejects the write that would take it over 16 MB. Referenced, the page still reads ${bytes(r.readReferenced)}.`
          : orders <= 10
            ? "A handful of orders: embedding is fine, and the page gets everything in one read."
            : `The page shows ${PAGE_ORDERS} orders but loads all ${orders.toLocaleString("en-IN")}: ${Math.round(r.readEmbedded / r.readReferenced).toLocaleString("en-IN")}× the bytes a referenced design reads.`}
      </p>
    </SimFrame>
  );
}

"use client";

import { useId, useState } from "react";
import { Slider } from "@/components/ui/slider";
import { singleValue } from "@/components/ui/slider-value";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { ORDERS, race, type RaceOrder } from "@/lib/sim/async-confirmation";
import { cn } from "@/lib/utils";

const ORDER_LABELS: Record<RaceOrder, string> = { "fetch-first": "Fetch, then subscribe", "subscribe-first": "Subscribe, then fetch" };
const STEP_LABELS = { fetch: "GET /orders/42", subscribe: "subscribe to order 42" };

const W = 360;
const H = 56;
const X0 = 8;
const X1 = W - 8;
/** The widget shows the first second after reconnecting. */
const x = (t: number) => X0 + t * (X1 - X0);

/** After a reconnect, does fetching or subscribing first leave a gap where the result is missed? */
export function ReconnectRace() {
  const [order, setOrder] = useState<RaceOrder>("fetch-first");
  const [step, setStep] = useState(9);
  const sliderId = useId();
  const resultAt = (step * 5) / 100;
  const r = race(order, resultAt);
  const gap = order === "fetch-first" ? r.steps : null;

  return (
    <SimFrame
      label="The reconnect race"
      meta={r.missed ? "missed" : r.seenBy.length > 1 ? "seen twice" : "seen"}
      controls={
        <>
          <OptionPicker
            label="On reconnect"
            options={ORDERS.map((o) => ({ value: o, label: ORDER_LABELS[o] }))}
            value={order}
            onChange={setOrder}
          />
          <div className="flex items-center gap-3 text-sm">
            <span id={sliderId} className="shrink-0 font-medium">
              Result lands at
            </span>
            <Slider
              aria-labelledby={sliderId}
              aria-valuetext={`${resultAt.toFixed(2)} seconds after reconnecting`}
              className="min-w-16 flex-1"
              min={0}
              max={19}
              step={1}
              value={step}
              onValueChange={(v) => setStep(singleValue(v))}
            />
            <span className="w-12 shrink-0 text-right font-mono text-xs tabular-nums" aria-hidden>
              {resultAt.toFixed(2)} s
            </span>
          </div>
        </>
      }
      footnote="The first second after the app reconnects. A fetch sees results that already happened; a subscription sees results that happen after it."
    >
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-3 block w-full" role="img" aria-label={`Result at ${resultAt.toFixed(2)} s: ${r.missed ? "missed" : `seen by ${r.seenBy.join(" and ")}`}.`}>
        {gap && (
          <rect x={x(gap[0].at)} y={8} width={x(gap[1].at) - x(gap[0].at)} height={30} className="fill-flow-failure/10" />
        )}
        <line x1={X0} x2={X1} y1={24} y2={24} className="stroke-border" />
        {r.steps.map((s) => (
          <g key={s.step}>
            <rect x={x(s.at) - 1.5} y={14} width={3} height={20} className="fill-flow-primary" />
            <text x={x(s.at)} y={48} textAnchor="middle" className="fill-muted-foreground font-mono text-[8px]">
              {STEP_LABELS[s.step]}
            </text>
          </g>
        ))}
        <circle cx={x(resultAt)} cy={24} r={4} className={r.missed ? "fill-flow-failure" : "fill-flow-success"} />
        <text x={x(resultAt)} y={8} textAnchor="middle" className={cn("font-mono text-[8px]", r.missed ? "fill-flow-failure" : "fill-flow-success")}>
          result
        </text>
      </svg>

      <p className={cn("mt-2 rounded-lg border px-2.5 py-1.5 text-sm text-pretty", r.missed ? "border-flow-failure/50 bg-flow-failure/10" : "border-flow-success/50 bg-flow-success/10")} aria-live="polite">
        {r.missed
          ? "Missed: the fetch ran before the result and said PENDING, and the subscription started after it fired. The spinner waits for an event that already happened."
          : r.seenBy.length > 1
            ? "Seen twice: the subscription caught the event and the fetch saw the new status. Harmless, because the app applies results by orderId."
            : `Seen by the ${r.seenBy[0] === "fetch" ? "fetch: the result had already happened" : "subscription: the result came after it started"}.`}
      </p>
    </SimFrame>
  );
}

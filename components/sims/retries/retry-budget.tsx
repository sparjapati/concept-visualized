"use client";

import { useId, useState } from "react";
import { Slider } from "@/components/ui/slider";
import { singleValue } from "@/components/ui/slider-value";
import { SimFrame } from "@/components/viz/sim-frame";
import { budgetedLoadFactor, loadFactor } from "@/lib/sim/retries";

const MAX_ATTEMPTS = 3;
const RATIO = 0.1;
const W = 340;
const H = 92;
const PAD = { l: 92, r: 30 };
const x = (factor: number) => PAD.l + (factor / MAX_ATTEMPTS) * (W - PAD.l - PAD.r);

/** Load on a failing backend from 3-attempt retries, with and without a 10% per-client retry budget. */
export function RetryBudget() {
  const [failPct, setFailPct] = useState(100);
  const id = useId();
  const p = failPct / 100;
  const rows = [
    { label: "No budget", factor: loadFactor(p, MAX_ATTEMPTS), cls: "fill-flow-failure" },
    { label: "10% budget", factor: budgetedLoadFactor(p, MAX_ATTEMPTS, RATIO), cls: "fill-flow-success" },
  ];
  return (
    <SimFrame
      label="A per-client retry budget"
      controls={
        <div className="flex items-center gap-3 text-sm">
          <span id={id} className="font-medium">
            Calls failing
          </span>
          <Slider aria-labelledby={id} aria-valuetext={`${failPct}% of calls failing`} className="min-w-16 flex-1" min={0} max={100} step={5} value={failPct} onValueChange={(v) => setFailPct(singleValue(v))} />
          <span className="w-10 text-right font-mono text-xs tabular-nums" aria-hidden>
            {failPct}%
          </span>
        </div>
      }
      footnote={`Each request may make up to ${MAX_ATTEMPTS} attempts. With the budget, a client retries only while retries stay under ${RATIO * 100}% of its requests (the Google SRE book's numbers). Steady-state expected load, ignoring timing.`}
    >
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-3 block w-full max-w-lg" role="img" aria-label={rows.map((r) => `${r.label}: ${r.factor.toFixed(2)} times the load`).join("; ")}>
        {rows.map((r, i) => {
          const cy = 14 + i * 32;
          return (
            <g key={r.label}>
              <text x={PAD.l - 6} y={cy + 4} textAnchor="end" className="fill-foreground text-[10px]">
                {r.label}
              </text>
              <rect x={PAD.l} y={cy - 8} width={x(r.factor) - PAD.l} height={16} rx={3} className={r.cls} />
              <text x={x(r.factor) + 4} y={cy + 4} className="fill-muted-foreground font-mono text-[9px]">
                {r.factor.toFixed(2)}×
              </text>
            </g>
          );
        })}
        {[1, 2, 3].map((f) => (
          <text key={f} x={x(f)} y={H - 4} textAnchor="middle" className="fill-muted-foreground font-mono text-[8px]">
            {f}×
          </text>
        ))}
      </svg>
    </SimFrame>
  );
}

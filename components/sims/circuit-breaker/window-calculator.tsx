"use client";

import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { singleValue } from "@/components/ui/slider-value";
import { SimFrame } from "@/components/viz/sim-frame";
import { snapshot, trips, verdict, type BreakerConfig, type Recorded } from "@/lib/sim/circuit-breaker";
import { cn } from "@/lib/utils";

type Cell = "empty" | "ok" | "slow" | "fail";
const NEXT: Record<Cell, Cell> = { empty: "ok", ok: "slow", slow: "fail", fail: "empty" };
const CELL_LABEL: Record<Cell, string> = { empty: "no call", ok: "success", slow: "slow success", fail: "failure" };
const CELL_CLASS: Record<Cell, string> = {
  empty: "border-dashed text-muted-foreground",
  ok: "border-flow-success bg-flow-success/15 text-flow-success",
  slow: "border-flow-side bg-flow-side/15 text-flow-side",
  fail: "border-flow-failure bg-flow-failure/15 text-flow-failure",
};
const CELL_MARK: Record<Cell, string> = { empty: "·", ok: "✓", slow: "◷", fail: "✗" };

const SIZE = 10;
const CFG: BreakerConfig = {
  failureRateThreshold: 50,
  slowCallRateThreshold: 50,
  slowCallDurationThresholdMs: 1000,
  slidingWindowType: "COUNT_BASED",
  slidingWindowSize: SIZE,
  minimumNumberOfCalls: 5,
  waitDurationInOpenStateMs: 5000,
  permittedNumberOfCallsInHalfOpenState: 3,
};

const fill = (cells: Cell[]): Cell[] => [...cells, ...Array<Cell>(SIZE - cells.length).fill("empty")];
const PRESETS: { label: string; cells: Cell[]; minimum: number }[] = [
  { label: "2 calls, 1 fails, no minimum", cells: fill(["ok", "fail"]), minimum: 1 },
  { label: "Same, minimum 5", cells: fill(["ok", "fail"]), minimum: 5 },
  { label: "Slow, never failing", cells: fill(["ok", "slow", "slow", "ok", "slow", "slow"]), minimum: 5 },
];

/** A count-based window of 10 the reader fills in, with the rule Resilience4j applies to it. */
export function WindowCalculator() {
  const [cells, setCells] = useState<Cell[]>(fill(["ok", "ok", "fail", "ok", "fail", "fail"]));
  const [minimum, setMinimum] = useState(5);
  const minId = useId();

  const records: Recorded[] = cells
    .filter((c) => c !== "empty")
    .map((c, i) => ({ atMs: i, failed: c === "fail", slow: c === "slow" }));
  const s = snapshot(records, CFG, SIZE);
  const v = verdict(s, CFG, minimum);
  const open = trips(v);
  const reason =
    v === "below-minimum"
      ? `${s.calls} of ${minimum} calls: no rate is calculated yet, so it stays closed even if every call failed.`
      : v === "below-thresholds"
        ? `Failure ${Math.round(s.failureRate)}% and slow ${Math.round(s.slowRate)}% are both under 50%: stays closed.`
        : v === "slow-rate"
          ? `Slow-call rate ${Math.round(s.slowRate)}% ≥ 50%: opens, though no call failed.`
          : v === "both"
            ? `Failure ${Math.round(s.failureRate)}% and slow ${Math.round(s.slowRate)}% are both ≥ 50%: opens.`
            : `Failure rate ${Math.round(s.failureRate)}% ≥ 50%: opens.`;

  return (
    <SimFrame
      label="One count-based window"
      meta="window 10 · thresholds 50% (illustrative)"
      controls={
        <>
          <div className="flex items-center gap-3 text-sm">
            <span id={minId} className="shrink-0 font-medium">
              minimumNumberOfCalls
            </span>
            <Slider aria-labelledby={minId} className="min-w-16 flex-1" min={1} max={SIZE} step={1} value={minimum} onValueChange={(x) => setMinimum(singleValue(x))} />
            <span className="w-6 shrink-0 font-mono text-xs tabular-nums" aria-hidden>
              {minimum}
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            {PRESETS.map((p) => (
              <Button
                key={p.label}
                variant="outline"
                size="sm"
                onClick={() => {
                  setCells(p.cells);
                  setMinimum(p.minimum);
                }}
              >
                {p.label}
              </Button>
            ))}
          </div>
        </>
      }
      footnote="Click a slot to cycle it: no call → success → slow success → failure. Rates are over the calls in the window; a failed call that was also slow would count in both."
    >
      <div className="mt-3 grid grid-cols-10 gap-1">
        {cells.map((c, i) => (
          <button
            key={i}
            type="button"
            aria-label={`Slot ${i + 1}: ${CELL_LABEL[c]}. Change`}
            onClick={() => setCells(cells.map((x, j) => (j === i ? NEXT[x] : x)))}
            className={cn(
              "flex aspect-square items-center justify-center rounded-md border font-mono text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
              CELL_CLASS[c],
            )}
          >
            {CELL_MARK[c]}
          </button>
        ))}
      </div>
      <p
        className={cn("mt-3 rounded-lg border-l-4 px-2.5 py-2 text-sm", open ? "border-l-flow-failure bg-flow-failure/5" : "border-l-flow-success bg-flow-success/5")}
        aria-live="polite"
      >
        <strong>{open ? "OPEN" : "CLOSED"}</strong>: {reason}
      </p>
    </SimFrame>
  );
}

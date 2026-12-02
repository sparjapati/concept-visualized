"use client";

import { useMemo, useState } from "react";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { ballsIntoBins } from "@/lib/sim/load-balancing";
import { Bar } from "./bar";

const SIZES = ["10", "100", "1000", "10000"] as const;
type Size = (typeof SIZES)[number];
/** Each strategy's busiest backend, averaged over this many seeded runs. */
const RUNS = 20;

function averageMax(n: number, strategy: "random" | "two-choices"): number {
  let sum = 0;
  for (let seed = 1; seed <= RUNS; seed++) sum += Math.max(...ballsIntoBins(n, strategy, seed));
  return sum / RUNS;
}

/** n requests into n backends that never finish: how full does the busiest one get? */
export function TwoChoices() {
  const [size, setSize] = useState<Size>("1000");
  const n = Number(size);
  const { random, two } = useMemo(() => ({ random: averageMax(n, "random"), two: averageMax(n, "two-choices") }), [n]);
  const max = Math.max(random, 2);

  return (
    <SimFrame
      label="Busiest backend after n requests into n"
      meta={`average of ${RUNS} runs`}
      controls={
        <OptionPicker
          label="n (requests and backends)"
          options={SIZES.map((s) => ({ value: s, label: Number(s).toLocaleString("en-US") }))}
          value={size}
          onChange={setSize}
        />
      }
      footnote="Checking all n always finds an empty backend, so it never puts two on one; it is the optimum, and also the most state to gather."
    >
      <div className="mt-3 space-y-2" aria-live="polite">
        <Bar label="Pure random" value={random} max={max} display={random.toFixed(1)} colour="var(--flow-failure)" />
        <Bar label="Two choices" value={two} max={max} display={two.toFixed(1)} colour="var(--flow-success)" />
        <Bar label="Check all n" value={1} max={max} display="1" colour="var(--flow-primary)" />
      </div>
    </SimFrame>
  );
}

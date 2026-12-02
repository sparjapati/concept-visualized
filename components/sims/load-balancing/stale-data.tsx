"use client";

import { useState } from "react";
import { Legend } from "@/components/viz/legend";
import { OptionPicker } from "@/components/viz/option-picker";
import { entityColour } from "@/components/viz/palette";
import { SimFrame } from "@/components/viz/sim-frame";
import { staleWindow } from "@/lib/sim/load-balancing";
import { Bar } from "./bar";

const START = [3, 1, 2, 3];
const REQUESTS = 12;
const SEED = 1;
type Algo = "least-connections" | "p2c" | "random";
type View = "live" | "stale";

const ALGOS: { value: Algo; label: string }[] = [
  { value: "least-connections", label: "Least conn" },
  { value: "p2c", label: "P2C" },
  { value: "random", label: "Random" },
];
const VIEWS: { value: View; label: string }[] = [
  { value: "live", label: "Live counts" },
  { value: "stale", label: "Stale snapshot" },
];

/** A burst of requests decided on in-flight counts that are live, or a snapshot that never updates. */
export function StaleData() {
  const [algo, setAlgo] = useState<Algo>("least-connections");
  const [view, setView] = useState<View>("stale");
  const sent = staleWindow(algo, view, START, REQUESTS, SEED);
  const totals = sent.map((n, i) => n + START[i]);
  const max = Math.max(...totals, 8);

  return (
    <SimFrame
      label={`${REQUESTS} requests, nothing finishing yet`}
      meta={`busiest: ${Math.max(...totals)} in flight`}
      controls={
        <>
          <OptionPicker label="Algorithm" options={ALGOS} value={algo} onChange={setAlgo} />
          <OptionPicker label="What it sees" options={VIEWS} value={view} onChange={setView} />
        </>
      }
      footnote="Grey is what each backend already held; colour is what this burst added. A snapshot is how load data looks when it’s gathered every few seconds, or by another balancer."
    >
      <div className="mt-3 space-y-2" aria-live="polite">
        {sent.map((n, i) => (
          <Bar
            key={i}
            label={`api-${i + 1}`}
            value={n}
            base={START[i]}
            max={max}
            display={`${START[i]} + ${n}`}
            colour={entityColour(i)}
          />
        ))}
      </div>
      <Legend className="mt-2" items={[{ label: "already in flight", colour: "color-mix(in oklch, var(--muted-foreground) 35%, transparent)", shape: "square" }]} />
    </SimFrame>
  );
}

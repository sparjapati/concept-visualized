"use client";

import { useMemo, useState } from "react";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { consistentStates, javaRandomInts, predictNext } from "@/lib/sim/dev-random";
import { cn } from "@/lib/utils";

const SEEDS = [42, 2024, 31337];
const FUTURE = 4;

/** An attacker watches a few outputs of java.util.Random and predicts the rest. */
export function PrngSim() {
  const [seed, setSeed] = useState(42);
  const [seen, setSeen] = useState(2);
  const outputs = useMemo(() => javaRandomInts(seed, seen + FUTURE), [seed, seen]);
  const observed = outputs.slice(0, seen);
  const candidates = useMemo(() => consistentStates(observed).length, [observed]);
  const guess = useMemo(() => predictNext(observed, FUTURE), [observed]);
  const actual = outputs.slice(seen);
  const hit = candidates === 1 && guess !== null && guess.every((v, i) => v === actual[i]);

  return (
    <SimFrame
      label="Predicting a non-crypto PRNG"
      meta="java.util.Random"
      controls={
        <>
          <OptionPicker label="Secret seed" options={SEEDS.map((s) => ({ value: String(s), label: String(s) }))} value={String(seed)} onChange={(v) => setSeed(Number(v))} />
          <OptionPicker label="Outputs the attacker saw" options={[1, 2, 3].map((n) => ({ value: String(n), label: String(n) }))} value={String(seen)} onChange={(v) => setSeen(Number(v))} />
        </>
      }
      footnote="Each nextInt() leaks the top 32 of the generator's 48 state bits. The attacker only brute-forces the other 16."
    >
      <dl className="mt-3 space-y-1.5 font-mono text-xs">
        <div>
          <dt className="text-muted-foreground">Attacker saw</dt>
          <dd>{observed.join(", ")}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Internal states still possible</dt>
          <dd className="tabular-nums" aria-live="polite">{candidates.toLocaleString()}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Next {FUTURE} actual</dt>
          <dd>{actual.join(", ")}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Next {FUTURE} predicted</dt>
          <dd className={cn(hit ? "text-flow-failure" : "text-muted-foreground")}>{candidates === 1 && guess ? guess.join(", ") : "not enough to pin the state down"}</dd>
        </div>
      </dl>
      <p className="mt-3 text-sm text-pretty" aria-live="polite">
        {hit
          ? "Every future value matches. A CSPRNG hides its state so that no number of outputs allows this."
          : "One output leaves 65,536 candidate states. Show it a second and they collapse to one."}
      </p>
    </SimFrame>
  );
}

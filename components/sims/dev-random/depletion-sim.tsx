"use client";

import { useReducer } from "react";
import { Button } from "@/components/ui/button";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { DEPLETION_REFILL_BITS, DEPLETION_START_BITS, readDevRandom, type Era, type Pool } from "@/lib/sim/dev-random";
import { cn } from "@/lib/utils";
import { ERA_LABELS } from "./boot-sim";

const BYTES = 32;
type State = { era: Era; pool: Pool; log: string[] };
type Action = { type: "era"; era: Era } | { type: "read" } | { type: "refill" };

const fresh = (era: Era): State => ({ era, pool: { bits: DEPLETION_START_BITS, served: 0, blockedReads: 0 }, log: [] });

function reducer(state: State, action: Action): State {
  if (action.type === "era") return fresh(action.era);
  if (action.type === "refill") {
    return { ...state, pool: { ...state.pool, bits: state.pool.bits + DEPLETION_REFILL_BITS }, log: [`+${DEPLETION_REFILL_BITS} bits of timing noise arrive`, ...state.log].slice(0, 4) };
  }
  const r = readDevRandom(state.era, state.pool, BYTES);
  return { ...state, pool: r.pool, log: [r.blocked ? `read ${BYTES} B: BLOCKED, estimate too low` : `read ${BYTES} B: served`, ...state.log].slice(0, 4) };
}

/** The old model: every read debits an entropy estimate. The new one: seeding is a one-off. */
export function DepletionSim() {
  const [state, dispatch] = useReducer(reducer, undefined, () => fresh("legacy"));
  const frac = Math.min(state.pool.bits / (DEPLETION_START_BITS + DEPLETION_REFILL_BITS * 3), 1);
  return (
    <SimFrame
      label="Does reading use entropy up?"
      meta={`${state.pool.served} B served`}
      controls={
        <>
          <OptionPicker label="Kernel" options={(["legacy", "modern"] as const).map((v) => ({ value: v, label: ERA_LABELS[v] }))} value={state.era} onChange={(era) => dispatch({ type: "era", era })} />
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={() => dispatch({ type: "read" })}>
              Read {BYTES} B from /dev/random
            </Button>
            <Button variant="outline" size="sm" onClick={() => dispatch({ type: "refill" })}>
              Wait for more noise
            </Button>
            <Button variant="ghost" size="sm" onClick={() => dispatch({ type: "era", era: state.era })}>
              Reset
            </Button>
          </div>
        </>
      }
      footnote="Both start already seeded with 512 bits of estimate. Legacy kernels debit 8 bits per byte read; modern ones keep no per-read account."
    >
      <div className="mt-3 text-xs">
        <div className="flex justify-between">
          <span>Entropy estimate</span>
          <span className="font-mono tabular-nums">{state.era === "modern" ? "not tracked per read" : `${state.pool.bits} bits`}</span>
        </div>
        <div className="mt-1 h-3 rounded-sm bg-muted/40" aria-hidden>
          <div className={cn("h-full rounded-sm transition-[width] motion-reduce:transition-none", state.era === "modern" ? "bg-flow-success/50" : "bg-flow-primary/50")} style={{ width: state.era === "modern" ? "100%" : `${frac * 100}%` }} />
        </div>
      </div>
      <ul className="mt-2 min-h-[5rem] space-y-0.5 font-mono text-xs" aria-live="polite">
        {state.log.map((line, i) => (
          <li key={`${i}-${line}`} className={cn(line.includes("BLOCKED") ? "text-flow-failure" : "text-muted-foreground")}>
            {line}
          </li>
        ))}
      </ul>
      <p className="text-sm text-pretty">
        {state.era === "legacy"
          ? `Blocked reads so far: ${state.pool.blockedReads}. The depletion model: 512 bits last 2 reads.`
          : `Blocked reads so far: ${state.pool.blockedReads}. Once seeded, a stream cipher has nothing to run out of.`}
      </p>
    </SimFrame>
  );
}

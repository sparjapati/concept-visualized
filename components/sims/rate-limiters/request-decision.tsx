"use client";

import { useRef, useState } from "react";
import { Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SimFrame } from "@/components/viz/sim-frame";
import { StepPlayer, useStepPlayer } from "@/components/viz/step-player";
import { dropRatio, mulberry32, shouldReject } from "@/lib/sim/probabilistic-drop";
import { cn } from "@/lib/utils";

/** The drop ratio from the worked example: 1200 RPS against a capacity of 1000. */
const RATIO = dropRatio(1200, 1000);
const RATIO_PCT = `${(RATIO * 100).toFixed(1)}%`;

/** Request n's random number: repeatable, so the sequence is the same on every visit. */
const randomFor = (n: number) => mulberry32(n * 3 + 77)();

const STEP_TITLES = ["Proxy receives the request", "Read the current drop percentage", "Generate a random number", "Random < drop percentage?"];

/** Steps through one proxy's per-request decision; each new request draws a new random number. */
export function RequestDecision() {
  const frameRef = useRef<HTMLDivElement>(null);
  const [n, setN] = useState(1);
  const player = useStepPlayer(STEP_TITLES.length, { target: frameRef, sequence: String(n), intervalMs: 800 });
  const { step } = player;

  const r = randomFor(n);
  const reject = shouldReject(r, RATIO);
  let rejected = 0;
  for (let i = 1; i <= n; i++) if (shouldReject(randomFor(i), RATIO)) rejected++;

  const values = [`request #${n}`, RATIO_PCT, r.toFixed(3), `${r.toFixed(3)} < ${RATIO.toFixed(3)}: ${reject ? "yes" : "no"}`];
  const decided = step >= STEP_TITLES.length;

  return (
    <SimFrame
      ref={frameRef}
      label="One request at a proxy"
      meta={`drop ratio ${RATIO_PCT}`}
      controls={
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="outline" size="sm" onClick={() => setN((x) => x + 1)}>
            <Send aria-hidden />
            Next request
          </Button>
          <StepPlayer player={player} />
        </div>
      }
      footnote={`So far ${rejected} of ${n} request${n === 1 ? "" : "s"} rejected (${Math.round((rejected / n) * 100)}%); over many requests that tends to ${RATIO_PCT}.`}
    >
      <ol className="mt-3 space-y-1.5 text-sm">
        {STEP_TITLES.map((title, i) => (
          <li
            key={title}
            className={cn(
              "flex items-center justify-between gap-3 rounded-lg border px-3 py-1.5",
              step > i ? "border-flow-primary/40 bg-flow-primary/10" : "text-muted-foreground",
            )}
          >
            <span>
              <span className="mr-2 font-mono text-xs">{i + 1}</span>
              {title}
            </span>
            <span className="shrink-0 font-mono text-xs tabular-nums">{step > i ? values[i] : "…"}</span>
          </li>
        ))}
      </ol>
      <div className="mt-2 grid grid-cols-2 gap-2 text-sm" aria-live="polite">
        <p
          className={cn(
            "rounded-lg border px-3 py-1.5 text-center",
            decided && reject ? "border-flow-failure bg-flow-failure/10 font-medium text-flow-failure" : "text-muted-foreground",
          )}
        >
          Yes: reject the request
        </p>
        <p
          className={cn(
            "rounded-lg border px-3 py-1.5 text-center",
            decided && !reject ? "border-flow-success bg-flow-success/10 font-medium text-flow-success" : "text-muted-foreground",
          )}
        >
          No: forward the request
        </p>
      </div>
      <p className="mt-2 text-xs text-muted-foreground">Constant time (O(1)), and no network call anywhere in it.</p>
    </SimFrame>
  );
}

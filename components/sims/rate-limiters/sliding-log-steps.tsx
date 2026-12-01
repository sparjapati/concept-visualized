"use client";

import { useRef } from "react";
import { Check } from "lucide-react";
import { Legend } from "@/components/viz/legend";
import { SimFrame } from "@/components/viz/sim-frame";
import { StepPlayer, useStepPlayer } from "@/components/viz/step-player";
import { slidingWindowLog } from "@/lib/sim/rate-limiters";
import { cn } from "@/lib/utils";

const S = 1000;
const LIMIT = 4;
const WINDOW_MS = 60 * S;
const LOG = slidingWindowLog({ limit: LIMIT, windowMs: WINDOW_MS });
/** Seconds after 12:00:00 at which this client's earlier requests were logged. */
const EARLIER = [1, 15, 40, 52].map((s) => s * S);
const NOW = 70 * S;

const before = EARLIER.reduce((s, t) => LOG.tryAcquire(s, t).state, LOG.initial(0));
const decision = LOG.tryAcquire(before, NOW);
const kept = before.log.filter((t) => decision.state.log.includes(t));

const VIEW_W = 360;
const VIEW_H = 74;
const PAD = 24;
const SPAN_MS = 75 * S;
const x = (t: number) => PAD + (t / SPAN_MS) * (VIEW_W - 2 * PAD);

function clock(ms: number): string {
  const total = Math.round(ms / S);
  return `12:${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

const STEPS = [
  `The log for one client: every request's timestamp, ${EARLIER.length} so far.`,
  `A new request arrives at ${clock(NOW)}.`,
  `Discard every timestamp older than now − 60 s = ${clock(NOW - WINDOW_MS)}.`,
  `${kept.length} left, under the limit of ${LIMIT}: allow it and log ${clock(NOW)}.`,
];

/** Steps through one sliding-window-log decision with a 60 s window and a limit of 4. */
export function SlidingLogSteps() {
  const frameRef = useRef<HTMLDivElement>(null);
  const player = useStepPlayer(STEPS.length - 1, { target: frameRef });
  const { step } = player;
  const stored = step >= 3 ? decision.state.log : step >= 2 ? kept : before.log;

  return (
    <SimFrame
      ref={frameRef}
      label="Sliding-window log"
      meta={`limit ${LIMIT} per 60 s`}
      controls={<StepPlayer player={player} />}
    >
      <svg
        viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
        className="mt-3 block w-full"
        role="img"
        aria-label={`Timeline from 12:00:00 to 12:01:15. ${STEPS[step]}`}
      >
        {step >= 2 && (
          <rect
            x={x(NOW - WINDOW_MS)}
            y={8}
            width={x(NOW) - x(NOW - WINDOW_MS)}
            height={34}
            rx={4}
            className="fill-flow-primary/15 stroke-flow-primary/60"
          />
        )}
        <line x1={PAD} x2={VIEW_W - PAD} y1={25} y2={25} className="stroke-border" strokeWidth={1.5} />
        {[0, 15, 30, 45, 60, 75].map((s) => (
          <g key={s}>
            <line x1={x(s * S)} x2={x(s * S)} y1={44} y2={48} className="stroke-muted-foreground" />
            <text x={x(s * S)} y={60} textAnchor="middle" className="fill-muted-foreground font-mono text-[9px]">
              {clock(s * S)}
            </text>
          </g>
        ))}
        {EARLIER.map((t) => {
          const discarded = step >= 2 && !kept.includes(t);
          return (
            <circle
              key={t}
              cx={x(t)}
              cy={25}
              r={5}
              className={discarded ? "fill-card stroke-muted-foreground" : "fill-flow-primary"}
              strokeDasharray={discarded ? "2 2" : undefined}
            />
          );
        })}
        {step >= 1 && (
          <circle
            cx={x(NOW)}
            cy={25}
            r={6}
            className={step >= 3 ? "fill-flow-success" : "fill-card stroke-foreground"}
            strokeWidth={2}
          />
        )}
      </svg>

      <p className="mt-2 min-h-12 rounded-lg bg-muted p-2.5 text-sm" aria-live="polite">
        {step >= 3 && <Check aria-hidden className="mr-1.5 inline size-4 text-flow-success" />}
        {STEPS[step]}
      </p>
      <p className="mt-2 font-mono text-xs break-words text-muted-foreground">
        stored: [
        {stored.map((t, i) => (
          <span key={t} className={cn(step >= 3 && t === NOW && "font-semibold text-foreground")}>
            {i > 0 && ", "}
            {clock(t)}
          </span>
        ))}
        ] · {stored.length} timestamp{stored.length === 1 ? "" : "s"} in memory
      </p>
      <Legend
        className="mt-3"
        items={[
          { label: "logged request", colour: "var(--flow-primary)" },
          { label: "discarded (too old)", colour: "var(--muted-foreground)", shape: "ring" },
          { label: "the last 60 s", colour: "color-mix(in oklch, var(--flow-primary) 25%, transparent)", shape: "square" },
        ]}
      />
    </SimFrame>
  );
}

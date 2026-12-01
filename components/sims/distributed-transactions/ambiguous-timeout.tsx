"use client";

import { useId, useRef } from "react";
import { SimFrame } from "@/components/viz/sim-frame";
import { StepPlayer, useStepPlayer } from "@/components/viz/step-player";
import { cn } from "@/lib/utils";

const W = 360;
const LANES = [
  { name: "Order Service", x: 56 },
  { name: "Payment Service", x: 186 },
  { name: "payments DB", x: 308 },
] as const;
const ROW0 = 62;
const ROW_H = 30;
const H = ROW0 + 4 * ROW_H;

type Tone = "primary" | "success" | "failure" | "side";
const STROKE: Record<Tone, string> = {
  primary: "stroke-flow-primary",
  success: "stroke-flow-success",
  failure: "stroke-flow-failure",
  side: "stroke-flow-side",
};
const FILL: Record<Tone, string> = {
  primary: "fill-flow-primary",
  success: "fill-flow-success",
  failure: "fill-flow-failure",
  side: "fill-flow-side",
};
const COLOUR: Record<Tone, string> = {
  primary: "var(--flow-primary)",
  success: "var(--flow-success)",
  failure: "var(--flow-failure)",
  side: "var(--flow-side)",
};

type Row = { from: number; to: number; label: string; tone: Tone; lost?: boolean };
const ROWS: Row[] = [
  { from: 0, to: 1, label: "charge(orderId=42, ₹999)", tone: "primary" },
  { from: 1, to: 2, label: "INSERT payment, COMMIT", tone: "success" },
  { from: 1, to: 0, label: "200 OK (lost)", tone: "failure", lost: true },
];

const CAPTIONS = [
  "Press Play or Next to send the charge.",
  "Order Service asks Payment Service to charge ₹999 for order 42.",
  "Payment Service commits the payment in its own database: the card is charged.",
  "The 200 OK is lost on the network.",
  "Order Service times out after 5 s. Was the card charged? From here, it cannot tell.",
  "Two ways to react. Only one of them is safe.",
];

/** A charge that succeeded but whose reply was lost: the caller is left with a timeout and no answer. */
export function AmbiguousTimeout() {
  const ref = useRef<HTMLDivElement>(null);
  const markerBase = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const player = useStepPlayer(5, { target: ref, initialStep: 0, intervalMs: 1300 });
  const { step } = player;
  return (
    <SimFrame ref={ref} label="An ambiguous outcome" meta="5 s timeout" controls={<StepPlayer player={player} />}>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="mt-3 block w-full max-w-md"
        role="img"
        aria-label="Sequence: Order Service charges, Payment Service commits, the reply is lost, Order Service times out."
      >
        <defs>
          {(Object.keys(COLOUR) as Tone[]).map((tone) => (
            <marker key={tone} id={`${markerBase}-${tone}`} viewBox="0 0 8 8" refX={7} refY={4} markerWidth={6} markerHeight={6} orient="auto-start-reverse">
              <path d="M0 0 L8 4 L0 8 z" fill={COLOUR[tone]} />
            </marker>
          ))}
        </defs>
        {LANES.map((lane) => (
          <g key={lane.name}>
            <rect x={lane.x - 52} y={8} width={104} height={26} rx={6} className="fill-muted stroke-border" />
            <text x={lane.x} y={25} textAnchor="middle" className="fill-foreground text-[11px] font-medium">
              {lane.name}
            </text>
            <line x1={lane.x} x2={lane.x} y1={34} y2={H - 4} className="stroke-border" strokeDasharray="3 3" />
          </g>
        ))}
        {ROWS.map((row, i) => {
          if (step <= i) return null;
          const y = ROW0 + i * ROW_H;
          const x1 = LANES[row.from].x;
          const x2 = LANES[row.to].x;
          const end = row.lost ? x1 + (x2 - x1) * 0.55 : x2 + (x2 > x1 ? -4 : 4);
          return (
            <g key={row.label}>
              <text x={(x1 + x2) / 2} y={y - 6} textAnchor="middle" className={cn("text-[10px]", FILL[row.tone])}>
                {row.label}
              </text>
              <line
                x1={x1}
                x2={end}
                y1={y}
                y2={y}
                strokeWidth={1.6}
                strokeDasharray={row.lost ? "4 3" : undefined}
                className={STROKE[row.tone]}
                markerEnd={row.lost ? undefined : `url(#${markerBase}-${row.tone})`}
              />
              {row.lost && (
                <text x={end - 4} y={y + 4} textAnchor="middle" className="fill-flow-failure text-[13px] font-bold">
                  ×
                </text>
              )}
            </g>
          );
        })}
        {step >= 4 && (
          <g>
            <rect x={4} y={ROW0 + 3 * ROW_H - 16} width={172} height={26} rx={6} className="fill-flow-side/15 stroke-flow-side" />
            <text x={90} y={ROW0 + 3 * ROW_H + 1} textAnchor="middle" className="fill-flow-side text-[10px] font-medium">
              timeout: was the card charged?
            </text>
          </g>
        )}
      </svg>
      <p className="mt-2 text-sm text-muted-foreground text-pretty" aria-live="polite">
        {CAPTIONS[step]}
      </p>
      {step >= 5 && (
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <p className="rounded-lg border border-l-4 border-l-flow-failure p-2.5 text-sm leading-6">
            <span className="font-medium">“Failed → cancel the order”</span> leaves a customer who was charged for an
            order that no longer exists.
          </p>
          <p className="rounded-lg border border-l-4 border-l-flow-success p-2.5 text-sm leading-6">
            <span className="font-medium">“Unknown → retry with the same key, or ask for its status”</span> finds out
            what really happened.
          </p>
        </div>
      )}
    </SimFrame>
  );
}

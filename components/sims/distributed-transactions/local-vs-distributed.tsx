"use client";

import { useRef } from "react";
import { Database } from "lucide-react";
import { SimFrame } from "@/components/viz/sim-frame";
import { StepPlayer, useStepPlayer } from "@/components/viz/step-player";
import { cn } from "@/lib/utils";

type Tone = "muted" | "primary" | "success" | "failure" | "side";

const ROW: Record<Tone, string> = {
  muted: "border-border text-muted-foreground",
  primary: "border-flow-primary/50 bg-flow-primary/10",
  success: "border-flow-success/50 bg-flow-success/10",
  failure: "border-flow-failure/50 bg-flow-failure/10",
  side: "border-flow-side/50 bg-flow-side/10",
};

const WORK = ["Create order", "Reserve stock", "Charge payment"] as const;
const SERVICES = ["Order Service · orders DB", "Inventory Service · inventory DB", "Payment Service · payments DB"] as const;

/** What each piece of work looks like after `step` moves, in the monolith and in the microservices. */
function monolithRow(i: number, step: number): { tone: Tone; text: string } {
  if (step >= 3) return i === 2 ? { tone: "failure", text: "throws" } : { tone: "muted", text: "rolled back: never existed" };
  if (step > i) return { tone: "primary", text: "inside T, not committed" };
  return { tone: "muted", text: "not yet" };
}

function serviceRow(i: number, step: number): { tone: Tone; text: string } {
  if (i === 2 && step >= 3) return { tone: "failure", text: "fails" };
  if (step > i) return { tone: "success", text: "committed in its own DB" };
  return { tone: "muted", text: "not yet" };
}

const CAPTIONS = [
  "Press Play or Next: the same checkout runs in a monolith and in microservices.",
  "Create the order. Monolith: inside one open transaction. Microservices: Order Service commits its own row.",
  "Reserve stock. Monolith: still the same transaction. Microservices: Inventory Service commits its reservation.",
  "Payment fails. Monolith: ROLLBACK, so the order never existed. Microservices: the order and the reservation are already durable, committed facts in two other databases. There is nothing to roll back.",
];

/** One checkout, step by step: one local transaction versus three independently committed ones. */
export function LocalVsDistributed() {
  const ref = useRef<HTMLDivElement>(null);
  const player = useStepPlayer(3, { target: ref, initialStep: 0, intervalMs: 1400 });
  const { step } = player;
  return (
    <SimFrame ref={ref} label="Local vs distributed" meta="payment fails" controls={<StepPlayer player={player} />}>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <p className="text-sm font-medium">Monolith: one local transaction</p>
          {WORK.map((w, i) => {
            const r = monolithRow(i, step);
            return (
              <div key={w} className={cn("rounded-lg border px-2.5 py-1.5 text-sm transition-colors", ROW[r.tone])}>
                <span className={cn("font-medium", r.tone === "muted" && step >= 3 && "line-through")}>{w}</span>
                <span className="block font-mono text-xs">{r.text}</span>
              </div>
            );
          })}
          <p
            className={cn(
              "flex items-center gap-1.5 rounded-lg border border-dashed px-2.5 py-1.5 font-mono text-xs",
              step >= 3 ? ROW.failure : "text-muted-foreground",
            )}
          >
            <Database aria-hidden className="size-3.5" />
            {step >= 3 ? "one PostgreSQL: ROLLBACK, clean" : "one PostgreSQL, one COMMIT record"}
          </p>
        </div>
        <div className="space-y-1.5">
          <p className="text-sm font-medium">Microservices: no shared transaction</p>
          {SERVICES.map((svc, i) => {
            const r = serviceRow(i, step);
            return (
              <div key={svc} className={cn("rounded-lg border px-2.5 py-1.5 text-sm transition-colors", ROW[r.tone])}>
                <span className="font-medium">{svc}</span>
                <span className="block font-mono text-xs">{r.text}</span>
              </div>
            );
          })}
          <p
            className={cn(
              "rounded-lg border border-dashed px-2.5 py-1.5 font-mono text-xs",
              step >= 3 ? ROW.side : "text-muted-foreground",
            )}
          >
            {step >= 3 ? "nothing to roll back: order + reservation stay" : "talking through Kafka, one commit per DB"}
          </p>
        </div>
      </div>
      <p className="mt-3 text-sm text-muted-foreground text-pretty" aria-live="polite">
        {CAPTIONS[step]}
      </p>
    </SimFrame>
  );
}

"use client";

import { useId, useRef, useState } from "react";
import { Check, X } from "lucide-react";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { SimFrame } from "@/components/viz/sim-frame";
import { StepPlayer, useStepPlayer } from "@/components/viz/step-player";
import { applyInventory, emptyInventory, type InventoryCommand, type InventoryResult } from "@/lib/sim/saga";
import { cn } from "@/lib/utils";

type Delivery = { cmd: InventoryCommand; label: string };

const SCENARIOS = {
  duplicate: {
    label: "Release delivered twice",
    deliveries: [
      { cmd: { type: "reserve", orderId: "42" }, label: "ReserveStock(order 42)" },
      { cmd: { type: "release", orderId: "42" }, label: "ReleaseStock(order 42)" },
      { cmd: { type: "release", orderId: "42" }, label: "ReleaseStock(order 42), redelivered" },
    ],
  },
  overtake: {
    label: "Release overtakes reserve",
    deliveries: [
      { cmd: { type: "release", orderId: "42" }, label: "ReleaseStock(order 42), arrives first" },
      { cmd: { type: "reserve", orderId: "42" }, label: "ReserveStock(order 42), delayed" },
    ],
  },
} satisfies Record<string, { label: string; deliveries: Delivery[] }>;
type ScenarioKey = keyof typeof SCENARIOS;

function replay(deliveries: Delivery[]): InventoryResult[] {
  const results: InventoryResult[] = [];
  let ledger = emptyInventory();
  for (const d of deliveries) {
    const r = applyInventory(ledger, d.cmd);
    results.push(r);
    ledger = r.ledger;
  }
  return results;
}

/** Inventory Service handling duplicate and out-of-order messages without double effects. */
export function IdempotentRelease() {
  const frameRef = useRef<HTMLDivElement>(null);
  const labelId = useId();
  const [scenario, setScenario] = useState<ScenarioKey>("duplicate");
  const { deliveries } = SCENARIOS[scenario];
  const results = replay(deliveries);
  const player = useStepPlayer(deliveries.length, { target: frameRef, initialStep: 0, sequence: scenario, intervalMs: 1400 });
  const { step } = player;
  const ledger = step === 0 ? emptyInventory() : results[step - 1].ledger;
  const reservation = ledger.reservations["42"] ?? "none";

  return (
    <SimFrame
      ref={frameRef}
      label="Inventory Service, at-least-once"
      meta="order 42 · SKU-1 × 2"
      controls={
        <div className="flex flex-wrap items-center justify-between gap-3">
          <ToggleGroup
            aria-labelledby={labelId}
            variant="outline"
            size="sm"
            className="flex-wrap"
            value={[scenario]}
            onValueChange={(value) => {
              const next = value[0] as ScenarioKey | undefined;
              if (next) setScenario(next);
            }}
          >
            {(Object.keys(SCENARIOS) as ScenarioKey[]).map((key) => (
              <ToggleGroupItem key={key} value={key}>
                {SCENARIOS[key].label}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          <StepPlayer player={player} label="Message" />
        </div>
      }
    >
      <span id={labelId} className="sr-only">
        Message scenario
      </span>
      <ol className="mt-3 space-y-2">
        {deliveries.map((d, i) => {
          const shown = i < step;
          const r = results[i];
          return (
            <li
              key={`${scenario}-${i}`}
              className={cn(
                "flex items-start gap-2.5 rounded-lg border p-2.5 text-sm transition-opacity motion-reduce:transition-none",
                !shown && "opacity-40",
              )}
            >
              {shown ? (
                r.ok ? (
                  <Check aria-label="accepted" className="mt-0.5 size-4 shrink-0 text-flow-success" />
                ) : (
                  <X aria-label="refused" className="mt-0.5 size-4 shrink-0 text-flow-failure" />
                )
              ) : (
                <span aria-hidden className="mt-1.5 size-2 shrink-0 rounded-full bg-muted-foreground/50" />
              )}
              <span>
                <span className="block font-mono text-xs">{d.label}</span>
                <span className="block text-muted-foreground" aria-live={i === step - 1 ? "polite" : undefined}>
                  {shown ? r.note : "not delivered yet"}
                </span>
              </span>
            </li>
          );
        })}
      </ol>
      <dl className="mt-3 grid grid-cols-3 gap-2 rounded-lg bg-muted p-2.5 font-mono text-xs">
        <div>
          <dt className="text-muted-foreground">reservation</dt>
          <dd>{reservation}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">units held</dt>
          <dd className="tabular-nums">{ledger.held}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">tombstones</dt>
          <dd>{ledger.tombstones.length > 0 ? ledger.tombstones.map((o) => `order ${o}`).join(", ") : "none"}</dd>
        </div>
      </dl>
    </SimFrame>
  );
}

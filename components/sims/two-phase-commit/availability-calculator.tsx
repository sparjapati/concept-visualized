"use client";

import { useId, useState } from "react";
import { Slider } from "@/components/ui/slider";
import { singleValue } from "@/components/ui/slider-value";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { SimFrame } from "@/components/viz/sim-frame";
import { combinedAvailability } from "@/lib/sim/two-phase-commit";

const PER_SERVICE = [
  { value: "0.99", label: "99%" },
  { value: "0.999", label: "99.9%" },
  { value: "0.9999", label: "99.99%" },
];
const MAX_SERVICES = 10;

const pct = (a: number) => `${(a * 100).toFixed(2)}%`;

/** A 2PC transaction commits only if every participant is up: per-service availabilities multiply. */
export function AvailabilityCalculator() {
  const [services, setServices] = useState(5);
  const [perService, setPerService] = useState("0.999");
  const countId = useId();
  const perId = useId();
  const each = Number(perService);
  const total = combinedAvailability(each, services);
  return (
    <SimFrame
      label="Availability multiplies down"
      meta="every participant must be up"
      controls={
        <>
          <div className="space-y-2">
            <p id={countId} className="text-xs font-medium">
              Services in the transaction: <span className="font-mono">{services}</span>
            </p>
            <Slider aria-labelledby={countId} min={1} max={MAX_SERVICES} step={1} value={services} onValueChange={(v) => setServices(singleValue(v))} />
          </div>
          <div className="space-y-1.5">
            <p id={perId} className="text-xs font-medium">
              Each service’s availability
            </p>
            <ToggleGroup
              aria-labelledby={perId}
              variant="outline"
              size="sm"
              value={[perService]}
              onValueChange={(value) => {
                if (value[0]) setPerService(value[0]);
              }}
            >
              {PER_SERVICE.map((p) => (
                <ToggleGroupItem key={p.value} value={p.value}>
                  {p.label}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </div>
        </>
      }
    >
      <ol className="mt-3 flex flex-wrap items-center gap-1 font-mono text-xs" aria-label={`${services} services`}>
        {Array.from({ length: services }, (_, i) => (
          <li key={i} className="flex items-center gap-1">
            {i > 0 && <span className="text-muted-foreground">×</span>}
            <span className="rounded-md border border-flow-primary/40 bg-flow-primary/10 px-1.5 py-0.5">{pct(each)}</span>
          </li>
        ))}
      </ol>
      <p className="mt-3 text-sm" aria-live="polite">
        The whole transaction:{" "}
        <span className={total < each ? "font-mono font-semibold text-flow-failure" : "font-mono font-semibold"}>{pct(total)}</span>
        {services > 1 && <span className="text-muted-foreground">, lower than any single service</span>}
      </p>
    </SimFrame>
  );
}

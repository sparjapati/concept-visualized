"use client";

import { useState } from "react";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { zoneShares, type ZoneMode } from "@/lib/sim/load-balancing";
import { cn } from "@/lib/utils";

/** The note's example: the local zone has 2 of 10 replicas but half the callers. */
const ZONES = { local: { replicas: 2, traffic: 0.5 }, remote: { replicas: 8, traffic: 0.5 } };
const TOTAL = ZONES.local.replicas + ZONES.remote.replicas;
const EVEN = 1 / TOTAL;

const MODES: { value: ZoneMode; label: string }[] = [
  { value: "ignore", label: "Ignore zones" },
  { value: "hard-pin", label: "Hard-pin local" },
  { value: "spill-over", label: "Prefer local, spill over" },
];

/** Two zones with uneven replica counts: per-replica load and cross-zone traffic under each policy. */
export function ZoneRouting() {
  const [mode, setMode] = useState<ZoneMode>("hard-pin");
  const r = zoneShares(mode, ZONES);
  const hot = r.perReplica.local > EVEN * 1.05;

  return (
    <SimFrame
      label="Zone-aware routing"
      meta={`${Math.round(r.crossZone * 100)}% crosses zones`}
      controls={<OptionPicker label="Policy" options={MODES} value={mode} onChange={setMode} />}
      footnote={`Each zone sends half the traffic. Every replica’s share of all traffic is shown against an even ${Math.round(EVEN * 100)}%; cross-zone requests add ~1–2 ms each and are billed.`}
    >
      <div className="mt-3 grid grid-cols-[2fr_8fr] gap-3" aria-live="polite">
        <Zone
          name="Zone A (local)"
          replicas={ZONES.local.replicas}
          share={r.perReplica.local}
          hot={hot}
        />
        <Zone name="Zone B" replicas={ZONES.remote.replicas} share={r.perReplica.remote} hot={false} />
      </div>
    </SimFrame>
  );
}

function Zone({ name, replicas, share, hot }: { name: string; replicas: number; share: number; hot: boolean }) {
  const pct = Math.round(share * 1000) / 10;
  return (
    <div className="rounded-xl border p-2.5">
      <p className="truncate text-xs font-medium">{name}</p>
      <div
        className="mt-2 flex h-20 items-end gap-1"
        role="img"
        aria-label={`${name}: ${replicas} replicas, each taking ${pct}% of all traffic${hot ? ", a hot spot" : ""}`}
      >
        {Array.from({ length: replicas }, (_, i) => (
          <span key={i} className="relative flex h-full flex-1 items-end rounded-sm bg-muted">
            <span
              className={cn(
                "w-full rounded-sm transition-[height] duration-500 motion-reduce:transition-none",
                hot ? "bg-flow-failure" : "bg-flow-primary",
              )}
              style={{ height: `${Math.min(1, share / 0.3) * 100}%` }}
            />
          </span>
        ))}
      </div>
      <p className={cn("mt-1.5 font-mono text-xs tabular-nums", hot && "text-flow-failure")}>{pct}% each</p>
    </div>
  );
}

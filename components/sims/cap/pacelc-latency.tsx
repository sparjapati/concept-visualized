"use client";

import { useId, useState } from "react";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { SimFrame } from "@/components/viz/sim-frame";
import { NETWORK_PATHS, stalenessWindowMs, writeLatencyMs, type ElseChoice } from "@/lib/sim/pacelc";

const fmt = (ms: number) => (ms < 10 ? `${ms.toFixed(1)} ms` : `${Math.round(ms)} ms`);

/** One write on a healthy network: wait for the replica's ack (EC) or answer locally (EL). */
export function PacelcLatency() {
  const [pathId, setPathId] = useState("mumbai-virginia");
  const labelId = useId();
  const path = NETWORK_PATHS.find((p) => p.id === pathId) ?? NETWORK_PATHS[0];
  const rtts = [path.rttMs];
  const rows: { choice: ElseChoice; title: string; colour: string; note: string }[] = [
    {
      choice: "EC",
      title: "EC: wait for the replica’s ack",
      colour: "var(--flow-primary)",
      note: "Every write pays the round trip, even though nothing is wrong.",
    },
    {
      choice: "EL",
      title: "EL: ack locally, replicate async",
      colour: "var(--flow-side)",
      note: `Fast, but the far replica is behind for at least a one-way trip (~${fmt(stalenessWindowMs("EL", rtts))}).`,
    },
  ];
  const max = Math.max(...rows.map((r) => writeLatencyMs(r.choice, rtts, 2)));

  return (
    <SimFrame label="One write, healthy network" meta="primary + 1 replica">
      <div className="mt-3 space-y-1.5">
        <p id={labelId} className="text-xs font-medium">
          Where the replica is
        </p>
        <ToggleGroup
          aria-labelledby={labelId}
          variant="outline"
          size="sm"
          className="flex-wrap"
          value={[pathId]}
          onValueChange={(value) => value[0] && setPathId(value[0])}
        >
          {NETWORK_PATHS.map((p) => (
            <ToggleGroupItem key={p.id} value={p.id}>
              {p.label} <span className="text-muted-foreground">{p.rttLabel}</span>
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>
      <ul className="mt-4 space-y-3">
        {rows.map((r) => {
          const ms = writeLatencyMs(r.choice, rtts, 2);
          return (
            <li key={r.choice} className="space-y-1">
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className="font-medium">{r.title}</span>
                <span className="font-mono tabular-nums">{fmt(ms)}</span>
              </div>
              <div className="h-2.5 overflow-hidden rounded-full bg-muted" aria-hidden>
                <div className="h-full min-w-1 rounded-full" style={{ width: `${(ms / max) * 100}%`, backgroundColor: r.colour }} />
              </div>
              <p className="text-xs text-muted-foreground">{r.note}</p>
            </li>
          );
        })}
      </ul>
    </SimFrame>
  );
}

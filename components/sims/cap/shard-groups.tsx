"use client";

import { useId, useState } from "react";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { SimFrame } from "@/components/viz/sim-frame";
import { cn } from "@/lib/utils";

const SHARDS = ["A", "B", "C"];

/** Three shards, each its own replica group: a partition inside one only stalls that shard's keys. */
export function ShardGroups() {
  const [partitioned, setPartitioned] = useState<string>("A");
  const labelId = useId();
  const affected = SHARDS.includes(partitioned) ? 1 : 0;

  return (
    <SimFrame label="CAP per replica group" meta="3 shards × 3 replicas, CP">
      <div className="mt-3 space-y-1.5">
        <p id={labelId} className="text-xs font-medium">
          Partition inside
        </p>
        <ToggleGroup
          aria-labelledby={labelId}
          variant="outline"
          size="sm"
          value={[partitioned]}
          onValueChange={(v) => v[0] && setPartitioned(v[0])}
        >
          <ToggleGroupItem value="none">No shard</ToggleGroupItem>
          {SHARDS.map((s) => (
            <ToggleGroupItem key={s} value={s}>
              Shard {s}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>
      <ul className="mt-4 space-y-2" aria-live="polite">
        {SHARDS.map((s) => {
          const hit = s === partitioned;
          const replicas = [1, 2, 3].map((n) => `${s.toLowerCase()}${n}`);
          return (
            <li
              key={s}
              className={cn(
                "flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border px-3 py-2 text-sm",
                hit ? "border-flow-failure/50 bg-flow-failure/5" : "border-flow-success/40 bg-flow-success/5",
              )}
            >
              <span className="w-16 font-medium">Shard {s}</span>
              <span className="flex items-center gap-1 font-mono text-xs">
                {replicas.map((r, i) => (
                  <span key={r} className="flex items-center gap-1">
                    {hit && i > 0 && <span aria-hidden className="h-4 border-l-2 border-dashed border-flow-failure" />}
                    <span className="rounded border px-1.5 py-0.5">{r}</span>
                  </span>
                ))}
              </span>
              <span className={cn("ml-auto text-xs", hit ? "text-flow-failure" : "text-flow-success")}>
                {hit ? `CP stall: no replica reaches a quorum, so shard ${s}’s keys refuse writes` : "serving normally"}
              </span>
            </li>
          );
        })}
      </ul>
      <p className="mt-3 text-xs leading-5 text-muted-foreground">
        Keys refusing writes: <span className="font-mono text-foreground">{affected} of {SHARDS.length}</span> shards. With
        dozens of shards, one partition would touch only a few percent of keys, not 100%.
      </p>
    </SimFrame>
  );
}

"use client";

import { useState } from "react";
import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SimFrame } from "@/components/viz/sim-frame";
import { lruGet, lruSet } from "@/lib/sim/distributed-cache";
import { cn } from "@/lib/utils";

const CAPACITY = 4;
const KEYS = ["a", "b", "c", "d", "e", "f"] as const;

type Panel = { order: string[]; note: string; tone: "hit" | "miss" | "info" };
const START: Panel = { order: [], note: "Empty node, room for 4 keys. GET a key: a miss loads it from the database.", tone: "info" };

/** One node's hash table + recency list: GET refreshes a key, a miss fills it, a full node evicts the least recent. */
export function LruPanel() {
  const [p, setP] = useState<Panel>(START);
  const get = (k: string) => {
    const m = new Map(p.order.map((x) => [x, true as const]));
    if (lruGet(m, k)) {
      setP({ order: [...m.keys()], note: `GET ${k}: hit. ${k} moves to the most-recent end.`, tone: "hit" });
      return;
    }
    const evicted = lruSet(m, k, CAPACITY);
    setP({
      order: [...m.keys()],
      note: `GET ${k}: miss, read the database and SET ${k}.${evicted ? ` Full, so ${evicted} (least recently used) is evicted.` : ""}`,
      tone: "miss",
    });
  };
  return (
    <SimFrame label="One node: LRU" meta={`capacity ${CAPACITY} keys`}
      controls={
        <div className="flex flex-wrap gap-2">
          {KEYS.map((k) => (
            <Button key={k} size="sm" variant="outline" className="font-mono" onClick={() => get(k)}>GET {k}</Button>
          ))}
          <Button size="sm" variant="ghost" className="ml-auto" onClick={() => setP(START)}><RotateCcw aria-hidden />Reset</Button>
        </div>
      }>
      <div className="mt-3 space-y-2 text-sm">
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <span>least recent</span>
          <ol className="flex flex-1 flex-wrap gap-1.5" aria-label="Keys from least to most recently used">
            {Array.from({ length: CAPACITY }, (_, i) => p.order[i]).map((k, i) => (
              <li key={i} className={cn("flex h-8 w-10 items-center justify-center rounded-md border font-mono text-sm",
                k ? "bg-card text-foreground" : "border-dashed")}>{k ?? ""}</li>
            ))}
          </ol>
          <span>most recent</span>
        </div>
        <p aria-live="polite" className={cn("min-h-10 text-xs",
          p.tone === "hit" ? "text-flow-success" : p.tone === "miss" ? "text-flow-side" : "text-muted-foreground")}>{p.note}</p>
      </div>
    </SimFrame>
  );
}

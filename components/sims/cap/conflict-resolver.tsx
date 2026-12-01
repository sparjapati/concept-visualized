"use client";

import { useId, useState } from "react";
import { Slider } from "@/components/ui/slider";
import { singleValue } from "@/components/ui/slider-value";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { SimFrame } from "@/components/viz/sim-frame";
import {
  BASE_CART,
  BASE_LIKES,
  CART_ADD,
  LIKES_ADD,
  WRITE_A_MS,
  WRITE_B_MS,
  counterValue,
  resolveScenario,
  type ConflictData,
  type ConflictStrategy,
} from "@/lib/sim/conflict-resolution";
import { cn } from "@/lib/utils";

const MERGE_LABEL: Record<ConflictData, string> = { cart: "Application merge (union)", likes: "CRDT counter" };
const fmtS = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

/** Two replicas took different writes during a partition; pick how they converge. */
export function ConflictResolver() {
  const [data, setData] = useState<ConflictData>("cart");
  const [strategy, setStrategy] = useState<ConflictStrategy>("lww");
  const [skew, setSkew] = useState(0);
  const dataId = useId();
  const strategyId = useId();
  const skewId = useId();
  const outcome = resolveScenario(data, strategy, skew);
  const base = data === "cart" ? BASE_CART.join(", ") : String(counterValue(BASE_LIKES));
  const writes = [
    { side: "A", what: data === "cart" ? `adds ${CART_ADD.A}` : `+${LIKES_ADD.A} likes`, realMs: WRITE_A_MS, stampMs: WRITE_A_MS },
    { side: "B", what: data === "cart" ? `adds ${CART_ADD.B}` : `+${LIKES_ADD.B} likes`, realMs: WRITE_B_MS, stampMs: WRITE_B_MS + skew },
  ] as const;

  return (
    <SimFrame label="Converge on what?" meta={`start: ${base}`}>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <p id={dataId} className="text-xs font-medium">
            Data
          </p>
          <ToggleGroup
            aria-labelledby={dataId}
            variant="outline"
            size="sm"
            value={[data]}
            onValueChange={(v) => v[0] && setData(v[0] as ConflictData)}
          >
            <ToggleGroupItem value="cart">Shopping cart</ToggleGroupItem>
            <ToggleGroupItem value="likes">Like counter</ToggleGroupItem>
          </ToggleGroup>
        </div>
        <div className="space-y-1.5">
          <p id={strategyId} className="text-xs font-medium">
            Conflict rule
          </p>
          <ToggleGroup
            aria-labelledby={strategyId}
            variant="outline"
            size="sm"
            className="flex-wrap"
            value={[strategy]}
            onValueChange={(v) => v[0] && setStrategy(v[0] as ConflictStrategy)}
          >
            <ToggleGroupItem value="lww">Last write wins</ToggleGroupItem>
            <ToggleGroupItem value="merge">{MERGE_LABEL[data]}</ToggleGroupItem>
          </ToggleGroup>
        </div>
      </div>

      <div className="mt-4 space-y-2">
        <div className="flex items-baseline justify-between text-sm">
          <span id={skewId} className="font-medium">
            Replica B’s clock skew
          </span>
          <span className="font-mono tabular-nums">
            {skew > 0 ? "+" : ""}
            {fmtS(skew)}
          </span>
        </div>
        <Slider aria-labelledby={skewId} min={-2000} max={2000} step={500} value={skew} onValueChange={(v) => setSkew(singleValue(v))} />
      </div>

      <ol className="mt-4 grid gap-2 text-sm sm:grid-cols-2">
        {writes.map((w) => (
          <li
            key={w.side}
            className={cn(
              "rounded-lg border p-2.5",
              outcome.winner === w.side && "border-flow-success/50 bg-flow-success/5",
              outcome.winner !== null && outcome.winner !== w.side && "border-flow-failure/50 bg-flow-failure/5",
            )}
          >
            <p className="font-medium">
              Replica {w.side} {w.what}
            </p>
            <p className="font-mono text-xs text-muted-foreground">
              real time {fmtS(w.realMs)} · its clock says {fmtS(w.stampMs)}
            </p>
          </li>
        ))}
      </ol>

      <div className="mt-3 rounded-lg border bg-muted/30 px-3 py-2 text-sm" aria-live="polite">
        <p>
          Both replicas converge on <span className="font-mono font-medium">{outcome.result}</span>
        </p>
        <p className={cn("text-xs leading-5", outcome.lost.length ? "text-flow-failure" : "text-flow-success")}>
          {outcome.lost.length
            ? `Silently lost: ${outcome.lost.join(", ")}${
                outcome.winner === "A" ? ", even though B’s write really happened later" : ""
              }. Nobody gets an error.`
            : "Nothing lost: the rule merges both writes deterministically."}
        </p>
      </div>
    </SimFrame>
  );
}

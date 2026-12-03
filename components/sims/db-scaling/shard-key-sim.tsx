"use client";

import { useId } from "react";
import { Bar } from "@/components/sims/load-balancing/bar";
import { Switch } from "@/components/ui/switch";
import { OptionPicker } from "@/components/viz/option-picker";
import { entityColour } from "@/components/viz/palette";
import { SimFrame } from "@/components/viz/sim-frame";
import { NODES, QUERY_MIX, SHARD_KEYS, shardKeyReport, type ShardKey } from "@/lib/sim/db-scaling";
import { cn } from "@/lib/utils";
import { useShardKey } from "./store";

export const KEY_LABELS: Record<ShardKey, string> = {
  "customer-id": "hash(customer_id)",
  "order-id": "hash(order_id)",
  "created-at": "range(created_at)",
  region: "region",
};

const VERDICT: Record<ShardKey, string> = {
  "customer-id": "Writes spread evenly, and the hottest query stays on one shard.",
  "order-id": "Writes spread evenly, but the 71% query now asks every shard.",
  "created-at": "Every new order lands on the newest shard; the other seven sit idle.",
  region: "Six possible values, and one region takes 60% of the traffic: a permanent hot spot.",
};

/** The order service from the worked example: pick a shard key, see where writes land and which queries stay on one shard. */
export function ShardKeySim() {
  const { state, dispatch, simRef } = useShardKey();
  const switchId = useId();
  const report = shardKeyReport(state.key, state.partitionInOrderId);
  const canEncode = state.key === "customer-id";

  return (
    <SimFrame
      ref={simRef}
      label="Sharding an order service"
      meta={`${report.singleShard}% single-shard`}
      controls={
        <>
          <OptionPicker
            label="Shard key"
            options={SHARD_KEYS.map((k) => ({ value: k, label: KEY_LABELS[k] }))}
            value={state.key}
            onChange={(key) => dispatch({ type: "set", key })}
          />
          <label htmlFor={switchId} className={cn("flex items-center gap-2 text-sm font-medium", !canEncode && "text-muted-foreground")}>
            <Switch
              id={switchId}
              checked={canEncode && state.partitionInOrderId}
              disabled={!canEncode}
              onCheckedChange={(on) => dispatch({ type: "set", partitionInOrderId: on })}
            />
            Put the partition in the order ID
          </label>
        </>
      }
      footnote={`${NODES} nodes, 1024 fixed logical partitions (128 per node) for the hashed keys. Writes are an hour of new orders; the query mix is the service’s measured traffic.`}
    >
      <p className="mt-3 text-xs font-medium">New writes per node</p>
      <div className="mt-1.5 space-y-1" aria-live="polite">
        {report.writeShares.map((s, i) => (
          <Bar key={i} label={`node ${i + 1}`} value={s} max={1} display={`${Math.round(s * 100)}%`} colour={entityColour(i)} />
        ))}
      </div>
      <p className="mt-3 text-xs font-medium">Query mix</p>
      <ul className="mt-1.5 space-y-1 text-sm">
        {QUERY_MIX.map((q) => {
          const one = report.touches[q.id] === 1;
          return (
            <li key={q.id} className="flex items-baseline justify-between gap-2">
              <span className="min-w-0">
                <span className="font-mono text-xs tabular-nums text-muted-foreground">{q.share}%</span> {q.label}
              </span>
              <span
                className={cn(
                  "shrink-0 rounded border px-1 font-mono text-[10px] leading-4",
                  one ? "border-flow-success/60 text-flow-success" : "border-flow-side/60 text-flow-side",
                )}
              >
                {one ? "1 shard" : `all ${NODES}`}
              </span>
            </li>
          );
        })}
      </ul>
      <p className="mt-3 rounded-lg bg-muted px-2.5 py-2 text-sm text-pretty">
        {VERDICT[state.key]}
        {canEncode &&
          (state.partitionInOrderId
            ? " Each order ID starts with its partition, so lookups by ID go straight to one shard too."
            : " Lookups by order ID still ask every shard, unless the ID carries its partition.")}
      </p>
    </SimFrame>
  );
}

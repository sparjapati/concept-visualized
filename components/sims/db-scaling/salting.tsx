"use client";

import { useState } from "react";
import { Bar } from "@/components/sims/load-balancing/bar";
import { OptionPicker } from "@/components/viz/option-picker";
import { entityColour } from "@/components/viz/palette";
import { SimFrame } from "@/components/viz/sim-frame";
import { SALT_NODES, saltedLoad } from "@/lib/sim/db-scaling";

const BUCKETS = [1, 4, 8, 16, 32];

/** One hot counter salted into N keys: where its writes land, and what each read costs. */
export function Salting() {
  const [buckets, setBuckets] = useState(1);
  const { shares, nodesUsed } = saltedLoad(buckets);

  return (
    <SimFrame
      label="Salting likes:post123"
      meta={`${nodesUsed} of ${SALT_NODES} nodes`}
      controls={
        <OptionPicker
          label="Buckets"
          options={BUCKETS.map((b) => ({ value: String(b), label: b === 1 ? "1 (no salt)" : String(b) }))}
          value={String(buckets)}
          onChange={(v) => setBuckets(Number(v))}
        />
      }
      footnote={`Writes pick a bucket at random; a read fetches all ${buckets} and sums them.`}
    >
      <p className="mt-3 text-xs font-medium">Share of this key’s writes per node</p>
      <div className="mt-1.5 space-y-1" aria-live="polite">
        {shares.map((s, i) => (
          <Bar key={i} label={`node ${i + 1}`} value={s} max={1} display={`${Math.round(s * 100)}%`} colour={entityColour(i)} />
        ))}
      </div>
      <p className="mt-3 text-sm text-pretty">
        {buckets === 1
          ? "One key, one partition: every write to it lands on the same node."
          : nodesUsed < Math.min(buckets, SALT_NODES)
            ? `${buckets} buckets reach ${nodesUsed} nodes, not ${Math.min(buckets, SALT_NODES)}: the suffixed keys are hashed too, so some share a node. Every read now costs ${buckets} fetches and a sum.`
            : buckets > SALT_NODES
              ? `${buckets} buckets reach all ${nodesUsed} nodes, but only because there are far more buckets than nodes. Every read now costs ${buckets} fetches and a sum.`
              : `${buckets} buckets happen to land on ${nodesUsed} different nodes. Every read now costs ${buckets} fetches and a sum.`}
      </p>
    </SimFrame>
  );
}

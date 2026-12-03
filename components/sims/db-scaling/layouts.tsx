"use client";

import { useState } from "react";
import { Check } from "lucide-react";
import { entityColour } from "@/components/viz/palette";
import { cn } from "@/lib/utils";

const ROWS = ["r1", "r2", "r3", "r4", "r5", "r6"];
const COLS = ["id", "name", "email", "bio", "avatar"];

/**
 * The same six-row table laid out three ways: copied whole (replication), split by rows
 * (sharding), split by columns (vertical partitioning).
 */
export function CopyVsSplit() {
  const panels = [
    { title: "Replication", note: "every node holds all the data", nodes: [ROWS, ROWS, ROWS], cols: [COLS, COLS, COLS] },
    { title: "Sharding", note: "each node holds some rows", nodes: [ROWS.slice(0, 2), ROWS.slice(2, 4), ROWS.slice(4)], cols: [COLS, COLS, COLS] },
    { title: "Vertical partitioning", note: "each node holds some columns", nodes: [ROWS, ROWS], cols: [COLS.slice(0, 3), COLS.slice(3)] },
  ];
  return (
    <figure className="grid gap-3 sm:grid-cols-3">
      {panels.map((p) => (
        <div key={p.title} className="rounded-xl border p-3">
          <p className="text-sm font-medium">{p.title}</p>
          <p className="text-xs text-muted-foreground">{p.note}</p>
          <div className="mt-2 flex gap-1.5">
            {p.nodes.map((rows, n) => (
              <div key={n} className="flex-1 rounded border p-1" style={{ borderColor: entityColour(n) }} aria-label={`node ${n + 1}: ${rows.length} rows, ${p.cols[n].length} columns`} role="img">
                {rows.map((r) => (
                  <div key={r} className="mb-0.5 flex gap-px">
                    {p.cols[n].map((c) => (
                      <span key={c} className="h-1.5 flex-1 rounded-[1px]" style={{ backgroundColor: entityColour(n), opacity: 0.55 }} />
                    ))}
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>
      ))}
    </figure>
  );
}

/** Three shards, each its own replicated group: nine machines, three copies of each third. */
export function ShardsAndReplicas() {
  return (
    <figure className="rounded-xl border p-4">
      <p className="rounded-lg border border-dashed px-3 py-1 text-center font-mono text-xs text-muted-foreground">router</p>
      <div className="mt-2 grid grid-cols-3 gap-2">
        {["A", "B", "C"].map((s, i) => (
          <div key={s} className="rounded-lg border-2 p-2" style={{ borderColor: entityColour(i) }}>
            <p className="text-sm font-medium">Shard {s}</p>
            <p className="text-[11px] text-muted-foreground">one third of the rows</p>
            <div className="mt-1.5 flex gap-1 font-mono text-[11px]">
              <span className="rounded border-2 border-flow-primary/60 px-1.5">L</span>
              <span className="rounded border px-1.5">F</span>
              <span className="rounded border px-1.5">F</span>
            </div>
          </div>
        ))}
      </div>
      <figcaption className="mt-2 text-xs text-muted-foreground">
        3 shards × 3 replicas = 9 machines: three copies of each third of the data, each shard with its own leader and failover.
      </figcaption>
    </figure>
  );
}

const CHECKLIST = [
  "Indexes reviewed and query plans checked",
  "N+1s and unbounded queries eliminated",
  "A cache layer exists for the hot read paths",
  "Already on a large instance (not a default-size one)",
  "Read replicas already deployed and used",
  "Native table partitioning tried",
  "BLOBs, search and analytics already moved off the primary",
  "A shard key exists that suits the top 3 query patterns",
  "Team has an answer for cross-shard transactions, unique IDs and rebalancing",
];

/** "Have I earned the right to shard?": any unchecked box is the thing to fix first. */
export function ShardChecklist() {
  const [done, setDone] = useState<boolean[]>(() => CHECKLIST.map(() => false));
  const remaining = done.filter((d) => !d).length;
  return (
    <div className="rounded-xl border p-4">
      <ul className="space-y-1.5">
        {CHECKLIST.map((item, i) => (
          <li key={item}>
            <label className="flex cursor-pointer items-start gap-2 text-sm">
              <input
                type="checkbox"
                className="peer sr-only"
                checked={done[i]}
                onChange={(e) => setDone((d) => d.map((v, j) => (j === i ? e.target.checked : v)))}
              />
              <span
                aria-hidden
                className={cn(
                  "mt-0.5 flex size-4 shrink-0 items-center justify-center rounded border peer-focus-visible:ring-3 peer-focus-visible:ring-ring/50",
                  done[i] && "border-flow-success bg-flow-success text-background",
                )}
              >
                {done[i] && <Check className="size-3" />}
              </span>
              <span className={cn(done[i] && "text-muted-foreground line-through")}>{item}</span>
            </label>
          </li>
        ))}
      </ul>
      <p
        className={cn(
          "mt-3 rounded-lg border px-2.5 py-2 text-sm",
          remaining === 0 ? "border-flow-success/50 bg-flow-success/10" : "border-flow-side/50 bg-flow-side/10",
        )}
        aria-live="polite"
      >
        {remaining === 0
          ? "Every box ticked: sharding is a reasonable next step."
          : `${remaining} not yet. Any “no” means fix that first.`}
      </p>
    </div>
  );
}

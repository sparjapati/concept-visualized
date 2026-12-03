"use client";

import { useState } from "react";
import { Legend } from "@/components/viz/legend";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import {
  INVALIDATIONS,
  READ_EVERY_SEC,
  TIMELINE_SEC,
  TTL_SEC,
  WRITES_AT_SEC,
  invalidationTimeline,
  type Invalidation,
  type ReadResult,
} from "@/lib/sim/caching";

const LABELS: Record<Invalidation, string> = {
  ttl: `TTL ${TTL_SEC} s`,
  explicit: "Delete on write",
  versioned: "Versioned keys",
  "write-through": "Write-through",
};

const COLOUR: Record<ReadResult, string> = {
  fresh: "var(--flow-success)",
  stale: "var(--flow-failure)",
  miss: "var(--flow-side)",
};

const W = 340;
const H = 92;
const PAD = { l: 14, r: 14 };
const x = (t: number) => PAD.l + (t / TIMELINE_SEC) * (W - PAD.l - PAD.r);
const READ_Y = 52;

/** Reads of one key every few seconds while the database changes twice, under each invalidation strategy. */
export function InvalidationTimeline() {
  const [strategy, setStrategy] = useState<Invalidation>("ttl");
  const { reads, orphaned } = invalidationTimeline(strategy);
  const count = (r: ReadResult) => reads.filter((x) => x.result === r).length;

  return (
    <SimFrame
      label="Reading one key for a minute"
      meta={`a read every ${READ_EVERY_SEC} s`}
      controls={
        <OptionPicker
          label="Invalidation"
          options={INVALIDATIONS.map((s) => ({ value: s, label: LABELS[s] }))}
          value={strategy}
          onChange={setStrategy}
        />
      }
      footnote={`The database changes from v1 to v2 at ${WRITES_AT_SEC[0]} s and to v3 at ${WRITES_AT_SEC[1]} s. Each dot is a read, labelled with the version it returned.`}
    >
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="mt-3 block w-full"
        role="img"
        aria-label={`${LABELS[strategy]}: ${count("fresh")} fresh reads, ${count("stale")} stale, ${count("miss")} misses.`}
      >
        <line x1={x(0)} x2={x(TIMELINE_SEC)} y1={READ_Y} y2={READ_Y} className="stroke-border" />
        {WRITES_AT_SEC.map((t, i) => (
          <g key={t}>
            <line x1={x(t)} x2={x(t)} y1={14} y2={READ_Y + 10} strokeDasharray="2 2" className="stroke-flow-primary" />
            <text x={x(t)} y={10} textAnchor="middle" className="fill-flow-primary font-mono text-[8px]">
              write v{i + 2}
            </text>
          </g>
        ))}
        {reads.map((r) => (
          <g key={r.t}>
            <circle cx={x(r.t)} cy={READ_Y} r={7.5} fill={COLOUR[r.result]} fillOpacity={0.18} stroke={COLOUR[r.result]} />
            <text x={x(r.t)} y={READ_Y + 2.5} textAnchor="middle" className="fill-foreground font-mono text-[7px]">
              {r.served}
            </text>
          </g>
        ))}
        {[0, 30, 60].map((t, i, all) => (
          <text
            key={t}
            x={x(t)}
            y={H - 4}
            textAnchor={i === 0 ? "start" : i === all.length - 1 ? "end" : "middle"}
            className="fill-muted-foreground font-mono text-[8px]"
          >
            {t} s
          </text>
        ))}
      </svg>
      <Legend
        className="mt-1"
        items={[
          { label: `fresh (${count("fresh")})`, colour: COLOUR.fresh },
          { label: `stale (${count("stale")})`, colour: COLOUR.stale },
          { label: `miss (${count("miss")})`, colour: COLOUR.miss },
        ]}
      />
      {orphaned.length > 0 && (
        <p className="mt-2 font-mono text-xs text-muted-foreground">
          left behind, never deleted: {orphaned.join(", ")}
        </p>
      )}
    </SimFrame>
  );
}

"use client";

import { useState } from "react";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { seedingCost } from "@/lib/sim/reflink";
import { fmtSeconds } from "./clone-sim";

const BOXES = [1, 5, 20, 50];
const DIVERGENCE = [0, 5, 25, 100];

const fmtGB = (gb: number) => (gb >= 1000 ? `${(gb / 1000).toFixed(1)} TB` : `${Math.round(gb)} GB`);

/** Seeding a fleet of environments from one 300 GB masked snapshot. */
export function SeedingSim() {
  const [boxes, setBoxes] = useState(20);
  const [div, setDiv] = useState(5);
  const c = seedingCost(300, boxes, div / 100);
  const max = Math.max(c.full.diskGB, c.reflink.diskGB);

  const rows = [
    { name: "Dump and restore (full copy)", cost: c.full, colour: "bg-flow-failure/60" },
    { name: "Reflink clone", cost: c.reflink, colour: "bg-flow-success/60" },
  ];

  return (
    <SimFrame
      label="Seeding a fleet from one snapshot"
      meta="300 GB database"
      controls={
        <>
          <OptionPicker label="Environments" options={BOXES.map((n) => ({ value: String(n), label: String(n) }))} value={String(boxes)} onChange={(v) => setBoxes(Number(v))} />
          <OptionPicker label="Data each one rewrites" options={DIVERGENCE.map((n) => ({ value: String(n), label: `${n}%` }))} value={String(div)} onChange={(v) => setDiv(Number(v))} />
        </>
      }
      footnote="At 100% rewritten, a reflinked fleet costs as much space as copies. The saving is the part nobody touches."
    >
      <ul className="mt-3 space-y-3" aria-live="polite">
        {rows.map((r) => (
          <li key={r.name}>
            <div className="flex justify-between gap-2 text-xs">
              <span>{r.name}</span>
              <span className="font-mono tabular-nums">
                {fmtGB(r.cost.diskGB)}, {fmtSeconds(r.cost.seconds)}
              </span>
            </div>
            <div className="mt-0.5 h-3 rounded-sm bg-muted/40" aria-hidden>
              <div className={`h-full rounded-sm ${r.colour} transition-[width] motion-reduce:transition-none`} style={{ width: `${(r.cost.diskGB / max) * 100}%` }} />
            </div>
          </li>
        ))}
      </ul>
    </SimFrame>
  );
}

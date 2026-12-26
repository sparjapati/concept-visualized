"use client";

import { SimFrame } from "@/components/viz/sim-frame";
import { factoryFrequencyMhz, relativityPerDay } from "@/lib/sim/gps";

const W = 360;
const BAR_H = 22;
const LABEL_W = 132;
const ZERO_X = LABEL_W + 56;
const SCALE = (W - ZERO_X - 44) / 46; // px per µs/day, so +46 fits

const us = (n: number) => `${n > 0 ? "+" : "−"}${Math.abs(n).toFixed(1)} µs/day`;

/** The two relativistic effects on a GPS satellite clock, their sum, and what the factory offset does about it. */
export function RelativityBars() {
  const r = relativityPerDay();
  const rows = [
    { label: "Orbital speed (special)", value: r.specialUs, colour: "var(--flow-primary)" },
    { label: "Weaker gravity (general)", value: r.generalUs, colour: "var(--flow-side)" },
    { label: "Net, uncorrected", value: r.netUs, colour: "var(--flow-failure)" },
  ];
  const height = rows.length * (BAR_H + 10) + 8;
  return (
    <SimFrame
      label="Satellite clock vs ground clock"
      meta="computed, circular orbit"
      footnote={`Computed from GM, the nominal orbit radius (26,561.75 km) and the geoid potential, as in Ashby (2003). The fix: the clock is set to ${factoryFrequencyMhz().toFixed(11)} MHz on the ground (Δf/f = −4.4647 × 10⁻¹⁰, IS-GPS-200), so it ticks 10.23 MHz in orbit.`}
    >
      <svg viewBox={`0 0 ${W} ${height}`} className="mt-3 w-full" role="img" aria-label={rows.map((row) => `${row.label} ${us(row.value)}`).join("; ")}>
        <line x1={ZERO_X} x2={ZERO_X} y1={0} y2={height} stroke="var(--border)" strokeWidth={1.5} />
        {rows.map((row, i) => {
          const y = 4 + i * (BAR_H + 10);
          const w = Math.abs(row.value) * SCALE;
          const x = row.value < 0 ? ZERO_X - w : ZERO_X;
          return (
            <g key={row.label}>
              <text x={0} y={y + BAR_H / 2 + 4} className="fill-foreground text-[11px]">
                {row.label}
              </text>
              <rect x={x} y={y} width={w} height={BAR_H} rx={3} fill={row.colour} opacity={0.85} />
              <text
                x={row.value < 0 ? x - 4 : x + w + 4}
                y={y + BAR_H / 2 + 4}
                textAnchor={row.value < 0 ? "end" : "start"}
                className="fill-foreground font-mono text-[10px] tabular-nums"
              >
                {row.value.toFixed(1).replace("-", "−")}
              </text>
            </g>
          );
        })}
      </svg>
      <p className="mt-2 text-xs text-muted-foreground text-pretty">
        Bars in µs per day; positive means the satellite clock gains on a ground clock. Left alone, {us(r.netUs)} is {r.rangeKmPerDay.toFixed(1)} km
        of range error a day.
      </p>
    </SimFrame>
  );
}

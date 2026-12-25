"use client";

import { useState } from "react";
import { Legend } from "@/components/viz/legend";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { entityColour } from "@/components/viz/palette";
import { berkeleyRound, commitWait } from "@/lib/sim/clock-sync";
import { cn } from "@/lib/utils";

const sign = (n: number) => (n === 0 ? "0" : `${n > 0 ? "+" : "−"}${Math.abs(Math.round(n * 10) / 10)}`);

/** Illustrative offsets from the master's clock, as the master measured them. */
const BERKELEY_MACHINES = [
  { name: "Master", offset: 0 },
  { name: "B", offset: 25 },
  { name: "C", offset: -10 },
  { name: "D", offset: 300 },
];
const BERKELEY_THRESHOLD = 100;

/** One Berkeley round, computed: which clocks count, the average, and each machine's correction. */
export function BerkeleyRoundCard() {
  const r = berkeleyRound(
    BERKELEY_MACHINES.map((m) => m.offset),
    BERKELEY_THRESHOLD,
  );
  return (
    <SimFrame
      label="One Berkeley round"
      meta="illustrative ms"
      footnote={`Offsets are relative to the master. Clocks more than ${BERKELEY_THRESHOLD} ms from the median are left out of the average but still corrected. The group ends on ${sign(r.average)} ms from the master, and nobody knows how far that is from real time.`}
    >
      <table className="mt-3 w-full text-xs">
        <thead className="text-muted-foreground">
          <tr className="text-left">
            <th className="py-1 font-normal">Machine</th>
            <th className="py-1 font-normal">Measured offset</th>
            <th className="py-1 font-normal">In average?</th>
            <th className="py-1 text-right font-normal">Told to adjust</th>
          </tr>
        </thead>
        <tbody className="font-mono">
          {BERKELEY_MACHINES.map((m, i) => (
            <tr key={m.name} className="border-t">
              <td className="py-1 font-sans">
                <span aria-hidden className="mr-1.5 inline-block size-2 rounded-full" style={{ backgroundColor: entityColour(i) }} />
                {m.name}
              </td>
              <td className="py-1">{sign(m.offset)} ms</td>
              <td className={cn("py-1 font-sans", !r.included[i] && "text-flow-failure")}>{r.included[i] ? "yes" : "no, outlier"}</td>
              <td className="py-1 text-right">{sign(r.adjustments[i])} ms</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 text-xs">
        Average of the included clocks: <span className="font-mono font-medium">{sign(r.average)} ms</span>
      </p>
    </SimFrame>
  );
}

const EPSILONS = ["1", "4", "7"] as const;

/** TT.now() as an interval, and how long commit wait holds a write before it becomes visible. */
export function CommitWaitCard() {
  const [eps, setEps] = useState<(typeof EPSILONS)[number]>("4");
  const e = Number(eps);
  const w = commitWait(e);
  const W = 360;
  const H = 92;
  const max = 16; // ms of true time shown
  const x = (t: number) => 16 + (t / max) * (W - 32);
  return (
    <SimFrame
      label="Commit wait"
      meta="ε from the Spanner paper"
      controls={<OptionPicker label="Uncertainty ε" options={EPSILONS.map((v) => ({ value: v, label: `${v} ms` }))} value={eps} onChange={setEps} />}
      footnote="True time runs left to right from the moment the leader asks TrueTime. The write is acknowledged and visible only once even the earliest possible time is past its timestamp."
    >
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-3 w-full" role="img" aria-label={`With ε = ${e} ms the timestamp is ${w.timestamp} ms ahead and the wait lasts ${w.waitMs} ms`}>
        <line x1={x(0)} x2={x(max)} y1={70} y2={70} stroke="var(--border)" strokeWidth={2} />
        {[0, 4, 8, 12, 16].map((t) => (
          <text key={t} x={x(t)} y={86} textAnchor="middle" className="fill-muted-foreground font-mono text-[8px]">
            {t} ms
          </text>
        ))}
        {/* TT.now() at the start: [−ε, +ε] */}
        <rect x={x(0) - (x(e) - x(0))} y={14} width={2 * (x(e) - x(0))} height={10} rx={3} fill="color-mix(in oklab, var(--flow-primary) 30%, transparent)" stroke="var(--flow-primary)" />
        <text x={x(0)} y={10} className="fill-foreground text-[8.5px]">
          TT.now() = [−ε, +ε]
        </text>
        <line x1={x(w.timestamp)} x2={x(w.timestamp)} y1={14} y2={70} stroke="var(--flow-side)" strokeDasharray="3 3" />
        <text x={x(w.timestamp) + 3} y={36} className="fill-flow-side text-[8.5px]">
          s = latest
        </text>
        {/* TT.now() when earliest passes s */}
        <rect x={x(w.waitMs - e)} y={44} width={x(w.waitMs + e) - x(w.waitMs - e)} height={10} rx={3} fill="color-mix(in oklab, var(--flow-success) 30%, transparent)" stroke="var(--flow-success)" />
        <line x1={x(0)} x2={x(w.waitMs)} y1={64} y2={64} stroke="var(--flow-failure)" strokeWidth={3} />
        <text x={x(w.waitMs) + 3} y={67} className="fill-flow-failure font-mono text-[8.5px]">
          wait {w.waitMs} ms
        </text>
      </svg>
      <Legend
        className="mt-1"
        items={[
          { label: "TT.now() when asked", colour: "var(--flow-primary)", shape: "square" },
          { label: "TT.now() once earliest > s", colour: "var(--flow-success)", shape: "square" },
          { label: "commit wait ≈ 2ε", colour: "var(--flow-failure)", shape: "square" },
        ]}
      />
    </SimFrame>
  );
}

/** A leap second applied as a step versus spread over 24 hours, as each clock's lead over elapsed SI seconds. */
export function LeapSmearCard() {
  const W = 360;
  const H = 120;
  const L = 44;
  const top = 12;
  const bottom = 92;
  // hours from noon before (0) to noon after (24); midnight at 12
  const x = (h: number) => L + (h / 28) * (W - L - 8);
  const y = (s: number) => top + (-s / 1) * (bottom - top);
  const xs = (h: number) => x(h + 2);
  return (
    <SimFrame
      label="Step vs smear"
      meta="one inserted leap second"
      footnote="Both clocks end one second behind a count of elapsed seconds. The stepped clock gets there in one jump at midnight (23:59:59 is followed by 23:59:60, or the same second repeated); the smeared clock runs about 11.6 ppm slow for 24 hours and never jumps."
    >
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-3 w-full" role="img" aria-label="The stepped clock drops one second at midnight; the smeared clock slopes down by one second from noon to noon">
        <line x1={L} x2={W - 8} y1={y(0)} y2={y(0)} stroke="var(--border)" />
        <line x1={L} x2={W - 8} y1={y(-1)} y2={y(-1)} stroke="var(--border)" strokeDasharray="2 3" />
        <text x={L - 4} y={y(0) + 3} textAnchor="end" className="fill-muted-foreground font-mono text-[8px]">
          0 s
        </text>
        <text x={L - 4} y={y(-1) + 3} textAnchor="end" className="fill-muted-foreground font-mono text-[8px]">
          −1 s
        </text>
        {[
          { h: 0, t: "noon" },
          { h: 12, t: "midnight UTC" },
          { h: 24, t: "noon" },
        ].map(({ h, t }) => (
          <g key={h}>
            <line x1={xs(h)} x2={xs(h)} y1={top - 4} y2={bottom + 2} stroke="var(--border)" strokeDasharray="2 3" />
            <text x={xs(h)} y={H - 14} textAnchor="middle" className="fill-muted-foreground font-mono text-[8px]">
              {t}
            </text>
          </g>
        ))}
        <path d={`M${xs(-2)},${y(0)} L${xs(12)},${y(0)} L${xs(12)},${y(-1)} L${xs(26)},${y(-1)}`} fill="none" stroke="var(--flow-failure)" strokeWidth={2} />
        <path d={`M${xs(-2)},${y(0) + 1} L${xs(0)},${y(0) + 1} L${xs(24)},${y(-1) - 1} L${xs(26)},${y(-1) - 1}`} fill="none" stroke="var(--flow-success)" strokeWidth={2} />
      </svg>
      <Legend
        items={[
          { label: "step (one jump)", colour: "var(--flow-failure)", shape: "square" },
          { label: "24-hour linear smear", colour: "var(--flow-success)", shape: "square" },
        ]}
      />
    </SimFrame>
  );
}

"use client";

import { useId, useState } from "react";
import { Switch } from "@/components/ui/switch";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { scheduleRuns, type ScheduleMode } from "@/lib/sim/java-thread-pools";

const PERIOD = 1000;
const DURATIONS = [300, 2500, 300, 300, 300, 300, 300, 300, 300] as const;
const SPAN = 8 * 1000;
const FAIL_AT = 4;

const W = 340;
const H = 64;
const L = 6;
const x = (t: number) => L + (t / SPAN) * (W - L * 2);

/** The runs of one periodic task, the second of which overruns, under fixed rate or fixed delay. */
export function ScheduleTimeline() {
  const [mode, setMode] = useState<ScheduleMode>("fixedRate");
  const [throws, setThrows] = useState(false);
  const switchId = useId();
  const runs = scheduleRuns(mode, PERIOD, DURATIONS, SPAN, throws ? FAIL_AT : undefined);
  const ticks = Array.from({ length: SPAN / PERIOD }, (_, i) => i * PERIOD);

  return (
    <SimFrame
      label="One periodic task, period 1 s"
      footnote="Illustrative: run 2 takes 2.5 s, every other run 0.3 s. Faint ticks mark the fixed-rate grid (0, 1 s, 2 s…)."
      controls={
        <div className="flex flex-wrap items-end justify-between gap-3">
          <OptionPicker
            label="Method"
            options={[
              { value: "fixedRate", label: "scheduleAtFixedRate" },
              { value: "fixedDelay", label: "scheduleWithFixedDelay" },
            ]}
            value={mode}
            onChange={setMode}
          />
          <label htmlFor={switchId} className="flex items-center gap-2 text-sm font-medium">
            <Switch id={switchId} checked={throws} onCheckedChange={setThrows} />
            Run {FAIL_AT + 1} throws
          </label>
        </div>
      }
    >
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="mt-3 block w-full rounded-md bg-muted/40"
        role="img"
        aria-label={`${runs.length} runs in ${SPAN / 1000} s; starts at ${runs.map((r) => (r.start / 1000).toFixed(1)).join(", ")} s.`}
      >
        {ticks.map((t) => (
          <g key={t}>
            <line x1={x(t)} x2={x(t)} y1={8} y2={44} className="stroke-muted-foreground" strokeWidth={0.5} strokeDasharray="2 2" />
            <text x={x(t) + 1.5} y={H - 4} className="fill-muted-foreground font-mono text-[7px]">
              {t / 1000}s
            </text>
          </g>
        ))}
        {runs.map((r, i) => (
          <g key={i}>
            <rect
              x={x(r.start)}
              y={18}
              width={Math.max(2, x(Math.min(r.end, SPAN)) - x(r.start))}
              height={16}
              rx={2}
              fill={r.failed ? "var(--flow-failure)" : "var(--flow-primary)"}
              stroke="var(--card)"
              strokeWidth={0.8}
            />
            <text x={x(r.start) + 2} y={14} className="fill-foreground font-mono text-[7px]">
              {i + 1}
            </text>
          </g>
        ))}
        {throws && runs.at(-1)?.failed && (
          <text x={x(runs.at(-1)!.end) + 4} y={30} className="fill-flow-failure font-mono text-[8px]">
            threw: no more runs, ever
          </text>
        )}
      </svg>
    </SimFrame>
  );
}

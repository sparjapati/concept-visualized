"use client";

import { useId } from "react";
import { Slider } from "@/components/ui/slider";
import { singleValue } from "@/components/ui/slider-value";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { HORIZON_MS, STRATEGIES, TIMER_COUNTS, formatCount, runStrategy, wakeTimes, type Strategy } from "@/lib/sim/scheduler";
import { cn } from "@/lib/utils";
import { useTimers } from "./store";

export const STRATEGY_LABELS: Record<Strategy, string> = { poll: "Poll every 1 ms", heap: "Min-heap", wheel: "Timer wheel (10 ms)" };

const W = 360;
const H = 46;
const WINDOW_MS = 50;
const X0 = 6;
const X1 = W - 6;
const x = (ms: number) => X0 + (ms / WINDOW_MS) * (X1 - X0);

/** At most `cap` marks, picked evenly across the whole list so dense timelines stay representative. */
function sample(times: number[], cap = 250): number[] {
  if (times.length <= cap) return times;
  return Array.from({ length: cap }, (_, i) => times[Math.floor((i * times.length) / cap)]);
}

const late = (ms: number) => (ms < 1 ? `${ms * 1000} µs` : `${ms} ms`);

/** The same timers run by polling, a min-heap or a timer wheel: wake-ups, work and lateness. */
export function TimersSim() {
  const { state, dispatch, simRef } = useTimers();
  const sliderId = useId();
  const timers = TIMER_COUNTS[state.countIndex];
  const r = runStrategy(state.strategy, timers);
  const allWakes = wakeTimes(state.strategy, timers, WINDOW_MS, 10_000);
  const wakes = sample(allWakes);
  const deadlines = sample(wakeTimes("heap", timers, WINDOW_MS, 10_000));
  const all = STRATEGIES.map((s) => ({ s, r: runStrategy(s, timers) }));

  return (
    <SimFrame
      ref={simRef}
      label="Running the timers"
      meta={`${formatCount(timers)} timers`}
      controls={
        <>
          <OptionPicker
            label="Scheduler"
            options={STRATEGIES.map((s) => ({ value: s, label: STRATEGY_LABELS[s] }))}
            value={state.strategy}
            onChange={(strategy) => dispatch({ type: "set", strategy })}
          />
          <div className="flex items-center gap-3 text-sm">
            <span id={sliderId} className="shrink-0 font-medium">
              Timers
            </span>
            <Slider
              aria-labelledby={sliderId}
              aria-valuetext={`${timers} timers`}
              className="min-w-16 flex-1"
              min={0}
              max={TIMER_COUNTS.length - 1}
              step={1}
              value={state.countIndex}
              onValueChange={(v) => dispatch({ type: "set", countIndex: singleValue(v) })}
            />
            <span className="w-14 shrink-0 text-right font-mono text-xs tabular-nums" aria-hidden>
              {formatCount(timers)}
            </span>
          </div>
        </>
      }
      footnote={`Deadlines spread evenly over ${HORIZON_MS / 1000} seconds. Timeline: the first ${WINDOW_MS} ms (dots: deadlines; marks: wake-ups${allWakes.length > wakes.length ? ", sampled" : ""}).`}
    >
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-3 block w-full" role="img" aria-label={`First ${WINDOW_MS} ms: ${allWakes.length} wake-ups.`}>
        <line x1={X0} x2={X1} y1={14} y2={14} className="stroke-border" />
        {deadlines.map((t) => (
          <circle key={`d${t}`} cx={x(t)} cy={14} r={1.6} className="fill-flow-side" />
        ))}
        <line x1={X0} x2={X1} y1={34} y2={34} className="stroke-border" />
        {wakes.map((t) => (
          <rect key={`w${t}`} x={x(t) - 0.6} y={27} width={1.2} height={14} className="fill-flow-primary" />
        ))}
        <text x={X0} y={8} className="fill-muted-foreground font-mono text-[7px]">
          deadlines
        </text>
        <text x={X0} y={25} className="fill-muted-foreground font-mono text-[7px]">
          scheduler wakes up
        </text>
      </svg>
      <div className="flex justify-between font-mono text-[9px] text-muted-foreground">
        <span>0 ms</span>
        <span>{WINDOW_MS} ms</span>
      </div>

      <div className="mt-2 grid grid-cols-3 gap-2">
        {[
          { label: "Wake-ups", value: formatCount(r.wakeUps), sub: r.emptyWakeUps > 0 ? `${formatCount(r.emptyWakeUps)} for nothing` : "none wasted" },
          { label: "Operations", value: formatCount(r.operations), sub: "checks and moves" },
          { label: "Worst lateness", value: late(r.worstLateMs), sub: "after a deadline" },
        ].map((t) => (
          <div key={t.label} className="rounded-lg border px-2 py-1.5">
            <p className="text-[10px] leading-3 text-muted-foreground">{t.label}</p>
            <p className="mt-0.5 font-mono text-sm tabular-nums">{t.value}</p>
            <p className="text-[10px] leading-3 text-muted-foreground">{t.sub}</p>
          </div>
        ))}
      </div>

      <p className="mt-3 min-h-[6.5rem] text-sm leading-5 text-pretty" aria-live="polite">
        {r.caption}
      </p>

      <table className="mt-1 w-full font-mono text-[10px] leading-4 tabular-nums">
        <thead>
          <tr className="text-left text-muted-foreground">
            <th className="px-1 font-normal"></th>
            <th className="px-1 text-right font-normal">wake-ups</th>
            <th className="px-1 text-right font-normal">operations</th>
            <th className="px-1 text-right font-normal">late by</th>
          </tr>
        </thead>
        <tbody>
          {all.map(({ s, r: row }) => (
            <tr key={s} className={cn(s === state.strategy ? "bg-flow-primary/10 font-medium text-foreground" : "text-muted-foreground")}>
              <td className="px-1">{STRATEGY_LABELS[s]}</td>
              <td className="px-1 text-right">{formatCount(row.wakeUps)}</td>
              <td className="px-1 text-right">{formatCount(row.operations)}</td>
              <td className="px-1 text-right">{late(row.worstLateMs)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </SimFrame>
  );
}

"use client";

import { Switch } from "@/components/ui/switch";
import { SimFrame } from "@/components/viz/sim-frame";
import { BINS, HORIZON_MS, SLOW_MS, fmt, simulate } from "@/lib/sim/tomcat-threading";
import { cn } from "@/lib/utils";
import { SliderRow } from "./slider-row";
import { DURATION_OPTIONS, RATE_OPTIONS, SLOW_OPTIONS, THREAD_OPTIONS, useLoad } from "./store";

const W = 360;
const X0 = 4;
const X1 = W - 4;
const bar = (X1 - X0) / BINS;

const ms = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(n >= 10_000 ? 0 : 1)} s` : `${Math.round(n)} ms`);

const VERDICT = {
  ok: { label: "no queue", tone: "border-flow-success/50 bg-flow-success/10" },
  queueing: { label: "queueing", tone: "border-flow-side/50 bg-flow-side/10" },
  overload: { label: "overloaded", tone: "border-flow-failure/50 bg-flow-failure/10" },
} as const;

function Chart({ values, max, h, className, limit, label }: { values: number[]; max: number; h: number; className: string; limit?: number; label: string }) {
  const y = (v: number) => h - (Math.min(v, max) / Math.max(max, 1)) * (h - 2) - 1;
  return (
    <svg viewBox={`0 0 ${W} ${h}`} className="block w-full" role="img" aria-label={label}>
      <line x1={X0} x2={X1} y1={h - 0.5} y2={h - 0.5} className="stroke-border" />
      {values.map((v, i) =>
        v > 0 ? <rect key={i} x={X0 + i * bar} y={y(v)} width={Math.max(bar - 0.4, 0.5)} height={h - y(v) - 1} className={className} /> : null,
      )}
      {limit !== undefined && (
        <line x1={X0} x2={X1} y1={y(limit)} y2={y(limit)} className="stroke-flow-failure" strokeDasharray="3 2" strokeWidth={1} />
      )}
    </svg>
  );
}

/** Arrival rate, request duration and pool size in: who is busy, who waits and for how long, out. */
export function LoadSim() {
  const { state, dispatch, simRef } = useLoad();
  const threads = THREAD_OPTIONS[state.threads];
  const durationMs = DURATION_OPTIONS[state.duration];
  const rate = RATE_OPTIONS[state.rate];
  const slowPct = SLOW_OPTIONS[state.slow];
  const r = simulate({ threads, durationMs, rate, slowShare: slowPct / 100, virtual: state.virtual });
  const v = VERDICT[r.verdict];
  const busyMax = Math.max(state.virtual ? 0 : threads, r.peakBusy);

  return (
    <SimFrame
      ref={simRef}
      label="The worker pool under load"
      meta={`${fmt(r.requests)} requests in ${HORIZON_MS / 1000} s`}
      controls={
        <>
          <SliderRow label="Arrival rate" options={RATE_OPTIONS} index={state.rate} onIndex={(rate) => dispatch({ type: "set", rate })} format={(n) => `${fmt(n)} /s`} />
          <SliderRow label="Request takes" options={DURATION_OPTIONS} index={state.duration} onIndex={(duration) => dispatch({ type: "set", duration })} format={ms} />
          <SliderRow label="Worker threads" options={THREAD_OPTIONS} index={state.threads} onIndex={(t) => dispatch({ type: "set", threads: t })} format={(n) => (state.virtual ? "unused" : String(n))} />
          <SliderRow label="Hung requests" options={SLOW_OPTIONS} index={state.slow} onIndex={(slow) => dispatch({ type: "set", slow })} format={(n) => `${n}% × ${SLOW_MS / 1000} s`} />
          <label className="flex items-center gap-2 text-sm">
            <Switch checked={state.virtual} onCheckedChange={(virtual) => dispatch({ type: "set", virtual })} />
            Virtual threads (<code className="font-mono text-xs">spring.threads.virtual.enabled</code>)
          </label>
        </>
      }
      footnote="Arrivals are evenly spaced; each takes a worker for its whole duration. Dashed red line: threads.max. Waiting requests sit in the pool's unbounded queue; nothing is refused."
    >
      <div className="mt-3 space-y-2">
        <div>
          <p className="mb-0.5 flex justify-between text-[10px] text-muted-foreground">
            <span>Workers busy</span>
            <span className="font-mono">peak {fmt(r.peakBusy)}{state.virtual ? "" : ` of ${threads}`}</span>
          </p>
          <Chart
            values={r.busy}
            max={busyMax}
            h={52}
            className="fill-flow-primary"
            limit={state.virtual ? undefined : threads}
            label={`Busy workers over ${HORIZON_MS / 1000} seconds, peak ${r.peakBusy}`}
          />
        </div>
        <div>
          <p className="mb-0.5 flex justify-between text-[10px] text-muted-foreground">
            <span>Requests waiting for a worker</span>
            <span className="font-mono">peak {fmt(r.peakQueued)}</span>
          </p>
          <Chart values={r.queued} max={Math.max(r.peakQueued, 1)} h={40} className="fill-flow-failure/70" label={`Queued requests over ${HORIZON_MS / 1000} seconds, peak ${r.peakQueued}`} />
        </div>
      </div>

      <div className="mt-2 grid grid-cols-4 gap-1.5">
        {[
          { label: "Utilisation", value: state.virtual ? "n/a" : `${Math.round(r.utilisation * 100)}%` },
          { label: "Median wait", value: ms(r.waitP50Ms) },
          { label: "p99 wait", value: ms(r.waitP99Ms) },
          { label: "p99 latency", value: ms(r.latencyP99Ms) },
        ].map((t) => (
          <div key={t.label} className="rounded-lg border px-2 py-1">
            <p className="text-[10px] leading-3 text-muted-foreground">{t.label}</p>
            <p className="font-mono text-xs tabular-nums">{t.value}</p>
          </div>
        ))}
      </div>

      <div className={cn("mt-2 rounded-lg border px-2.5 py-2", v.tone)} aria-live="polite">
        <p className="text-[10px] leading-3 tracking-wider text-muted-foreground uppercase">{v.label}</p>
        <p className="mt-0.5 min-h-[4.5rem] text-xs leading-4 text-pretty">{r.caption}</p>
      </div>
    </SimFrame>
  );
}

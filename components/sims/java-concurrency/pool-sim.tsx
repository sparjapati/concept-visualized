"use client";

import { useId } from "react";
import { Slider } from "@/components/ui/slider";
import { singleValue } from "@/components/ui/slider-value";
import { Legend } from "@/components/viz/legend";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import {
  backlogAfter,
  cpuUtilisation,
  optimalPoolSize,
  poolThroughput,
  threadsInFlight,
  virtualThroughput,
  type Workload,
} from "@/lib/sim/java-concurrency";
import { cn } from "@/lib/utils";
import { usePool, type PoolKind } from "./store";

const MAX_POOL = 200;
const SECONDS = 60;
const BOUNDED = 100;
const W = 360;
const H = 120;
const PAD = { l: 34, r: 8, t: 8, b: 18 };

function SliderRow({ label, value, display, min, max, step = 1, onChange }: { label: string; value: number; display: string; min: number; max: number; step?: number; onChange: (v: number) => void }) {
  const id = useId();
  return (
    <div className="flex items-center gap-3 text-sm">
      <span id={id} className="w-24 shrink-0 text-xs font-medium">
        {label}
      </span>
      <Slider aria-labelledby={id} aria-valuetext={display} className="min-w-16 flex-1" min={min} max={max} step={step} value={value} onValueChange={(v) => onChange(singleValue(v))} />
      <span className="w-16 shrink-0 text-right font-mono text-xs tabular-nums" aria-hidden>
        {display}
      </span>
    </div>
  );
}

/** Pool size against throughput for a CPU-bound or I/O-bound workload, then what overload does to the queue. */
export function PoolSim() {
  const { state, dispatch, simRef } = usePool();
  const set = (patch: Partial<typeof state>) => dispatch({ type: "set", patch });
  const w: Workload = { cores: state.cores, waitMs: state.waitMs, computeMs: state.computeMs };
  const optimum = optimalPoolSize(w);
  const virtual = state.kind === "virtual";
  const capacity = virtual ? virtualThroughput(w) : poolThroughput(state.poolSize, w);
  const ceiling = virtualThroughput(w);
  const served = Math.min(state.arrivalPerSec, capacity);
  const inFlight = threadsInFlight(served, w);
  const backlog = backlogAfter(state.arrivalPerSec, capacity, SECONDS, state.queueCapacity);

  const x = (n: number) => PAD.l + ((n - 1) / (MAX_POOL - 1)) * (W - PAD.l - PAD.r);
  const yMax = Math.max(ceiling * 1.15, 1);
  const y = (v: number) => H - PAD.b - (v / yMax) * (H - PAD.t - PAD.b);
  const curve = Array.from({ length: MAX_POOL }, (_, i) => `${i === 0 ? "M" : "L"}${x(i + 1).toFixed(1)},${y(poolThroughput(i + 1, w)).toFixed(1)}`).join(" ");
  const cpu = cpuUtilisation(capacity, w);

  return (
    <SimFrame
      ref={simRef}
      label="Sizing the pool"
      meta={`${state.cores} cores`}
      controls={
        <>
          <OptionPicker
            label="Workload"
            options={[
              { value: "cpu", label: "CPU-bound (no waiting)" },
              { value: "io", label: "I/O-bound (90 ms waiting)" },
            ]}
            value={state.waitMs === 0 ? "cpu" : "io"}
            onChange={(v) => set({ waitMs: v === "cpu" ? 0 : 90 })}
          />
          <OptionPicker<PoolKind>
            label="Threads"
            options={[
              { value: "fixed", label: "Fixed platform pool" },
              { value: "virtual", label: "Virtual threads" },
            ]}
            value={state.kind}
            onChange={(kind) => set({ kind })}
          />
          <SliderRow label="Pool size" value={state.poolSize} display={virtual ? "per task" : String(state.poolSize)} min={1} max={MAX_POOL} onChange={(poolSize) => set({ poolSize })} />
          <SliderRow label="Arrivals" value={state.arrivalPerSec} display={`${state.arrivalPerSec}/s`} min={100} max={2000} step={50} onChange={(arrivalPerSec) => set({ arrivalPerSec })} />
          <OptionPicker
            label="Queue in front of the pool"
            options={[
              { value: "unbounded", label: "Unbounded (newFixedThreadPool)" },
              { value: "bounded", label: `Bounded at ${BOUNDED}, then reject` },
            ]}
            value={state.queueCapacity === null ? "unbounded" : "bounded"}
            onChange={(v) => set({ queueCapacity: v === "unbounded" ? null : BOUNDED })}
          />
        </>
      }
      footnote={`${state.cores} cores; each task computes ${state.computeMs} ms and waits ${state.waitMs} ms. Throughput is capped by threads ÷ (wait + compute) until the cores run out, at ${Math.round(ceiling)} tasks/s.`}
    >
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-3 block w-full" role="img" aria-label={`Throughput against pool size; it climbs to ${Math.round(ceiling)} tasks per second at about ${optimum} threads, then stays flat.`}>
        <line x1={PAD.l} x2={W - PAD.r} y1={H - PAD.b} y2={H - PAD.b} className="stroke-border" />
        <line x1={PAD.l} x2={PAD.l} y1={PAD.t} y2={H - PAD.b} className="stroke-border" />
        <line x1={PAD.l} x2={W - PAD.r} y1={y(ceiling)} y2={y(ceiling)} className="stroke-flow-side" strokeDasharray="3 3" />
        <path d={curve} className="fill-none stroke-flow-primary" strokeWidth={1.75} />
        {optimum <= MAX_POOL && (
          <>
            <line x1={x(optimum)} x2={x(optimum)} y1={PAD.t} y2={H - PAD.b} className="stroke-flow-success" strokeDasharray="2 3" />
            <text x={x(optimum) + 3} y={PAD.t + 7} className="fill-flow-success font-mono text-[8px]">
              {optimum} threads
            </text>
          </>
        )}
        {!virtual && <circle cx={x(state.poolSize)} cy={y(poolThroughput(state.poolSize, w))} r={4} className="fill-flow-primary stroke-background" strokeWidth={1.5} />}
        <text x={PAD.l - 4} y={y(ceiling) + 3} textAnchor="end" className="fill-flow-side font-mono text-[8px]">
          {Math.round(ceiling)}
        </text>
        <text x={PAD.l - 4} y={H - PAD.b + 3} textAnchor="end" className="fill-muted-foreground font-mono text-[8px]">
          0
        </text>
        <text x={PAD.l} y={H - 4} className="fill-muted-foreground font-mono text-[8px]">
          1
        </text>
        <text x={W - PAD.r} y={H - 4} textAnchor="end" className="fill-muted-foreground font-mono text-[8px]">
          {MAX_POOL} threads
        </text>
      </svg>
      <Legend
        className="mt-1"
        items={[
          { label: "tasks/s by pool size", colour: "var(--flow-primary)" },
          { label: "CPU ceiling", colour: "var(--flow-side)" },
          { label: "cores × (1 + wait ÷ compute)", colour: "var(--flow-success)" },
        ]}
      />

      <div className="mt-3 grid grid-cols-3 gap-2">
        {[
          { label: "Capacity", value: `${Math.round(capacity)}/s`, sub: virtual ? "CPU-limited" : state.poolSize >= optimum ? "CPU-limited" : "thread-limited" },
          { label: "CPU busy", value: `${Math.round(cpu * 100)}%`, sub: "of all cores" },
          { label: "Threads needed", value: Math.ceil(inFlight).toLocaleString("en-US"), sub: virtual ? "cheap, JVM-scheduled" : `pool has ${state.poolSize}` },
        ].map((t) => (
          <div key={t.label} className="rounded-lg border px-2 py-1.5">
            <p className="text-[10px] leading-3 text-muted-foreground">{t.label}</p>
            <p className="mt-0.5 font-mono text-sm tabular-nums">{t.value}</p>
            <p className="text-[10px] leading-3 text-muted-foreground">{t.sub}</p>
          </div>
        ))}
      </div>

      <p className="mt-3 min-h-16 text-sm leading-5 text-pretty" aria-live="polite">
        {state.arrivalPerSec <= capacity ? (
          <>
            <strong className="text-flow-success">Keeping up:</strong> {state.arrivalPerSec} tasks/s arrive and the pool can finish {Math.round(capacity)}/s, so the queue stays empty.
          </>
        ) : state.queueCapacity === null ? (
          <>
            <strong className="text-flow-failure">Silent overload:</strong> {state.arrivalPerSec - Math.round(capacity)} more tasks/s arrive than finish, so after {SECONDS} s
            there are <strong>{Math.round(backlog.queued).toLocaleString("en-US")}</strong> tasks waiting in an unbounded queue, growing in memory with no pushback.
          </>
        ) : (
          <>
            <strong className={cn(backlog.rejected > 0 ? "text-flow-side" : "text-flow-success")}>Pushback:</strong> the queue holds {BOUNDED} and then the rejection policy
            runs: after {SECONDS} s, <strong>{Math.round(backlog.rejected).toLocaleString("en-US")}</strong> tasks were turned away instead of piling up.
          </>
        )}
      </p>
    </SimFrame>
  );
}

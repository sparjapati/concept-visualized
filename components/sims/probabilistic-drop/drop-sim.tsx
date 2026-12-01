"use client";

import { useId, useReducer } from "react";
import { FastForward, RotateCcw, StepForward } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { Legend } from "@/components/viz/legend";
import { SimFrame } from "@/components/viz/sim-frame";
import { excessRps } from "@/lib/sim/probabilistic-drop";
import {
  MAX_CAPACITY,
  MAX_INCOMING,
  MIN_CAPACITY,
  MIN_INCOMING,
  PROXIES,
  RATE_STEP,
  RUN_SECONDS,
  averageAllowed,
  dropReducer,
  initialDropState,
} from "./state";

const W = 360;
const BARS_H = 116;
const BAR_TOP = 14;
const BAR_BOTTOM = 102;
const COL_W = W / PROXIES;
const BAR_W = 20;

const pct = (x: number) => `${(Math.round(x * 1000) / 10).toFixed(1)}%`;
const fmt = (n: number) => Math.round(n).toLocaleString("en-US");

/** The Slider can hold a range too; these always have one thumb. */
const one = (value: number | readonly number[]) => (typeof value === "number" ? value : value[0]);

/**
 * Global traffic against a global capacity, spread over a fleet of proxies that each drop their
 * own requests at random with the controller's drop ratio, sharing nothing with each other.
 */
export function ProbabilisticDropSim() {
  const [state, dispatch] = useReducer(dropReducer, undefined, initialDropState);
  const incomingId = useId();
  const capacityId = useId();
  const { incoming, capacity, last, seconds } = state;
  const excess = excessRps(incoming, capacity);
  // Bars are scaled to this second's busiest proxy: what matters is the red share of each bar.
  const maxPerProxy = Math.max(1, ...last.perProxy.map((p) => p.incoming));
  const y = (n: number) => BAR_BOTTOM - (n / maxPerProxy) * (BAR_BOTTOM - BAR_TOP);
  const avg = averageAllowed(state);

  const controls = (
    <>
      <RateSlider
        id={incomingId}
        label="Incoming traffic"
        value={incoming}
        min={MIN_INCOMING}
        max={MAX_INCOMING}
        onChange={(rps) => dispatch({ type: "setIncoming", rps })}
      />
      <RateSlider
        id={capacityId}
        label="Capacity (global limit)"
        value={capacity}
        min={MIN_CAPACITY}
        max={MAX_CAPACITY}
        onChange={(rps) => dispatch({ type: "setCapacity", rps })}
      />
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" onClick={() => dispatch({ type: "run", seconds: 1 })}>
          <StepForward aria-hidden />
          Next second
        </Button>
        <Button variant="outline" size="sm" onClick={() => dispatch({ type: "run", seconds: RUN_SECONDS })}>
          <FastForward aria-hidden />
          Run {RUN_SECONDS} seconds
        </Button>
        <Button variant="ghost" size="sm" className="ml-auto" onClick={() => dispatch({ type: "reset" })}>
          <RotateCcw aria-hidden />
          Reset
        </Button>
      </div>
    </>
  );

  return (
    <SimFrame
      label="Probabilistic dropping"
      meta={`${PROXIES} proxies`}
      controls={controls}
      footnote="The % above each bar is that proxy’s own drop rate this second. Traffic is spread evenly over the proxies. Each one draws its own random number per request and rejects it if the number is below the drop ratio: no counters, locks or messages are shared between them."
    >
      <p className="mt-3 rounded-lg bg-muted p-2.5 font-mono text-sm">
        drop ratio = excess / incoming = {fmt(excess)} / {fmt(incoming)} ={" "}
        <strong className={last.ratio > 0 ? "text-flow-failure" : "text-flow-success"}>{pct(last.ratio)}</strong>
      </p>

      <svg
        viewBox={`0 0 ${W} ${BARS_H}`}
        className="mx-auto mt-3 block w-full max-w-xl"
        role="img"
        aria-label={`Second ${seconds}: each proxy received ${fmt(incoming / PROXIES)} requests and dropped between ${Math.min(...last.perProxy.map((p) => p.dropped))} and ${Math.max(...last.perProxy.map((p) => p.dropped))} of them.`}
      >
        <line x1={0} x2={W} y1={BAR_BOTTOM} y2={BAR_BOTTOM} className="stroke-border" />
        {last.perProxy.map((p, i) => {
          const cx = i * COL_W + COL_W / 2;
          const allowed = p.incoming - p.dropped;
          return (
            <g key={i}>
              <rect x={cx - BAR_W / 2} y={y(allowed)} width={BAR_W} height={BAR_BOTTOM - y(allowed)} fill="var(--flow-success)" rx={2} />
              {p.dropped > 0 && (
                <rect
                  x={cx - BAR_W / 2}
                  y={y(p.incoming)}
                  width={BAR_W}
                  height={y(allowed) - y(p.incoming)}
                  fill="var(--flow-failure)"
                  rx={2}
                />
              )}
              <text x={cx} y={y(p.incoming) - 4} textAnchor="middle" className="fill-muted-foreground font-mono text-[9px]">
                {p.incoming > 0 ? pct(p.dropped / p.incoming).replace(".0%", "%") : "–"}
              </text>
              <text x={cx} y={BAR_BOTTOM + 12} textAnchor="middle" className="fill-muted-foreground font-mono text-[9px]">
                P{i + 1}
              </text>
            </g>
          );
        })}
      </svg>

      <dl className="mt-2 grid grid-cols-2 gap-2 text-sm" aria-live="polite">
        <div className="rounded-lg border p-2.5">
          <dt className="text-xs text-muted-foreground">Second {seconds}, whole fleet</dt>
          <dd className="font-mono tabular-nums">
            <span className="text-flow-success">{fmt(last.allowed)} allowed</span>,{" "}
            <span className="text-flow-failure">{fmt(last.dropped)} dropped</span>
          </dd>
          <dd className="text-xs text-muted-foreground">{pct(last.dropped / incoming)} dropped this second</dd>
        </div>
        <div className="rounded-lg border p-2.5">
          <dt className="text-xs text-muted-foreground">
            Average over {seconds} second{seconds === 1 ? "" : "s"}
          </dt>
          <dd className="font-mono tabular-nums">{fmt(avg)} allowed/s</dd>
          <dd className="text-xs text-muted-foreground">
            target {fmt(Math.min(incoming, capacity))}/s, off by {fmt(Math.abs(avg - Math.min(incoming, capacity)))}
          </dd>
        </div>
      </dl>

      <Legend
        className="mt-3"
        items={[
          { label: "allowed", colour: "var(--flow-success)", shape: "square" },
          { label: "dropped at random", colour: "var(--flow-failure)", shape: "square" },
        ]}
      />
    </SimFrame>
  );
}

function RateSlider({
  id,
  label,
  value,
  min,
  max,
  onChange,
}: {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (rps: number) => void;
}) {
  return (
    <div className="flex items-center gap-3 text-sm">
      <span id={id} className="w-28 shrink-0 font-medium sm:w-44">
        {label}
      </span>
      <Slider
        aria-labelledby={id}
        className="min-w-16 flex-1"
        min={min}
        max={max}
        step={RATE_STEP}
        value={[value]}
        onValueChange={(v) => onChange(one(v))}
      />
      <span className="w-20 shrink-0 text-right font-mono text-xs tabular-nums" aria-hidden>
        {value.toLocaleString("en-US")} RPS
      </span>
    </div>
  );
}

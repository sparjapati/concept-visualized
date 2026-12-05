"use client";

import { useId } from "react";
import { Switch } from "@/components/ui/switch";
import { Slider } from "@/components/ui/slider";
import { singleValue } from "@/components/ui/slider-value";
import { Legend } from "@/components/viz/legend";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { CALL_STEPS, SHAPES, SHAPE_INFO, THRESHOLDS, TIER_COST, runMethod, tierName, type MethodRun, type Shape, type Tier } from "@/lib/sim/java-execution";
import { cn } from "@/lib/utils";
import { useJourney } from "./store";

const W = 360;
const H = 70;
const X0 = 8;
const X1 = W - 8;
const BAR_Y = 22;
const BAR_H = 16;

const TIER_FILL: Record<Tier, string> = {
  0: "fill-flow-side",
  1: "fill-flow-primary",
  3: "fill-flow-primary",
  4: "fill-flow-success",
};
const TIER_CHIP: Record<Tier, string> = {
  0: "border-flow-side bg-flow-side/15 text-foreground",
  1: "border-flow-primary bg-flow-primary/15 text-foreground",
  3: "border-flow-primary bg-flow-primary/15 text-foreground",
  4: "border-flow-success bg-flow-success/15 text-foreground",
};

const formatCalls = (n: number) => n.toLocaleString("en-US");
const formatCost = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

function caption(run: MethodRun, shape: Shape, deoptAfter: number | null): string {
  const calls = formatCalls(run.calls);
  if (shape === "trivial") {
    return run.finalTier === 1
      ? `A trivial getter is compiled by C1 without profiling and stays there: C2 couldn't make it faster, so ${calls} calls never reach tier 4.`
      : `Still interpreted after ${calls} calls: a getter is compiled once it crosses the same 200-call threshold, then stays in C1 for good.`;
  }
  if (run.deopted) {
    return `At call ${formatCalls(deoptAfter! + 1)} a second Shape implementation loaded and the C2 code that assumed there was only one was thrown away. The method ran interpreted again, climbed the tiers a second time, and ends in ${tierName(run.finalTier)}${run.finalTier === 4 ? ", slightly slower than before because it now checks two types" : ""}.`;
  }
  if (deoptAfter !== null && deoptAfter >= run.calls) {
    return `The second implementation would load after call ${formatCalls(deoptAfter)}, but the run ends at ${calls} calls first, so nothing breaks.`;
  }
  if (run.events.some((e) => e.kind === "second-impl" || e.kind === "discarded")) {
    return "The second implementation loaded before the method got far: nothing optimised depended on the old assumption yet, so there was nothing to undo. It simply compiles with both types in its profile.";
  }
  if (run.finalTier === 4) return `After ${calls} calls the method has been through all three tiers and runs as C2 code, first at call ${formatCalls(run.firstC2Call!)}.`;
  if (run.finalTier === 3) return `After ${calls} calls the method is C1 code with profiling: it is being profiled for C2, but hasn't had the ~5,000 calls C2 asks for.`;
  return `After ${calls} calls the method has never qualified for compilation: every call ran in the interpreter, which is why short-lived programs feel slow.`;
}

/** One method called N times: the tier each call ran in, what triggered each promotion, and what a broken assumption does. */
export function JourneySim() {
  const { state, dispatch, simRef } = useJourney();
  const callsId = useId();
  const deoptId = useId();
  const calls = CALL_STEPS[state.callIndex];
  const hasVirtualCall = SHAPE_INFO[state.shape].virtualCall;
  const deoptAfter = state.deopt && hasVirtualCall ? CALL_STEPS[state.deoptIndex] : null;
  const run = runMethod({ shape: state.shape, calls, deoptAfter });

  const span = Math.log10(Math.max(calls, 10));
  const x = (call: number) => X0 + (Math.log10(Math.max(call, 1)) / span) * (X1 - X0);
  const ticks = [1, 10, 100, 1000, 10_000, 100_000].filter((t) => t <= calls);
  const stageSeen = (tier: Tier) => run.segments.some((s) => s.tier === tier);
  const avg = run.totalCost / run.calls;

  return (
    <SimFrame
      ref={simRef}
      label="One method, called again and again"
      meta={`${formatCalls(calls)} call${calls === 1 ? "" : "s"}`}
      controls={
        <>
          <OptionPicker
            label="The method"
            options={SHAPES.map((s) => ({ value: s, label: SHAPE_INFO[s].label }))}
            value={state.shape}
            onChange={(shape) => dispatch({ type: "set", shape })}
          />
          <div className="flex items-center gap-3 text-sm">
            <span id={callsId} className="shrink-0 font-medium">
              Calls
            </span>
            <Slider
              aria-labelledby={callsId}
              aria-valuetext={`${formatCalls(calls)} calls`}
              className="min-w-16 flex-1"
              min={0}
              max={CALL_STEPS.length - 1}
              step={1}
              value={state.callIndex}
              onValueChange={(v) => dispatch({ type: "set", callIndex: singleValue(v) })}
            />
            <span className="w-16 shrink-0 text-right font-mono text-xs tabular-nums" aria-hidden>
              {formatCalls(calls)}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
            <label htmlFor={deoptId} className="flex shrink-0 items-center gap-2 font-medium">
              <Switch id={deoptId} checked={state.deopt && hasVirtualCall} disabled={!hasVirtualCall} onCheckedChange={(deopt) => dispatch({ type: "set", deopt })} />
              2nd implementation loads after
            </label>
            <Slider
              aria-label="Calls before the second implementation loads"
              aria-valuetext={`after ${formatCalls(CALL_STEPS[state.deoptIndex])} calls`}
              className="min-w-32 flex-1"
              disabled={!state.deopt || !hasVirtualCall}
              min={0}
              max={CALL_STEPS.length - 1}
              step={1}
              value={state.deoptIndex}
              onValueChange={(v) => dispatch({ type: "set", deoptIndex: singleValue(v) })}
            />
            <span className="w-14 shrink-0 text-right font-mono text-xs tabular-nums" aria-hidden>
              {state.deopt && hasVirtualCall ? formatCalls(CALL_STEPS[state.deoptIndex]) : "—"}
            </span>
          </div>
        </>
      }
      footnote={`${SHAPE_INFO[state.shape].blurb} Thresholds are HotSpot's defaults on an idle machine; costs are relative and illustrative (interpreter ${TIER_COST[0]}, C1 ${TIER_COST[3]}, C2 ${TIER_COST[4]}), not measured.`}
    >
      <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[11px]" role="group" aria-label="Tiers this method has run in">
        {([0, state.shape === "trivial" ? 1 : 3, 4] as Tier[]).map((t, i) => (
          <span key={t} className="flex items-center gap-1.5">
            {i > 0 && (
              <span aria-hidden className="text-muted-foreground">
                →
              </span>
            )}
            <span
              className={cn(
                "rounded-md border px-2 py-0.5 font-mono transition-colors motion-reduce:transition-none",
                stageSeen(t) ? TIER_CHIP[t] : "border-dashed text-muted-foreground",
                run.finalTier === t && "ring-2 ring-foreground/40",
              )}
            >
              {t === 0 ? "interpreter" : t === 1 ? "C1" : t === 3 ? "C1 + profiling" : "C2"}
              <span className="sr-only">{stageSeen(t) ? " (reached)" : " (not reached)"}</span>
            </span>
          </span>
        ))}
        {run.deopted && <span className="rounded-md border border-flow-failure bg-flow-failure/15 px-2 py-0.5 font-mono">↩ deopt</span>}
      </div>

      <svg viewBox={`0 0 ${W} ${H}`} className="mt-2 block w-full" role="img" aria-label={`Timeline of ${formatCalls(calls)} calls by tier. Final tier: ${tierName(run.finalTier)}.`}>
        <text x={X0} y={12} className="fill-muted-foreground font-mono text-[8px]">
          tier each call ran in (calls on a log axis)
        </text>
        {run.segments.map((s) => {
          const x1 = x(s.from);
          const x2 = Math.max(x(s.to), x1 + 1.5);
          return <rect key={`${s.from}-${s.tier}`} x={x1} y={BAR_Y} width={x2 - x1} height={BAR_H} className={cn(TIER_FILL[s.tier], s.polymorphic && s.tier === 4 && "opacity-70")} />;
        })}
        {run.events
          .filter((e) => e.kind === "queued")
          .map((e) => (
            <path key={`q${e.call}-${e.tier}`} d={`M${x(e.call)} ${BAR_Y - 2} l-3 -5 h6 z`} className="fill-foreground" />
          ))}
        {run.events
          .filter((e) => e.kind === "deopt")
          .map((e) => (
            <g key={`d${e.call}`}>
              <line x1={x(e.call)} x2={x(e.call)} y1={BAR_Y - 6} y2={BAR_Y + BAR_H + 6} className="stroke-flow-failure" strokeWidth={2} />
              <text x={x(e.call) + 3} y={BAR_Y + BAR_H + 14} className="fill-flow-failure font-mono text-[8px]">
                deopt
              </text>
            </g>
          ))}
        <line x1={X0} x2={X1} y1={BAR_Y + BAR_H + 4} y2={BAR_Y + BAR_H + 4} className="stroke-border" />
        {ticks.map((t) => (
          <text key={t} x={x(t)} y={H - 2} textAnchor={t === 1 ? "start" : "middle"} className="fill-muted-foreground font-mono text-[8px]">
            {formatCalls(t)}
          </text>
        ))}
      </svg>
      <Legend
        className="mt-1"
        items={[
          { label: "interpreter", colour: "var(--flow-side)", shape: "square" },
          { label: "C1", colour: "var(--flow-primary)", shape: "square" },
          { label: "C2", colour: "var(--flow-success)", shape: "square" },
          { label: "queued", colour: "var(--foreground)", shape: "dot" },
          { label: "deopt", colour: "var(--flow-failure)", shape: "square" },
        ]}
      />

      <div className="mt-3 grid grid-cols-3 gap-2">
        {[
          { label: "First call in C2", value: run.firstC2Call === null ? "never" : formatCalls(run.firstC2Call), sub: state.shape === "trivial" ? "nothing to gain" : "after 5,000 profiled calls" },
          { label: "Average cost / call", value: formatCost(Math.round(avg * 10) / 10), sub: `interpreted ${TIER_COST[0]}, C2 ${TIER_COST[4]}` },
          { label: "Counters now", value: formatCalls(run.counters.invocations), sub: `calls, ${formatCalls(run.counters.backEdges)} back-edges` },
        ].map((t) => (
          <div key={t.label} className="rounded-lg border px-2 py-1.5">
            <p className="text-[10px] leading-3 text-muted-foreground">{t.label}</p>
            <p className="mt-0.5 font-mono text-sm tabular-nums">{t.value}</p>
            <p className="text-[10px] leading-3 text-muted-foreground">{t.sub}</p>
          </div>
        ))}
      </div>

      <ol className="mt-3 max-h-24 space-y-0.5 overflow-y-auto font-mono text-[10px] leading-4 text-muted-foreground" aria-label="What the JVM did">
        {run.events.length === 0 && <li>Nothing was compiled: the {THRESHOLDS.tier3Invocation}-invocation threshold for C1 was never reached.</li>}
        {run.events.map((e, i) => (
          <li key={i} className={cn(e.kind === "deopt" && "text-flow-failure")}>
            <span className="text-foreground tabular-nums">#{formatCalls(e.call)}</span> {e.text}
          </li>
        ))}
      </ol>

      <p className="mt-2 min-h-[5.5rem] text-sm leading-5 text-pretty" aria-live="polite">
        {caption(run, state.shape, deoptAfter)}
      </p>
    </SimFrame>
  );
}

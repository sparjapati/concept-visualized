"use client";

import { useMemo } from "react";
import { Legend } from "@/components/viz/legend";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { createSimStore } from "@/components/viz/sim-store";
import { cn } from "@/lib/utils";
import {
  BATCH_SIZE,
  FAULT_RATE,
  PAGE_BURN_RATE,
  SAMPLING_LABEL,
  SLO_LATENCY_MS,
  SLO_TARGET,
  criticalPath,
  durationOf,
  focusSpan,
  initial,
  inspectedTrace,
  keptBy,
  logLine,
  redMetrics,
  rootOf,
  sampledFlag,
  samplingSummary,
  simulateBatch,
  sloAlert,
  traceparent,
  update,
  type Fault,
  type Panel,
  type Sampling,
  type Span,
  type Trace,
  type View,
} from "@/lib/sim/tracing";

const store = createSimStore("Tracing", update, () => initial);
export const TracingProvider = store.Provider;
export const ShowTracing = store.ShowMe;

const FAULT_OPTIONS = [
  { value: "none", label: "None" },
  { value: "slowDb", label: "Slow DB" },
  { value: "payFail", label: "Pay fails" },
  { value: "timeout", label: "Timeout" },
] as const satisfies readonly { value: Fault; label: string }[];

const SAMPLING_OPTIONS = [
  { value: "head1", label: "1%" },
  { value: "head10", label: "10%" },
  { value: "tail", label: "Tail" },
] as const satisfies readonly { value: Sampling; label: string }[];

const VIEW_OPTIONS = [
  { value: "typical", label: "Typical" },
  { value: "worst", label: "Worst" },
] as const satisfies readonly { value: View; label: string }[];

const PANEL_OPTIONS = [
  { value: "span", label: "Span + log" },
  { value: "sampling", label: "Sampling" },
  { value: "red", label: "RED + alert" },
] as const satisfies readonly { value: Panel; label: string }[];

const pct = (n: number) => `${Math.round(n * 1000) / 10}%`;

function barClass(span: Span, onPath: boolean) {
  if (span.status === "error") return "bg-flow-failure";
  if (span.kind === "consumer") return "bg-flow-side";
  if (onPath) return "bg-flow-primary";
  return "bg-muted-foreground/40";
}

function Waterfall({ trace, selected, onSelect }: { trace: Trace; selected: Span; onSelect: (id: string) => void }) {
  const path = criticalPath(trace);
  const max = Math.max(...trace.spans.map((s) => s.end));
  const depth = (s: Span): number => {
    const parent = trace.spans.find((p) => p.spanId === s.parentId);
    return parent ? 1 + depth(parent) : 0;
  };
  return (
    <div className="mt-2">
      <ul className="space-y-0.5" aria-label="Spans of this trace">
        {trace.spans.map((s) => (
          <li key={s.spanId}>
            <button
              type="button"
              aria-pressed={s.spanId === selected.spanId}
              aria-label={`${s.service} ${s.name}, ${s.kind} span, starts at ${s.start} ms, ${s.end - s.start} ms${s.status === "error" ? ", error" : ""}${path.has(s.spanId) ? ", on the critical path" : ""}`}
              onClick={() => onSelect(s.spanId)}
              className={cn(
                "grid w-full grid-cols-[8.5rem_minmax(0,1fr)] items-center gap-2 rounded px-1 py-px text-left outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring",
                s.spanId === selected.spanId && "bg-muted",
              )}
            >
              <span className="truncate font-mono text-[11px]" title={`${s.service} ${s.name}`} style={{ paddingLeft: depth(s) * 8 }}>
                {s.service} <span className="text-muted-foreground">{s.name}</span>
              </span>
              <span className="relative h-3" aria-hidden>
                <span
                  className={cn("absolute inset-y-0 rounded-sm motion-safe:transition-all", barClass(s, path.has(s.spanId)))}
                  style={{ left: `${(s.start / max) * 100}%`, width: `${Math.max(0.8, ((s.end - s.start) / max) * 100)}%` }}
                />
              </span>
            </button>
          </li>
        ))}
      </ul>
      <div className="mt-1 grid grid-cols-[8.5rem_minmax(0,1fr)] gap-2 px-1 font-mono text-[10px] text-muted-foreground" aria-hidden>
        <span />
        <span className="flex justify-between">
          <span>0</span>
          <span>{max} ms</span>
        </span>
      </div>
    </div>
  );
}

function SpanPanel({ trace, span, sampling }: { trace: Trace; span: Span; sampling: Sampling }) {
  const header = traceparent(trace, span, sampledFlag(trace, sampling));
  return (
    <div className="space-y-2 text-xs">
      <dl className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-x-2 gap-y-0.5 font-mono">
        <dt className="text-muted-foreground">span_id</dt>
        <dd className="break-all">{span.spanId}</dd>
        <dt className="text-muted-foreground">parent_id</dt>
        <dd className="break-all">{span.parentId ?? "none (root)"}</dd>
        <dt className="text-muted-foreground">kind · status</dt>
        <dd>
          {span.kind} · <span className={span.status === "error" ? "text-flow-failure" : ""}>{span.status}</span>
        </dd>
        <dt className="text-muted-foreground">start · took</dt>
        <dd>
          +{span.start} ms · {span.end - span.start} ms{span.note ? ` · ${span.note}` : ""}
        </dd>
      </dl>
      <div>
        <p className="text-muted-foreground">traceparent received</p>
        <p className="font-mono break-all">{header ?? "none: the gateway starts the trace"}</p>
      </div>
      <div>
        <p className="text-muted-foreground">Log line, joined by trace_id</p>
        <p className="rounded-md bg-muted p-2 font-mono text-[11px] break-all">{logLine(trace)}</p>
      </div>
    </div>
  );
}

function SamplingPanel({ traces, sampling }: { traces: Trace[]; sampling: Sampling }) {
  const rows = samplingSummary(traces);
  return (
    <div className="space-y-2 text-xs">
      <table className="w-full text-left">
        <thead className="text-muted-foreground">
          <tr>
            <th className="py-1 font-medium">Policy</th>
            <th className="py-1 font-medium">Stored</th>
            <th className="py-1 font-medium">Errors kept</th>
            <th className="py-1 font-medium">Slow kept</th>
          </tr>
        </thead>
        <tbody className="font-mono">
          {rows.map((r) => (
            <tr key={r.policy} className={cn(r.policy === sampling && "bg-muted font-semibold")}>
              <td className="py-1 pl-1 font-sans">{SAMPLING_LABEL[r.policy]}</td>
              <td>{r.kept}</td>
              <td className={cn(r.errorsKept < r.errors && "text-flow-failure")}>
                {r.errorsKept}/{r.errors}
              </td>
              <td className={cn(r.slowKept < r.slow && "text-flow-failure")}>
                {r.slowKept}/{r.slow}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="text-muted-foreground">
        Head decides at the gateway from the trace id alone. Tail waits for the whole trace and keeps errors, traces over {SLO_LATENCY_MS} ms
        and a 1% baseline.
      </p>
    </div>
  );
}

function RedPanel({ traces }: { traces: Trace[] }) {
  const rows = redMetrics(traces);
  const alert = sloAlert(traces);
  return (
    <div className="space-y-2 text-xs">
      <table className="w-full text-left">
        <thead className="text-muted-foreground">
          <tr>
            <th className="font-medium">Service</th>
            <th className="font-medium">Rate</th>
            <th className="font-medium">Errors</th>
            <th className="font-medium">p50</th>
            <th className="font-medium">p99</th>
          </tr>
        </thead>
        <tbody className="font-mono">
          {rows.map((r) => (
            <tr key={r.service}>
              <td className="font-sans">{r.service}</td>
              <td>{r.rate}/s</td>
              <td className={cn(r.errors > 0 && "text-flow-failure")}>{r.errorPct}%</td>
              <td>{r.p50}</td>
              <td className={cn(r.p99 > SLO_LATENCY_MS && "text-flow-failure")}>{r.p99}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className={cn("rounded-md p-2", alert.fires ? "bg-flow-failure/10 text-flow-failure" : "bg-flow-success/10 text-flow-success")} aria-live="polite">
        SLO {pct(SLO_TARGET)} within {SLO_LATENCY_MS} ms · bad {alert.bad}/{alert.total} · burn {alert.burnRate}×{" "}
        {alert.fires ? `≥ ${PAGE_BURN_RATE}: page on-call` : `< ${PAGE_BURN_RATE}: no page`}
      </p>
    </div>
  );
}

export function TracingSim() {
  const { state: s, dispatch, simRef } = store.useSim();
  const traces = useMemo(() => simulateBatch(s.fault), [s.fault]);
  const trace = inspectedTrace(traces, s.view);
  const selected = trace.spans.find((x) => x.spanId === s.selected) ?? focusSpan(trace);
  const root = rootOf(trace);
  const kept = keptBy(trace, s.sampling);

  return (
    <SimFrame
      ref={simRef}
      label="Checkout trace"
      meta={<>{BATCH_SIZE.toLocaleString("en-US")} requests</>}
      controls={
        <>
          <OptionPicker label={`Fault (hits ${pct(FAULT_RATE)} of requests)`} value={s.fault} onChange={(fault) => dispatch({ fault })} options={FAULT_OPTIONS} />
          <div className="grid grid-cols-2 gap-3">
            <OptionPicker label="Sampling" value={s.sampling} onChange={(sampling) => dispatch({ sampling })} options={SAMPLING_OPTIONS} />
            <OptionPicker label="Trace" value={s.view} onChange={(view) => dispatch({ view })} options={VIEW_OPTIONS} />
          </div>
        </>
      }
      footnote="Illustrative durations. Each call's client and server spans share one row. Sampling: head keeps 1% or 10% by trace id."
    >
      <div className="mt-3 space-y-3">
        <div className="text-xs">
          <p className="font-mono break-all">trace_id {trace.traceId}</p>
          <p aria-live="polite">
            <span className={root.status === "error" ? "text-flow-failure" : "text-flow-success"}>
              {root.note ?? "200 OK"}
            </span>{" "}
            in {durationOf(trace)} ms ·{" "}
            <span className={kept ? "text-flow-success" : "text-flow-failure"}>
              {kept ? "stored" : "dropped"} by {SAMPLING_LABEL[s.sampling]}
            </span>
          </p>
        </div>
        <Legend
          items={[
            { label: "Critical path", colour: "var(--flow-primary)", shape: "square" },
            { label: "Error", colour: "var(--flow-failure)", shape: "square" },
            { label: "Async", colour: "var(--flow-side)", shape: "square" },
            { label: "Off path", colour: "var(--muted-foreground)", shape: "square" },
          ]}
        />
        <Waterfall trace={trace} selected={selected} onSelect={(id) => dispatch({ selected: id })} />
        <div className="border-t pt-3">
          <OptionPicker label="Computed from this batch" value={s.panel} onChange={(panel) => dispatch({ panel })} options={PANEL_OPTIONS} />
          <div className="mt-3 min-h-52">
            {s.panel === "span" && <SpanPanel trace={trace} span={selected} sampling={s.sampling} />}
            {s.panel === "sampling" && <SamplingPanel traces={traces} sampling={s.sampling} />}
            {s.panel === "red" && <RedPanel traces={traces} />}
          </div>
        </div>
      </div>
    </SimFrame>
  );
}

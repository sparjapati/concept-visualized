"use client";

import { useId, useMemo } from "react";
import { Minus, Plus, RotateCcw, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { singleValue } from "@/components/ui/slider-value";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import {
  AVAILABILITY_LEVELS,
  BETA_LEVELS,
  CHAIN_PRESETS,
  DAYS_PER_YEAR,
  HOT_FRACTION,
  MAX_CHAIN,
  MAX_COPIES,
  PRESETS,
  STEPS,
  chainAvailability,
  downtimeSeconds,
  estimate,
  fmtBytes,
  fmtDuration,
  fmtLatency,
  fmtNum,
  fmtPercent,
  fmtPercentFloor,
  fmtRate,
  nearestStep,
  roundSig1,
  sci,
  type ChainPresetId,
  type EstimateInput,
  type PresetId,
  type Severity,
} from "@/lib/sim/back-of-envelope-estimation";
import { cn } from "@/lib/utils";
import type { EstimationTab } from "./state";
import { useEstimation } from "./store";

const chip =
  "rounded-md border px-1.5 py-0.5 text-[11px] transition-colors outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 motion-reduce:transition-none";
const chipOn = "border-foreground bg-muted font-medium";

const SEVERITY_TONE: Record<Severity, string> = {
  ok: "border-l-flow-success bg-flow-success/5",
  scale: "border-l-flow-side bg-flow-side/5",
  shard: "border-l-flow-failure bg-flow-failure/5",
};
const SEVERITY_TEXT: Record<Severity, string> = { ok: "text-flow-success", scale: "text-flow-side", shard: "text-flow-failure" };

type Field = { key: keyof EstimateInput; label: string; fmt: (v: number) => string };

const FIELDS: Field[] = [
  { key: "dau", label: "Daily active users", fmt: fmtNum },
  { key: "writesPerUser", label: "Writes / user / day", fmt: fmtNum },
  { key: "readsPerWrite", label: "Reads per write", fmt: (v) => `${fmtNum(v)}:1` },
  { key: "peakFactor", label: "Peak ÷ average", fmt: (v) => `×${v}` },
  { key: "objectBytes", label: "Object size", fmt: fmtBytes },
  { key: "retentionYears", label: "Kept for", fmt: (v) => `${v} yr` },
  { key: "replication", label: "Copies", fmt: (v) => `×${v}` },
  { key: "perServerQps", label: "QPS per server", fmt: fmtNum },
  { key: "latencySec", label: "Time per request", fmt: fmtLatency },
];

function StepSlider({ field, value, onChange }: { field: Field; value: number; onChange: (v: number) => void }) {
  const id = useId();
  const steps = STEPS[field.key];
  const index = nearestStep(steps, value);
  const text = field.fmt(value);
  return (
    <div className="min-w-0 space-y-1">
      <p id={id} className="flex justify-between gap-1 text-[11px] leading-4 font-medium">
        <span className="truncate">{field.label}</span>
        <span className="font-mono tabular-nums" aria-hidden>
          {text}
        </span>
      </p>
      <Slider
        aria-labelledby={id}
        aria-valuetext={text}
        min={0}
        max={steps.length - 1}
        step={1}
        value={index}
        onValueChange={(v) => onChange(steps[singleValue(v)])}
      />
    </div>
  );
}

function ResultRow({ label, value, sum }: { label: string; value: React.ReactNode; sum: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-2 py-px text-[11px] leading-4">
      <dt className="font-medium">{label}</dt>
      <dd className="text-right font-mono tabular-nums">{value}</dd>
      <dd className="col-span-2 font-mono text-[10px] text-muted-foreground">{sum}</dd>
    </div>
  );
}

function EstimatePanel() {
  const { state, dispatch } = useEstimation();
  const i = state.input;
  const e = useMemo(() => estimate(i), [i]);
  const day = "10⁵ s";
  const peakTotal = e.peakWriteQps + e.peakReadQps;

  return (
    <div>
      <div role="group" aria-label="Worked examples" className="flex flex-wrap items-center gap-1">
        <span className="text-[10px] text-muted-foreground">Example</span>
        {(Object.keys(PRESETS) as PresetId[]).map((p) => (
          <button key={p} type="button" aria-pressed={state.preset === p} onClick={() => dispatch({ type: "preset", preset: p })} className={cn(chip, state.preset === p && chipOn)}>
            {PRESETS[p].label}
          </button>
        ))}
        <Button variant="ghost" size="icon-xs" aria-label="Reset" className="ml-auto" onClick={() => dispatch({ type: "reset" })}>
          <RotateCcw aria-hidden />
        </Button>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2">
        {FIELDS.map((f) => (
          <StepSlider key={f.key} field={f} value={i[f.key]} onChange={(v) => dispatch({ type: "input", patch: { [f.key]: v } })} />
        ))}
      </div>

      <dl className="mt-3 divide-y border-y" aria-live="polite">
        <ResultRow
          label="Average QPS"
          value={`${fmtNum(e.avgWriteQps)} w · ${fmtNum(e.avgReadQps)} r`}
          sum={`${sci(e.writesPerDay)} w/day ÷ ${day} ≈ ${fmtNum(roundSig1(e.writesPerDay) / 1e5)}/s; r ×${fmtNum(i.readsPerWrite)}`}
        />
        <ResultRow
          label={`Peak QPS (×${i.peakFactor})`}
          value={`${fmtNum(e.peakWriteQps)} w · ${fmtNum(e.peakReadQps)} r`}
          sum={`${fmtNum(e.avgWriteQps)} × ${i.peakFactor} w; ${fmtNum(e.avgReadQps)} × ${i.peakFactor} r`}
        />
        <ResultRow
          label="New data"
          value={`${fmtBytes(e.storagePerDay)}/day · ${fmtBytes(e.storagePerYear)}/yr`}
          sum={`${sci(e.writesPerDay)} × ${fmtBytes(i.objectBytes)}; × ${Math.round(DAYS_PER_YEAR)} days`}
        />
        <ResultRow
          label="Stored in total"
          value={fmtBytes(e.storageTotal)}
          sum={`${fmtBytes(e.storagePerYear)} × ${i.retentionYears} yr × ${i.replication} copies${e.blob ? "; blob store" : ""}`}
        />
        <ResultRow
          label="Bandwidth"
          value={`in ${fmtBytes(e.avgIngress)}/s · out ${fmtBytes(e.avgEgress)}/s`}
          sum={`QPS × ${fmtBytes(i.objectBytes)}; peak out ${fmtRate(e.peakEgress)}`}
        />
        <ResultRow
          label={`Cache (hot ${HOT_FRACTION * 100}%)`}
          value={fmtBytes(e.cacheBytes)}
          sum={`${HOT_FRACTION} × ${sci(e.readsPerDay)} reads/day × ${fmtBytes(i.objectBytes)}`}
        />
        <ResultRow label="App servers" value={`${e.servers} (+1 spare)`} sum={`${fmtNum(peakTotal)} peak QPS ÷ ${fmtNum(i.perServerQps)} per server`} />
        <ResultRow
          label="In flight at peak"
          value={fmtNum(e.inFlight)}
          sum={`Little: L = λW = ${fmtNum(peakTotal)}/s × ${fmtLatency(i.latencySec)}`}
        />
      </dl>

      <div className={cn("mt-3 rounded-md border border-l-4 px-2.5 py-1.5", SEVERITY_TONE[e.severity])} aria-live="polite">
        <p className={cn("text-xs font-medium", SEVERITY_TEXT[e.severity])}>{e.verdict}</p>
        <ul className="mt-0.5 space-y-0.5 text-[11px] leading-4">
          {e.flags.map((f) => (
            <li key={f.key} className="flex gap-1.5">
              <span aria-hidden className={SEVERITY_TEXT[f.severity]}>
                {f.severity === "ok" ? "✓" : "▲"}
              </span>
              <span>{f.text}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function AvailabilityPanel() {
  const { state, dispatch } = useEstimation();
  const r = useMemo(() => chainAvailability(state.chain, state.beta), [state.chain, state.beta]);
  const groupOf = new Map(r.groups.map((g) => [g.id, g.availability]));
  const weakest = r.groups.reduce((w, g) => (g.availability < w.availability ? g : w), r.groups[0]);

  return (
    <div>
      <div role="group" aria-label="Example chains" className="flex flex-wrap items-center gap-1">
        <span className="text-[10px] text-muted-foreground">Example</span>
        {(Object.keys(CHAIN_PRESETS) as ChainPresetId[]).map((p) => (
          <button
            key={p}
            type="button"
            aria-pressed={state.chainPreset === p}
            onClick={() => dispatch({ type: "chainPreset", preset: p })}
            className={cn(chip, state.chainPreset === p && chipOn)}
          >
            {CHAIN_PRESETS[p].label}
          </button>
        ))}
      </div>

      <p className="mt-3 text-[11px] text-muted-foreground">Rows are in series; copies within a row are in parallel.</p>
      <ol className="mt-1.5 space-y-1" aria-label="Request path">
        {state.chain.map((c, k) => {
          const g = groupOf.get(c.id)!;
          return (
            <li key={c.id} className={cn("rounded-md border px-2 py-1", weakest && c.id === weakest.id && state.chain.length > 1 && "border-flow-failure/60")}>
              <div className="flex flex-wrap items-center gap-1.5">
                <span aria-hidden className="w-3 font-mono text-[10px] text-muted-foreground">
                  {k + 1}
                </span>
                <input
                  aria-label={`Component ${k + 1} name`}
                  value={c.name}
                  maxLength={16}
                  onChange={(ev) => dispatch({ type: "update", id: c.id, patch: { name: ev.target.value } })}
                  className="h-6 w-24 min-w-0 flex-1 rounded border bg-background px-1 text-xs outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                />
                <select
                  aria-label={`${c.name} availability`}
                  value={c.availability}
                  onChange={(ev) => dispatch({ type: "update", id: c.id, patch: { availability: Number(ev.target.value) } })}
                  className="h-6 rounded border bg-background px-1 font-mono text-xs outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  {AVAILABILITY_LEVELS.map((a) => (
                    <option key={a} value={a}>
                      {fmtPercent(a)}
                    </option>
                  ))}
                </select>
                <span className="flex items-center" role="group" aria-label={`${c.name} copies`}>
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    aria-label={`One copy fewer of ${c.name}`}
                    disabled={c.copies <= 1}
                    onClick={() => dispatch({ type: "update", id: c.id, patch: { copies: c.copies - 1 } })}
                  >
                    <Minus aria-hidden />
                  </Button>
                  <span className="w-6 text-center font-mono text-xs tabular-nums" aria-live="polite">
                    ×{c.copies}
                  </span>
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    aria-label={`One more copy of ${c.name}`}
                    disabled={c.copies >= MAX_COPIES}
                    onClick={() => dispatch({ type: "update", id: c.id, patch: { copies: c.copies + 1 } })}
                  >
                    <Plus aria-hidden />
                  </Button>
                </span>
                <Button
                  variant="ghost"
                  size="icon-xs"
                  aria-label={`Remove ${c.name}`}
                  disabled={state.chain.length <= 1}
                  onClick={() => dispatch({ type: "remove", id: c.id })}
                >
                  <X aria-hidden />
                </Button>
              </div>
              <p className="mt-0.5 pl-4.5 font-mono text-[10px] text-muted-foreground">
                {c.copies === 1
                  ? `${fmtPercent(c.availability)} · ${fmtDuration(downtimeSeconds(g))}/yr down`
                  : `${state.beta > 0 ? `${c.copies} copies, β ${state.beta * 100}%` : `1 − (1 − a)^${c.copies}`} → ${fmtPercentFloor(g, 5)} · ${fmtDuration(downtimeSeconds(g))}/yr`}
              </p>
            </li>
          );
        })}
      </ol>
      <Button variant="outline" size="xs" className="mt-1.5" disabled={state.chain.length >= MAX_CHAIN} onClick={() => dispatch({ type: "add" })}>
        <Plus aria-hidden /> Add component
      </Button>

      <div className="mt-3">
        <OptionPicker
          label="Share of failures that hit all copies at once (β)"
          options={BETA_LEVELS.map((b) => ({ value: String(b), label: b === 0 ? "0 (independent)" : `${b * 100}%` }))}
          value={String(state.beta)}
          onChange={(v) => dispatch({ type: "beta", beta: Number(v) })}
        />
      </div>

      <div className="mt-3 rounded-md border px-2.5 py-2" aria-live="polite">
        <p className="flex flex-wrap items-baseline justify-between gap-x-2">
          <span className="text-xs font-medium">Whole path</span>
          <span className="font-mono text-lg font-semibold tabular-nums">{fmtPercentFloor(r.availability, 4)}</span>
        </p>
        <p className="font-mono text-[11px] text-muted-foreground">
          {r.groups.map((g) => fmtPercentFloor(g.availability, 3)).join(" × ")}
        </p>
        <dl className="mt-1 grid grid-cols-3 gap-2 text-[11px]">
          <div>
            <dt className="text-muted-foreground">Nines</dt>
            <dd className="font-mono tabular-nums">{r.nines.toFixed(2)}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Down / year</dt>
            <dd className="font-mono tabular-nums">{fmtDuration(r.downtimeYear)}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Down / month</dt>
            <dd className="font-mono tabular-nums">{fmtDuration(r.downtimeMonth)}</dd>
          </div>
        </dl>
        {state.chain.length > 1 && weakest && (
          <p className="mt-1 text-[11px] text-muted-foreground">
            Weakest link: <span className="text-flow-failure">{state.chain.find((c) => c.id === weakest.id)?.name}</span>
            {state.beta > 0 && (state.chain.find((c) => c.id === weakest.id)?.copies ?? 1) > 1
              ? "; shared failures cap what more copies add."
              : "; another copy here helps most."}
          </p>
        )}
      </div>
    </div>
  );
}

/** An estimation calculator (users → QPS, storage, bandwidth, cache, servers, verdict) and an availability chain builder. */
export function EstimationSim() {
  const { state, dispatch, simRef } = useEstimation();
  return (
    <SimFrame
      ref={simRef}
      label="Envelope maths"
      meta={state.tab === "estimate" ? (state.preset ? PRESETS[state.preset].label : "custom") : "availability"}
      footnote={
        state.tab === "estimate"
          ? "Decimal units (1 KB = 1,000 B). Inputs, capacities and thresholds are illustrative rules of thumb."
          : "Independent failures unless β > 0 (beta-factor model); instant failover. Values illustrative."
      }
    >
      <Tabs className="mt-3" value={state.tab} onValueChange={(v) => dispatch({ type: "tab", tab: v as EstimationTab })}>
        <TabsList className="w-full">
          <TabsTrigger value="estimate">Estimate</TabsTrigger>
          <TabsTrigger value="availability">Availability</TabsTrigger>
        </TabsList>
        <TabsContent value="estimate" className="mt-1">
          <EstimatePanel />
        </TabsContent>
        <TabsContent value="availability" className="mt-1">
          <AvailabilityPanel />
        </TabsContent>
      </Tabs>
    </SimFrame>
  );
}

"use client";

import { useId, useState } from "react";
import { Slider } from "@/components/ui/slider";
import { singleValue } from "@/components/ui/slider-value";
import { entityColour } from "@/components/viz/palette";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { FULL_TEXT, LABELS, PRICE, indexCompare, retentionCost, type Strategy } from "@/lib/sim/distributed-logging";
import { secs } from "./format";

function LabelledSlider({ label, value, min, max, step, onChange }: { label: React.ReactNode; value: number; min: number; max: number; step: number; onChange: (v: number) => void }) {
  const id = useId();
  return (
    <div className="space-y-2">
      <label htmlFor={id} className="block text-xs font-medium">
        {label}
      </label>
      <Slider id={id} min={min} max={max} step={step} value={value} onValueChange={(v) => onChange(singleValue(v))} />
    </div>
  );
}

function Bar({ label, value, fraction, tone, colour }: { label: string; value: string; fraction: number; tone?: string; colour?: string }) {
  return (
    <div className="space-y-1">
      <div className="flex flex-wrap justify-between gap-x-2 text-xs">
        <span>{label}</span>
        <span className="font-mono">{value}</span>
      </div>
      <div className="h-2.5 overflow-hidden rounded-full bg-muted" aria-hidden>
        <div className={`h-full rounded-full ${tone ?? ""}`} style={{ width: `${Math.min(Math.max(fraction * 100, 0.5), 100)}%`, backgroundColor: colour }} />
      </div>
    </div>
  );
}

const gb = (n: number) => (n >= 1_000 ? `${(n / 1_000).toFixed(1)} TB` : `${n.toFixed(n < 10 ? 1 : 0)} GB`);
const usd = (n: number) => `$${Math.round(n).toLocaleString("en")}`;

/** One metric for both strategies, as two bars scaled to the larger value. */
function Pair({ title, a, b, fmt }: { title: string; a: number; b: number; fmt: (n: number) => string }) {
  const top = Math.max(a, b, 1e-9);
  return (
    <div className="space-y-1.5">
      <p className="text-xs font-medium">{title}</p>
      <Bar label="Full-text index" value={fmt(a)} fraction={a / top} colour={entityColour(0)} />
      <Bar label="Labels + chunk scan" value={fmt(b)} fraction={b / top} colour={entityColour(1)} />
    </div>
  );
}

const WINDOWS = [
  { value: "1", label: "Last hour" },
  { value: "24", label: "Last day" },
  { value: "168", label: "Last week" },
] as const;

const SELECTORS = [
  { value: "1", label: "All services" },
  { value: "0.1", label: "One service" },
  { value: "0.01", label: "One pod" },
] as const;

/** Full-text inverted index vs label-only index with brute-force chunk scan (computed, illustrative constants). */
export function IndexPanel() {
  const [dailyGb, setDailyGb] = useState(2_000);
  const [windowH, setWindowH] = useState<(typeof WINDOWS)[number]["value"]>("24");
  const [selector, setSelector] = useState<(typeof SELECTORS)[number]["value"]>("0.1");
  const r = indexCompare({ dailyGb, windowHours: Number(windowH), selectorFraction: Number(selector) });
  return (
    <SimFrame
      label="Index everything, or only labels?"
      meta={<>needle search</>}
      controls={
        <>
          <LabelledSlider label={<>Raw logs per day · {gb(dailyGb)}</>} value={dailyGb} min={100} max={20_000} step={100} onChange={setDailyGb} />
          <div className="flex flex-wrap gap-x-4 gap-y-3">
            <OptionPicker label="Search window" value={windowH} options={WINDOWS} onChange={setWindowH} />
            <OptionPicker label="Label selector narrows to" value={selector} options={SELECTORS} onChange={setSelector} />
          </div>
        </>
      }
      footnote={
        <>
          Illustrative constants: full-text stores {FULL_TEXT.storedRatio}× raw (compressed source plus index) with {FULL_TEXT.replicas} replica, indexes{" "}
          {FULL_TEXT.mbPerSPerCore} MB/s per core per copy; label-only stores {LABELS.chunkRatio}× raw in chunks, indexes {LABELS.mbPerSPerCore} MB/s per
          core, and scans {LABELS.scanGbPerSPerQuerier} GB/s per querier across {LABELS.queriers} queriers. &ldquo;One service&rdquo; = 10% of the data,
          &ldquo;one pod&rdquo; = 1%. Real ratios depend on mappings, codecs and the logs themselves.
        </>
      }
    >
      <div className="mt-3 space-y-4">
        <Pair title="Stored per day" a={r.fullText.storedGbPerDay} b={r.labels.storedGbPerDay} fmt={gb} />
        <Pair title="CPU cores to keep up with ingest" a={r.fullText.ingestCores} b={r.labels.ingestCores} fmt={(n) => n.toFixed(1)} />
        <Pair title="Time to find one rare string" a={r.fullText.queryS} b={r.labels.queryS} fmt={secs} />
        <p className="text-sm" aria-live="polite">
          The label-only store decompresses and scans {gb(r.labels.scannedGb)} for this search; the full-text store looks the term up in its index.
        </p>
      </div>
    </SimFrame>
  );
}

const STRATEGIES = [
  { value: "full-text", label: "Full-text" },
  { value: "labels", label: "Labels only" },
] as const satisfies readonly { value: Strategy; label: string }[];

/** Monthly storage bill for hot and cold retention tiers (computed, illustrative prices). */
export function RetentionPanel() {
  const [strategy, setStrategy] = useState<Strategy>("full-text");
  const [hotDays, setHotDays] = useState(7);
  const [coldDays, setColdDays] = useState(90);
  const dailyGb = 2_160;
  const r = retentionCost({ dailyGb, strategy, hotDays, coldDays });
  const allHot = retentionCost({ dailyGb, strategy, hotDays: hotDays + coldDays, coldDays: 0 });
  const top = Math.max(allHot.monthlyUsd, r.monthlyUsd, 1);
  return (
    <SimFrame
      label="Retention tiers"
      meta={<>{gb(dailyGb)}/day raw</>}
      controls={
        <>
          <OptionPicker label="Store" value={strategy} options={STRATEGIES} onChange={setStrategy} />
          <div className="grid grid-cols-2 gap-4">
            <LabelledSlider label={<>Hot · {hotDays} days</>} value={hotDays} min={1} max={30} step={1} onChange={setHotDays} />
            <LabelledSlider label={<>Cold · {coldDays} days</>} value={coldDays} min={0} max={365} step={5} onChange={setColdDays} />
          </div>
        </>
      }
      footnote={
        <>
          Illustrative prices: ${PRICE.hotSsd}/GB-month for replicated SSD on search nodes, ${PRICE.object}/GB-month for object storage. Full-text keeps hot
          days on SSD with a replica and cold days as one searchable copy in object storage; labels-only keeps compressed chunks in object storage
          throughout. Storage only: no compute, requests or egress.
        </>
      }
    >
      <div className="mt-3 space-y-3">
        <Bar label={`Hot: ${gb(r.hotGb)} stored`} value={usd(r.hotUsd)} fraction={r.hotUsd / top} tone="bg-flow-side" />
        <Bar label={`Cold: ${gb(r.coldGb)} stored`} value={usd(r.coldUsd)} fraction={r.coldUsd / top} tone="bg-flow-primary" />
        <Bar label="Same retention, all hot" value={usd(allHot.monthlyUsd)} fraction={allHot.monthlyUsd / top} tone="bg-muted-foreground/50" />
        <p className="text-sm" aria-live="polite">
          {usd(r.monthlyUsd)} a month for {hotDays + coldDays} days of logs
          {strategy === "full-text" && coldDays > 0 && <>, {Math.round((1 - r.monthlyUsd / allHot.monthlyUsd) * 100)}% less than keeping it all hot</>}.
        </p>
      </div>
    </SimFrame>
  );
}

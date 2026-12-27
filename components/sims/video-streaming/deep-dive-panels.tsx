"use client";

import { useId, useState } from "react";
import { Slider } from "@/components/ui/slider";
import { singleValue } from "@/components/ui/slider-value";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { LADDER, TASK_OVERHEAD_S, edgeHitRatio, transcodeTime } from "@/lib/sim/video-streaming";

function LabelledSlider({
  label,
  value,
  min,
  max,
  step,
  onChange,
}: {
  label: React.ReactNode;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
}) {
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

const duration = (s: number) => (s >= 120 ? `${(s / 60).toFixed(1)} min` : `${s.toFixed(0)} s`);

function Bar({ label, value, fraction, tone }: { label: string; value: string; fraction: number; tone: string }) {
  return (
    <div className="space-y-1">
      <div className="flex flex-wrap justify-between gap-x-2 text-xs">
        <span>{label}</span>
        <span className="font-mono">{value}</span>
      </div>
      <div className="h-2.5 overflow-hidden rounded-full bg-muted" aria-hidden>
        <div className={`h-full rounded-full ${tone}`} style={{ width: `${Math.min(Math.max(fraction * 100, 0.5), 100)}%` }} />
      </div>
    </div>
  );
}

const CHUNKS = [
  { value: "2", label: "2 s" },
  { value: "10", label: "10 s" },
  { value: "60", label: "1 min" },
  { value: "whole", label: "Whole file" },
] as const;

/** Chunked, parallel transcoding: wall-clock time vs workers and chunk length (computed, illustrative costs). */
export function TranscodePanel() {
  const [videoMin, setVideoMin] = useState(20);
  const [workers, setWorkers] = useState(16);
  const [chunk, setChunk] = useState<(typeof CHUNKS)[number]["value"]>("10");
  const chunkS = chunk === "whole" ? videoMin * 60 : Number(chunk);
  const r = transcodeTime({ videoMin, chunkS, workers });
  const single = transcodeTime({ videoMin, chunkS: videoMin * 60, workers: 1 });
  return (
    <SimFrame
      label="Chunked transcoding"
      meta={<>{r.tasks.toLocaleString("en")} tasks</>}
      controls={
        <>
          <LabelledSlider label={<>Video length · {videoMin} min</>} value={videoMin} min={1} max={120} step={1} onChange={setVideoMin} />
          <LabelledSlider label={<>Workers · {workers}</>} value={workers} min={1} max={256} step={1} onChange={setWorkers} />
          <OptionPicker label="Chunk length" value={chunk} options={CHUNKS} onChange={setChunk} />
        </>
      }
      footnote={
        <>
          Illustrative costs: each rendition takes 0.1–1.8 CPU-seconds per second of video (1080p the most), plus {TASK_OVERHEAD_S} s per task to fetch
          the chunk, start the encoder and upload. One task per chunk per rendition ({LADDER.length} renditions), longest first onto the least-loaded
          worker. Stitching and the manifest are not counted.
        </>
      }
    >
      <div className="mt-3 space-y-3">
        <Bar label="One machine, whole file, renditions in turn" value={duration(single.sequentialS)} fraction={1} tone="bg-muted-foreground/50" />
        <Bar label={`${workers} workers, ${r.chunks} chunk${r.chunks === 1 ? "" : "s"}`} value={duration(r.parallelS)} fraction={r.parallelS / single.sequentialS} tone="bg-flow-primary" />
        <p className="text-sm" aria-live="polite">
          {r.speedup.toFixed(1)}× faster than one machine doing the same tasks; total CPU work {duration(r.sequentialS)}
          {r.sequentialS > single.sequentialS * 1.05 && <span className="text-flow-side"> ({((r.sequentialS / single.sequentialS - 1) * 100).toFixed(0)}% more, from per-task overhead)</span>}.
          The slowest single task sets the floor: {duration(Math.max(...r.taskS))}.
        </p>
      </div>
    </SimFrame>
  );
}

const CATALOGUE = 100_000;
const SKEWS = [
  { value: "0.6", label: "Mild (s=0.6)" },
  { value: "0.8", label: "Typical (s=0.8)" },
  { value: "1", label: "Steep (s=1.0)" },
] as const;

/** Edge cache hit ratio under Zipf popularity, vs the share of the catalogue cached (computed, illustrative skew). */
export function EdgeCachePanel() {
  const [pct, setPct] = useState(5);
  const [skew, setSkew] = useState<(typeof SKEWS)[number]["value"]>("0.8");
  const s = Number(skew);
  const cached = Math.round((pct / 100) * CATALOGUE);
  const hit = edgeHitRatio(cached, CATALOGUE, s);
  const marks = [1, 5, 10, 25, 50];
  return (
    <SimFrame
      label="Edge cache vs the long tail"
      meta={<>{CATALOGUE.toLocaleString("en")} videos</>}
      controls={
        <>
          <LabelledSlider label={<>Edge cache holds the top · {pct}% of the catalogue</>} value={pct} min={0} max={100} step={1} onChange={setPct} />
          <OptionPicker label="Popularity skew (Zipf exponent)" value={skew} options={SKEWS} onChange={setSkew} />
        </>
      }
      footnote="Illustrative: views follow a Zipf distribution (the k-th most popular video gets views ∝ 1/k^s) and the edge keeps exactly the most popular videos. Real popularity shifts by region and hour, and real caches approximate this with LRU-style eviction or overnight pre-filling."
    >
      <div className="mt-3 space-y-3">
        <Bar label={`Views answered at the edge`} value={`${(hit * 100).toFixed(1)}%`} fraction={hit} tone="bg-flow-success" />
        <Bar label={`Views going back to origin`} value={`${((1 - hit) * 100).toFixed(1)}%`} fraction={1 - hit} tone="bg-flow-side" />
        <div className="flex flex-wrap gap-1.5 text-xs" aria-label="Hit ratio at other cache sizes">
          {marks.map((m) => (
            <span key={m} className="rounded-md bg-muted px-2 py-1 font-mono">
              top {m}% → {(edgeHitRatio((m / 100) * CATALOGUE, CATALOGUE, s) * 100).toFixed(0)}%
            </span>
          ))}
        </div>
      </div>
    </SimFrame>
  );
}

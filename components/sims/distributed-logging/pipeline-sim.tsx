"use client";

import { useEffect, useId, useRef } from "react";
import { Pause, Play, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { singleValue } from "@/components/ui/slider-value";
import { Legend } from "@/components/viz/legend";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { useReducedMotion } from "@/hooks/use-reduced-motion";
import { useSimClock } from "@/hooks/use-sim-clock";
import { useStopOnLeave } from "@/hooks/use-stop-on-leave";
import {
  BURST_END_S,
  BURST_START_S,
  CONSUME_PER_PARTITION,
  INDEX_DELAY_S,
  LEVELS,
  MEMORY_BUFFER_LINES,
  PRODUCE_PER_PARTITION,
  RUN_S,
  SAMPLE_KEEP,
  simulatePipeline,
  tickAt,
  type BufferKind,
  type PipelineRun,
  type Policy,
} from "@/lib/sim/distributed-logging";
import { cn } from "@/lib/utils";
import { lines, secs } from "./format";
import { usePipeline } from "./store";

const W = 300;
const DEPTH_H = 80;
const FRESH_H = 40;
const x = (t: number) => (Math.min(Math.max(t, 0), RUN_S) / RUN_S) * W;

function ClipRect({ id, cursor, h }: { id: string; cursor: number | null; h: number }) {
  return (
    <defs>
      <clipPath id={id}>
        <rect x={0} y={-2} width={cursor === null ? W : x(cursor)} height={h + 4} />
      </clipPath>
    </defs>
  );
}

/** Shading for the burst window and for seconds where lines were lost or the app was blocked. */
function Bands({ run, h }: { run: PipelineRun; h: number }) {
  const bad = run.points.filter((p, i) => p.blocking || (i > 0 && sumLost(p.lostSoFar) > sumLost(run.points[i - 1].lostSoFar)));
  return (
    <>
      <rect x={x(BURST_START_S)} width={x(BURST_END_S) - x(BURST_START_S)} y={0} height={h} fill="var(--muted-foreground)" opacity={0.08} />
      {bad.map((p) => (
        <rect key={p.t} x={x(p.t)} width={W / RUN_S + 0.3} y={h - 4} height={4} fill="var(--flow-failure)" />
      ))}
    </>
  );
}
const sumLost = (c: Record<string, number>) => Object.values(c).reduce((a, b) => a + b, 0);

function DepthChart({ run, clipId, cursor }: { run: PipelineRun; clipId: string; cursor: number | null }) {
  const memCap = run.config.buffer === "memory" ? MEMORY_BUFFER_LINES : 0;
  const top = Math.max(run.peakAgent, run.peakLag, memCap, 1) * 1.08;
  const y = (v: number) => DEPTH_H - (v / top) * (DEPTH_H - 2);
  const path = (pick: (i: number) => number) => run.points.map((p, i) => `${i === 0 ? "M" : "L"}${x(p.t + 1)},${y(pick(i))}`).join("");
  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${DEPTH_H}`} preserveAspectRatio="none" className="block h-20 w-full overflow-visible" aria-hidden>
        <ClipRect id={clipId} cursor={cursor} h={DEPTH_H} />
        <Bands run={run} h={DEPTH_H} />
        {memCap > 0 && (
          <line x1={0} x2={W} y1={y(memCap)} y2={y(memCap)} stroke="var(--flow-side)" strokeDasharray="3 3" opacity={0.6} vectorEffect="non-scaling-stroke" />
        )}
        <line x1={0} x2={W} y1={DEPTH_H} y2={DEPTH_H} stroke="var(--border)" vectorEffect="non-scaling-stroke" />
        <g clipPath={`url(#${clipId})`}>
          <path d={path((i) => run.points[i].agent + run.points[i].appBacklog)} fill="none" stroke="var(--flow-side)" strokeWidth={2} vectorEffect="non-scaling-stroke" />
          <path d={path((i) => run.points[i].lag)} fill="none" stroke="var(--flow-primary)" strokeWidth={2} vectorEffect="non-scaling-stroke" />
        </g>
        {cursor !== null && <line x1={x(cursor)} x2={x(cursor)} y1={0} y2={DEPTH_H} stroke="var(--foreground)" strokeWidth={1} vectorEffect="non-scaling-stroke" />}
      </svg>
      <span className="pointer-events-none absolute top-0 right-0 font-mono text-[10px] text-muted-foreground">{lines(top)} lines</span>
    </div>
  );
}

function FreshnessChart({ run, clipId, cursor }: { run: PipelineRun; clipId: string; cursor: number | null }) {
  const top = Math.max(run.peakFreshnessS, 10) * 1.1;
  const y = (v: number) => FRESH_H - (v / top) * (FRESH_H - 2);
  const d = run.points.map((p, i) => `${i === 0 ? "M" : "L"}${x(p.t + 1)},${y(p.freshnessS)}`).join("");
  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${FRESH_H}`} preserveAspectRatio="none" className="block h-10 w-full overflow-visible" aria-hidden>
        <ClipRect id={clipId} cursor={cursor} h={FRESH_H} />
        <rect x={x(BURST_START_S)} width={x(BURST_END_S) - x(BURST_START_S)} y={0} height={FRESH_H} fill="var(--muted-foreground)" opacity={0.08} />
        <line x1={0} x2={W} y1={FRESH_H} y2={FRESH_H} stroke="var(--border)" vectorEffect="non-scaling-stroke" />
        <g clipPath={`url(#${clipId})`}>
          <path d={d} fill="none" stroke="var(--foreground)" strokeWidth={1.5} opacity={0.75} vectorEffect="non-scaling-stroke" />
        </g>
        {cursor !== null && <line x1={x(cursor)} x2={x(cursor)} y1={0} y2={FRESH_H} stroke="var(--foreground)" strokeWidth={1} vectorEffect="non-scaling-stroke" />}
      </svg>
      <span className="pointer-events-none absolute top-0 right-0 font-mono text-[10px] text-muted-foreground">{secs(top)}</span>
    </div>
  );
}

function Stat({ label, value, bad }: { label: string; value: React.ReactNode; bad?: boolean }) {
  return (
    <div className="rounded-lg bg-muted/60 px-2 py-1.5">
      <p className="text-[11px] leading-4 text-muted-foreground">{label}</p>
      <p className={cn("font-mono text-sm font-medium", bad && "text-flow-failure")}>{value}</p>
    </div>
  );
}

const PARTITIONS = [
  { value: "4", label: "4" },
  { value: "8", label: "8" },
  { value: "16", label: "16" },
  { value: "32", label: "32" },
] as const;

const BUFFERS = [
  { value: "memory", label: "Memory 2 MB" },
  { value: "disk", label: "Disk 1 GB" },
] as const satisfies readonly { value: BufferKind; label: string }[];

const POLICIES = [
  { value: "block", label: "Block" },
  { value: "drop-newest", label: "Drop newest" },
  { value: "drop-debug", label: "Drop debug" },
  { value: "sample", label: "Sample" },
] as const satisfies readonly { value: Policy; label: string }[];

function RateSlider({ label, value, min, max, step, onChange }: { label: React.ReactNode; value: number; min: number; max: number; step: number; onChange: (v: number) => void }) {
  const id = useId();
  return (
    <div className="min-w-0 space-y-2">
      <label htmlFor={id} className="block text-xs font-medium">
        {label}
      </label>
      <Slider id={id} min={min} max={max} step={step} value={value} onValueChange={(v) => onChange(singleValue(v))} />
    </div>
  );
}

function caption(run: PipelineRun, now: number, done: boolean): React.ReactNode {
  const p = tickAt(run, now);
  if (!done) {
    if (p.blocking) return <span className="text-flow-failure">Buffer full: app threads blocked on every log call</span>;
    const prev = now >= 1 ? tickAt(run, now - 1) : null;
    if (prev && sumLost(p.lostSoFar) > sumLost(prev.lostSoFar))
      return <span className="text-flow-failure">{p.sampling ? `Sampling: keeping 1 in ${Math.round(1 / SAMPLE_KEEP)} debug and info lines` : "Buffer full: dropping lines"}</span>;
    if (p.agent > 0 || p.lag > 0) return <>Behind: a line logged now is searchable in about {secs(p.freshnessS)}</>;
    return <>Keeping up: searchable in about {INDEX_DELAY_S} s</>;
  }
  if (run.underProvisioned) return <span className="text-flow-failure">Too few partitions even for the normal rate: lag only grows</span>;
  if (run.peakAgent === 0 && run.peakLag === 0) return <>Never fell behind: capacity covers the burst</>;
  if (run.caughtUpAtS !== null) return <>Caught up {secs(run.caughtUpAtS - BURST_END_S)} after the burst ended</>;
  return <span className="text-flow-failure">Still behind at the end; about {secs(run.remainingCatchUpS ?? 0)} more to catch up</span>;
}

export function PipelineSim() {
  const { state, dispatch, simRef } = usePipeline();
  const reduced = useReducedMotion();
  const ids = useId();
  const { normalRate, burstFactor, partitions, buffer, policy, cursor, playing } = state;
  // 360 ticks of arithmetic: cheap enough to recompute on every frame.
  const run = simulatePipeline({ normalRate, burstFactor, partitions, buffer, policy });
  const done = cursor === null;
  const now = cursor ?? RUN_S - 1;
  const p = tickAt(run, now);
  const shown = done ? run.points : run.points.slice(0, Math.floor(now) + 1);
  const peakFresh = Math.max(...shown.map((q) => q.freshnessS));
  const peakLag = Math.max(...shown.map((q) => q.lag));
  const blocked = shown.filter((q) => q.blocking).length;
  const lost = p.lostSoFar;

  const lastFrame = useRef<number | null>(null);
  useSimClock(
    (frameMs) => {
      const prev = lastFrame.current;
      lastFrame.current = frameMs;
      if (prev !== null) dispatch({ type: "tick", dtMs: frameMs - prev });
    },
    { running: playing, target: simRef },
  );
  useEffect(() => {
    if (!playing) lastFrame.current = null;
  }, [playing]);
  useEffect(() => {
    if (reduced && playing) dispatch({ type: "finish" });
  }, [reduced, playing, dispatch]);
  useStopOnLeave({
    running: playing,
    stop: () => dispatch({ type: "pause" }),
    resume: () => dispatch({ type: "play" }),
  });

  const set = (patch: Partial<typeof state>) => dispatch({ type: "set", patch });

  return (
    <SimFrame
      ref={simRef}
      label="Ingest pipeline under a burst"
      meta={<>t = {Math.floor(done ? RUN_S : now)} s</>}
      controls={
        <>
          <div className="grid grid-cols-2 gap-4">
            <RateSlider label={<>Normal · {lines(normalRate)} lines/s</>} value={normalRate} min={10_000} max={100_000} step={10_000}
              onChange={(v) => set({ normalRate: v })} />
            <RateSlider label={<>Burst · {burstFactor}×</>} value={burstFactor} min={1} max={20} step={1} onChange={(v) => set({ burstFactor: v })} />
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-3">
            <OptionPicker label="Partitions = indexers" value={String(partitions) as "4" | "8" | "16" | "32"} options={PARTITIONS}
              onChange={(v) => set({ partitions: Number(v) })} />
            <OptionPicker label="Agent buffer" value={buffer} options={BUFFERS} onChange={(v) => set({ buffer: v })} />
          </div>
          {buffer === "memory" ? (
            <OptionPicker label="When the buffer is full" value={policy} options={POLICIES} onChange={(v) => set({ policy: v })} />
          ) : (
            <p className="text-xs text-muted-foreground">A 1 GB disk buffer per agent never fills in this run, so no overload policy applies.</p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => dispatch({ type: playing ? "pause" : "play" })}>
              {playing ? <Pause aria-hidden /> : <Play aria-hidden />}
              {playing ? "Pause" : cursor !== null ? "Resume" : "Replay"}
            </Button>
            <Button size="sm" variant="outline" onClick={() => dispatch({ type: "reset" })}>
              <RotateCcw aria-hidden />
              Reset
            </Button>
          </div>
        </>
      }
      footnote={
        <>
          Illustrative: 2,000 hosts, 500-byte lines, a {BURST_END_S - BURST_START_S} s incident (shaded). Agents forward {lines(PRODUCE_PER_PARTITION)} and
          each indexer indexes {lines(CONSUME_PER_PARTITION)} lines/s per partition. Kafka keeps days of data, so it never drops. Freshness = queue depth ÷
          drain rate per stage + {INDEX_DELAY_S} s to index.
        </>
      }
    >
      <div className="mt-3 space-y-1.5">
        <Legend
          items={[
            { label: "Agent buffer", colour: "var(--flow-side)" },
            { label: "Kafka lag", colour: "var(--flow-primary)" },
            { label: "Lost or blocked", colour: "var(--flow-failure)", shape: "square" },
          ]}
        />
        <DepthChart run={run} clipId={`${ids}-depth`} cursor={cursor} />
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span>Time until searchable</span>
          <span className="font-mono">0–{RUN_S} s</span>
        </div>
        <FreshnessChart run={run} clipId={`${ids}-fresh`} cursor={cursor} />
        <p aria-live="polite" className="min-h-5 text-sm">
          {caption(run, now, done)}
        </p>
        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
          <Stat label="Worst freshness" value={secs(peakFresh)} bad={peakFresh > 60} />
          <Stat label="Peak Kafka lag" value={lines(peakLag)} />
          <Stat label="App blocked" value={`${blocked} s`} bad={blocked > 0} />
          <Stat label="Agent buffer" value={lines(p.agent + p.appBacklog)} />
        </div>
        <p className="text-xs">
          <span className="text-muted-foreground">Lost: </span>
          {LEVELS.map((l, i) => (
            <span key={l} className={cn("font-mono", lost[l] >= 1 && (l === "error" || l === "warn") && "text-flow-failure")}>
              {i > 0 && " · "}
              {l} {lines(lost[l])}
            </span>
          ))}
        </p>
      </div>
    </SimFrame>
  );
}

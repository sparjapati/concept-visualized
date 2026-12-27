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
  BBA,
  LADDER,
  MAX_BUFFER_S,
  SESSION_S,
  bandwidthAt,
  bufferAt,
  renditionAt,
  simulatePlayback,
  summarize,
  type Algo,
  type PlaybackRun,
  type Trace,
} from "@/lib/sim/video-streaming";
import { cn } from "@/lib/utils";
import { useAbr } from "./store";

const W = 300;
const RATE_H = 96;
const BUF_H = 56;
const x = (t: number) => (Math.min(Math.max(t, 0), SESSION_S) / SESSION_S) * W;
const mbps = (kbps: number) => `${(kbps / 1000).toFixed(kbps < 1000 ? 2 : 1)} Mbit/s`;

function stallBands(run: PlaybackRun, h: number) {
  return run.stalls.map((s, i) => (
    <rect key={i} x={x(s.start)} width={Math.max(x(s.end) - x(s.start), 0.8)} y={0} height={h} fill="var(--flow-failure)" opacity={0.18} />
  ));
}

/** Link bandwidth (input) vs the rendition the player fetched, with stalls shaded. */
function RateChart({ run, clipId, cursor }: { run: PlaybackRun; clipId: string; cursor: number | null }) {
  const { trace, peakKbps } = run.config;
  const top = Math.max(peakKbps, LADDER[LADDER.length - 1].kbps) * 1.05;
  const y = (k: number) => RATE_H - (k / top) * (RATE_H - 2);
  let bw = `M0,${RATE_H}`;
  for (let s = 0; s < SESSION_S; s++) bw += `L${x(s)},${y(bandwidthAt(trace, peakKbps, s))}L${x(s + 1)},${y(bandwidthAt(trace, peakKbps, s))}`;
  bw += `L${W},${RATE_H}Z`;
  let steps = "";
  run.segments.forEach((seg, i) => {
    const level = y(LADDER[seg.rendition].kbps);
    const until = run.segments[i + 1]?.start ?? Math.min(seg.end, SESSION_S);
    steps += `${i === 0 ? `M${x(seg.start)}` : "V"}${i === 0 ? `,${level}` : level}H${x(until)}`;
  });
  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${RATE_H}`} preserveAspectRatio="none" className="block h-24 w-full overflow-visible" aria-hidden>
        <defs>
          <clipPath id={clipId}>
            <rect x={0} y={-2} width={cursor === null ? W : x(cursor)} height={RATE_H + 4} />
          </clipPath>
        </defs>
        <path d={bw} fill="var(--flow-primary)" opacity={0.14} />
        {LADDER.map((r) => (
          <line key={r.label} x1={0} x2={W} y1={y(r.kbps)} y2={y(r.kbps)} stroke="var(--border)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
        ))}
        <g clipPath={`url(#${clipId})`}>
          {stallBands(run, RATE_H)}
          <path d={steps} fill="none" stroke="var(--flow-success)" strokeWidth={2} vectorEffect="non-scaling-stroke" />
        </g>
        {cursor !== null && <line x1={x(cursor)} x2={x(cursor)} y1={0} y2={RATE_H} stroke="var(--foreground)" strokeWidth={1} vectorEffect="non-scaling-stroke" />}
      </svg>
      <span className="pointer-events-none absolute top-0 right-0 font-mono text-[10px] text-muted-foreground">{mbps(top)}</span>
    </div>
  );
}

/** Seconds of video in the buffer, with the cap and (for BBA) the reservoir and cushion. */
function BufferChart({ run, clipId, cursor }: { run: PlaybackRun; clipId: string; cursor: number | null }) {
  const y = (b: number) => BUF_H - (b / MAX_BUFFER_S) * (BUF_H - 2);
  const d = run.buffer.map((p, i) => `${i === 0 ? "M" : "L"}${x(p.t)},${y(Math.min(p.b, MAX_BUFFER_S))}`).join("");
  const bba = run.config.algo === "buffer";
  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${BUF_H}`} preserveAspectRatio="none" className="block h-14 w-full overflow-visible" aria-hidden>
        <defs>
          <clipPath id={clipId}>
            <rect x={0} y={-2} width={cursor === null ? W : x(cursor)} height={BUF_H + 4} />
          </clipPath>
        </defs>
        {bba && (
          <rect x={0} width={W} y={y(BBA.reservoirS + BBA.cushionS)} height={y(BBA.reservoirS) - y(BBA.reservoirS + BBA.cushionS)} fill="var(--flow-side)" opacity={0.08} />
        )}
        <line x1={0} x2={W} y1={y(MAX_BUFFER_S)} y2={y(MAX_BUFFER_S)} stroke="var(--border)" strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />
        <line x1={0} x2={W} y1={BUF_H} y2={BUF_H} stroke="var(--border)" vectorEffect="non-scaling-stroke" />
        <g clipPath={`url(#${clipId})`}>
          {stallBands(run, BUF_H)}
          <path d={d} fill="none" stroke="var(--flow-side)" strokeWidth={1.75} vectorEffect="non-scaling-stroke" />
        </g>
        {cursor !== null && <line x1={x(cursor)} x2={x(cursor)} y1={0} y2={BUF_H} stroke="var(--foreground)" strokeWidth={1} vectorEffect="non-scaling-stroke" />}
      </svg>
      <span className="pointer-events-none absolute top-0 right-0 font-mono text-[10px] text-muted-foreground">{MAX_BUFFER_S} s cap</span>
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

const ALGOS = [
  { value: "throughput", label: "Throughput" },
  { value: "buffer", label: "Buffer (BBA)" },
] as const satisfies readonly { value: Algo; label: string }[];

const TRACES = [
  { value: "steady", label: "Steady" },
  { value: "drop", label: "Drop at 40 s" },
  { value: "fluctuating", label: "Fluctuating" },
] as const satisfies readonly { value: Trace; label: string }[];

const SEGMENTS = [
  { value: "2", label: "2 s" },
  { value: "4", label: "4 s" },
  { value: "6", label: "6 s" },
] as const;

export function AbrSim() {
  const { state, dispatch, simRef } = useAbr();
  const reduced = useReducedMotion();
  const ids = useId();
  const sliderId = `${ids}-peak`;
  const { algo, segmentS, trace, peakKbps, cursor, playing } = state;
  // Under a hundred segments: recomputing per frame is cheap.
  const run = simulatePlayback({ algo, segmentS, trace, peakKbps });
  const now = cursor ?? SESSION_S;
  const s = summarize(run, now);
  const current = renditionAt(run, now);
  const buffered = bufferAt(run, now);
  const stalled = run.stalls.some((st) => st.start <= now && now < st.end);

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

  return (
    <SimFrame
      ref={simRef}
      label="Adaptive bitrate player"
      meta={<>t = {Math.floor(now)} s</>}
      controls={
        <>
          <OptionPicker label="ABR rule" value={algo} options={ALGOS} onChange={(v) => dispatch({ type: "set", patch: { algo: v } })} />
          <div className="flex flex-wrap gap-x-4 gap-y-3">
            <OptionPicker label="Segment length" value={String(segmentS) as "2" | "4" | "6"} options={SEGMENTS}
              onChange={(v) => dispatch({ type: "set", patch: { segmentS: Number(v) as 2 | 4 | 6 } })} />
            <OptionPicker label="Network" value={trace} options={TRACES} onChange={(v) => dispatch({ type: "set", patch: { trace: v } })} />
          </div>
          <div className="space-y-2">
            <label htmlFor={sliderId} className="block text-xs font-medium">
              Link speed at its best · {mbps(peakKbps)}
            </label>
            <Slider id={sliderId} min={1_000} max={12_000} step={500} value={peakKbps}
              onValueChange={(v) => dispatch({ type: "set", patch: { peakKbps: singleValue(v) } })} aria-label="Link speed at its best, kbit/s" />
          </div>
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
          Illustrative: ladder from Apple&apos;s example H.264 ladder, {MAX_BUFFER_S} s buffer cap, 0.8 safety factor, harmonic mean of the last 5
          downloads, BBA reservoir {BBA.reservoirS} s and cushion {BBA.cushionS} s (scaled down from the paper&apos;s 240 s buffer). Request latency is
          ignored; playback starts when the first segment lands.
        </>
      }
    >
      <div className="mt-3 space-y-2">
        <Legend
          items={[
            { label: "Link bandwidth", colour: "var(--flow-primary)", shape: "square" },
            { label: "Rendition fetched", colour: "var(--flow-success)" },
            { label: "Stall", colour: "var(--flow-failure)", shape: "square" },
          ]}
        />
        <RateChart run={run} clipId={`${ids}-rate`} cursor={cursor} />
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span>
            <span className="text-flow-side">━</span> Buffer (s of video){algo === "buffer" && <span> · shaded: cushion</span>}
          </span>
          <span className="font-mono">0–{SESSION_S} s</span>
        </div>
        <BufferChart run={run} clipId={`${ids}-buf`} cursor={cursor} />
        <p aria-live="polite" className="min-h-5 text-sm">
          {current === null ? (
            "Fetching the first segment…"
          ) : stalled ? (
            <span className="text-flow-failure">Stalled: buffer empty, waiting for a {LADDER[current].label} segment</span>
          ) : (
            <>
              Fetching {LADDER[current].label} ({mbps(LADDER[current].kbps)}) · buffer {buffered.toFixed(1)} s
            </>
          )}
        </p>
        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
          <Stat label="Startup" value={s.startupS === null ? "…" : `${s.startupS.toFixed(2)} s`} />
          <Stat label="Avg bitrate" value={s.segments ? mbps(s.avgKbps) : "…"} />
          <Stat label="Switches" value={s.switches} />
          <Stat label="Rebuffering" value={`${s.rebufferS.toFixed(1)} s`} bad={s.rebufferS > 0} />
        </div>
      </div>
    </SimFrame>
  );
}

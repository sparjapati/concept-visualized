"use client";

import { useId, useMemo } from "react";
import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { singleValue } from "@/components/ui/slider-value";
import { Legend } from "@/components/viz/legend";
import { OptionPicker } from "@/components/viz/option-picker";
import { entityColour } from "@/components/viz/palette";
import { SimFrame } from "@/components/viz/sim-frame";
import {
  FAN_OUTS,
  FRAMES_PER_SECOND,
  FREQ_BINS,
  MIN_SCORE,
  SONGS,
  TIME_FRAMES,
  recognize,
  type Recognition,
} from "@/lib/sim/music-recognition";
import { cn } from "@/lib/utils";
import { useMusic } from "./store";

const secs = (frames: number) => `${(frames / FRAMES_PER_SECOND).toFixed(1)} s`;
const fmt = (n: number) => n.toLocaleString("en-US");
const kb = (bytes: number) => `${(bytes / 1024).toFixed(1)} KB`;

const SONG_OPTIONS = SONGS.map((s) => ({ value: String(s.id), label: s.title }));

/**
 * The matcher: cut a clip out of a synthetic song, degrade it, fingerprint it with Wang's peak
 * pairs, look the hashes up in the inverted index and score each song by its offset histogram.
 */
export function RecognitionSim() {
  const { state, dispatch, simRef } = useMusic();
  const result = useMemo(() => recognize(state), [state]);
  const set = (patch: Partial<typeof state>) => dispatch({ type: "set", patch });

  const controls = (
    <>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2">
        <OptionPicker
          label="Song playing"
          dropdown
          options={SONG_OPTIONS}
          value={String(state.songId)}
          onChange={(v) => set({ songId: Number(v) })}
        />
        <Button variant="ghost" size="icon-sm" aria-label="Reset" onClick={() => dispatch({ type: "reset" })}>
          <RotateCcw aria-hidden />
        </Button>
      </div>
      <div className="space-y-2.5">
        <RangeRow
          label="Clip starts at"
          min={0}
          max={TIME_FRAMES - state.length}
          step={5}
          value={state.start}
          onChange={(start) => set({ start })}
          format={secs}
        />
        <RangeRow label="Clip length" min={20} max={100} step={10} value={state.length} onChange={(length) => set({ length })} format={secs} />
        <RangeRow label="Peaks lost" min={0} max={95} step={5} value={state.dropPct} onChange={(dropPct) => set({ dropPct })} format={(v) => `${v}%`} />
        <RangeRow
          label="Noise peaks"
          min={0}
          max={30}
          step={2}
          value={state.extraPerSec}
          onChange={(extraPerSec) => set({ extraPerSec })}
          format={(v) => `${v}/s`}
        />
        <RangeRow
          label="Fan-out F"
          min={0}
          max={FAN_OUTS.length - 1}
          step={1}
          value={Math.max(0, FAN_OUTS.indexOf(state.fanOut as (typeof FAN_OUTS)[number]))}
          onChange={(i) => set({ fanOut: FAN_OUTS[i] })}
          format={(i) => String(FAN_OUTS[i])}
        />
      </div>
    </>
  );

  return (
    <SimFrame
      ref={simRef}
      label="Fingerprint matcher"
      meta={`F = ${state.fanOut} · index ${fmt(result.index.entries)} entries`}
      controls={controls}
      footnote={
        <>
          A simplified synthetic spectrogram: five made-up songs, each a seeded constellation map of {FREQ_BINS} frequency bins × {TIME_FRAMES}{" "}
          frames (10 frames = 1 s), no real audio. The hashing, index lookup and offset scoring are Wang’s; grid sizes, densities and the match
          rule (score ≥ {MIN_SCORE} and 1.5× the runner-up) are illustrative.
        </>
      }
    >
      <Constellation result={result} />
      <Histograms result={result} />
      <Verdict result={result} />
      <dl className="mt-2 grid grid-cols-4 gap-1.5 text-center">
        <Stat label="clip peaks" value={fmt(result.clip.peaks.length)} />
        <Stat label="clip hashes" value={fmt(result.clipHashes)} />
        <Stat label="index hits" value={fmt(result.match.scores.reduce((a, s) => a + s.matches, 0))} />
        <Stat label="index size" value={kb(result.index.bytes)} />
      </dl>
    </SimFrame>
  );
}

// ---------------------------------------------------------------------------------------------

const W = 400;
const H = 104;
const PAD = { l: 4, r: 4, t: 4, b: 14 };
const xOf = (t: number) => PAD.l + (t * (W - PAD.l - PAD.r)) / TIME_FRAMES;
const yOf = (f: number) => PAD.t + ((FREQ_BINS - 1 - f) * (H - PAD.t - PAD.b)) / (FREQ_BINS - 1);

/** The song's constellation map with the clip window, and what the phone heard inside it. */
function Constellation({ result }: { result: Recognition }) {
  const { config, peaks, dropped } = result.clip;
  const song = SONGS[config.songId];
  const kept = peaks.filter((p) => p.kind === "kept");
  const spurious = peaks.filter((p) => p.kind === "spurious");
  return (
    <figure className="mt-3">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`Constellation map of ${song.title}, clip from ${secs(config.start)} for ${secs(config.length)}: ${kept.length} peaks heard, ${dropped.length} lost, ${spurious.length} noise peaks`}>
        <rect x={xOf(config.start)} y={PAD.t - 2} width={xOf(config.start + config.length) - xOf(config.start)} height={H - PAD.t - PAD.b + 4} rx={3} className="fill-flow-primary/10 stroke-flow-primary/60" />
        {song.repeat && (
          <g className="fill-muted-foreground/70 text-[8px]">
            {[song.repeat.from, song.repeat.to].map((t) => (
              <rect key={t} x={xOf(t)} y={H - PAD.b + 1} width={xOf(t + song.repeat!.length) - xOf(t)} height={2} />
            ))}
          </g>
        )}
        {song.peaks.map((p) => (
          <circle key={`s${p.t}:${p.f}`} cx={xOf(p.t)} cy={yOf(p.f)} r={1.1} className="fill-muted-foreground/45" />
        ))}
        {dropped.map((p) => (
          <circle key={`d${p.t}:${p.f}`} cx={xOf(p.t + config.start)} cy={yOf(p.f)} r={2} className="fill-none stroke-flow-failure" strokeWidth={0.9} />
        ))}
        {spurious.map((p) => (
          <circle key={`n${p.t}:${p.f}`} cx={xOf(p.t + config.start)} cy={yOf(p.f)} r={1.6} className="fill-flow-side" />
        ))}
        {kept.map((p) => (
          <circle key={`k${p.t}:${p.f}`} cx={xOf(p.t + config.start)} cy={yOf(p.f)} r={1.7} className="fill-flow-success" />
        ))}
        <g className="fill-muted-foreground text-[8px]">
          {[0, 50, 100, 150, 200].map((t) => (
            <text key={t} x={Math.min(xOf(t), W - 12)} y={H - 2} textAnchor={t === 0 ? "start" : "middle"}>
              {t / FRAMES_PER_SECOND} s
            </text>
          ))}
        </g>
      </svg>
      <figcaption className="sr-only">Time runs left to right, frequency bottom to top.</figcaption>
      <Legend
        className="mt-1"
        items={[
          { label: "song peak", colour: "var(--muted-foreground)" },
          { label: "heard", colour: "var(--flow-success)" },
          { label: "lost", colour: "var(--flow-failure)", shape: "ring" },
          { label: "noise", colour: "var(--flow-side)" },
        ]}
      />
    </figure>
  );
}

const OFF_MIN = -100;
const OFF_MAX = TIME_FRAMES;
const HW = 260;
const HH = 22;
const hx = (offset: number) => ((offset - OFF_MIN) * HW) / (OFF_MAX - OFF_MIN);

/** Per song: the histogram of offsets t_song − t_clip of every hash hit; the tallest bin is the score. */
function Histograms({ result }: { result: Recognition }) {
  const { scores, winner } = result.match;
  const top = Math.max(MIN_SCORE * 2, ...scores.map((s) => s.score));
  const trueSong = result.clip.config.songId;
  return (
    <div className="mt-3">
      <p className="mb-1 text-xs font-medium">
        Offset histograms <span className="font-normal text-muted-foreground">(hits per t_song − t_clip, −10 s … 20 s)</span>
      </p>
      <ul className="space-y-1">
        {scores.map((s) => {
          const colour = entityColour(s.songId);
          const thresholdY = HH - (MIN_SCORE * (HH - 2)) / top;
          return (
            <li key={s.songId} className="flex items-center gap-2">
              <span className={cn("flex w-24 min-w-0 items-center gap-1.5 text-xs", s.songId === winner && result.match.recognized && "font-medium")}>
                <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ backgroundColor: colour }} />
                <span className="truncate">{SONGS[s.songId].title}</span>
              </span>
              <svg
                viewBox={`0 0 ${HW} ${HH}`}
                preserveAspectRatio="none"
                className="h-[22px] min-w-0 flex-1 rounded-sm bg-muted/40"
                role="img"
                aria-label={`${SONGS[s.songId].title}: ${s.matches} hits, tallest bin ${s.score}${s.bestOffset !== null ? ` at offset ${secs(s.bestOffset)}` : ""}`}
              >
                <line x1={0} x2={HW} y1={thresholdY} y2={thresholdY} className="stroke-muted-foreground/40" strokeDasharray="2 2" strokeWidth={0.6} />
                {s.songId === trueSong && (
                  <line x1={hx(result.clip.config.start)} x2={hx(result.clip.config.start)} y1={0} y2={HH} className="stroke-flow-success/50" strokeWidth={0.8} strokeDasharray="1.5 1.5" />
                )}
                {[...s.histogram].map(([offset, count]) => {
                  const h = Math.max(1, (count * (HH - 2)) / top);
                  const best = count === s.score;
                  return (
                    <rect
                      key={offset}
                      x={hx(offset) - 0.6}
                      y={HH - h}
                      width={1.6}
                      height={h}
                      style={best ? { fill: colour } : undefined}
                      className={best ? undefined : "fill-muted-foreground/50"}
                    />
                  );
                })}
              </svg>
              <span className="w-14 shrink-0 text-right font-mono text-xs tabular-nums">
                {s.score}
                <span className="text-muted-foreground">/{s.matches}</span>
              </span>
            </li>
          );
        })}
      </ul>
      <p className="mt-1 text-[11px] text-muted-foreground">Right column: tallest bin / all hits. Dashed line: the minimum score; green dotted line: the true offset.</p>
    </div>
  );
}

function Verdict({ result }: { result: Recognition }) {
  const { match, clip } = result;
  const trueSong = clip.config.songId;
  const w = match.winner;
  const runner = match.runnerUp;
  let tone: "success" | "failure" | "side" = "failure";
  let text: string;
  if (match.recognized && w !== null) {
    const s = match.scores[w];
    const vs = runner !== null ? `${match.scores[runner].score} for ${SONGS[runner].title}` : "0 elsewhere";
    if (w === trueSong) {
      tone = "success";
      text = `Match: ${SONGS[w].title} from ${secs(s.bestOffset ?? 0)} in. Score ${s.score} vs ${vs}.`;
    } else {
      tone = "failure";
      text = `False positive: ${SONGS[w].title} (score ${s.score} vs ${vs}). The real song was ${SONGS[trueSong].title}.`;
    }
  } else {
    tone = "side";
    const best = w !== null ? match.scores[w].score : 0;
    text = `No confident match: best score ${best}${runner !== null ? `, runner-up ${match.scores[runner].score}` : ""}. Ask the user to keep listening.`;
  }
  return (
    <p
      aria-live="polite"
      className={cn(
        "mt-2 min-h-10 rounded-lg px-2.5 py-1.5 text-xs leading-5",
        tone === "success" && "bg-flow-success/10 text-flow-success",
        tone === "failure" && "bg-flow-failure/10 text-flow-failure",
        tone === "side" && "bg-flow-side/10 text-flow-side",
      )}
    >
      {text}
    </p>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md bg-muted/50 px-1 py-1">
      <dt className="text-[10px] leading-4 text-muted-foreground">{label}</dt>
      <dd className="font-mono text-xs tabular-nums">{value}</dd>
    </div>
  );
}

function RangeRow({
  label,
  min,
  max,
  step,
  value,
  onChange,
  format,
}: {
  label: string;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (v: number) => void;
  format: (v: number) => string;
}) {
  const id = useId();
  return (
    <div className="flex items-center gap-3 text-sm">
      <span id={id} className="w-24 shrink-0 text-xs font-medium">
        {label}
      </span>
      <Slider
        aria-labelledby={id}
        aria-valuetext={format(value)}
        className="min-w-16 flex-1"
        min={min}
        max={max}
        step={step}
        value={value}
        onValueChange={(v) => onChange(singleValue(v))}
      />
      <span className="w-12 shrink-0 text-right font-mono text-xs tabular-nums" aria-hidden>
        {format(value)}
      </span>
    </div>
  );
}

"use client";

import { useMemo } from "react";
import { Legend } from "@/components/viz/legend";
import { entityColour } from "@/components/viz/palette";
import { SimFrame } from "@/components/viz/sim-frame";
import { FRAMES_PER_SECOND, MIN_SCORE, SONGS, TIME_FRAMES, noiseSweep } from "@/lib/sim/music-recognition";
import { useMusic } from "./store";

const DROPS = [0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 95];
const W = 400;
const H = 170;
const PAD = { l: 30, r: 8, t: 8, b: 22 };

/** The true song's score against the drop rate, for three clip lengths, beside the best wrong song's. */
export function NoiseChart() {
  const { state } = useMusic();
  const lengths = useMemo(() => [...new Set([30, state.length, 100])].sort((a, b) => a - b), [state.length]);
  const series = useMemo(
    () =>
      lengths.map((length) => ({
        length,
        rows: noiseSweep({ ...state, length, start: Math.min(state.start, TIME_FRAMES - length) }, DROPS),
      })),
    [lengths, state],
  );
  const current = series.find((s) => s.length === state.length)!;
  const top = Math.max(MIN_SCORE * 2, ...series.flatMap((s) => s.rows.map((r) => r.trueScore)));
  const x = (drop: number) => PAD.l + (drop * (W - PAD.l - PAD.r)) / 100;
  const y = (score: number) => H - PAD.b - (score * (H - PAD.t - PAD.b)) / top;
  const path = (pts: { drop: number; v: number }[]) => pts.map((p, i) => `${i ? "L" : "M"}${x(p.drop).toFixed(1)},${y(p.v).toFixed(1)}`).join(" ");
  const label = (len: number) => `${len / FRAMES_PER_SECOND} s clip`;

  return (
    <SimFrame
      label="Score against noise"
      meta={`${SONGS[state.songId].title} · ${state.extraPerSec} noise peaks/s · F = ${state.fanOut}`}
      footnote="Computed by the same matcher, reading the sim's song, start, noise peaks and fan-out; only the drop rate and clip length vary. Illustrative sizes."
    >
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-3 w-full" role="img" aria-label={`True-song score falls from ${current.rows[0].trueScore} with no peaks lost to ${current.rows.at(-1)!.trueScore} at 95% lost, for a ${label(state.length)}`}>
        <g className="fill-muted-foreground text-[9px]">
          {[0, 25, 50, 75, 100].map((d) => (
            <text key={d} x={x(d)} y={H - 6} textAnchor="middle">
              {d}%
            </text>
          ))}
          <text x={4} y={y(top) + 8}>
            {top}
          </text>
          <text x={4} y={y(0)}>
            0
          </text>
          <text x={x(50)} y={H} textAnchor="middle" className="text-[8px]">
            peaks lost
          </text>
        </g>
        <line x1={PAD.l} x2={W - PAD.r} y1={y(0)} y2={y(0)} className="stroke-border" />
        <line x1={PAD.l} x2={W - PAD.r} y1={y(MIN_SCORE)} y2={y(MIN_SCORE)} className="stroke-muted-foreground/50" strokeDasharray="3 3" />
        <path d={path(current.rows.map((r) => ({ drop: r.drop, v: r.bestWrong })))} className="fill-none stroke-flow-failure" strokeWidth={1.5} strokeDasharray="4 3" />
        {series.map((s, i) => (
          <path
            key={s.length}
            d={path(s.rows.map((r) => ({ drop: r.drop, v: r.trueScore })))}
            fill="none"
            stroke={entityColour(i)}
            strokeWidth={s.length === state.length ? 2.2 : 1.4}
          />
        ))}
        {(() => {
          const near = current.rows.reduce((a, r) => (Math.abs(r.drop - state.dropPct) < Math.abs(a.drop - state.dropPct) ? r : a));
          return <circle cx={x(near.drop)} cy={y(near.trueScore)} r={3.5} className="fill-background stroke-foreground" strokeWidth={1.5} />;
        })()}
      </svg>
      <Legend
        className="mt-2"
        items={[
          ...series.map((s, i) => ({ label: `${label(s.length)}${s.length === state.length ? " (sim)" : ""}`, colour: entityColour(i) })),
          { label: "best wrong song", colour: "var(--flow-failure)" },
          { label: `min score ${MIN_SCORE}`, colour: "var(--muted-foreground)", shape: "ring" as const },
        ]}
      />
    </SimFrame>
  );
}

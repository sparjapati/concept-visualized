"use client";

import { useRef } from "react";
import { SimFrame } from "@/components/viz/sim-frame";
import { StepPlayer, useStepPlayer } from "@/components/viz/step-player";
import { BUCKETS, TICK_MS, wheelFrames } from "@/lib/sim/scheduler";
import { cn } from "@/lib/utils";

const FRAMES = wheelFrames();
const R = 70;
const CX = 100;
const CY = 92;

/** Angle of bucket i, with bucket 0 at the top and the pointer moving clockwise. */
const angle = (i: number) => (i / BUCKETS) * 2 * Math.PI - Math.PI / 2;
const at = (i: number, r: number) => ({ x: CX + r * Math.cos(angle(i)), y: CY + r * Math.sin(angle(i)) });

/** An 8-bucket hashed timer wheel with a 100 ms tick, stepping one tick at a time. */
export function WheelStepper() {
  const frameRef = useRef<HTMLDivElement>(null);
  const player = useStepPlayer(FRAMES.length - 1, { target: frameRef, initialStep: 0, intervalMs: 2400 });
  const f = FRAMES[player.step];
  const tip = at(f.pointer, R - 22);

  return (
    <SimFrame
      ref={frameRef}
      label="A hashed timer wheel"
      meta={`t = ${f.tick * TICK_MS} ms`}
      controls={<StepPlayer player={player} label="Tick" />}
      footnote={`${BUCKETS} buckets, one ${TICK_MS} ms tick each: one lap is ${BUCKETS * TICK_MS} ms. A timer goes in bucket ⌈delay ÷ ${TICK_MS}⌉ mod ${BUCKETS}; one due after more than a lap also carries a rounds count.`}
    >
      <div className="mt-3 grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] items-center gap-3">
        <svg viewBox="0 0 200 184" className="block w-full" role="img" aria-label={`Pointer on bucket ${f.pointer}. ${f.caption}`}>
          {Array.from({ length: BUCKETS }, (_, i) => {
            const p = at(i, R);
            const here = f.timers.filter((t) => t.bucket === i && t.firedAtMs === null);
            const active = i === f.pointer && f.tick > 0;
            return (
              <g key={i}>
                <circle
                  cx={p.x}
                  cy={p.y}
                  r={17}
                  className={cn(active ? "fill-flow-primary/15 stroke-flow-primary" : "fill-background stroke-border")}
                  strokeWidth={active ? 1.5 : 1}
                />
                <text x={p.x} y={p.y - 6} textAnchor="middle" className="fill-muted-foreground font-mono text-[7px]">
                  {i}
                </text>
                <text
                  x={p.x}
                  y={p.y + 5}
                  textAnchor="middle"
                  className={cn("fill-foreground font-mono font-medium", here.length > 2 ? "text-[6.5px]" : "text-[8px]")}
                >
                  {here.map((t) => (t.rounds > 0 ? `${t.name}·${t.rounds}` : t.name)).join(" ")}
                </text>
              </g>
            );
          })}
          <line x1={CX} y1={CY} x2={tip.x} y2={tip.y} className="stroke-flow-primary" strokeWidth={2} strokeLinecap="round" />
          <circle cx={CX} cy={CY} r={3} className="fill-flow-primary" />
        </svg>

        <ul className="space-y-1 font-mono text-[11px]">
          {f.timers.map((t) => (
            <li
              key={t.name}
              className={cn(
                "rounded border px-1.5 py-1",
                f.fired.includes(t.name) ? "border-flow-success/60 bg-flow-success/10" : t.firedAtMs !== null ? "border-border text-muted-foreground" : "border-border",
              )}
            >
              <span className="font-medium">{t.name}</span> due {t.delayMs} ms
              <span className="block text-[10px] text-muted-foreground">
                {t.firedAtMs !== null ? `fired at ${t.firedAtMs} ms${t.firedAtMs > t.delayMs ? ` (+${t.firedAtMs - t.delayMs})` : ""}` : `bucket ${t.bucket}${t.rounds > 0 ? `, ${t.rounds} lap${t.rounds === 1 ? "" : "s"} to go` : ""}`}
              </span>
            </li>
          ))}
        </ul>
      </div>
      <p className="mt-2 min-h-[4.5rem] text-sm leading-5 text-pretty" aria-live="polite">
        {f.caption}
      </p>
    </SimFrame>
  );
}

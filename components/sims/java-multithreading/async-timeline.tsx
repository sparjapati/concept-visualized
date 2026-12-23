"use client";

import { useRef, useState } from "react";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { StepPlayer, useStepPlayer } from "@/components/viz/step-player";
import { asyncTimeline, type AsyncKind } from "@/lib/sim/java-multithreading";

const KIND_LABELS: Record<AsyncKind, string> = { future: "Future + get()", completable: "CompletableFuture" };
const W = 340;
const LEFT = 52;
const LANE_H = 24;
const TOP = 6;

/** Steps through one request (user, then that user's orders, plus a price) with blocking get() or a chain. */
export function AsyncTimeline() {
  const ref = useRef<HTMLDivElement>(null);
  const [kind, setKind] = useState<AsyncKind>("future");
  const tl = asyncTimeline(kind);
  const player = useStepPlayer(tl.events.length, { sequence: kind, initialStep: 1, intervalMs: 1600, target: ref });
  const at = player.step === 0 ? 0 : tl.events[player.step - 1].atMs;
  const scale = (W - LEFT - 6) / tl.finishMs;
  const x = (ms: number) => LEFT + ms * scale;
  const h = TOP + tl.lanes.length * LANE_H + 16;

  return (
    <SimFrame
      ref={ref}
      label="Blocking get() vs chaining"
      meta={`t = ${at} ms`}
      controls={
        <>
          <OptionPicker label="Style" options={(["future", "completable"] as const).map((k) => ({ value: k, label: KIND_LABELS[k] }))} value={kind} onChange={setKind} />
          <StepPlayer player={player} />
        </>
      }
      footnote="Illustrative durations: fetchUser 300 ms, fetchOrders(user) 200 ms, fetchPrice 250 ms. Grey = the caller blocked, blue = a pool thread running a call."
    >
      <svg viewBox={`0 0 ${W} ${h}`} className="mt-3 block w-full" role="img" aria-label={`${KIND_LABELS[kind]} timeline up to ${at} ms`}>
        {tl.lanes.map((lane, i) => {
          const y = TOP + i * LANE_H;
          return (
            <g key={lane.name}>
              <text x={0} y={y + 14} className="fill-muted-foreground font-mono text-[9px]">
                {lane.name}
              </text>
              <line x1={LEFT} x2={W - 6} y1={y + 10} y2={y + 10} className="stroke-border" strokeWidth={0.6} />
              {lane.segments.map((seg) => {
                if (seg.startMs > at && !(seg.startMs === 0 && at === 0)) return null;
                const end = Math.max(Math.min(seg.endMs, at), seg.startMs + 2 / scale);
                const blocked = seg.kind === "blocked";
                return (
                  <g key={seg.label}>
                    <rect
                      x={x(seg.startMs)}
                      y={y + 3}
                      width={Math.max(2, x(end) - x(seg.startMs))}
                      height={14}
                      rx={2}
                      fill={blocked ? "var(--muted-foreground)" : "var(--flow-primary)"}
                      opacity={blocked ? 0.55 : 0.85}
                    />
                    {x(end) - x(seg.startMs) > 44 && (
                      <text x={x(seg.startMs) + 3} y={y + 13.5} className="fill-white font-mono text-[8px]">
                        {seg.label}
                      </text>
                    )}
                  </g>
                );
              })}
            </g>
          );
        })}
        <line x1={x(at)} x2={x(at)} y1={TOP} y2={h - 14} className="stroke-flow-side" strokeWidth={1} />
        <text x={LEFT} y={h - 3} className="fill-muted-foreground font-mono text-[8px]">
          0
        </text>
        <text x={W - 6} y={h - 3} textAnchor="end" className="fill-muted-foreground font-mono text-[8px]">
          {tl.finishMs} ms
        </text>
      </svg>
      <p className="mt-2 min-h-[3.75rem] rounded-lg bg-muted px-2.5 py-2 text-xs leading-5" aria-live="polite">
        {player.step === 0 ? "Press Play or step forward." : tl.events[player.step - 1].text}
      </p>
      <p className="mt-2 font-mono text-xs text-muted-foreground">
        caller blocked: <span className={tl.callerBlockedMs > 0 ? "text-flow-failure" : "text-flow-success"}>{tl.callerBlockedMs} ms</span> of {tl.finishMs} ms
      </p>
    </SimFrame>
  );
}

"use client";

import { useRef, useState } from "react";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { StepPlayer, useStepPlayer } from "@/components/viz/step-player";
import { Legend } from "@/components/viz/legend";
import { SUBTASKS, scopeEvents, scopeTimeline, type ScopeEvent, type ScopeMode } from "@/lib/sim/java-virtual-threads";

const W = 340;
const LANE_H = 20;
const LABEL_W = 64;
const TOP = 14;
const SPAN_MS = 650;
const x = (t: number) => LABEL_W + (t / SPAN_MS) * (W - LABEL_W - 6);

const COLOUR = {
  running: "var(--flow-primary)",
  success: "var(--flow-success)",
  failed: "var(--flow-failure)",
  cancelled: "var(--muted-foreground)",
  wasted: "var(--flow-side)",
};

function stepText(mode: ScopeMode, e: ScopeEvent, throwsAt: number): React.ReactNode {
  const structured = mode === "structured";
  switch (e.kind) {
    case "fork":
      return structured ? (
        <>The owner opens a scope and forks three subtasks; each fork starts a new virtual thread.</>
      ) : (
        <>The owner calls supplyAsync three times on an executor and waits on allOf(…).join().</>
      );
    case "fail":
      return structured ? (
        <>
          <strong>{e.subtask}</strong> throws at {e.atMs} ms.
        </>
      ) : (
        <>
          <strong>{e.subtask}</strong>’s future completes exceptionally at {e.atMs} ms. allOf isn’t complete: it waits for every future.
        </>
      );
    case "cancel":
      return <>The default policy cancels the scope: the two unfinished subtasks are interrupted, and join() wakes up to throw.</>;
    case "stopped":
      return (
        <>
          <strong>{e.subtask}</strong> sees the interrupt and stops at {e.atMs} ms.
        </>
      );
    case "success":
      return (
        <>
          <strong>{e.subtask}</strong> finishes at {e.atMs} ms, a result nobody will use.
        </>
      );
    case "throws":
      return structured ? (
        <>
          close() returned once both had stopped, so the exception leaves the block at {throwsAt} ms with no thread left behind: join() threw
          ExecutionException (JDK 27+) with the failure as its cause.
        </>
      ) : (
        <>
          Only at {throwsAt} ms does allOf complete, and join() throws a CompletionException. The siblings ran to the end: nothing interrupted
          them.
        </>
      );
  }
}

/** Three subtasks, one fails: StructuredTaskScope cancels the siblings, CompletableFuture.allOf lets them run. */
export function ScopeSteps() {
  const [mode, setMode] = useState<ScopeMode>("structured");
  const ref = useRef<HTMLDivElement>(null);
  const events = scopeEvents(mode, SUBTASKS);
  const timeline = scopeTimeline(mode, SUBTASKS);
  const player = useStepPlayer(events.length, { sequence: mode, target: ref, initialStep: 1, intervalMs: 1400 });
  const shown = events.slice(0, player.step);
  const current = shown.at(-1);
  const cursor = current?.atMs ?? 0;
  const done = player.step >= events.length;
  const lanes = [...timeline.subtasks.map((s) => s.name), "owner"];
  const H = TOP + lanes.length * LANE_H + 12;

  return (
    <SimFrame
      ref={ref}
      label="One subtask fails"
      meta={`t = ${cursor} ms`}
      footnote="Illustrative timings. An interrupted subtask is assumed to stop 20 ms later; one that ignores interrupts would hold up close()."
      controls={
        <div className="flex flex-wrap items-end justify-between gap-3">
          <OptionPicker<ScopeMode>
            label="Fan-out with"
            options={[
              { value: "structured", label: "StructuredTaskScope" },
              { value: "allOf", label: "CompletableFuture.allOf" },
            ]}
            value={mode}
            onChange={setMode}
          />
          <StepPlayer player={player} />
        </div>
      }
    >
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-3 block w-full" role="img" aria-label={`Timeline up to ${cursor} ms.`}>
        {[0, 200, 400, 600].map((t) => (
          <g key={t}>
            <line x1={x(t)} x2={x(t)} y1={TOP - 4} y2={H - 10} className="stroke-border" strokeWidth={0.5} />
            <text x={x(t)} y={H - 2} textAnchor="middle" className="fill-muted-foreground font-mono text-[7px]">
              {t} ms
            </text>
          </g>
        ))}
        {timeline.subtasks.map((s, i) => {
          const y = TOP + i * LANE_H;
          const end = Math.min(s.end, cursor);
          const finished = cursor >= s.end;
          const colour = finished ? COLOUR[s.outcome] : COLOUR.running;
          const wastedFrom = timeline.failAt;
          return (
            <g key={s.name}>
              <text x={2} y={y + 11} className="fill-foreground font-mono text-[8px]">
                {s.name}
              </text>
              <rect x={x(0)} y={y + 3} width={Math.max(0, x(end) - x(0))} height={11} rx={2} fill={colour} opacity={s.outcome === "cancelled" && finished ? 0.5 : 1} />
              {s.outcome === "success" && cursor > wastedFrom && (
                <rect x={x(wastedFrom)} y={y + 3} width={Math.max(0, x(end) - x(wastedFrom))} height={11} rx={2} fill={COLOUR.wasted} />
              )}
              {finished && (
                <text x={x(s.end) + 3} y={y + 11} className="fill-muted-foreground font-mono text-[7.5px]">
                  {s.outcome === "failed" ? "✗ throws" : s.outcome === "cancelled" ? "interrupted" : "✓"}
                </text>
              )}
            </g>
          );
        })}
        {(() => {
          const y = TOP + timeline.subtasks.length * LANE_H;
          return (
            <g>
              <text x={2} y={y + 11} className="fill-foreground font-mono text-[8px]">
                owner
              </text>
              <rect
                x={x(0)}
                y={y + 5}
                width={Math.max(0, x(Math.min(cursor, timeline.ownerThrowsAt)) - x(0))}
                height={7}
                rx={2}
                fill="none"
                stroke="var(--muted-foreground)"
                strokeDasharray="3 2"
              />
              {done && (
                <text x={Math.min(x(timeline.ownerThrowsAt) + 3, W - 60)} y={y + 11} className="fill-flow-failure font-mono text-[7.5px]">
                  throws
                </text>
              )}
            </g>
          );
        })()}
        <line x1={x(cursor)} x2={x(cursor)} y1={TOP - 4} y2={H - 10} className="stroke-foreground" strokeWidth={0.8} />
      </svg>
      <p className="mt-2 min-h-[3.75rem] rounded-lg bg-muted px-2.5 py-2 text-xs leading-5" aria-live="polite">
        {current ? stepText(mode, current, timeline.ownerThrowsAt) : "Press Play or step through."}
        {done && (
          <span className="text-muted-foreground">
            {" "}
            Work done after the failure was known: {timeline.wastedMs} ms.
          </span>
        )}
      </p>
      <Legend
        className="mt-2"
        items={[
          { label: "running", colour: COLOUR.running, shape: "square" },
          { label: "failed", colour: COLOUR.failed, shape: "square" },
          { label: "interrupted", colour: COLOUR.cancelled, shape: "square" },
          { label: "wasted after the failure", colour: COLOUR.wasted, shape: "square" },
          { label: "finished", colour: COLOUR.success, shape: "square" },
        ]}
      />
    </SimFrame>
  );
}

"use client";

import { useId, useRef, useState } from "react";
import { Pause, Play, RotateCcw, Send, Zap, Flag } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Legend } from "@/components/viz/legend";
import { SimFrame } from "@/components/viz/sim-frame";
import { useSimClock } from "@/hooks/use-sim-clock";
import { slidingWindowView } from "@/lib/sim/rate-limiters";
import { cn } from "@/lib/utils";
import {
  BURST_SIZE,
  FIXED,
  LIMIT,
  MAX_RATE,
  MIN_RATE,
  REFILL_PER_SEC,
  TOKEN,
  VIEW_MS,
  WINDOW_MS,
  type BatchSummary,
  type LaneKey,
  type LimiterSimState,
  type RequestDot,
} from "./state";
import { useRateLimiter } from "./store";
import { DOT_R, Gridline, TIMELINE_W, gridTimes, stackY, timeX } from "./timeline";

const LANE_H = 62;
const WINDOW_S = WINDOW_MS / 1000;

const LANE_TITLES: Record<LaneKey, string> = {
  token: "Token bucket",
  fixed: "Fixed window",
  sliding: "Sliding-window counter",
};

/** The shared Slider is typed for ranges too; this one always has a single thumb. */
function sliderValue(value: number | readonly number[]): number {
  return typeof value === "number" ? value : value[0];
}

/** Three limiters with the same long-term rate, fed the same request stream. */
export function RateLimiterSim() {
  const { state, dispatch, simRef } = useRateLimiter();
  const { now } = state;
  const lastFrame = useRef<number | null>(null);
  const streamId = useId();
  const rateId = useId();

  useSimClock(
    (frameMs) => {
      const prev = lastFrame.current;
      lastFrame.current = frameMs;
      // The reducer caps each step, so a frame after a long pause can't replay a backlog.
      if (prev !== null) dispatch({ type: "tick", dtMs: frameMs - prev });
    },
    { running: state.running, target: simRef },
  );

  // The slider shows its value live while dragging; the stream changes rate when it's committed.
  const [dragRate, setDragRate] = useState<number | null>(null);
  const shownRate = dragRate ?? state.ratePerSec;

  const tokens = TOKEN.level(state.lanes.token, now);
  const fixedCount = FIXED.level(state.lanes.fixed, now);
  const view = slidingWindowView(state.lanes.sliding, now, WINDOW_MS);

  const controls = (
    <>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" onClick={() => dispatch({ type: "send", count: 1 })}>
          <Send aria-hidden />
          Send 1
        </Button>
        <Button variant="outline" size="sm" onClick={() => dispatch({ type: "send", count: BURST_SIZE })}>
          <Zap aria-hidden />
          Burst of {BURST_SIZE}
        </Button>
        <Button variant="outline" size="sm" onClick={() => dispatch({ type: "boundary" })}>
          <Flag aria-hidden />
          Hit the window boundary
        </Button>
      </div>
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
          <label htmlFor={streamId} className="flex items-center gap-2 font-medium">
            <Switch
              id={streamId}
              checked={state.streaming}
              onCheckedChange={(on) => dispatch({ type: "setStreaming", on })}
            />
            Steady stream
          </label>
          <span className="text-sm">
            <span id={rateId} className="text-muted-foreground">
              Rate{" "}
            </span>
            <span className="font-mono tabular-nums">{shownRate} req/s</span>
          </span>
        </div>
        <Slider
          aria-labelledby={rateId}
          min={MIN_RATE}
          max={MAX_RATE}
          step={1}
          value={shownRate}
          onValueChange={(value) => setDragRate(sliderValue(value))}
          onValueCommitted={(value) => {
            setDragRate(null);
            dispatch({ type: "setRate", perSec: sliderValue(value) });
          }}
        />
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          variant="ghost"
          size="sm"
          aria-pressed={!state.running}
          onClick={() => dispatch({ type: "setRunning", on: !state.running })}
        >
          {state.running ? <Pause aria-hidden /> : <Play aria-hidden />}
          {state.running ? "Pause time" : "Resume time"}
        </Button>
        <Button variant="ghost" size="sm" onClick={() => dispatch({ type: "reset" })} className="ml-auto">
          <RotateCcw aria-hidden />
          Reset
        </Button>
      </div>
    </>
  );

  return (
    <SimFrame
      ref={simRef}
      label="Three limiters, one stream"
      meta={`${LIMIT} per ${WINDOW_S} s each`}
      controls={controls}
      footnote={`All three allow the same long-term rate, ${LIMIT} requests per ${WINDOW_S} s. The token bucket holds ${LIMIT} tokens and refills ${REFILL_PER_SEC} per second. Time pauses while the tab is hidden or the sim is off-screen.`}
    >
      <div className="mt-3 space-y-3">
        <Lane
          title={LANE_TITLES.token}
          readout={`${tokens.toFixed(1)} / ${LIMIT} tokens`}
          fill={tokens / LIMIT}
          exhausted={tokens < 1}
          state={state}
          lane="token"
        />
        <Lane
          title={LANE_TITLES.fixed}
          readout={`${fixedCount} / ${LIMIT} this window`}
          fill={fixedCount / LIMIT}
          exhausted={fixedCount >= LIMIT}
          state={state}
          lane="fixed"
          windows
        />
        <Lane
          title={LANE_TITLES.sliding}
          readout={`${view.currCount} + ${view.prevCount} × ${view.prevWeight.toFixed(2)} = ${view.estimate.toFixed(1)} / ${LIMIT}`}
          fill={view.estimate / LIMIT}
          exhausted={view.estimate + 1 > LIMIT}
          state={state}
          lane="sliding"
          windows
          slidingView
        />
        <div className="flex justify-between font-mono text-[0.7rem] text-muted-foreground" aria-hidden>
          <span>−{VIEW_MS / 1000} s</span>
          <span>now</span>
        </div>
      </div>

      <Summary summary={state.summary} />

      <Legend
        className="mt-3"
        items={[
          { label: "allowed", colour: "var(--flow-success)" },
          { label: "rejected", colour: "var(--flow-failure)" },
          { label: "window boundary", colour: "var(--muted-foreground)", shape: "ring" },
          { label: "sliding view", colour: "color-mix(in oklch, var(--flow-primary) 25%, transparent)", shape: "square" },
        ]}
      />
    </SimFrame>
  );
}

function Lane({
  title,
  readout,
  fill,
  exhausted,
  state,
  lane,
  windows = false,
  slidingView = false,
}: {
  title: string;
  readout: string;
  fill: number;
  exhausted: boolean;
  state: LimiterSimState;
  lane: LaneKey;
  windows?: boolean;
  slidingView?: boolean;
}) {
  const { now, requests, totals } = state;
  const x = (t: number) => timeX(t, now, VIEW_MS);
  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
        <span className="font-medium">{title}</span>
        <span className="font-mono text-xs tabular-nums text-muted-foreground">
          <span className="text-flow-success">{totals[lane].allowed} ok</span> ·{" "}
          <span className="text-flow-failure">{totals[lane].rejected} rejected</span>
        </span>
      </div>
      <div className="mt-1 flex items-center gap-2">
        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted" aria-hidden>
          <div
            className={cn("h-full rounded-full", exhausted ? "bg-flow-failure" : "bg-flow-primary")}
            style={{ width: `${Math.min(1, Math.max(0, fill)) * 100}%` }}
          />
        </div>
        <span className="font-mono text-xs tabular-nums">{readout}</span>
      </div>
      <svg
        viewBox={`0 0 ${TIMELINE_W} ${LANE_H}`}
        className="mt-1.5 block w-full rounded-md bg-muted/40"
        role="img"
        aria-label={`${title}: ${totals[lane].allowed} allowed, ${totals[lane].rejected} rejected since reset. ${readout}.`}
      >
        {slidingView && (
          <rect
            x={x(now - WINDOW_MS)}
            y={0}
            width={x(now) - x(now - WINDOW_MS)}
            height={LANE_H}
            className="fill-flow-primary/15 stroke-flow-primary/50"
          />
        )}
        {windows && gridTimes(now, VIEW_MS, WINDOW_MS).map((t) => <Gridline key={t} x={x(t)} height={LANE_H} />)}
        {requests.map((r: RequestDot) => (
          <circle
            key={r.id}
            cx={x(r.t)}
            cy={stackY(r.stack, LANE_H)}
            r={DOT_R}
            fill={r.results[lane] ? "var(--flow-success)" : "var(--flow-failure)"}
          />
        ))}
      </svg>
    </div>
  );
}

/** What the reader's last button press did, lane by lane; announced politely to screen readers. */
function Summary({ summary }: { summary: BatchSummary | null }) {
  return (
    <p className="mt-3 rounded-lg bg-muted p-2.5 text-sm" aria-live="polite">
      {summary === null ? (
        <span className="text-muted-foreground">Send a request, a burst, or a steady stream.</span>
      ) : summary.sent === 0 ? (
        <span className="text-muted-foreground">{summary.label}: waiting for the boundary…</span>
      ) : (
        <>
          <span className="font-medium">{summary.label}.</span> Allowed:{" "}
          {(Object.keys(LANE_TITLES) as LaneKey[]).map((key, i) => (
            <span key={key}>
              {i > 0 && ", "}
              {LANE_TITLES[key].toLowerCase()}{" "}
              <span className="font-mono tabular-nums">
                {summary.allowed[key]}/{summary.sent}
              </span>
            </span>
          ))}
          .
        </>
      )}
    </p>
  );
}

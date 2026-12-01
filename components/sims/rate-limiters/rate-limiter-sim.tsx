"use client";

import { useId, useRef, useState } from "react";
import { Flag, Pause, Play, RotateCcw, Send, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { singleValue } from "@/components/ui/slider-value";
import { Switch } from "@/components/ui/switch";
import { Legend } from "@/components/viz/legend";
import { SimFrame } from "@/components/viz/sim-frame";
import { useSimClock } from "@/hooks/use-sim-clock";
import { useStopOnLeave } from "@/hooks/use-stop-on-leave";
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
  isLimiterActive,
  type BatchSummary,
  type LaneKey,
  type LimiterSimState,
} from "./state";
import { useRateLimiter } from "./store";
import { DOT_R, Gridline, TIMELINE_W, gridTimes, stackDx, stackY, timeX } from "./timeline";

const LANE_H = 40;
const WINDOW_S = WINDOW_MS / 1000;

const LANE_TITLES: Record<LaneKey, string> = {
  token: "Token bucket",
  fixed: "Fixed window",
  sliding: "Sliding-window counter",
};

/** Three limiters with the same long-term rate, fed the same request stream. */
export function RateLimiterSim() {
  const { state, dispatch, simRef } = useRateLimiter();
  const { now } = state;
  const lastFrame = useRef<number | null>(null);
  const streamId = useId();
  const rateId = useId();

  // The clock only runs while something on the timeline is changing: a fresh or settled sim
  // stays still (and costs no frames) until the reader acts.
  useSimClock(
    (frameMs) => {
      const prev = lastFrame.current;
      lastFrame.current = frameMs;
      // The reducer caps each step, so a frame after a long pause can't replay a backlog.
      if (prev !== null) dispatch({ type: "tick", dtMs: frameMs - prev });
    },
    { running: state.running && isLimiterActive(state), target: simRef },
  );

  // Leaving the page turns the stream off and pauses time; resuming puts back what was on.
  const wasStreaming = useRef(false);
  useStopOnLeave({
    running: state.running && isLimiterActive(state),
    stop: () => {
      wasStreaming.current = state.streaming;
      dispatch({ type: "setStreaming", on: false });
      dispatch({ type: "setRunning", on: false });
    },
    resume: () => {
      dispatch({ type: "setRunning", on: true });
      if (wasStreaming.current) dispatch({ type: "setStreaming", on: true });
    },
  });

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
          Hit the boundary
        </Button>
      </div>
      <div className="flex items-center gap-3 text-sm">
        <label htmlFor={streamId} className="flex shrink-0 items-center gap-2 font-medium">
          <Switch
            id={streamId}
            checked={state.streaming}
            onCheckedChange={(on) => dispatch({ type: "setStreaming", on })}
          />
          Stream
        </label>
        <span id={rateId} className="sr-only">
          Stream rate, requests per second
        </span>
        <Slider
          aria-labelledby={rateId}
          className="min-w-16 flex-1"
          min={MIN_RATE}
          max={MAX_RATE}
          step={1}
          value={shownRate}
          onValueChange={(value) => setDragRate(singleValue(value))}
          onValueCommitted={(value) => {
            setDragRate(null);
            dispatch({ type: "setRate", perSec: singleValue(value) });
          }}
        />
        <span className="w-10 shrink-0 font-mono text-xs tabular-nums" aria-hidden>
          {shownRate}/s
        </span>
        <span className="flex shrink-0">
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={state.running ? "Pause time" : "Resume time"}
            onClick={() => dispatch({ type: "setRunning", on: !state.running })}
          >
            {state.running ? <Pause aria-hidden /> : <Play aria-hidden />}
          </Button>
          <Button variant="ghost" size="icon-sm" aria-label="Reset" onClick={() => dispatch({ type: "reset" })}>
            <RotateCcw aria-hidden />
          </Button>
        </span>
      </div>
    </>
  );

  return (
    <SimFrame
      ref={simRef}
      label="Three limiters, one stream"
      meta={`${LIMIT} per ${WINDOW_S} s each`}
      controls={controls}
      footnote={`Each timeline shows the last ${VIEW_MS / 1000} s, ending now at the right; dashed lines are window boundaries. The bucket holds ${LIMIT} tokens and refills ${REFILL_PER_SEC}/s. Time stops when nothing is moving or the sim is off-screen; leaving the tab or app pauses it and turns the stream off, until you start it again or, with “Resume simulations when I come back” on in settings, until you return.`}
    >
      <div className="mt-3 space-y-2">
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
          exhausted={view.estimate >= LIMIT}
          state={state}
          lane="sliding"
          windows
          slidingView
        />
      </div>

      <Summary summary={state.summary} />

      <Legend
        className="mt-2"
        items={[
          { label: "allowed", colour: "var(--flow-success)" },
          { label: "rejected", colour: "var(--flow-failure)" },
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
  const meterW = Math.min(1, Math.max(0, fill)) * TIMELINE_W;
  return (
    <div>
      <div className="flex items-baseline justify-between gap-x-3 text-sm leading-5">
        <span className="font-medium">{title}</span>
        <span className="font-mono text-xs tabular-nums">{readout}</span>
      </div>
      <svg
        viewBox={`0 0 ${TIMELINE_W} ${LANE_H}`}
        className="mt-1 block w-full rounded-md bg-muted/40"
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
        {/* level meter along the top edge: tokens left, or the window's count */}
        <rect x={0} y={0} width={TIMELINE_W} height={3} className="fill-muted" />
        <rect x={0} y={0} width={meterW} height={3} className={cn(exhausted ? "fill-flow-failure" : "fill-flow-primary")} />
        <text x={5} y={13} className="font-mono text-[9px]">
          <tspan className="fill-flow-success">{totals[lane].allowed} ok</tspan>
          <tspan className="fill-muted-foreground"> · </tspan>
          <tspan className="fill-flow-failure">{totals[lane].rejected} rejected</tspan>
        </text>
        {requests.map((r) => (
          <circle
            key={r.id}
            cx={x(r.t) + stackDx(r.stack)}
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
    <p className="mt-3 rounded-lg bg-muted px-2.5 py-2 text-xs leading-5" aria-live="polite">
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

"use client";

import { useReducer, useRef } from "react";
import { Pause, Play, RotateCcw, Send, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Legend } from "@/components/viz/legend";
import { SimFrame } from "@/components/viz/sim-frame";
import { useSimClock } from "@/hooks/use-sim-clock";
import { useStopOnLeave } from "@/hooks/use-stop-on-leave";
import { cn } from "@/lib/utils";
import {
  LEAK_CAPACITY,
  LEAK_PER_SEC,
  LEAK_VIEW_MS,
  LEAKY,
  initialLeakyState,
  isLeakyActive,
  leakyReducer,
} from "./state";
import { DOT_R, TIMELINE_W, stackDx, stackY, timeX } from "./timeline";

const STRIP_H = 40;
const BURST = 8;

/** Bursty requests in, a constant-rate stream out, and the queue (the bucket) in between. */
export function LeakyBucketViz() {
  const [state, dispatch] = useReducer(leakyReducer, undefined, () => initialLeakyState());
  const frameRef = useRef<HTMLDivElement>(null);
  const lastFrame = useRef<number | null>(null);
  const { now, arrivals } = state;

  useSimClock(
    (frameMs) => {
      const prev = lastFrame.current;
      lastFrame.current = frameMs;
      if (prev !== null) dispatch({ type: "tick", dtMs: frameMs - prev });
    },
    // Only while something is in flight: an idle bucket stays still until the reader sends.
    { running: state.running && isLeakyActive(state), target: frameRef },
  );

  useStopOnLeave({
    running: state.running && isLeakyActive(state),
    stop: () => dispatch({ type: "setRunning", on: false }),
    resume: () => dispatch({ type: "setRunning", on: true }),
  });

  const waiting = LEAKY.level(state.bucket, now);
  const x = (t: number) => timeX(t, now, LEAK_VIEW_MS);
  const accepted = arrivals.filter((a) => a.accepted).length;
  const dropped = arrivals.length - accepted;
  const departed = arrivals.filter((a) => a.departAt !== null && a.departAt <= now);

  const controls = (
    <div className="flex flex-wrap gap-2">
      <Button variant="outline" size="sm" onClick={() => dispatch({ type: "send", count: 1 })}>
        <Send aria-hidden />
        Send 1
      </Button>
      <Button variant="outline" size="sm" onClick={() => dispatch({ type: "send", count: BURST })}>
        <Zap aria-hidden />
        Burst of {BURST}
      </Button>
      <span className="ml-auto flex">
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={state.running ? "Pause time" : "Resume time"}
          onClick={() => dispatch({ type: "setRunning", on: !state.running })}
        >
          {state.running ? <Pause aria-hidden /> : <Play aria-hidden />}
        </Button>
        <Button variant="ghost" size="sm" onClick={() => dispatch({ type: "reset" })}>
          <RotateCcw aria-hidden />
          Reset
        </Button>
      </span>
    </div>
  );

  return (
    <SimFrame
      ref={frameRef}
      label="Leaky bucket"
      meta={`holds ${LEAK_CAPACITY}, leaks ${LEAK_PER_SEC}/s`}
      controls={controls}
      footnote={`A request reaching an empty bucket goes straight through; otherwise it waits its turn. While ${LEAK_CAPACITY} are waiting, new ones spill over and are dropped.`}
    >
      <div className="mt-3 space-y-2">
        <Strip label="In: as clients send">
          {arrivals.map((a) => (
            <circle
              key={a.id}
              cx={x(a.t) + stackDx(a.stack)}
              cy={stackY(a.stack, STRIP_H)}
              r={DOT_R}
              fill={a.accepted ? "var(--flow-primary)" : "var(--flow-failure)"}
            />
          ))}
        </Strip>

        <div className="flex items-center gap-3 text-sm">
          <span className="shrink-0 text-muted-foreground">Bucket</span>
          <div className="flex gap-1" role="img" aria-label={`${waiting} of ${LEAK_CAPACITY} places in the bucket taken`}>
            {Array.from({ length: LEAK_CAPACITY }, (_, i) => (
              <span
                key={i}
                className={cn(
                  "size-4 rounded-[4px] border",
                  i < waiting ? "border-flow-primary bg-flow-primary" : "border-border bg-muted",
                )}
              />
            ))}
          </div>
          <span className="font-mono text-xs whitespace-nowrap tabular-nums text-muted-foreground">
            {waiting} / {LEAK_CAPACITY} waiting
          </span>
        </div>

        <Strip label="Out: to the service">
          {departed.map((a) => (
            <circle key={a.id} cx={x(a.departAt ?? 0)} cy={stackY(0, STRIP_H)} r={DOT_R} fill="var(--flow-success)" />
          ))}
        </Strip>
      </div>

      <p className="mt-3 rounded-lg bg-muted p-2.5 text-sm" aria-live="polite">
        {arrivals.length === 0
          ? "Send a burst: it goes in all at once, but comes out evenly spaced."
          : `${accepted} accepted, ${dropped} dropped; accepted requests leave one every ${1000 / LEAK_PER_SEC} ms.`}
      </p>
      <Legend
        className="mt-3"
        items={[
          { label: "accepted into the bucket", colour: "var(--flow-primary)" },
          { label: "dropped (bucket full)", colour: "var(--flow-failure)" },
          { label: "passed on to the service", colour: "var(--flow-success)" },
        ]}
      />
    </SimFrame>
  );
}

function Strip({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="text-xs text-muted-foreground">{label}</p>
      <svg viewBox={`0 0 ${TIMELINE_W} ${STRIP_H}`} className="mt-1 block w-full rounded-md bg-muted/40" aria-hidden>
        {children}
      </svg>
    </div>
  );
}

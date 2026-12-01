"use client";

import { useId, useState } from "react";
import { Slider } from "@/components/ui/slider";
import { singleValue } from "@/components/ui/slider-value";
import { SimFrame } from "@/components/viz/sim-frame";
import { SAMPLE_REPLIES, classifyReply, type ReplyVerdict } from "@/lib/sim/pacelc";
import { cn } from "@/lib/utils";

const TIMEOUTS_MS = [100, 250, 500, 1000, 2000, 5000, 10_000];
const fmt = (ms: number) => (ms >= 1000 ? `${ms / 1000} s` : `${ms} ms`);

const VERDICT: Record<ReplyVerdict, { text: (t: number) => string; className: string }> = {
  healthy: { text: () => "answered in time: healthy", className: "text-flow-success" },
  "false-alarm": {
    text: (t) => `declared a partition after ${fmt(t)}, but it was only slow: a CP system refuses a serviceable request`,
    className: "text-flow-failure",
  },
  partition: {
    text: (t) => `a real partition, noticed only after ${fmt(t)}: the longer T, the longer an AP system serves stale data without knowing`,
    className: "text-flow-side",
  },
};

/** A node can't tell slow from gone, so its timeout T decides what counts as a partition. */
export function TimeoutDial() {
  const [index, setIndex] = useState(3);
  const labelId = useId();
  const timeout = TIMEOUTS_MS[index];

  return (
    <SimFrame label="Timeout T" meta={`T = ${fmt(timeout)}`}>
      <div className="mt-3 space-y-2">
        <div className="flex items-baseline justify-between text-sm">
          <span id={labelId} className="font-medium">
            How long to wait before declaring a partition
          </span>
          <span className="font-mono tabular-nums">{fmt(timeout)}</span>
        </div>
        <Slider
          aria-labelledby={labelId}
          min={0}
          max={TIMEOUTS_MS.length - 1}
          step={1}
          value={index}
          onValueChange={(value) => setIndex(singleValue(value))}
        />
        <div className="flex justify-between font-mono text-xs text-muted-foreground" aria-hidden>
          <span>{fmt(TIMEOUTS_MS[0])}: aggressive</span>
          <span>generous: {fmt(TIMEOUTS_MS.at(-1)!)}</span>
        </div>
      </div>
      <ul className="mt-4 divide-y rounded-lg border text-sm" aria-live="polite">
        {SAMPLE_REPLIES.map((reply) => {
          const { verdict } = classifyReply(reply.delayMs, timeout);
          return (
            <li key={reply.id} className="grid gap-x-3 px-3 py-2 sm:grid-cols-[11rem_minmax(0,1fr)]">
              <span className="font-medium">
                {reply.label}{" "}
                <span className="font-mono text-xs text-muted-foreground">
                  {reply.delayMs === null ? "never" : fmt(reply.delayMs)}
                </span>
              </span>
              <span className={cn("text-xs leading-5", VERDICT[verdict].className)}>{VERDICT[verdict].text(timeout)}</span>
            </li>
          );
        })}
      </ul>
    </SimFrame>
  );
}

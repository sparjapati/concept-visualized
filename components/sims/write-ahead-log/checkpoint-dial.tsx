"use client";

import { useState } from "react";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import {
  CHECKPOINT_INTERVALS,
  DIRTY_GB_PER_MIN,
  HOT_SET_GB,
  REPLAY_GB_PER_SEC,
  WAL_GB_PER_MIN,
  checkpointHour,
  type CheckpointInterval,
} from "@/lib/sim/write-ahead-log";
import { cn } from "@/lib/utils";

const duration = (sec: number) => (sec < 120 ? `${Math.round(sec)} s` : `${(sec / 60).toFixed(1).replace(/\.0$/, "")} min`);

/** An hour of data-file writes at each checkpoint interval, in bursts or spread out, and the recovery it implies. */
export function CheckpointDial() {
  const [interval, setEvery] = useState<CheckpointInterval>(5);
  const [mode, setMode] = useState<"burst" | "spread">("burst");
  const hour = checkpointHour(interval, mode === "spread");

  return (
    <SimFrame
      label="Checkpoint interval"
      meta={`every ${interval} min`}
      controls={
        <div className="flex flex-wrap gap-x-6 gap-y-3">
          <OptionPicker
            label="Checkpoint every"
            options={CHECKPOINT_INTERVALS.map((i) => ({ value: String(i), label: `${i} min` }))}
            value={String(interval)}
            onChange={(v) => setEvery(Number(v) as CheckpointInterval)}
          />
          <OptionPicker
            label="Page writes"
            options={[
              { value: "burst", label: "All at once" },
              { value: "spread", label: "Spread over 90%" },
            ]}
            value={mode}
            onChange={setMode}
          />
        </div>
      }
      footnote={`The workload dirties ${DIRTY_GB_PER_MIN} GB of distinct pages a minute, within a ${HOT_SET_GB} GB hot set: a page changed fifty times is still written once per checkpoint. It writes ${WAL_GB_PER_MIN} GB of log a minute, and recovery replays ${REPLAY_GB_PER_SEC * 1000} MB/s.`}
    >
      <dl className="mt-3 grid grid-cols-3 gap-2 text-center" aria-live="polite">
        {[
          { label: "written / hour", value: `${Math.round(hour.totalGb)} GB` },
          { label: "busiest minute", value: `${+hour.peakGbPerMin.toFixed(2)} GB`, bad: hour.peakGbPerMin >= 2 },
          { label: "worst recovery", value: duration(hour.worstRecoverySec), bad: hour.worstRecoverySec >= 300 },
        ].map((s) => (
          <div key={s.label} className="rounded-lg border px-1 py-1.5">
            <dt className="font-mono text-[10px] tracking-wider text-muted-foreground uppercase">{s.label}</dt>
            <dd className={cn("font-mono text-sm tabular-nums", s.bad && "text-flow-failure")}>{s.value}</dd>
          </div>
        ))}
      </dl>

      <div
        className="mt-3 flex h-24 items-end gap-px border-b"
        role="img"
        aria-label={`Data-file writes per minute over an hour; the busiest minute writes ${hour.peakGbPerMin.toFixed(2)} GB.`}
      >
        {hour.perMinute.map((gb, m) => (
          <span key={m} className="flex-1 rounded-t-[1px] bg-flow-primary/70" style={{ height: `${(gb / HOT_SET_GB) * 100}%` }} />
        ))}
      </div>
      <div className="mt-1 flex justify-between font-mono text-[9px] text-muted-foreground">
        <span>0 min</span>
        <span>data-file writes per minute (full height = {HOT_SET_GB} GB)</span>
        <span>60</span>
      </div>
    </SimFrame>
  );
}

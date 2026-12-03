"use client";

import { useState } from "react";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { FSYNC_MS, simulateCommits } from "@/lib/sim/write-ahead-log";
import { cn } from "@/lib/utils";

const CLIENTS = ["1", "10", "50"] as const;
/** The first slice of the second, drawn as a track of flushes. */
const WINDOW_MS = 24;

/** Concurrent clients committing against one log, with each commit flushed alone or in a shared fsync. */
export function GroupCommit() {
  const [clients, setClients] = useState<(typeof CLIENTS)[number]>("10");
  const [mode, setMode] = useState<"grouped" | "solo">("grouped");
  const stats = simulateCommits(Number(clients), mode === "grouped");
  const shown = stats.flushes.filter((f) => f.start < WINDOW_MS);
  const pct = (ms: number) => `${(Math.min(ms, WINDOW_MS) / WINDOW_MS) * 100}%`;

  return (
    <SimFrame
      label="Group commit"
      meta={`${clients} client${clients === "1" ? "" : "s"}`}
      controls={
        <div className="flex flex-wrap gap-x-6 gap-y-3">
          <OptionPicker label="Clients committing" options={CLIENTS.map((c) => ({ value: c, label: c }))} value={clients} onChange={setClients} />
          <OptionPicker
            label="Flushing"
            options={[
              { value: "grouped", label: "Group commit" },
              { value: "solo", label: "One fsync per commit" },
            ]}
            value={mode}
            onChange={setMode}
          />
        </div>
      }
      footnote={`Each fsync takes ${FSYNC_MS} ms. A client commits, waits until its record is fsynced, works for 1–2.6 ms, and commits again, for one second.`}
    >
      <dl className="mt-3 grid grid-cols-3 gap-2 text-center" aria-live="polite">
        {[
          { label: "commits/s", value: stats.commitsPerSec.toLocaleString("en") },
          { label: "fsyncs/s", value: stats.fsyncsPerSec.toLocaleString("en") },
          { label: "commit latency", value: `${stats.meanLatencyMs.toFixed(1)} ms`, bad: stats.meanLatencyMs > 3 * FSYNC_MS },
        ].map((s) => (
          <div key={s.label} className="rounded-lg border px-1 py-1.5">
            <dt className="font-mono text-[10px] tracking-wider text-muted-foreground uppercase">{s.label}</dt>
            <dd className={cn("font-mono text-sm tabular-nums", s.bad && "text-flow-failure")}>{s.value}</dd>
          </div>
        ))}
      </dl>

      <p className="mt-3 text-xs text-muted-foreground">The first {WINDOW_MS} ms: each block is one fsync, labelled with how many commits it made durable.</p>
      <div
        className="relative mt-1.5 h-7 rounded-sm bg-muted/40"
        role="img"
        aria-label={`${stats.commitsPerFsync.toFixed(1)} commits per fsync on average.`}
      >
        {shown.map((f) => (
          <span
            key={f.start}
            className="absolute inset-y-0.5 flex items-center justify-center rounded-sm bg-flow-primary/70 font-mono text-[10px] text-background"
            style={{ left: pct(f.start), width: `calc(${pct(f.end)} - ${pct(f.start)} - 1px)` }}
          >
            {f.commits}
          </span>
        ))}
      </div>
      <div className="mt-1 flex justify-between font-mono text-[9px] text-muted-foreground">
        <span>0 ms</span>
        <span>{WINDOW_MS} ms</span>
      </div>
    </SimFrame>
  );
}

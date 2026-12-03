"use client";

import { useState } from "react";
import { Legend } from "@/components/viz/legend";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { IO_REQUESTS, ioSchedule, type Phase } from "@/lib/sim/redis-single-threaded";
import { cn } from "@/lib/utils";

const PHASE: Record<Phase, { label: string; colour: string }> = {
  read: { label: "read + parse", colour: "var(--flow-side)" },
  exec: { label: "execute", colour: "var(--flow-primary)" },
  write: { label: "write reply", colour: "var(--flow-success)" },
};

/** Each request is labelled by the key it touches: a, b, c, d. */
const KEY = IO_REQUESTS.map((r) => r.split(" ")[1]);
const SCALE = ioSchedule(1).total;

/** Four requests arriving together, served with I/O threads off and on: execution stays on one lane either way. */
export function IoThreads() {
  const [threads, setThreads] = useState(1);
  const s = ioSchedule(threads);
  const pct = (t: number) => `${(t / SCALE) * 100}%`;

  return (
    <SimFrame
      label="I/O threads"
      meta={`last reply at t=${s.total}`}
      controls={
        <OptionPicker
          label="io-threads"
          options={[
            { value: "1", label: "1 (default)" },
            { value: "4", label: "4" },
          ]}
          value={String(threads)}
          onChange={(v) => setThreads(Number(v))}
        />
      }
      footnote={`${IO_REQUESTS.join(", ")} arrive together. Illustrative time units: socket reads and writes cost more than running the command.`}
    >
      <div className="mt-3 space-y-1.5" role="img" aria-label={`With ${threads} thread${threads === 1 ? "" : "s"}, the last reply goes out at t=${s.total}; every execute runs on the main thread, one at a time.`}>
        {Array.from({ length: s.lanes }, (_, lane) => (
          <div key={lane} className="grid grid-cols-[3.25rem_minmax(0,1fr)] items-center gap-2">
            <span className="font-mono text-[10px] text-muted-foreground">{lane === 0 ? "main" : `io ${lane}`}</span>
            <div className="relative h-6 rounded-sm bg-muted/40">
              {s.segments
                .filter((seg) => seg.lane === lane)
                .map((seg, i) => (
                  <span
                    key={i}
                    className={cn("absolute inset-y-0.5 grid place-items-center rounded-[3px] font-mono text-[10px] text-background", seg.phase === "exec" && "ring-1 ring-foreground/60")}
                    style={{ left: pct(seg.from), width: `calc(${pct(seg.to - seg.from)} - 2px)`, backgroundColor: PHASE[seg.phase].colour }}
                  >
                    {KEY[seg.request]}
                  </span>
                ))}
            </div>
          </div>
        ))}
        <div className="grid grid-cols-[3.25rem_minmax(0,1fr)] gap-2">
          <span />
          <div className="flex justify-between font-mono text-[9px] text-muted-foreground">
            <span>t=0</span>
            <span>t={SCALE}</span>
          </div>
        </div>
      </div>

      <Legend className="mt-2" items={(["read", "exec", "write"] as const).map((p) => ({ label: PHASE[p].label, colour: PHASE[p].colour, shape: "square" }))} />

      <p className="mt-2 rounded-lg border px-2.5 py-1.5 text-sm text-pretty" aria-live="polite">
        {threads === 1
          ? "One thread does everything: read and run each request in turn, then write every reply. The executes are a sliver of the time."
          : "The socket work is shared out, the main thread taking a share too, but the four executes still run on main, one after another. Replies go out sooner; the data is still touched by one thread."}
      </p>
    </SimFrame>
  );
}

"use client";

import { useState } from "react";
import { simulateQueue } from "@/lib/sim/autoscaling";

export function QueueSim() {
  const [limit, setLimit] = useState(10);
  const [delay, setDelay] = useState(2);
  const [drain, setDrain] = useState(2);
  const [index, setIndex] = useState(3);
  const samples = simulateQueue(limit, delay, drain);
  const selected = samples[index];
  const peak = Math.max(...samples.map(s => s.queued));
  return (
    <section className="space-y-5 rounded-2xl border bg-card p-4 sm:p-6" aria-label="Worker queue simulation">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">Image processing queue</h2>
        <button className="min-h-11 px-2 text-sm underline" onClick={() => {
          setLimit(10); setDelay(2); setDrain(2); setIndex(3);
        }}>Reset</button>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        {([
          ["Worker limit", limit, setLimit, 2, 16],
          ["Startup (min)", delay, setDelay, 0, 4],
          ["Drain target (min)", drain, setDrain, 1, 6],
        ] as const).map(([label, value, set, min, max]) => (
          <label key={label} className="text-sm">{label} <strong className="float-right">{value}</strong>
            <input className="block h-9 w-full accent-[var(--flow-primary)]" type="range" min={min} max={max} value={value}
              onChange={e => set(Number(e.target.value))} />
          </label>
        ))}
      </div>
      <div className="flex flex-wrap justify-between gap-2 text-sm">
        <strong>Queued jobs after each minute</strong>
        <span>Peak {peak} · Final {samples[15].queued}</span>
      </div>
      <div className="flex gap-0.5 border-b">
        {samples.map((s,i) => (
          <button key={i} aria-label={`Minute ${s.minute}, ${s.queued} jobs queued`} aria-pressed={index === i}
            className="flex h-36 min-w-0 flex-1 flex-col justify-end rounded-t bg-muted/50 aria-pressed:ring-2 aria-pressed:ring-flow-primary"
            onClick={() => setIndex(i)}>
            <span className="w-full rounded-t bg-flow-primary" style={{height: Math.max(1, s.queued / 240 * 100) + "%"}} />
          </button>
        ))}
      </div>
      <label className="block text-sm">Inspect minute {selected.minute} of 16
        <input type="range" min={1} max={16} value={index + 1} onChange={e => setIndex(Number(e.target.value)-1)}
          className="block h-9 w-full accent-[var(--flow-primary)]" />
      </label>
      <div aria-live="polite" className="space-y-2 rounded-xl bg-muted p-4 text-sm tabular-nums">
        <p>{selected.requested} workers needed · {selected.target} requested · {selected.ready} ready</p>
        <p>{selected.backlog} waiting + {selected.arrivals} new − {selected.processed} processed = <strong>{selected.queued} queued</strong></p>
        <p>{selected.requested > limit ? "The worker limit caps capacity." : "The target fits within the worker limit."} {selected.target - selected.ready} starting.</p>
      </div>
    </section>
  );
}

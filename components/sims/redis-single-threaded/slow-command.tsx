"use client";

import { useId, useState } from "react";
import { Slider } from "@/components/ui/slider";
import { singleValue } from "@/components/ui/slider-value";
import { Legend } from "@/components/viz/legend";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { APP_CLIENTS, GET_EVERY_MS, SCAN_COUNT, SLOW_JOBS, blocking, walkMs, type Busy, type SlowJob } from "@/lib/sim/redis-single-threaded";
import { cn } from "@/lib/utils";

const JOB_LABELS: Record<SlowJob, string> = { none: "Only GETs", keys: "KEYS *", scan: "SCAN" };

const KIND: Record<Busy["kind"], string> = {
  get: "var(--flow-primary)",
  keys: "var(--flow-failure)",
  scan: "var(--flow-side)",
};

/** The thread strip is drawn as this many buckets, each shaded by how busy the thread was in it. */
const BUCKETS = 160;

const ms = (v: number) => (v >= 10 ? `${Math.round(v)} ms` : v >= 1 ? `${+v.toFixed(1)} ms` : v === 0 ? "0 ms" : `${+v.toFixed(2)} ms`);
const millions = (keys: number) => `${+(keys / 1_000_000).toFixed(1)}M`;

/** How busy the thread was in each bucket, and with what: solid red is the thread doing nothing but KEYS; faint is mostly idle. */
function shade(busy: Busy[], windowMs: number) {
  const size = windowMs / BUCKETS;
  const buckets = Array.from({ length: BUCKETS }, () => ({ get: 0, keys: 0, scan: 0 }));
  for (const b of busy) {
    for (let i = Math.floor(b.from / size); i < BUCKETS && i * size < b.to; i++) {
      const overlap = Math.min(b.to, (i + 1) * size) - Math.max(b.from, i * size);
      if (overlap > 0) buckets[i][b.kind] += overlap / size;
    }
  }
  return buckets.map((b) => {
    const kind = (["keys", "scan", "get"] as const).reduce((best, k) => (b[k] > b[best] ? k : best), "get");
    // Shade by how much of the bucket was busy; a lone 0.01 ms GET would be invisible at true scale, so any work gets a faint floor.
    const total = b.get + b.keys + b.scan;
    return { kind, opacity: total === 0 ? 0 : Math.min(1, Math.max(0.15, total)) };
  });
}

/** Four app clients sending GETs while an admin walks the keyspace with KEYS * or with SCAN. */
export function SlowCommand() {
  const [job, setJob] = useState<SlowJob>("keys");
  const [keys, setKeys] = useState(1_000_000);
  const sliderId = useId();
  const r = blocking(job, keys);
  const yMax = Math.max(1, walkMs(keys));
  const x = (t: number) => `${(t / r.windowMs) * 100}%`;
  const strip = shade(r.busy, r.windowMs);

  return (
    <SimFrame
      label="One slow command"
      meta={`${millions(keys)} keys`}
      controls={
        <>
          <OptionPicker label="Admin runs" options={SLOW_JOBS.map((j) => ({ value: j, label: JOB_LABELS[j] }))} value={job} onChange={setJob} />
          <div className="flex items-center gap-3 text-sm">
            <span id={sliderId} className="shrink-0 font-medium">
              Keys
            </span>
            <Slider
              aria-labelledby={sliderId}
              className="min-w-16 flex-1"
              min={500_000}
              max={5_000_000}
              step={500_000}
              value={keys}
              onValueChange={(v) => setKeys(singleValue(v))}
            />
            <span className="w-10 shrink-0 font-mono text-xs tabular-nums" aria-hidden>
              {millions(keys)}
            </span>
          </div>
        </>
      }
      footnote={`${APP_CLIENTS} app clients each send a GET every ${GET_EVERY_MS} ms. Walking keys costs about 40 ms per million (the Redis docs’ laptop figure); SCAN takes ${SCAN_COUNT.toLocaleString("en-IN")} per call, a network round trip apart.`}
    >
      <dl className="mt-3 grid grid-cols-3 gap-2 text-center" aria-live="polite">
        {[
          { label: "worst GET wait", value: ms(r.worstWaitMs), bad: r.worstWaitMs > 1 },
          { label: "GETs held >1 ms", value: `${r.delayed} of ${r.gets.length}`, bad: r.delayed > 0 },
          { label: "admin job took", value: r.job ? ms(r.job.to - r.job.from) : "—" },
        ].map((s) => (
          <div key={s.label} className="rounded-lg border px-1 py-1.5">
            <dt className="font-mono text-[10px] tracking-wider text-muted-foreground uppercase">{s.label}</dt>
            <dd className={cn("font-mono text-sm tabular-nums", s.bad && "text-flow-failure")}>{s.value}</dd>
          </div>
        ))}
      </dl>

      <p className="mt-3 font-mono text-[10px] tracking-wider text-muted-foreground uppercase">The execution thread</p>
      <div className="mt-1 flex h-5 overflow-hidden rounded-sm bg-muted/40" role="img" aria-label={r.job ? `The thread is busy with ${JOB_LABELS[job]} from ${ms(r.job.from)} to ${ms(r.job.to)}.` : "The thread only ever runs short GETs."}>
        {strip.map((b, i) => (
          <span key={i} className="h-full flex-1" style={{ backgroundColor: KIND[b.kind], opacity: b.opacity }} />
        ))}
      </div>

      <p className="mt-3 font-mono text-[10px] tracking-wider text-muted-foreground uppercase">How long each GET waited for the thread</p>
      <div className="relative mt-1 h-20 rounded-sm border-b border-l" role="img" aria-label={`Worst GET wait ${ms(r.worstWaitMs)}; ${r.delayed} GETs waited more than 1 ms.`}>
        {r.job && <span className="absolute inset-y-0 bg-muted/50" style={{ left: x(r.job.from), width: `calc(${x(r.job.to)} - ${x(r.job.from)})` }} />}
        {r.gets.map((g, i) => (
          <span
            key={i}
            className={cn("absolute size-1.5 -translate-x-1/2 translate-y-1/2 rounded-full", g.waitMs > 1 ? "bg-flow-failure" : "bg-flow-primary")}
            style={{ left: x(g.at), bottom: `${(Math.min(g.waitMs, yMax) / yMax) * 100}%` }}
          />
        ))}
        <span className="absolute top-0 left-1 font-mono text-[9px] text-muted-foreground">{ms(yMax)}</span>
      </div>
      <div className="mt-0.5 flex justify-between font-mono text-[9px] text-muted-foreground">
        <span>0 ms</span>
        <span>{ms(r.windowMs)}</span>
      </div>

      <Legend
        className="mt-2"
        items={[
          { label: "GET", colour: KIND.get, shape: "square" },
          { label: "KEYS *", colour: KIND.keys, shape: "square" },
          { label: "SCAN batch", colour: KIND.scan, shape: "square" },
        ]}
      />

      <p className="mt-2 rounded-lg border px-2.5 py-1.5 text-sm text-pretty" aria-live="polite">
        {job === "none"
          ? "Every GET runs the moment it arrives: each takes a hundredth of a millisecond, so the thread is almost always free."
          : job === "keys"
            ? `One KEYS * holds the thread for ${ms(walkMs(keys))}. Every GET that arrives in that time sits read and parsed, waiting: ${r.delayed} of them.`
            : `The same walk in ${r.job!.calls.toLocaleString("en-IN")} small calls. GETs slip in between batches and barely wait; the admin’s job takes longer, and nobody else pays for it.`}
      </p>
    </SimFrame>
  );
}

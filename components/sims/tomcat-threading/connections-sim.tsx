"use client";

import { useState } from "react";
import { Switch } from "@/components/ui/switch";
import { SimFrame } from "@/components/viz/sim-frame";
import { DEFAULT_ACCEPT_COUNT, DEFAULT_MAX_CONNECTIONS, DEFAULT_MAX_THREADS, connectionState, fmt } from "@/lib/sim/tomcat-threading";
import { cn } from "@/lib/utils";
import { SliderRow } from "./slider-row";

const OPEN = [100, 1_000, 5_000, 8_192, 8_250, 10_000, 20_000] as const;
const ACTIVE_PCT = [0, 1, 5, 25, 100] as const;

function Meter({ label, value, of, className, note }: { label: string; value: number; of: number; className: string; note: string }) {
  const pct = of === 0 ? 0 : Math.min(100, (value / of) * 100);
  return (
    <div>
      <p className="flex justify-between text-xs">
        <span>{label}</span>
        <span className="font-mono tabular-nums">{note}</span>
      </p>
      <div className="mt-0.5 h-2.5 overflow-hidden rounded-full bg-muted" role="img" aria-label={`${label}: ${note}`}>
        <div className={cn("h-full rounded-full transition-[width] motion-reduce:transition-none", className)} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

/** Open connections versus busy workers: sockets and threads are separate resources with separate limits. */
export function ConnectionsSim() {
  const [open, setOpen] = useState(3);
  const [active, setActive] = useState(0);
  const [virtual, setVirtual] = useState(false);
  const s = connectionState({
    open: OPEN[open],
    activeShare: ACTIVE_PCT[active] / 100,
    threads: DEFAULT_MAX_THREADS,
    maxConnections: DEFAULT_MAX_CONNECTIONS,
    acceptCount: DEFAULT_ACCEPT_COUNT,
    virtual,
  });

  return (
    <SimFrame
      label="Connections are not threads"
      meta={`${fmt(OPEN[open])} open`}
      controls={
        <>
          <SliderRow label="Open connections" options={OPEN} index={open} onIndex={setOpen} format={fmt} />
          <SliderRow label="With a request" options={ACTIVE_PCT} index={active} onIndex={setActive} format={(n) => `${n}%`} />
          <label className="flex items-center gap-2 text-sm">
            <Switch checked={virtual} onCheckedChange={setVirtual} />
            Virtual threads
          </label>
        </>
      }
      footnote={`Spring Boot 3 defaults: max-connections ${fmt(DEFAULT_MAX_CONNECTIONS)}, accept-count ${DEFAULT_ACCEPT_COUNT}, threads.max ${DEFAULT_MAX_THREADS}. Each active HTTP/1.1 connection has one request in flight.`}
    >
      <div className="mt-3 space-y-2">
        <Meter label="Sockets Tomcat watches" value={s.accepted} of={DEFAULT_MAX_CONNECTIONS} className="bg-flow-primary" note={`${fmt(s.accepted)} / ${fmt(DEFAULT_MAX_CONNECTIONS)}`} />
        <Meter label="OS backlog (accept-count)" value={s.backlog} of={DEFAULT_ACCEPT_COUNT} className="bg-flow-side" note={`${fmt(s.backlog)} / ${DEFAULT_ACCEPT_COUNT}`} />
        <Meter label="Refused" value={s.refused} of={Math.max(s.refused, 1)} className="bg-flow-failure" note={fmt(s.refused)} />
        <Meter
          label="Workers busy"
          value={s.busyWorkers}
          of={DEFAULT_MAX_THREADS}
          className="bg-flow-success"
          note={virtual ? "not pooled" : `${fmt(s.busyWorkers)} / ${DEFAULT_MAX_THREADS}`}
        />
        <Meter label="Requests queued for a worker" value={s.queued} of={Math.max(s.queued, 1)} className="bg-flow-failure" note={fmt(s.queued)} />
      </div>
      <p className="mt-3 min-h-14 text-sm leading-5 text-pretty" aria-live="polite">
        {s.caption}
      </p>
    </SimFrame>
  );
}

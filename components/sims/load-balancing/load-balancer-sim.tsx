"use client";

import { useId, useRef, useState } from "react";
import { Pause, Play, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { singleValue } from "@/components/ui/slider-value";
import { Switch } from "@/components/ui/switch";
import { Legend } from "@/components/viz/legend";
import { OptionPicker } from "@/components/viz/option-picker";
import { entityColour } from "@/components/viz/palette";
import { SimFrame } from "@/components/viz/sim-frame";
import { useSimClock } from "@/hooks/use-sim-clock";
import { useStopOnLeave } from "@/hooks/use-stop-on-leave";
import {
  ALGORITHMS,
  FLEETS,
  MIXES,
  describeDecision,
  formatMs,
  inFlight,
  isEjected,
  lbStats,
  type Fleet,
  type Server,
} from "@/lib/sim/load-balancing";
import { cn } from "@/lib/utils";
import { ALGORITHM_LABELS, FLEET_LABELS, MAX_RATE, MIN_RATE, MIX_LABELS } from "./state";
import { useLoadBalancer } from "./store";

/** Queued requests drawn as dots; past this many the rest are a "+n". */
const QUEUE_DOTS = 10;
/** Neutral, not an orange or other entity colour: a queue belongs to no backend in particular. */
const QUEUED_COLOUR = "color-mix(in oklch, var(--muted-foreground) 70%, transparent)";

/** One balancer in front of four backends, fed a seeded stream of requests. */
export function LoadBalancerSim() {
  const { state, dispatch, simRef } = useLoadBalancer();
  const { lb, settings } = state;
  const lastFrame = useRef<number | null>(null);
  const rateId = useId();
  const outlierId = useId();

  useSimClock(
    (frameMs) => {
      const prev = lastFrame.current;
      lastFrame.current = frameMs;
      // The reducer caps each step, so a frame after a long pause can't replay a backlog.
      if (prev !== null) dispatch({ type: "tick", dtMs: frameMs - prev });
    },
    { running: state.running, target: simRef },
  );

  useStopOnLeave({
    running: state.running,
    stop: () => dispatch({ type: "setRunning", on: false }),
    resume: () => dispatch({ type: "setRunning", on: true }),
  });

  // The slider shows its value live while dragging; the arrival rate changes when it's committed.
  const [dragRate, setDragRate] = useState<number | null>(null);
  const shownRate = dragRate ?? settings.ratePerSec;

  const stats = lbStats(lb);
  const total = Math.max(1, lb.totalSent);

  const controls = (
    <>
      <OptionPicker
        label="Algorithm"
        options={ALGORITHMS.map((a) => ({ value: a, label: ALGORITHM_LABELS[a] }))}
        value={settings.algorithm}
        onChange={(algorithm) => dispatch({ type: "setAlgorithm", algorithm })}
      />
      <OptionPicker
        label="Fleet"
        options={(Object.keys(FLEETS) as Fleet[]).map((f) => ({ value: f, label: FLEET_LABELS[f] }))}
        value={settings.fleet}
        onChange={(fleet) => dispatch({ type: "setFleet", fleet })}
      />
      <OptionPicker
        label="Requests"
        options={MIXES.map((m) => ({ value: m, label: MIX_LABELS[m] }))}
        value={settings.mix}
        onChange={(mix) => dispatch({ type: "setMix", mix })}
      />
      <div className="flex items-center gap-3 text-sm">
        <span id={rateId} className="shrink-0 font-medium">
          Rate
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
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
        <label htmlFor={outlierId} className="flex items-center gap-2 font-medium">
          <Switch
            id={outlierId}
            checked={settings.outlierDetection}
            onCheckedChange={(on) => dispatch({ type: "setOutlierDetection", on })}
          />
          Outlier detection
        </label>
        <span className="flex">
          <Button
            variant="outline"
            size="sm"
            aria-label={state.running ? "Pause traffic" : "Start traffic"}
            onClick={() => dispatch({ type: "setRunning", on: !state.running })}
          >
            {state.running ? <Pause aria-hidden /> : <Play aria-hidden />}
            {state.running ? "Pause" : "Play"}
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
      label="One balancer, four backends"
      meta={`${(lb.now / 1000).toFixed(0)} s`}
      controls={controls}
      footnote="Changing algorithm, fleet or requests restarts the run on the same arrivals. Leaving the tab or app pauses it."
    >
      <ul className="mt-3 space-y-2.5">
        {lb.servers.map((s, i) => (
          <ServerRow key={s.name} server={s} index={i} now={lb.now} share={s.sent / total} />
        ))}
      </ul>

      <dl className="mt-3 grid grid-cols-4 gap-2 text-center">
        <Stat label="p50" value={stats.p50 === null ? "–" : formatMs(stats.p50)} />
        <Stat label="p99" value={stats.p99 === null ? "–" : formatMs(stats.p99)} tone={stats.p99 !== null && stats.p99 > 2500 ? "failure" : undefined} />
        <Stat
          label="errors"
          value={stats.sent === 0 ? "–" : `${Math.round((100 * stats.errors) / stats.sent)}%`}
          tone={stats.errors > 0 ? "failure" : undefined}
        />
        <Stat label="busiest" value={stats.imbalance === null ? "–" : `${stats.imbalance.toFixed(1)}×`} />
      </dl>

      <p className="mt-3 truncate rounded-lg bg-muted px-2.5 py-2 font-mono text-xs leading-5" aria-live="off">
        {lb.last ? (
          <span className={cn(lb.last.failed && "text-flow-failure")}>{describeDecision(lb.last)}</span>
        ) : (
          <span className="text-muted-foreground">{state.running ? "Waiting for a request…" : "Press Play to start the traffic."}</span>
        )}
      </p>

      <Legend
        className="mt-2"
        items={[
          { label: "running", colour: "var(--flow-primary)", shape: "square" },
          { label: "queued", colour: QUEUED_COLOUR },
          { label: "error", colour: "var(--flow-failure)" },
        ]}
      />
    </SimFrame>
  );
}

function ServerRow({ server: s, index, now, share }: { server: Server; index: number; now: number; share: number }) {
  const ejected = isEjected(s, now);
  const queued = s.queue.length;
  const flags = [
    s.weight !== 1 && `weight ${s.weight}`,
    s.speed < 1 && "slow ¼×",
    s.failing && "fails fast",
    ejected && `ejected ${Math.ceil((s.ejectedUntil - now) / 1000)} s`,
  ].filter(Boolean) as string[];
  const label = `${s.name}: ${s.running.length} of ${s.workers} workers busy, ${queued} queued, ${Math.round(share * 100)}% of requests, ${s.errors} errors${flags.length ? `, ${flags.join(", ")}` : ""}`;

  return (
    <li aria-label={label} className={cn("space-y-1 transition-opacity", ejected && "opacity-45")}>
      <div className="flex items-baseline justify-between gap-2 text-sm leading-5">
        <span className="flex min-w-0 items-center gap-1.5">
          <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: entityColour(index) }} />
          <span className="font-medium">{s.name}</span>
          {flags.map((f) => (
            <span
              key={f}
              className={cn(
                "rounded border px-1 font-mono text-[10px] leading-4 text-muted-foreground",
                (f.startsWith("fails") || f.startsWith("ejected")) && "border-flow-failure/50 text-flow-failure",
                f.startsWith("slow") && "border-flow-side/50 text-flow-side",
              )}
            >
              {f}
            </span>
          ))}
        </span>
        <span className="shrink-0 font-mono text-xs tabular-nums text-muted-foreground">
          {Math.round(share * 100)}%{s.errors > 0 && <span className="text-flow-failure"> · {s.errors} err</span>}
        </span>
      </div>
      <div aria-hidden className="flex items-center gap-2">
        <div className="flex shrink-0 gap-0.5">
          {Array.from({ length: s.workers }, (_, w) => {
            const job = s.running[w];
            const done = job ? 1 - job.remaining / job.cost : 0;
            return (
              <span key={w} className="relative h-3.5 w-3 overflow-hidden rounded-[3px] bg-muted">
                {job && (
                  <span
                    className={cn("absolute inset-x-0 bottom-0", job.cost > 2000 ? "bg-flow-primary" : "bg-flow-primary/70")}
                    style={{ top: `${done * 100}%` }}
                  />
                )}
              </span>
            );
          })}
        </div>
        <div className="flex min-w-0 flex-1 items-center gap-0.5">
          {Array.from({ length: Math.min(queued, QUEUE_DOTS) }, (_, q) => (
            <span key={q} className="size-2 shrink-0 rounded-full" style={{ backgroundColor: QUEUED_COLOUR }} />
          ))}
          {queued > QUEUE_DOTS && <span className="ml-0.5 font-mono text-[10px] text-muted-foreground">+{queued - QUEUE_DOTS}</span>}
          {s.failing && s.sent > 0 && inFlight(s) === 0 && (
            <span className="font-mono text-[10px] text-flow-failure">0 in flight: looks idle</span>
          )}
        </div>
      </div>
    </li>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: "failure" }) {
  return (
    <div className="rounded-lg border px-1 py-1.5">
      <dt className="font-mono text-[10px] tracking-wider text-muted-foreground uppercase">{label}</dt>
      <dd className={cn("font-mono text-sm tabular-nums", tone === "failure" && "text-flow-failure")}>{value}</dd>
    </div>
  );
}

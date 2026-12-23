"use client";

import { useId, useRef, useState } from "react";
import { Pause, Play, Plus, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { singleValue } from "@/components/ui/slider-value";
import { Legend } from "@/components/viz/legend";
import { SimFrame } from "@/components/viz/sim-frame";
import { useSimClock } from "@/hooks/use-sim-clock";
import { useStopOnLeave } from "@/hooks/use-stop-on-leave";
import {
  SEM_HOLD_TICKS,
  SEM_THREADS,
  extraRelease,
  initialSemaphore,
  semaphoreTick,
  throughput,
  type SemState,
} from "@/lib/sim/java-thread-coordination";
import { cn } from "@/lib/utils";

const TICK_MS = 450;
const HISTORY = 40;

/** K threads sharing a resource behind a fair Semaphore(N). */
export function SemaphoreSim() {
  const ref = useRef<HTMLDivElement>(null);
  const sliderId = useId();
  const [permits, setPermits] = useState(2);
  const [sem, setSem] = useState<SemState>(() => initialSemaphore(2));
  const [playing, setPlaying] = useState(false);
  const last = useRef<number | null>(null);

  useSimClock(
    (now) => {
      if (last.current === null || now - last.current >= TICK_MS) {
        if (last.current !== null) setSem(semaphoreTick);
        last.current = now;
      }
    },
    { running: playing, target: ref },
  );
  useStopOnLeave({
    running: playing,
    stop: () => setPlaying(false),
    resume: () => {
      last.current = null;
      setPlaying(true);
    },
  });

  const restart = (n: number) => {
    setPermits(n);
    setSem(initialSemaphore(n));
  };
  const recent = sem.history.slice(-HISTORY);
  const perTen = (throughput(sem) * 10).toFixed(1);
  const waiting = new Set(sem.queue);

  return (
    <SimFrame
      ref={ref}
      label={`new Semaphore(${permits}, true)`}
      meta={`tick ${sem.tick}`}
      controls={
        <>
          <div className="flex items-center gap-3 text-sm">
            <span id={sliderId} className="shrink-0 font-medium">
              Permits N
            </span>
            <Slider
              aria-labelledby={sliderId}
              aria-valuetext={`${permits} permits`}
              className="min-w-16 flex-1"
              min={1}
              max={SEM_THREADS}
              step={1}
              value={permits}
              onValueChange={(v) => restart(singleValue(v))}
            />
            <span className="w-24 shrink-0 text-right font-mono text-xs" aria-hidden>
              {permits === 1 ? "1 (mutex-like)" : permits}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                last.current = null;
                setPlaying(!playing);
              }}
            >
              {playing ? <Pause aria-hidden /> : <Play aria-hidden />}
              {playing ? "Pause" : "Play"}
            </Button>
            <Button variant="outline" size="sm" onClick={() => setSem(extraRelease)}>
              <Plus aria-hidden />
              Buggy extra release()
            </Button>
            <Button variant="ghost" size="icon-sm" aria-label="Reset" onClick={() => restart(permits)}>
              <RotateCcw aria-hidden />
            </Button>
          </div>
        </>
      }
      footnote={`Illustrative: ${SEM_THREADS} threads, each holds a permit for ${SEM_HOLD_TICKS} ticks, then works 1–3 ticks before asking again. Fair, so waiters are served in arrival order.`}
    >
      <div className="mt-3 space-y-2">
        <Row label={`permits (${sem.available} free of ${sem.permits})`}>
          {Array.from({ length: sem.permits }, (_, i) => {
            const holder = sem.holders[i];
            const extra = i >= sem.permits - sem.extra;
            return (
              <span
                key={i}
                className={cn(
                  "flex h-8 w-10 items-center justify-center rounded-md border font-mono text-xs",
                  holder !== undefined ? "border-flow-primary bg-flow-primary/15" : "border-dashed text-muted-foreground",
                  extra && "border-flow-failure",
                )}
              >
                {holder !== undefined ? `T${holder + 1}` : "free"}
              </span>
            );
          })}
        </Row>
        <Row label="waiting in acquire()">
          {sem.queue.length === 0 ? (
            <span className="text-xs text-muted-foreground">nobody</span>
          ) : (
            sem.queue.map((id) => (
              <span key={id} className="rounded bg-flow-side/20 px-1.5 font-mono text-xs">
                T{id + 1}
              </span>
            ))
          )}
        </Row>
        <Row label="doing other work">
          {sem.threads
            .filter((t) => t.phase === "outside" && !waiting.has(t.id))
            .map((t) => (
              <span key={t.id} className="rounded bg-muted px-1.5 font-mono text-xs">
                T{t.id + 1}
              </span>
            ))}
        </Row>
      </div>
      <svg
        viewBox={`0 0 ${HISTORY * 6} 48`}
        className="mt-3 block h-12 w-full rounded-md bg-muted/40"
        preserveAspectRatio="none"
        role="img"
        aria-label={`Holders per tick over the last ${recent.length} ticks; at most ${sem.permits}.`}
      >
        {recent.map((h, i) => {
          const hh = (h.holders / SEM_THREADS) * 44;
          const wh = (h.waiting / SEM_THREADS) * 44;
          return (
            <g key={h.tick}>
              <rect x={i * 6 + 0.5} y={48 - hh} width={5} height={hh} fill="var(--flow-primary)" />
              <rect x={i * 6 + 0.5} y={48 - hh - wh} width={5} height={wh} fill="var(--flow-side)" opacity={0.5} />
            </g>
          );
        })}
      </svg>
      <dl className="mt-2 grid grid-cols-3 gap-1.5 text-center">
        <Stat label="uses / 10 ticks" value={perTen} />
        <Stat label="uses so far" value={String(sem.completed)} />
        <Stat label="extra releases" value={String(sem.extra)} tone={sem.extra > 0} />
      </dl>
      {sem.extra > 0 && (
        <p className="mt-2 rounded-lg bg-flow-failure/10 px-2.5 py-2 text-xs leading-5">
          release() without an acquire() was accepted: the semaphore now hands out {sem.permits} permits, and nothing will ever
          take the extra back.
        </p>
      )}
      <Legend
        className="mt-2"
        items={[
          { label: "holding a permit", colour: "var(--flow-primary)", shape: "square" },
          { label: "waiting", colour: "var(--flow-side)", shape: "square" },
        ]}
      />
    </SimFrame>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="font-mono text-[10px] text-muted-foreground">{label}</p>
      <div className="mt-0.5 flex min-h-6 flex-wrap items-center gap-1">{children}</div>
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: boolean }) {
  return (
    <div className="rounded-md border px-1 py-1">
      <dt className="font-mono text-[9px] tracking-wider text-muted-foreground uppercase">{label}</dt>
      <dd className={cn("font-mono text-sm tabular-nums", tone && "text-flow-failure")}>{value}</dd>
    </div>
  );
}

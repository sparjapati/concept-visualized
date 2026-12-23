"use client";

import { useMemo, useRef } from "react";
import { Pause, Play, SkipForward } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Legend } from "@/components/viz/legend";
import { OptionPicker } from "@/components/viz/option-picker";
import { entityColour } from "@/components/viz/palette";
import { SimFrame } from "@/components/viz/sim-frame";
import { useReducedMotion } from "@/hooks/use-reduced-motion";
import { useSimClock } from "@/hooks/use-sim-clock";
import { useStopOnLeave } from "@/hooks/use-stop-on-leave";
import {
  ALONE_PS_MS,
  COMMON_THREADS,
  FAIL_AFTER_MS,
  IO_THREADS,
  LATENCY_MS,
  LOAD_REQUESTS,
  TIMEOUT_MS,
  fmtMs,
  runScenario,
  type Fault,
  type Lane,
  type Scenario,
  type Service,
  type Span,
  type Style,
} from "@/lib/sim/java-completable-future";
import { cn } from "@/lib/utils";
import { useCfSim } from "./store";

const STYLE_LABELS: Record<Style, string> = {
  sequential: "Sequential calls",
  future: "Future + get()",
  cfCommon: "CF, common pool",
  cfIo: "CF, own I/O pool",
};
const FAULT_LABELS: Record<Fault, string> = { none: "None", fail: "Fails", hang: "Hangs" };
const SERVICE_LABELS: Record<Service, string> = { user: "user", orders: "orders", prices: "prices" };

const STREAM_COLOUR = entityColour(4);

function fill(span: Span): string {
  if (span.stage === "chunk") return STREAM_COLOUR;
  switch (span.state) {
    case "blocked":
      return "var(--muted-foreground)";
    case "failed":
    case "hung":
      return "var(--flow-failure)";
    case "timedOut":
      return "var(--flow-side)";
    default:
      return span.stage === "combine" ? "var(--flow-success)" : "var(--flow-primary)";
  }
}

/** The request handler sim: pick a style, break a service, add a timeout or load, and read the per-thread timeline. */
export function PipelineSimView() {
  const { state, dispatch, simRef } = useCfSim();
  const { config, playing } = state;
  const reduced = useReducedMotion();
  const scenario = useMemo(() => runScenario(config), [config]);
  const lastFrame = useRef<number | null>(null);
  const active = playing && !reduced;

  useSimClock(
    (frameMs) => {
      const prev = lastFrame.current;
      lastFrame.current = frameMs;
      if (prev !== null) dispatch({ type: "tick", dtMs: Math.min(frameMs - prev, 100), axisMs: scenario.axisMs });
    },
    { running: active, target: simRef },
  );

  useStopOnLeave({
    running: active,
    stop: () => dispatch({ type: "setPlaying", on: false }),
    resume: () => dispatch({ type: "setPlaying", on: true }),
  });

  const playhead = reduced ? Infinity : state.playhead;
  const finished = playhead === Infinity;

  const controls = (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <OptionPicker
          dropdown
          label="Style"
          options={(Object.keys(STYLE_LABELS) as Style[]).map((s) => ({ value: s, label: STYLE_LABELS[s] }))}
          value={config.style}
          onChange={(style) => dispatch({ type: "set", patch: { style } })}
        />
        <div className="grid grid-cols-2 gap-2">
          <OptionPicker
            dropdown
            label="Fault"
            options={(Object.keys(FAULT_LABELS) as Fault[]).map((f) => ({ value: f, label: FAULT_LABELS[f] }))}
            value={config.fault}
            onChange={(fault) => dispatch({ type: "set", patch: { fault } })}
          />
          <OptionPicker
            dropdown
            label="In"
            disabled={config.fault === "none"}
            options={(Object.keys(SERVICE_LABELS) as Service[]).map((s) => ({ value: s, label: SERVICE_LABELS[s] }))}
            value={config.target}
            onChange={(target) => dispatch({ type: "set", patch: { target } })}
          />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <label className="flex items-center gap-2 text-sm">
          <Switch checked={config.timeout} onCheckedChange={(timeout) => dispatch({ type: "set", patch: { timeout } })} />
          {TIMEOUT_MS / 1000} s timeout + fallback
        </label>
        <label className="flex items-center gap-2 text-sm">
          <Switch checked={config.load} onCheckedChange={(load) => dispatch({ type: "set", patch: { load } })} />
          {LOAD_REQUESTS} requests at once
        </label>
        <div className="ml-auto flex items-center gap-1">
          <Button variant="outline" size="sm" onClick={() => dispatch(active ? { type: "setPlaying", on: false } : { type: "replay" })} disabled={reduced}>
            {active ? <Pause aria-hidden /> : <Play aria-hidden />}
            {active ? "Pause" : "Replay"}
          </Button>
          <Button variant="ghost" size="icon-sm" aria-label="Show the whole timeline" onClick={() => dispatch({ type: "showAll" })} disabled={finished}>
            <SkipForward aria-hidden />
          </Button>
        </div>
      </div>
    </div>
  );

  return (
    <SimFrame
      ref={simRef}
      label="Three service calls, four ways"
      meta={finished ? `0–${scenario.axisMs} ms` : `t = ${Math.round(playhead)} ms`}
      controls={controls}
      footnote={`Illustrative: user ${LATENCY_MS.user} ms, then orders ${LATENCY_MS.orders} ms ∥ prices ${LATENCY_MS.prices} ms, then a 20 ms combine. A failing call fails after ${FAIL_AFTER_MS} ms; a hung one never returns and ignores interrupts. Common pool ${COMMON_THREADS} threads, I/O pools ${IO_THREADS}; queues are FIFO.`}
    >
      <Timeline scenario={scenario} playhead={playhead} />
      <Stats scenario={scenario} />
      <div className="mt-2 min-h-[6.5rem] space-y-1 rounded-lg bg-muted px-2.5 py-2 text-xs leading-5" aria-live="polite">
        {finished ? scenario.story.map((line) => <p key={line}>{line}</p>) : <p className="text-muted-foreground">Running… the outcome appears at the end.</p>}
      </div>
      <Legend
        className="mt-2"
        items={[
          { label: "call", colour: "var(--flow-primary)", shape: "square" },
          { label: "blocked in get()", colour: "var(--muted-foreground)", shape: "square" },
          { label: "combine", colour: "var(--flow-success)", shape: "square" },
          { label: "failed / hung", colour: "var(--flow-failure)", shape: "square" },
          { label: "timed out", colour: "var(--flow-side)", shape: "square" },
          ...(config.load ? [{ label: "parallel stream", colour: STREAM_COLOUR, shape: "square" as const }] : []),
        ]}
      />
    </SimFrame>
  );
}

// ---------------------------------------------------------------------------------------------

const W = 340;
const RIGHT = 8;

function Timeline({ scenario, playhead }: { scenario: Scenario; playhead: number }) {
  const { lanes, axisMs, config, requests } = scenario;
  const dense = config.load;
  const left = dense ? 58 : 66;
  const laneH = dense ? 7 : 20;
  const gap = dense ? 1 : 3;
  const top = 4;
  const bodyH = lanes.length * (laneH + gap);
  const h = top + bodyH + 16;
  const x = (ms: number) => left + (Math.min(ms, axisMs) / axisMs) * (W - left - RIGHT);
  const ph = Math.min(playhead, axisMs);
  const groups = groupStarts(lanes);

  return (
    <svg
      viewBox={`0 0 ${W} ${h}`}
      className="mt-3 block w-full"
      role="img"
      aria-label={`Thread timeline: ${lanes.length} threads over ${axisMs} ms. ${scenario.story.join(" ")}`}
    >
      {lanes.map((lane, i) => {
        const y = top + i * (laneH + gap);
        const showLabel = !dense || groups.has(i);
        return (
          <g key={lane.label}>
            {showLabel && (
              <text x={0} y={y + (dense ? 6.5 : 13)} className="fill-muted-foreground font-mono text-[8px]">
                {dense ? groups.get(i) : lane.label}
              </text>
            )}
            <rect x={left} y={y} width={W - left - RIGHT} height={laneH} rx={2} className="fill-muted/50" />
            {lane.spans.map((span, k) => (
              <SpanMark key={k} span={span} y={y} h={laneH} x={x} playhead={ph} dense={dense} axisMs={axisMs} />
            ))}
          </g>
        );
      })}
      {/* when each request finished (single request only: one line) */}
      {!dense &&
        requests.map((r) =>
          Number.isFinite(r.doneAt) && r.doneAt <= ph ? (
            <line
              key={r.id}
              x1={x(r.doneAt)}
              x2={x(r.doneAt)}
              y1={top}
              y2={top + bodyH}
              stroke={r.status === "failed" ? "var(--flow-failure)" : "var(--flow-success)"}
              strokeWidth={1}
              strokeDasharray="3 2"
            />
          ) : null,
        )}
      {playhead !== Infinity && <line x1={x(ph)} x2={x(ph)} y1={top} y2={top + bodyH} className="stroke-foreground" strokeWidth={0.8} />}
      {[0, axisMs / 2, axisMs].map((t, i) => (
        <text
          key={i}
          x={x(t)}
          y={h - 3}
          textAnchor={i === 0 ? "start" : i === 2 ? "end" : "middle"}
          className="fill-muted-foreground font-mono text-[8px]"
        >
          {Math.round(t)} ms
        </text>
      ))}
    </svg>
  );
}

/** In the dense (load) view, a label at the first lane of each kind of thread instead of one per lane. */
function groupStarts(lanes: Lane[]): Map<number, string> {
  const names: Record<Lane["group"], string> = { request: "request", pool: "pool", common: "common", timer: "timer" };
  const m = new Map<number, string>();
  lanes.forEach((l, i) => {
    if (i === 0 || lanes[i - 1].group !== l.group) {
      const n = lanes.filter((x) => x.group === l.group).length;
      m.set(i, n > 1 ? `${names[l.group]} ×${n}` : names[l.group]);
    }
  });
  return m;
}

function SpanMark({
  span,
  y,
  h,
  x,
  playhead,
  dense,
  axisMs,
}: {
  span: Span;
  y: number;
  h: number;
  x: (ms: number) => number;
  playhead: number;
  dense: boolean;
  axisMs: number;
}) {
  if (span.start > playhead) return null;
  const colour = fill(span);
  // A zero-length event (the pipeline built and returned, a timeout firing): a tick.
  if (span.end === span.start) {
    return (
      <g>
        <rect x={x(span.start) - 1} y={y} width={2} height={h} fill={colour} />
        {!dense && span.stage === "build" && (
          <text x={x(span.start) + 3} y={y + 13} className="fill-muted-foreground font-mono text-[7.5px]">
            returns at once
          </text>
        )}
      </g>
    );
  }
  const endShown = Math.min(span.end, playhead, axisMs);
  const x0 = x(span.start);
  const w = Math.max(1.5, x(endShown) - x0);
  const open = span.end === Infinity;
  const ignored = span.state === "ignored";
  return (
    <g>
      <rect
        x={x0}
        y={y + (dense ? 0 : 1)}
        width={w}
        height={h - (dense ? 0 : 2)}
        rx={dense ? 1 : 2}
        fill={colour}
        opacity={ignored ? 0.35 : span.state === "blocked" ? 0.55 : 0.9}
        stroke={ignored ? colour : undefined}
        strokeDasharray={ignored ? "2 2" : undefined}
      />
      {open && endShown >= axisMs && !dense && (
        <text x={x(axisMs) - 2} y={y + 13} textAnchor="end" className="fill-white font-mono text-[8px] font-bold">
          ∞
        </text>
      )}
      {!dense && w > 30 && (
        <text x={x0 + 3} y={y + 13} className={cn("font-mono text-[8px]", ignored ? "fill-foreground" : "fill-white")}>
          {ignored ? `${span.label} (unread)` : span.label}
        </text>
      )}
    </g>
  );
}

function Stats({ scenario }: { scenario: Scenario }) {
  const { stats, requests, config } = scenario;
  const r = requests[0];
  const tiles: { label: string; value: string; tone?: "failure" | "success" }[] = config.load
    ? [
        { label: "slowest", value: fmtMs(stats.latencyMaxMs), tone: Number.isFinite(stats.latencyMaxMs) ? undefined : "failure" },
        { label: "threads peak", value: String(stats.threadsPeak) },
        { label: "max queue wait", value: fmtMs(stats.queueWaitMaxMs), tone: stats.queueWaitMaxMs > 0 ? "failure" : undefined },
        { label: "stream took", value: fmtMs(stats.psMs ?? 0), tone: stats.psMs !== null && stats.psMs > ALONE_PS_MS ? "failure" : undefined },
      ]
    : [
        {
          label: r.status === "failed" ? "failed at" : "total",
          value: fmtMs(r.doneAt),
          tone: r.status === "ok" ? "success" : r.status === "degraded" ? undefined : "failure",
        },
        { label: "caller blocked", value: fmtMs(r.callerBlockedMs) },
        { label: "threads peak", value: String(stats.threadsPeak) },
        { label: "stuck threads", value: String(stats.threadsStuck), tone: stats.threadsStuck ? "failure" : undefined },
      ];
  return (
    <dl className="mt-2 grid grid-cols-4 gap-1 text-center">
      {tiles.map((t) => (
        <div key={t.label} className="rounded-lg border px-0.5 py-1">
          <dt className="font-mono text-[9px] tracking-wide text-muted-foreground uppercase">{t.label}</dt>
          <dd className={cn("font-mono text-sm tabular-nums", t.tone === "failure" && "text-flow-failure", t.tone === "success" && "text-flow-success")}>
            {t.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

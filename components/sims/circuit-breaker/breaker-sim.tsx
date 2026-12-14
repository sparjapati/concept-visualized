"use client";

import { useId, useRef } from "react";
import { Pause, Play, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Legend } from "@/components/viz/legend";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { useSimClock } from "@/hooks/use-sim-clock";
import { useStopOnLeave } from "@/hooks/use-stop-on-leave";
import {
  CALL_INTERVAL_MS,
  DEP_LATENCY_MS,
  DEP_MODES,
  POOL_SIZE,
  VIEW_MS,
  effectiveMinimum,
  snapshot,
  verdict,
  type BreakerState,
  type DepMode,
  type Fate,
  type SimState,
  type Verdict,
  type WindowType,
} from "@/lib/sim/circuit-breaker";
import { cn } from "@/lib/utils";
import { useBreaker } from "./store";

const MODE_LABELS: Record<DepMode, string> = { healthy: "Healthy", flaky: "Flaky", down: "Down", slow: "Slow" };
const MODE_HINT: Record<DepMode, string> = {
  healthy: `answers in ${DEP_LATENCY_MS.healthy} ms`,
  flaky: `1 call in 3 fails, ${DEP_LATENCY_MS.flaky} ms`,
  down: `every call errors after ${DEP_LATENCY_MS.down} ms`,
  slow: `succeeds, but takes ${DEP_LATENCY_MS.slow / 1000} s`,
};
const WINDOW_LABELS: Record<WindowType, string> = { COUNT_BASED: "Count: last 10 calls", TIME_BASED: "Time: last 5 s" };

const STATE_FILL: Record<BreakerState, string> = {
  CLOSED: "var(--flow-success)",
  OPEN: "var(--flow-failure)",
  HALF_OPEN: "var(--flow-side)",
};
const FATE_FILL: Record<Fate, string> = {
  ok: "var(--flow-success)",
  slow: "var(--flow-side)",
  error: "var(--flow-failure)",
  rejected: "var(--muted-foreground)",
  "no-thread": "var(--flow-failure)",
};
const TRIP_TEXT: Record<Verdict, string> = {
  "failure-rate": "failure rate",
  "slow-rate": "slow-call rate",
  both: "failure and slow-call rates",
  "below-minimum": "",
  "below-thresholds": "",
};

const pct = (n: number) => `${Math.round(n)}%`;

/** A caller streaming calls through a circuit breaker to a dependency the reader can break. */
export function BreakerSim() {
  const { state, dispatch, simRef } = useBreaker();
  const { sim, running } = state;
  const lastFrame = useRef<number | null>(null);
  const switchId = useId();

  useSimClock(
    (frameMs) => {
      const prev = lastFrame.current;
      lastFrame.current = frameMs;
      if (prev !== null) dispatch({ type: "tick", dtMs: frameMs - prev });
    },
    { running, target: simRef },
  );

  useStopOnLeave({
    running,
    stop: () => dispatch({ type: "setRunning", on: false }),
    resume: () => dispatch({ type: "setRunning", on: true }),
  });

  const controls = (
    <>
      <OptionPicker
        label={`Dependency: ${MODE_HINT[sim.mode]}`}
        options={DEP_MODES.map((m) => ({ value: m, label: MODE_LABELS[m] }))}
        value={sim.mode}
        onChange={(mode) => dispatch({ type: "setMode", mode })}
      />
      <OptionPicker
        label="Sliding window"
        options={(["COUNT_BASED", "TIME_BASED"] as const).map((w) => ({ value: w, label: WINDOW_LABELS[w] }))}
        value={sim.config.slidingWindowType}
        onChange={(window) => dispatch({ type: "setWindow", window })}
        disabled={!sim.breakerOn}
      />
      <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
        <label htmlFor={switchId} className="flex items-center gap-2 font-medium">
          <Switch id={switchId} checked={sim.breakerOn} onCheckedChange={(on) => dispatch({ type: "setBreaker", on })} />
          Circuit breaker
        </label>
        <span className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => dispatch({ type: "setRunning", on: !running })}>
            {running ? <Pause aria-hidden /> : <Play aria-hidden />}
            {running ? "Pause" : "Play"}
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
      label="Calls through a breaker"
      meta={`t = ${(sim.now / 1000).toFixed(1)} s`}
      controls={controls}
      footnote={`Illustrative numbers: a call every ${CALL_INTERVAL_MS} ms, ${POOL_SIZE} caller threads, minimum ${sim.config.minimumNumberOfCalls} calls, failure and slow-call thresholds ${sim.config.failureRateThreshold}%, slow = over ${sim.config.slowCallDurationThresholdMs / 1000} s, ${sim.config.waitDurationInOpenStateMs / 1000} s wait in open, ${sim.config.permittedNumberOfCallsInHalfOpenState} trial calls. Resilience4j’s defaults are far larger (window 100, minimum 100, 60 s wait). Leaving the tab pauses the sim.`}
    >
      <StateDiagram sim={sim} />
      <Status sim={sim} />
      <Timeline sim={sim} />
      <Threads busy={sim.inFlight.length} />
      <dl className="mt-2 grid grid-cols-3 gap-2 text-center">
        <Stat label="reached dep." value={sim.totals.reached} />
        <Stat label="succeeded" value={sim.totals.ok} tone={sim.totals.ok > 0 ? "success" : undefined} />
        <Stat label="slow" value={sim.totals.slow} tone={sim.totals.slow > 0 ? "side" : undefined} />
        <Stat label="errors" value={sim.totals.error} tone={sim.totals.error > 0 ? "failure" : undefined} />
        <Stat label="failed fast" value={sim.totals.rejected} />
        <Stat label="no thread" value={sim.totals["no-thread"]} tone={sim.totals["no-thread"] > 0 ? "failure" : undefined} />
      </dl>
      <Legend
        className="mt-2"
        items={[
          { label: "ok", colour: FATE_FILL.ok, shape: "square" },
          { label: "slow", colour: FATE_FILL.slow, shape: "square" },
          { label: "error", colour: FATE_FILL.error, shape: "square" },
          { label: "in flight", colour: "var(--flow-primary)", shape: "square" },
          { label: "failed fast → fallback", colour: FATE_FILL.rejected, shape: "ring" },
          { label: "no thread free", colour: FATE_FILL["no-thread"], shape: "dot" },
        ]}
      />
    </SimFrame>
  );
}

// ---------------------------------------------------------------------------------------------

const DW = 340;
const DH = 92;
const PILL_W = 88;
const PILL_H = 22;
const NODES: Record<BreakerState, { x: number; y: number; label: string }> = {
  CLOSED: { x: 52, y: 20, label: "CLOSED" },
  OPEN: { x: 288, y: 20, label: "OPEN" },
  HALF_OPEN: { x: 170, y: 72, label: "HALF_OPEN" },
};

function Arrow({ x1, y1, x2, y2, label, lx, ly, anchor = "middle" }: { x1: number; y1: number; x2: number; y2: number; label: string; lx: number; ly: number; anchor?: "start" | "middle" | "end" }) {
  return (
    <g>
      <line x1={x1} y1={y1} x2={x2} y2={y2} className="stroke-muted-foreground" strokeWidth={0.8} markerEnd="url(#cb-arrow)" />
      <text x={lx} y={ly} textAnchor={anchor} className="fill-muted-foreground font-mono text-[7.5px]">
        {label}
      </text>
    </g>
  );
}

/** The three states, with the current one filled. */
function StateDiagram({ sim }: { sim: SimState }) {
  const { config: cfg, breaker, breakerOn } = sim;
  const current = breaker.state;
  return (
    <svg
      viewBox={`0 0 ${DW} ${DH}`}
      className={cn("mt-3 block w-full", !breakerOn && "opacity-40")}
      role="img"
      aria-label={breakerOn ? `Breaker state: ${current}.` : "No circuit breaker: every call goes straight to the dependency."}
    >
      <defs>
        <marker id="cb-arrow" viewBox="0 0 6 6" refX="5" refY="3" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M0,0 L6,3 L0,6 z" className="fill-muted-foreground" />
        </marker>
      </defs>
      <Arrow x1={98} y1={17} x2={242} y2={17} label={`fail or slow rate ≥ ${cfg.failureRateThreshold}%`} lx={170} ly={12} />
      <Arrow x1={270} y1={32} x2={214} y2={62} label={`${cfg.waitDurationInOpenStateMs / 1000} s wait over`} lx={250} ly={58} anchor="start" />
      <Arrow x1={204} y1={60} x2={260} y2={31} label="trials fail" lx={238} ly={32} anchor="end" />
      <Arrow x1={126} y1={62} x2={70} y2={32} label={`${cfg.permittedNumberOfCallsInHalfOpenState} trials pass`} lx={92} ly={58} anchor="end" />
      {(Object.keys(NODES) as BreakerState[]).map((s) => {
        const n = NODES[s];
        const active = breakerOn && s === current;
        return (
          <g key={s}>
            <rect
              x={n.x - PILL_W / 2}
              y={n.y - PILL_H / 2}
              width={PILL_W}
              height={PILL_H}
              rx={PILL_H / 2}
              fill={active ? STATE_FILL[s] : "var(--card)"}
              stroke={STATE_FILL[s]}
              strokeWidth={1.2}
            />
            <text
              x={n.x}
              y={n.y + 3.5}
              textAnchor="middle"
              className={cn("font-mono text-[10px] font-medium", active ? "fill-white" : "fill-foreground")}
            >
              {n.label}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

/** What the breaker is deciding right now, in words; announced politely. */
function Status({ sim }: { sim: SimState }) {
  const { config: cfg, breaker, breakerOn, now } = sim;
  let text: React.ReactNode;
  if (!breakerOn) {
    text = "No breaker: every call goes to the dependency and holds a thread until it answers.";
  } else if (breaker.state === "OPEN") {
    const left = Math.max(0, (breaker.openedAtMs ?? 0) + cfg.waitDurationInOpenStateMs - now) / 1000;
    text = (
      <>
        <strong>Open</strong> ({breaker.lastTrip ? TRIP_TEXT[breaker.lastTrip] : "rate"} ≥ threshold): calls fail fast without
        reaching the dependency. {left > 0 ? `${left.toFixed(1)} s until the next call is let through as a trial.` : "The next call is a trial."}
      </>
    );
  } else if (breaker.state === "HALF_OPEN") {
    const sent = cfg.permittedNumberOfCallsInHalfOpenState - breaker.permitsLeft;
    text = (
      <>
        <strong>Half-open</strong>: {sent} of {cfg.permittedNumberOfCallsInHalfOpenState} trial calls sent, {breaker.records.length} back.
        Every other call fails fast until all trials are in.
      </>
    );
  } else {
    const s = snapshot(breaker.records, cfg, now);
    const v = verdict(s, cfg);
    const scope = cfg.slidingWindowType === "COUNT_BASED" ? `last ${cfg.slidingWindowSize} calls` : `last ${cfg.slidingWindowSize} s`;
    text = (
      <>
        <strong>Closed</strong>, window ({scope}): {s.calls} calls, {s.failed} failed ({pct(s.failureRate)}), {s.slow} slow (
        {pct(s.slowRate)}).{" "}
        {v === "below-minimum" ? `No rate until ${effectiveMinimum(cfg)} calls.` : `Both under ${cfg.failureRateThreshold}%.`}
      </>
    );
  }
  return (
    <p className="mt-2 min-h-[3.75rem] rounded-lg bg-muted px-2.5 py-2 text-xs leading-5" aria-live="polite">
      {text}
    </p>
  );
}

const TW = 340;
const TH = 86;
const LEFT = 4;
const BAND_Y = 2;
const BAND_H = 6;
const ROW_THROUGH = 30;
const LANES = POOL_SIZE;
const LANE_GAP = 4.5;
const ROW_FAST = 68;

/** The last few seconds: the breaker's state band, calls that reached the dependency, and calls that didn't. */
function Timeline({ sim }: { sim: SimState }) {
  const { now, log, transitions, breakerOn } = sim;
  const from = now - VIEW_MS;
  const x = (t: number) => LEFT + ((Math.max(t, from) - from) / VIEW_MS) * (TW - LEFT * 2);
  const band = transitions.map((t, i) => ({ start: t.atMs, end: transitions[i + 1]?.atMs ?? now, to: t.to }));
  const through = log.filter((c) => c.fate !== "rejected" && c.fate !== "no-thread");
  const fast = log.filter((c) => c.fate === "rejected" || c.fate === "no-thread");
  return (
    <svg
      viewBox={`0 0 ${TW} ${TH}`}
      className="mt-3 block w-full rounded-md bg-muted/40"
      role="img"
      aria-label={`The last ${VIEW_MS / 1000} seconds: ${through.length} calls reached the dependency, ${fast.length} did not.`}
    >
      {breakerOn &&
        band.map((b, i) =>
          b.end > from ? (
            <rect key={i} x={x(b.start)} y={BAND_Y} width={Math.max(0, x(b.end) - x(b.start))} height={BAND_H} fill={STATE_FILL[b.to]} />
          ) : null,
        )}
      <text x={LEFT + 2} y={ROW_THROUGH - 12} className="fill-muted-foreground font-mono text-[8px]">
        reached the dependency
      </text>
      <text x={LEFT + 2} y={ROW_FAST - 9} className="fill-muted-foreground font-mono text-[8px]">
        never reached it
      </text>
      {through.map((c) => {
        const end = c.done ? c.endMs : now;
        return (
          <rect
            key={c.id}
            x={x(c.startMs)}
            y={ROW_THROUGH - 9 + (c.id % LANES) * LANE_GAP}
            width={Math.max(2, x(end) - x(c.startMs))}
            height={3.5}
            rx={1}
            fill={c.done ? FATE_FILL[c.fate] : "var(--flow-primary)"}
          />
        );
      })}
      {fast.map((c) =>
        c.fate === "rejected" ? (
          <circle key={c.id} cx={x(c.startMs)} cy={ROW_FAST + 2} r={2.6} fill="none" stroke={FATE_FILL.rejected} strokeWidth={1.1} />
        ) : (
          <circle key={c.id} cx={x(c.startMs)} cy={ROW_FAST + 10} r={2.6} fill={FATE_FILL["no-thread"]} />
        ),
      )}
      <text x={TW - LEFT} y={TH - 2} textAnchor="end" className="fill-muted-foreground font-mono text-[7.5px]">
        now
      </text>
      <text x={LEFT} y={TH - 2} className="fill-muted-foreground font-mono text-[7.5px]">
        −{VIEW_MS / 1000} s
      </text>
    </svg>
  );
}

function Threads({ busy }: { busy: number }) {
  const full = busy >= POOL_SIZE;
  return (
    <div className="mt-2 flex items-center gap-2 text-xs">
      <span className="text-muted-foreground">Caller threads busy</span>
      <span className="flex gap-1" aria-hidden>
        {Array.from({ length: POOL_SIZE }, (_, i) => (
          <span key={i} className={cn("size-3 rounded-[3px] border", i < busy && (full ? "border-flow-failure bg-flow-failure" : "border-flow-primary bg-flow-primary"))} />
        ))}
      </span>
      <span className={cn("font-mono tabular-nums", full && "text-flow-failure")}>
        {busy}/{POOL_SIZE}
        {full && " full"}
      </span>
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: number; tone?: "failure" | "side" | "success" }) {
  return (
    <div className="rounded-lg border px-1 py-1">
      <dt className="font-mono text-[10px] tracking-wider text-muted-foreground uppercase">{label}</dt>
      <dd
        className={cn(
          "font-mono text-sm tabular-nums",
          tone === "failure" && "text-flow-failure",
          tone === "side" && "text-flow-side",
          tone === "success" && "text-flow-success",
        )}
      >
        {value}
      </dd>
    </div>
  );
}

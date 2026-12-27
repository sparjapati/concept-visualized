"use client";

import { useId, useMemo, useRef } from "react";
import { Pause, Play, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Legend } from "@/components/viz/legend";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { createSimStore } from "@/components/viz/sim-store";
import { useReducedMotion } from "@/hooks/use-reduced-motion";
import { useSimClock } from "@/hooks/use-sim-clock";
import { useStopOnLeave } from "@/hooks/use-stop-on-leave";
import {
  BASE_LOAD,
  CAPACITY,
  DEFAULTS,
  DURATION,
  EVENT_END,
  EVENT_START,
  POD_NAMES,
  PRESETS,
  SPIKE_LOAD,
  STARTUP_FAILURE_THRESHOLD,
  simulate,
  timelineEvents,
  type CheckKind,
  type Frame,
  type HealthConfig,
  type PodFrame,
  type PresetName,
  type ProbeName,
  type Scenario,
} from "@/lib/sim/health-checks";
import { cn } from "@/lib/utils";

/** Simulated seconds per real second while playing. */
const PLAY_RATE = 8;
/** With reduced motion, the cursor jumps this many seconds once per real second instead of gliding. */
const REDUCED_STEP = 10;

type State = { cfg: HealthConfig; t: number; running: boolean };
type Action =
  | { type: "preset"; preset: PresetName }
  | { type: "config"; patch: Partial<HealthConfig> }
  | { type: "seek"; t: number }
  | { type: "play"; on: boolean }
  | { type: "tick"; dt: number }
  | { type: "reset" };

const INITIAL: State = { cfg: DEFAULTS, t: PRESETS.cascade.t, running: false };

function reducer(s: State, a: Action): State {
  switch (a.type) {
    case "preset":
      return { cfg: PRESETS[a.preset].cfg, t: PRESETS[a.preset].t, running: false };
    case "config":
      return { ...s, cfg: { ...s.cfg, ...a.patch } };
    case "seek":
      return { ...s, t: Math.max(0, Math.min(DURATION, a.t)) };
    case "play":
      return { ...s, running: a.on, t: a.on && s.t >= DURATION ? 0 : s.t };
    case "tick": {
      const t = Math.min(DURATION, s.t + a.dt);
      return { ...s, t, running: t < DURATION && s.running };
    }
    case "reset":
      return { cfg: DEFAULTS, t: 0, running: false };
  }
}

const store = createSimStore("Health", reducer, () => INITIAL);
export const HealthProvider = store.Provider;

/** A prose button that puts the sim into one of the page's presets. */
export function ShowHealth({ preset, children }: { preset: PresetName; children: React.ReactNode }) {
  return <store.ShowMe action={{ type: "preset", preset }}>{children}</store.ShowMe>;
}

const SCENARIOS: { value: Scenario; label: string }[] = [
  { value: "none", label: "None" },
  { value: "restart", label: "Restart B" },
  { value: "db", label: "DB slow" },
  { value: "deadlock", label: "Deadlock B" },
  { value: "spike", label: "Spike" },
];
const SCENARIO_HINT: Record<Scenario, string> = {
  none: "nothing goes wrong",
  restart: `B is replaced at ${EVENT_START}s`,
  db: `shared DB answers in 3s, ${EVENT_START}–${EVENT_END}s`,
  deadlock: `B's threads stick at ${EVENT_START}s`,
  spike: `${SPIKE_LOAD} req/s, ${EVENT_START}–${EVENT_END}s`,
};
const CHECKS: { value: CheckKind; label: string }[] = [
  { value: "off", label: "Off" },
  { value: "local", label: "Local" },
  { value: "deep", label: "Deep" },
];

const FILL = {
  serving: "var(--flow-success)",
  notReady: "var(--flow-side)",
  starting: "var(--flow-primary)",
  stuck: "var(--flow-failure)",
  backoff: "var(--muted-foreground)",
} as const;

function podFill(p: PodFrame): { fill: string; opacity: number } {
  if (p.phase === "backoff") return { fill: FILL.backoff, opacity: 0.35 };
  if (p.phase === "deadlocked") return { fill: FILL.stuck, opacity: p.ready ? 0.9 : 0.5 };
  if (p.phase === "starting") return { fill: FILL.starting, opacity: p.ready ? 0.9 : 0.45 };
  if (p.ready) return { fill: p.failed > 0 ? FILL.stuck : FILL.serving, opacity: p.failed > 0 ? 0.6 : 0.85 };
  return { fill: FILL.notReady, opacity: 0.8 };
}

function podStatus(p: PodFrame, cfg: HealthConfig, frames: Frame[], t: number): string {
  if (p.phase === "backoff") return p.backoff ? `CrashLoopBackOff → ${p.restartAt}s` : "Restarting";
  if (p.phase === "starting") {
    let since = t;
    while (since > 0 && frames[since - 1].pods[POD_NAMES.indexOf(p.name as (typeof POD_NAMES)[number])].phase === "starting") since -= 1;
    return `Warming ${t - since}/${cfg.startSeconds}s${p.ready ? " · routed" : ""}`;
  }
  if (p.phase === "deadlocked") return p.ready ? "Deadlocked · routed" : "Deadlocked · unready";
  if (!p.ready) return "Running · not ready";
  return p.failed > 0 ? `Ready · ${Math.round(p.failed)}/s fail` : `Ready · ${Math.round(p.served)} req/s`;
}

/** The latest run of each probe on this pod's current container, at or before second t. */
function lastProbes(frames: Frame[], podIndex: number, t: number): Partial<Record<ProbeName, { ok: boolean; fails: number; at: number }>> {
  const out: Partial<Record<ProbeName, { ok: boolean; fails: number; at: number }>> = {};
  for (let i = t; i >= 0; i--) {
    const p = frames[i].pods[podIndex];
    if (i < t && (p.killed || p.phase === "backoff")) break;
    for (const r of p.probes) if (!out[r.probe]) out[r.probe] = { ok: r.ok, fails: r.fails, at: i };
  }
  return out;
}

const W = 360;
const LEFT = 22;
const PLOT = W - LEFT - 4;
const ROW = 14;
const ROW_GAP = 5;
const EVENT_Y = 0;
const POD_Y = 12;
const FAIL_Y = POD_Y + 3 * (ROW + ROW_GAP) + 2;
const FAIL_H = 20;
const H = FAIL_Y + FAIL_H + 12;
const x = (t: number) => LEFT + (t / (DURATION + 1)) * PLOT;
const CELL = PLOT / (DURATION + 1);

function Timeline({ frames, cfg, t }: { frames: Frame[]; cfg: HealthConfig; t: number }) {
  const hasEvent = cfg.scenario !== "none";
  const eventEnd = cfg.scenario === "db" || cfg.scenario === "spike" ? EVENT_END : DURATION + 1;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="mt-2 block w-full" role="img"
      aria-label={`Timeline of the three pods over ${DURATION} seconds: green ready, orange not ready, blue warming up, red stuck or failing, grey waiting to restart. Red bars below show failed requests.`}>
      {hasEvent && (
        <g>
          <rect x={x(EVENT_START)} y={EVENT_Y} width={x(eventEnd) - x(EVENT_START)} height={H - 12} fill="var(--flow-side)" opacity={0.08} />
          <text x={x(EVENT_START) + 2} y={EVENT_Y + 8} className="fill-flow-side font-mono text-[7px]">{SCENARIOS.find((s) => s.value === cfg.scenario)?.label}</text>
        </g>
      )}
      {POD_NAMES.map((name, i) => {
        const y = POD_Y + i * (ROW + ROW_GAP);
        return (
          <g key={name}>
            <text x={2} y={y + ROW - 3} className="fill-foreground font-mono text-[9px]">{name}</text>
            {frames.map((f) => {
              const p = f.pods[i];
              const { fill, opacity } = podFill(p);
              return <rect key={f.t} x={x(f.t)} y={y} width={CELL + 0.3} height={ROW} fill={fill} opacity={opacity} />;
            })}
            {frames.filter((f) => f.pods[i].killed).map((f) => (
              <path key={f.t} d={`M${x(f.t) - 2.5},${y - 2.5} l5,5 m0,-5 l-5,5`} stroke="var(--flow-failure)" strokeWidth={1.4} />
            ))}
          </g>
        );
      })}
      <text x={2} y={FAIL_Y + FAIL_H - 4} className="fill-flow-failure font-mono text-[7px]">err</text>
      {frames.map((f) => f.failed > 0 && (
        <rect key={f.t} x={x(f.t)} y={FAIL_Y + FAIL_H * (1 - f.failed / SPIKE_LOAD)} width={CELL + 0.3} height={(FAIL_H * f.failed) / SPIKE_LOAD} fill="var(--flow-failure)" />
      ))}
      <line x1={LEFT} x2={W - 4} y1={FAIL_Y + FAIL_H} y2={FAIL_Y + FAIL_H} className="stroke-border" strokeWidth={0.6} />
      {[0, 30, 60, 90, 120, 150, 180].map((s) => (
        <text key={s} x={x(s)} y={H - 2} textAnchor={s === 0 ? "start" : s === DURATION ? "end" : "middle"} className="fill-muted-foreground font-mono text-[7px]">{s}s</text>
      ))}
      <line x1={x(t) + CELL / 2} x2={x(t) + CELL / 2} y1={0} y2={FAIL_Y + FAIL_H} stroke="var(--foreground)" strokeWidth={1} />
    </svg>
  );
}

function ProbeChip({ name, run, threshold }: { name: string; run?: { ok: boolean; fails: number }; threshold: number }) {
  if (!run) return null;
  return (
    <span className={cn("font-mono", run.ok ? "text-flow-success" : "text-flow-failure")}>
      {name}{run.ok ? "✓" : `✗${run.fails}/${threshold}`}
    </span>
  );
}

/** Three pods behind a Service, probed by the kubelet while the reader injects a fault. */
export function HealthSim() {
  const { state, dispatch, simRef } = store.useSim();
  const { cfg, running } = state;
  const reduced = useReducedMotion();
  const startupId = useId();
  const scrubId = useId();
  const frames = useMemo(() => simulate(cfg), [cfg]);
  const events = useMemo(() => timelineEvents(frames, cfg), [frames, cfg]);
  const t = Math.floor(state.t);
  const f = frames[t];

  const last = useRef<number | null>(null);
  const carry = useRef(0);
  useSimClock(
    (now) => {
      const prev = last.current;
      last.current = now;
      if (prev === null) return;
      const dt = (now - prev) / 1000;
      if (!reduced) return dispatch({ type: "tick", dt: dt * PLAY_RATE });
      carry.current += dt;
      if (carry.current >= 1) {
        carry.current = 0;
        dispatch({ type: "tick", dt: REDUCED_STEP });
      }
    },
    { running, target: simRef },
  );
  useStopOnLeave({
    running,
    stop: () => dispatch({ type: "play", on: false }),
    resume: () => {
      last.current = null;
      dispatch({ type: "play", on: true });
    },
  });

  const play = (on: boolean) => {
    last.current = null;
    carry.current = 0;
    dispatch({ type: "play", on });
  };

  const caption = [...events].reverse().find((e) => e.t <= t);
  const set = (patch: Partial<HealthConfig>) => dispatch({ type: "config", patch });
  const num = (label: string, key: "period" | "timeout" | "failureThreshold" | "initialDelay", values: number[], unit: string) => (
    <OptionPicker dropdown label={label} value={String(cfg[key])} onChange={(v) => set({ [key]: Number(v) })}
      options={values.map((v) => ({ value: String(v), label: `${v}${unit}` }))} />
  );

  const controls = (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="sm" onClick={() => play(!running)}>
          {running ? <Pause aria-hidden /> : <Play aria-hidden />}
          {running ? "Pause" : "Play"}
        </Button>
        <Button variant="ghost" size="icon-sm" aria-label="Reset" onClick={() => dispatch({ type: "reset" })}>
          <RotateCcw aria-hidden />
        </Button>
        <label htmlFor={scrubId} className="sr-only">Second to inspect</label>
        <input id={scrubId} type="range" min={0} max={DURATION} value={t} className="min-w-0 flex-1 accent-flow-primary"
          onChange={(e) => dispatch({ type: "seek", t: Number(e.target.value) })} />
      </div>
      <OptionPicker label={`Event: ${SCENARIO_HINT[cfg.scenario]}`} options={SCENARIOS} value={cfg.scenario} onChange={(scenario) => set({ scenario })} />
      <div className="flex flex-wrap gap-x-5 gap-y-3">
        <OptionPicker label="Liveness checks" options={CHECKS} value={cfg.liveness} onChange={(liveness) => set({ liveness })} />
        <OptionPicker label="Readiness checks" options={CHECKS} value={cfg.readiness} onChange={(readiness) => set({ readiness })} />
      </div>
      <div className="flex flex-wrap items-end gap-x-5 gap-y-3">
        <label htmlFor={startupId} className="flex h-8 items-center gap-2 text-sm font-medium">
          <Switch id={startupId} checked={cfg.startup} onCheckedChange={(startup) => set({ startup })} />
          Startup probe
        </label>
        <OptionPicker label="App start time" value={String(cfg.startSeconds)} onChange={(v) => set({ startSeconds: Number(v) })}
          options={[{ value: "15", label: "15 s" }, { value: "60", label: "60 s (JVM)" }]} />
      </div>
      <div className="grid grid-cols-4 gap-2">
        {num("Period", "period", [5, 10, 20], " s")}
        {num("Timeout", "timeout", [1, 2, 5], " s")}
        {num("Fail after", "failureThreshold", [1, 3, 6], "×")}
        {num("Delay", "initialDelay", [0, 30, 60], " s")}
      </div>
    </>
  );

  return (
    <SimFrame ref={simRef} label="Probes on three pods" meta={`t = ${t} s`} controls={controls}
      footnote={`Illustrative: ${BASE_LOAD} req/s, ${CAPACITY} per pod; probes answer 2 s late on an overloaded pod. Deep = also queries the DB. Startup probe: liveness check, failureThreshold ${STARTUP_FAILURE_THRESHOLD}. Back-off 0, 10, 20, 40 … 300 s.`}>
      <Timeline frames={frames} cfg={cfg} t={t} />
      <Legend className="mt-1 gap-x-2.5" items={[
        { label: "ready", colour: FILL.serving, shape: "square" },
        { label: "unready", colour: FILL.notReady, shape: "square" },
        { label: "warming", colour: FILL.starting, shape: "square" },
        { label: "failing", colour: FILL.stuck, shape: "square" },
        { label: "back-off", colour: FILL.backoff, shape: "square" },
        { label: "× killed", colour: FILL.stuck, shape: "ring" },
      ]} />
      <ul className="mt-2 grid grid-cols-3 gap-2 text-xs">
        {f.pods.map((p, i) => {
          const runs = lastProbes(frames, i, t);
          return (
            <li key={p.name} className={cn("rounded-lg border px-2 py-1.5", p.ready ? "border-flow-success/50" : "border-border")}>
              <p className="flex justify-between font-mono font-medium"><span>{p.name}</span><span className="text-muted-foreground">↻{p.restarts}</span></p>
              <p className="mt-0.5 min-h-8 leading-4 [overflow-wrap:anywhere]">{podStatus(p, cfg, frames, t)}</p>
              <p className="mt-1 flex flex-wrap gap-x-1.5">
                {cfg.startup && <ProbeChip name="S" run={runs.startup} threshold={STARTUP_FAILURE_THRESHOLD} />}
                <ProbeChip name="L" run={runs.liveness} threshold={cfg.failureThreshold} />
                <ProbeChip name="R" run={runs.readiness} threshold={cfg.failureThreshold} />
              </p>
            </li>
          );
        })}
      </ul>
      <dl className="mt-2 flex flex-wrap justify-between gap-x-3 text-xs">
        {[
          ["ready", `${f.ready}/3`, f.ready === 0],
          ["failing", `${f.failed}/s`, f.failed > 0],
          ["failed", f.totals.failed.toLocaleString("en"), f.totals.failed > 0],
          ["restarts", String(f.totals.restarts), f.totals.restarts > 0],
        ].map(([label, value, bad]) => (
          <div key={String(label)} className="flex gap-1">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className={cn("font-mono font-medium", bad && "text-flow-failure")}>{value}</dd>
          </div>
        ))}
      </dl>
      <p aria-live="polite" className="mt-2 min-h-12 text-xs leading-4 text-pretty">
        {caption ? <><span className="font-mono text-xs text-muted-foreground">{caption.t}s </span>{caption.text}</> : "All three pods are Ready and serving. Pick an event and press Play."}
      </p>
    </SimFrame>
  );
}

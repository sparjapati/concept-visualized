"use client";

import { useRef, useState } from "react";
import { Legend } from "@/components/viz/legend";
import { OptionPicker } from "@/components/viz/option-picker";
import { entityColour } from "@/components/viz/palette";
import { SimFrame } from "@/components/viz/sim-frame";
import { StepPlayer, useStepPlayer } from "@/components/viz/step-player";
import { useFramePlayer } from "@/components/viz/use-frame-player";
import {
  DEMAND,
  FLEET,
  POD_CAPACITY,
  RELEASE_LABEL,
  ROLLING_OPTIONS,
  STRATEGY_LABEL,
  TICK_S,
  mixedFailureRate,
  type Frame,
  type Release,
  type RollingKey,
  type Strategy,
  type Version,
} from "@/lib/sim/deployment";
import { cn } from "@/lib/utils";
import { deploymentRun, useDeployment } from "./store";

const STEP_MS = 900;
const SLOTS = FLEET * 2;
const V1 = entityColour(0);
const V2 = entityColour(1);
const colourOf = (v: Version) => (v === 1 ? V1 : V2);

const STRATEGIES = (Object.keys(STRATEGY_LABEL) as Strategy[]).map((value) => ({ value, label: STRATEGY_LABEL[value] }));
const RELEASES = (Object.keys(RELEASE_LABEL) as Release[]).map((value) => ({ value, label: RELEASE_LABEL[value] }));
const ROLLINGS = (Object.keys(ROLLING_OPTIONS) as RollingKey[]).map((value) => ({ value, label: ROLLING_OPTIONS[value].label }));

const num = (n: number) => Math.round(n).toLocaleString("en-US");
const pct = (n: number) => Math.round(n * 100) + "%";

/** The main lab: replace v1 with v2 on a fleet behind a load balancer and watch what each strategy costs. */
export function DeploymentSim() {
  const store = useDeployment();
  const { state, dispatch, simRef } = store;
  const variant = state.variant;
  const { frames, summary } = deploymentRun(variant);
  const player = useFramePlayer(store, frames.length - 1, STEP_MS);
  const f = frames[player.step];
  const sofar = frames.slice(0, player.step + 1);
  const reached = (at: number | null) => (at !== null && at <= f.time ? at : null);
  const bad = sofar.reduce((s, x) => s + x.bad, 0);
  const dropped = sofar.reduce((s, x) => s + x.dropped * TICK_S, 0);
  const downtime = sofar.filter((x) => x.served === 0).length * TICK_S;
  const extra = Math.max(0, ...sofar.map((x) => x.pods.length - FLEET));
  const completed = reached(summary.completedAtS);
  const detected = reached(summary.detectedAtS);
  const cleared = reached(summary.clearedAtS);
  const set = (patch: Partial<typeof variant>) => dispatch({ type: "setVariant", variant: { ...variant, ...patch } });

  return (
    <SimFrame
      ref={simRef}
      label="Ship v2 to the fleet"
      meta={<>t = {f.time}s · {f.status}</>}
      controls={
        <>
          <OptionPicker label="Strategy" options={STRATEGIES} value={variant.strategy} onChange={(strategy) => set({ strategy })} />
          <div className="flex flex-wrap gap-x-5 gap-y-3">
            <OptionPicker label="v2 is" options={RELEASES} value={variant.release} onChange={(release) => set({ release })} />
            {variant.strategy === "rolling" && (
              <OptionPicker label="maxSurge / maxUnavailable" options={ROLLINGS} value={variant.rolling} onChange={(rolling) => set({ rolling })} />
            )}
          </div>
          <StepPlayer player={player} label="Tick" />
        </>
      }
      footnote={`Illustrative: ${FLEET} instances × ${POD_CAPACITY} req/s, ${DEMAND} req/s in, ${TICK_S}s ticks, 20s to pass readiness. A bug is 10% errors, a 900ms p99, or data v1 can't read. Rollback starts 30s after an alert; the canary gate aborts by itself.`}
    >
      <TrafficBar frame={f} />
      <PodGrid frame={f} />
      <Timeline frames={frames} step={player.step} onPick={player.setStep} />
      <div className="mt-2 min-h-10 text-sm leading-5 text-pretty" aria-live="polite">
        {f.events.length ? f.events.join(". ") + "." : <span className="text-muted-foreground">Steady: {f.served} req/s served.</span>}
      </div>
      <dl className="mt-2 grid grid-cols-2 gap-2 text-sm">
        <Stat label="Hit by the bug" value={num(bad)} tone={bad > 0 ? "failure" : undefined} />
        <Stat label="Dropped" value={num(dropped)} sub={downtime ? `${downtime}s down` : undefined} tone={dropped > 0 ? "failure" : undefined} />
        <Stat label="Peak extra instances" value={`+${extra}`} sub={extra ? `${num(summary.extraInstanceSeconds)} instance-s in all` : undefined} />
        <Stat label="All traffic on v2" value={completed !== null ? `at ${completed}s` : "—"} tone={completed !== null ? "success" : undefined} />
        <Stat
          label="Bug detected"
          value={detected !== null ? `at ${detected}s` : "—"}
          sub={detected !== null ? (summary.detectedBy === "gate" ? "canary gate" : "alert") : undefined}
        />
        <Stat
          label="v2 out of traffic"
          value={cleared !== null ? `at ${cleared}s` : "—"}
          sub={cleared !== null && summary.rollbackAtS !== null ? `took ${cleared - summary.rollbackAtS}s` : undefined}
          tone={cleared !== null ? "success" : undefined}
        />
      </dl>
    </SimFrame>
  );
}

function Stat({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: "success" | "failure" }) {
  return (
    <div className="rounded-lg bg-muted px-2.5 py-1">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="leading-5">
        <span className={cn("font-medium tabular-nums", tone === "success" && "text-flow-success", tone === "failure" && "text-flow-failure")}>{value}</span>
        {sub && <span className="text-xs text-muted-foreground"> · {sub}</span>}
      </dd>
    </div>
  );
}

function TrafficBar({ frame }: { frame: Frame }) {
  const servedShare = frame.served / DEMAND;
  const v2 = servedShare * frame.share;
  const v1 = servedShare - v2;
  const drop = 1 - servedShare;
  return (
    <div className="mt-3">
      <p className="flex flex-wrap justify-between gap-x-2 text-xs text-muted-foreground">
        <span>Load balancer · {DEMAND} req/s</span>
        <span className="tabular-nums">
          v1 {pct(v1)} · v2 {pct(v2)}
          {drop > 0 && <span className="text-flow-failure"> · dropped {pct(drop)}</span>}
        </span>
      </p>
      <div aria-hidden className="mt-1 flex h-3 overflow-hidden rounded-full bg-muted">
        <span className="transition-[width] duration-300 motion-reduce:transition-none" style={{ width: pct(v1), backgroundColor: V1 }} />
        <span className="transition-[width] duration-300 motion-reduce:transition-none" style={{ width: pct(v2), backgroundColor: V2 }} />
        <span className="bg-flow-failure/70 transition-[width] duration-300 motion-reduce:transition-none" style={{ width: pct(drop) }} />
      </div>
    </div>
  );
}

function PodGrid({ frame }: { frame: Frame }) {
  const slots = Array.from({ length: SLOTS }, (_, i) => frame.pods[i]);
  return (
    <div className="mt-3">
      <div aria-hidden className="grid grid-cols-8 gap-1">
        {slots.map((pod, i) => {
          if (!pod) return <span key={i} className="h-6 rounded border border-dashed border-border/60" />;
          const ready = pod.readyAt <= frame.tick;
          return (
            <span
              key={i}
              className={cn("flex h-6 items-center justify-center rounded border-2 font-mono text-[10px] font-medium", ready ? "text-background" : "border-dashed")}
              style={ready ? { backgroundColor: colourOf(pod.version), borderColor: colourOf(pod.version) } : { borderColor: colourOf(pod.version), color: colourOf(pod.version) }}
            >
              v{pod.version}
            </span>
          );
        })}
      </div>
      <p className="mt-1 text-xs text-muted-foreground tabular-nums">
        Ready: v1 {frame.v1Ready} · v2 {frame.v2Ready}
        {frame.v1Starting + frame.v2Starting ? ` · starting ${frame.v1Starting + frame.v2Starting}` : ""} · {frame.pods.length} instances
      </p>
    </div>
  );
}

function Timeline({ frames, step, onPick }: { frames: Frame[]; step: number; onPick: (s: number) => void }) {
  return (
    <div className="mt-3">
      <div className="flex h-16 items-end gap-px border-b">
        {frames.map((fr, i) => {
          const v1 = fr.pods.filter((p) => p.version === 1).length;
          const v2 = fr.pods.length - v1;
          return (
            <button
              key={fr.tick}
              type="button"
              tabIndex={-1}
              aria-hidden
              onClick={() => onPick(i)}
              className={cn("relative flex h-full flex-1 flex-col justify-end", i === step && "bg-muted ring-1 ring-foreground", i > step && "opacity-35")}
            >
              {fr.bad > 0 && <span className="absolute inset-x-0 top-0 h-1.5 bg-flow-failure" />}
              {fr.dropped > 0 && <span className="absolute inset-x-0 top-2 h-1 bg-flow-failure/50" />}
              <span style={{ height: (v2 / SLOTS) * 75 + "%", backgroundColor: V2 }} />
              <span style={{ height: (v1 / SLOTS) * 75 + "%", backgroundColor: V1 }} />
            </button>
          );
        })}
      </div>
      <Legend
        className="mt-1.5"
        items={[
          { label: "v1", colour: V1, shape: "square" },
          { label: "v2", colour: V2, shape: "square" },
          { label: "bug hits", colour: "var(--flow-failure)", shape: "square" },
          { label: "starting", colour: "var(--muted-foreground)", shape: "ring" },
          { label: "dropped", colour: "color-mix(in oklab, var(--flow-failure) 50%, transparent)", shape: "square" },
        ]}
      />
    </div>
  );
}

/** How often a two-request user session crosses versions, for any v2 share. */
export function MixedVersionCurve() {
  const [p, setP] = useState(50);
  const share = p / 100;
  const W = 300;
  const H = 110;
  const points = Array.from({ length: 51 }, (_, i) => {
    const x = i / 50;
    return `${(x * W).toFixed(1)},${(H - mixedFailureRate(x) * 2 * (H - 10)).toFixed(1)}`;
  }).join(" ");
  const marks = [
    { at: 0, label: "0% (all v1)" },
    { at: 0.5, label: "50%" },
    { at: 1, label: "100% (all v2)" },
  ];
  return (
    <SimFrame label="Two versions at once" meta={`v2 share ${p}%`}
      footnote="Model: a user's write lands on one version and the next read on another at random. If v1 can't read v2's format (or the reverse), the pair fails.">
      <svg viewBox={`-10 -6 ${W + 20} ${H + 26}`} className="mt-3 w-full" role="img"
        aria-label={`At ${p}% on v2, ${pct(mixedFailureRate(share))} of sessions cross versions`}>
        <line x1={0} y1={H} x2={W} y2={H} className="stroke-border" />
        <polyline points={points} fill="none" stroke="var(--flow-failure)" strokeWidth={2} />
        {marks.map((m) => (
          <text key={m.label} x={m.at * W} y={H + 14} textAnchor={m.at === 0 ? "start" : m.at === 1 ? "end" : "middle"} className="fill-muted-foreground text-[9px]">
            {m.label}
          </text>
        ))}
        <circle cx={share * W} cy={H - mixedFailureRate(share) * 2 * (H - 10)} r={5} fill="var(--flow-failure)" />
      </svg>
      <label className="mt-2 block text-xs">
        Share of traffic on v2 · {p}%
        <input type="range" min={0} max={100} value={p} onChange={(e) => setP(Number(e.target.value))} className="mt-1 block w-full accent-flow-primary" />
      </label>
      <p className="mt-2 text-sm" aria-live="polite">
        <strong className="text-flow-failure">{pct(mixedFailureRate(share))}</strong> of sessions touch both versions = 2 × {share.toFixed(2)} × {(1 - share).toFixed(2)}
      </p>
    </SimFrame>
  );
}

type Phase = { title: string; columns: { name: string; state: "live" | "new" | "gone" }[]; v1: boolean; rollback: string; note: string };
const PHASES: Phase[] = [
  {
    title: "Start",
    columns: [{ name: "full_name", state: "live" }],
    v1: true,
    rollback: "n/a",
    note: "v1 reads and writes full_name. v2 wants first_name and last_name.",
  },
  {
    title: "1. Expand",
    columns: [{ name: "full_name", state: "live" }, { name: "first_name NULL", state: "new" }, { name: "last_name NULL", state: "new" }],
    v1: true,
    rollback: "safe",
    note: "Add the new columns as nullable. v1 ignores them, so this migration ships before any code.",
  },
  {
    title: "2. Deploy v2 (dual write)",
    columns: [{ name: "full_name", state: "live" }, { name: "first_name", state: "live" }, { name: "last_name", state: "live" }],
    v1: true,
    rollback: "safe",
    note: "v2 writes both shapes and reads the new columns, falling back to full_name. v1 and v2 can serve side by side.",
  },
  {
    title: "3. Migrate",
    columns: [{ name: "full_name", state: "live" }, { name: "first_name", state: "live" }, { name: "last_name", state: "live" }],
    v1: true,
    rollback: "safe",
    note: "Backfill old rows in batches. Once every row has the new columns and no v1 is left, stop reading full_name.",
  },
  {
    title: "4. Contract",
    columns: [{ name: "full_name", state: "gone" }, { name: "first_name", state: "live" }, { name: "last_name", state: "live" }],
    v1: false,
    rollback: "roll forward only",
    note: "Drop full_name in a later release. From here v1 can't run, so do it only when you no longer need to go back.",
  },
];

/** Expand and contract, one phase at a time: which versions still work against the schema. */
export function ExpandContract() {
  const ref = useRef<HTMLDivElement>(null);
  const player = useStepPlayer(PHASES.length - 1, { target: ref, initialStep: 0, intervalMs: 2600 });
  const phase = PHASES[player.step];
  return (
    <SimFrame ref={ref} label="Expand and contract a column" meta={phase.title} controls={<StepPlayer player={player} label="Phase" />}>
      <div className="mt-3 flex flex-wrap gap-1.5 font-mono text-xs">
        {phase.columns.map((c) => (
          <span key={c.name} className={cn("rounded border px-2 py-1",
            c.state === "new" && "border-flow-side text-flow-side",
            c.state === "gone" && "border-flow-failure text-flow-failure line-through")}>
            {c.name}
          </span>
        ))}
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
        <div className="rounded-lg bg-muted px-2.5 py-1.5">
          <dt className="text-xs text-muted-foreground">v1 still works</dt>
          <dd className={phase.v1 ? "text-flow-success" : "text-flow-failure"}>{phase.v1 ? "yes" : "no"}</dd>
        </div>
        <div className="rounded-lg bg-muted px-2.5 py-1.5">
          <dt className="text-xs text-muted-foreground">Rollback to v1</dt>
          <dd className={phase.rollback === "safe" ? "text-flow-success" : phase.v1 ? "" : "text-flow-failure"}>{phase.rollback}</dd>
        </div>
      </dl>
      <p className="mt-3 min-h-15 text-sm text-pretty" aria-live="polite">{phase.note}</p>
    </SimFrame>
  );
}

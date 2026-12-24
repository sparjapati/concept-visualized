"use client";

import { useRef } from "react";
import { Mail, PenLine, Pause, Play, Power, RotateCcw, ServerCrash, Shuffle, SkipForward, Snail } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Legend } from "@/components/viz/legend";
import { OptionPicker } from "@/components/viz/option-picker";
import { entityColour } from "@/components/viz/palette";
import { fractionToAngle, polarPoint } from "@/components/viz/polar";
import { SimFrame } from "@/components/viz/sim-frame";
import { useSimClock } from "@/hooks/use-sim-clock";
import { useStopOnLeave } from "@/hooks/use-stop-on-leave";
import {
  FD_HISTORY,
  FD_STEP_MS,
  MAX_EVENTS,
  PROCESSES,
  SKEW_MS,
  allInformed,
  currentPhi,
  informedCount,
  inventedOrders,
  verdict,
  type ClockEvent,
  type ClockWorld,
  type DetectorStats,
  type FdWorld,
  type GossipWorld,
  type Verdict,
} from "@/lib/sim/gossip-heartbeats-clocks";
import { cn } from "@/lib/utils";
import type { Mode, SimState } from "./state";
import { useGossipClocks } from "./store";

const W = 360;
const MODE_LABEL: Record<Mode, string> = { gossip: "Gossip", failure: "Failure detection", clocks: "Logical clocks" };
const node = (i: number) => `N${i + 1}`;
const proc = (i: number) => `P${i + 1}`;

/** One cluster, three lenses: spreading a rumour, detecting a failure, ordering events. */
export function GossipSim() {
  const { state, dispatch, simRef } = useGossipClocks();
  const { mode, running } = state;
  const lastFrame = useRef<number | null>(null);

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
    stop: () => {
      lastFrame.current = null;
      dispatch({ type: "setRunning", on: false });
    },
    resume: () => dispatch({ type: "setRunning", on: true }),
  });

  const toggle = () => {
    lastFrame.current = null;
    dispatch({ type: "setRunning", on: !running });
  };

  const meta =
    mode === "gossip"
      ? `round ${state.gossip.round}`
      : mode === "failure"
        ? `t = ${(state.fd.t / 1000).toFixed(1)} s`
        : `${state.clocks.events.length}/${MAX_EVENTS} events`;

  return (
    <SimFrame
      ref={simRef}
      label={MODE_LABEL[mode]}
      meta={meta}
      controls={
        mode === "gossip" ? (
          <GossipControls state={state} running={running} toggle={toggle} />
        ) : mode === "failure" ? (
          <FdControls state={state} running={running} toggle={toggle} />
        ) : (
          <ClockControls state={state} />
        )
      }
      footnote={<Footnote mode={mode} />}
    >
      <div className="mt-3">
        <OptionPicker<Mode>
          label="Mode"
          options={[
            { value: "gossip", label: "Gossip" },
            { value: "failure", label: "Failure detection" },
            { value: "clocks", label: "Clocks" },
          ]}
          value={mode}
          onChange={(m) => {
            lastFrame.current = null;
            dispatch({ type: "mode", mode: m });
          }}
        />
      </div>
      {mode === "gossip" && <GossipView state={state} />}
      {mode === "failure" && <FdView world={state.fd} />}
      {mode === "clocks" && <ClockView world={state.clocks} />}
    </SimFrame>
  );
}

function PlayButtons({ running, toggle, onStep, stepLabel, resetLabel }: { running: boolean; toggle: () => void; onStep?: () => void; stepLabel: string; resetLabel: string }) {
  const { dispatch } = useGossipClocks();
  return (
    <div className="ml-auto flex items-center gap-1">
      <Button variant="outline" size="sm" onClick={toggle}>
        {running ? <Pause aria-hidden /> : <Play aria-hidden />}
        {running ? "Pause" : "Play"}
      </Button>
      {onStep && (
        <Button variant="ghost" size="icon-sm" aria-label={stepLabel} onClick={onStep}>
          <SkipForward aria-hidden />
        </Button>
      )}
      <Button variant="ghost" size="icon-sm" aria-label={resetLabel} onClick={() => dispatch({ type: "reset" })}>
        <RotateCcw aria-hidden />
      </Button>
    </div>
  );
}

function Caption({ children }: { children: React.ReactNode }) {
  return (
    <div className="mt-2 min-h-[3.75rem] rounded-lg bg-muted px-2.5 py-1.5 text-xs leading-5" aria-live="polite">
      {children}
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: "failure" | "side" | "success" }) {
  return (
    <div className="min-w-0 rounded-lg border px-1 py-0.5 text-center">
      <dt className="truncate font-mono text-[9px] tracking-wider text-muted-foreground uppercase">{label}</dt>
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

// ---------------------------------------------------------------------------------------------
// Gossip
// ---------------------------------------------------------------------------------------------

const RING_H = 172;

function ringPoints(n: number, cx: number, cy: number, r: number) {
  return Array.from({ length: n }, (_, i) => polarPoint(cx, cy, r, fractionToAngle(i / n)));
}

function GossipView({ state }: { state: SimState }) {
  const w = state.gossip;
  const n = w.config.n;
  const pts = ringPoints(n, W / 2, RING_H / 2, 70);
  const nodeR = n > 12 ? 11 : 13;
  const done = allInformed(w);
  const log2 = Math.log2(n);
  const last = w.history.at(-1)!;
  const prev = w.history.at(-2) ?? 1;
  const useful = w.contacts.filter((c) => c.informed !== null).length;

  let text: React.ReactNode =
    "N1 has a rumour. Press Play or step: every round each node contacts random peers, and the informed set roughly multiplies.";
  if (w.round > 0)
    text = done ? (
      <span className="text-flow-success">
        Everyone knows after {w.round} rounds (log₂{n} ≈ {log2.toFixed(1)}; average over 200 seeds {state.gossipAverage.toFixed(1)}).{" "}
        {w.messages} messages in total.
      </span>
    ) : (
      <>
        Round {w.round}: {last - prev} newly informed, {w.contacts.length - useful} of {w.contacts.length} contacts wasted on nodes that
        already knew{w.config.style === "push" ? " (push slows down at the end)" : ""}.
      </>
    );

  return (
    <>
      <svg viewBox={`0 0 ${W} ${RING_H}`} className="mt-2 w-full" role="img" aria-label={`${informedCount(w)} of ${n} nodes informed after round ${w.round}`}>
        {w.contacts.map((c, k) => {
          const [x1, y1] = pts[c.from];
          const [x2, y2] = pts[c.to];
          const hit = c.informed !== null;
          return (
            <line
              key={k}
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              stroke={hit ? "var(--flow-success)" : "var(--muted-foreground)"}
              strokeWidth={hit ? 1.75 : 0.75}
              strokeDasharray={hit ? undefined : "2 3"}
              opacity={hit ? 0.9 : 0.5}
            />
          );
        })}
        {pts.map(([x, y], i) => {
          const on = w.informed[i];
          const fresh = w.learnedAt[i] === w.round && w.round > 0;
          return (
            <g key={i}>
              <circle
                cx={x}
                cy={y}
                r={nodeR}
                fill={on ? "color-mix(in oklab, var(--flow-primary) 30%, var(--card))" : "var(--card)"}
                stroke={fresh ? "var(--flow-success)" : on ? "var(--flow-primary)" : "var(--border)"}
                strokeWidth={fresh || i === 0 ? 2.25 : 1.25}
              />
              <text x={x} y={y + 3} textAnchor="middle" className="fill-foreground font-mono text-[9px]">
                {node(i)}
              </text>
            </g>
          );
        })}
        <text x={W / 2} y={RING_H / 2 - 4} textAnchor="middle" className="fill-foreground font-mono text-[18px] tabular-nums">
          {informedCount(w)}/{n}
        </text>
        <text x={W / 2} y={RING_H / 2 + 12} textAnchor="middle" className="fill-muted-foreground font-mono text-[9px]">
          informed
        </text>
      </svg>
      <GossipChart w={w} />
      <dl className="mt-2 grid grid-cols-4 gap-1.5">
        <Stat label="round" value={String(w.round)} />
        <Stat label="log₂ n" value={log2.toFixed(1)} />
        <Stat label="avg rounds" value={state.gossipAverage.toFixed(1)} />
        <Stat label="messages" value={String(w.messages)} />
      </dl>
      <Caption>
        <p>{text}</p>
      </Caption>
    </>
  );
}

const CH = 96;
const PAD_L = 26;
const PAD_B = 16;

/** Informed nodes per round, with log2(n) marked. */
function GossipChart({ w }: { w: GossipWorld }) {
  const n = w.config.n;
  const log2 = Math.log2(n);
  const maxX = Math.max(w.history.length - 1, Math.ceil(log2) + 3, 6);
  const x = (r: number) => PAD_L + (r / maxX) * (W - PAD_L - 8);
  const y = (v: number) => 6 + (1 - v / n) * (CH - PAD_B - 6);
  const path = w.history.map((v, r) => `${r === 0 ? "M" : "L"} ${x(r).toFixed(1)} ${y(v).toFixed(1)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${W} ${CH}`} className="mt-1 w-full" role="img" aria-label={`Informed per round: ${w.history.join(", ")}`}>
      <line x1={PAD_L} x2={W - 8} y1={y(0)} y2={y(0)} stroke="var(--border)" />
      <line x1={PAD_L} x2={W - 8} y1={y(n)} y2={y(n)} stroke="var(--border)" strokeDasharray="2 3" />
      <text x={PAD_L - 4} y={y(n) + 3} textAnchor="end" className="fill-muted-foreground font-mono text-[8px]">
        {n}
      </text>
      <text x={PAD_L - 4} y={y(0) + 3} textAnchor="end" className="fill-muted-foreground font-mono text-[8px]">
        0
      </text>
      <line x1={x(log2)} x2={x(log2)} y1={y(n)} y2={y(0)} stroke="var(--flow-side)" strokeDasharray="3 3" />
      <text x={x(log2) + 3} y={y(n) + 10} className="fill-flow-side font-mono text-[8px]">
        log₂{n}
      </text>
      {Array.from({ length: maxX + 1 }, (_, r) => (
        <text key={r} x={x(r)} y={CH - 4} textAnchor="middle" className="fill-muted-foreground font-mono text-[8px]">
          {r}
        </text>
      ))}
      <path d={path} fill="none" stroke="var(--flow-primary)" strokeWidth={2} />
      {w.history.map((v, r) => (
        <circle key={r} cx={x(r)} cy={y(v)} r={2.5} fill="var(--flow-primary)" />
      ))}
    </svg>
  );
}

function GossipControls({ state, running, toggle }: { state: SimState; running: boolean; toggle: () => void }) {
  const { dispatch } = useGossipClocks();
  const s = state.gossipSettings;
  return (
    <>
      <div className="flex flex-wrap items-end gap-x-4 gap-y-2">
        <OptionPicker
          label="Nodes"
          options={[
            { value: "8", label: "8" },
            { value: "12", label: "12" },
            { value: "16", label: "16" },
          ]}
          value={String(s.n)}
          onChange={(v) => dispatch({ type: "gossip", patch: { n: Number(v) as 8 | 12 | 16 } })}
        />
        <OptionPicker
          label="Fanout"
          options={[
            { value: "1", label: "1" },
            { value: "2", label: "2" },
            { value: "3", label: "3" },
          ]}
          value={String(s.fanout)}
          onChange={(v) => dispatch({ type: "gossip", patch: { fanout: Number(v) as 1 | 2 | 3 } })}
        />
        <OptionPicker
          label="Style"
          options={[
            { value: "push", label: "Push" },
            { value: "pull", label: "Pull" },
            { value: "pushpull", label: "Push-pull" },
          ]}
          value={s.style}
          onChange={(v) => dispatch({ type: "gossip", patch: { style: v } })}
        />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="sm" onClick={() => dispatch({ type: "reseed" })}>
          <Shuffle aria-hidden />
          New seed
        </Button>
        <PlayButtons
          running={running}
          toggle={toggle}
          onStep={allInformed(state.gossip) ? undefined : () => dispatch({ type: "step" })}
          stepLabel="Play one round"
          resetLabel="Restart the rumour"
        />
      </div>
    </>
  );
}

// ---------------------------------------------------------------------------------------------
// Failure detection
// ---------------------------------------------------------------------------------------------

const FD_RING_H = 96;
const OBSERVER = 0;
const MONITORED = 4;
const FD_NODES = 8;
const PHI_MAX = 12;

function FdView({ world }: { world: FdWorld }) {
  const pts = ringPoints(FD_NODES, W / 2, FD_RING_H / 2, 38);
  const down = world.crashedAt !== null;
  const paused = world.pausedUntil !== null;
  const [ox, oy] = pts[OBSERVER];
  const [mx, my] = pts[MONITORED];
  const phi = currentPhi(world);
  const last = world.log.at(-1);
  const fresh = last && world.t - last.t <= 4000;
  const tone = { success: "text-flow-success", failure: "text-flow-failure", side: "text-flow-side", neutral: "" } as const;

  return (
    <>
      <svg viewBox={`0 0 ${W} ${FD_RING_H}`} className="mt-2 w-full" role="img" aria-label={`${node(MONITORED)} sends heartbeats to ${node(OBSERVER)}; ${down ? "crashed" : paused ? "paused by GC" : "alive"}`}>
        <line x1={mx} y1={my} x2={ox} y2={oy} stroke="var(--border)" />
        {world.inflight.map(([seq, sent, at]) => {
          const f = Math.min(1, Math.max(0, (world.t - sent) / Math.max(1, at - sent)));
          return <circle key={seq} cx={mx + (ox - mx) * f} cy={my + (oy - my) * f} r={3.5} fill="var(--flow-primary)" />;
        })}
        {pts.map(([x, y], i) => {
          const isM = i === MONITORED;
          const isO = i === OBSERVER;
          const stroke = isM ? (down ? "var(--flow-failure)" : paused ? "var(--flow-side)" : "var(--flow-primary)") : isO ? "var(--foreground)" : "var(--border)";
          return (
            <g key={i} opacity={isM || isO ? 1 : 0.45}>
              <circle cx={x} cy={y} r={10} fill="var(--card)" stroke={stroke} strokeWidth={isM || isO ? 2 : 1} strokeDasharray={isM && paused ? "3 2" : undefined} />
              <text x={x} y={y + 3} textAnchor="middle" className="fill-foreground font-mono text-[8px]">
                {node(i)}
              </text>
            </g>
          );
        })}
        <text x={ox + 16} y={oy + 3} className="fill-muted-foreground font-mono text-[9px]">
          observer
        </text>
        <text x={mx + 16} y={my + 3} className={cn("font-mono text-[9px]", down ? "fill-flow-failure" : paused ? "fill-flow-side" : "fill-muted-foreground")}>
          {down ? "crashed" : paused ? "GC pause" : "monitored"}
        </text>
      </svg>
      <PhiChart world={world} />
      <dl className="mt-2 grid grid-cols-2 gap-1.5">
        <DetectorCard title={`Timeout ${world.config.timeoutMs / 1000} s`} stats={world.fixed} now={`${((world.t - world.lastArrival) / 1000).toFixed(1)} s silent`} />
        <DetectorCard title={`Phi accrual (≥ ${world.config.threshold})`} stats={world.phi} now={`φ = ${phi > 99 ? ">99" : phi.toFixed(1)}`} />
      </dl>
      <Caption>
        <p className={fresh && last ? tone[last.tone] : undefined}>
          {fresh && last
            ? last.text
            : world.samples.length === 0
              ? "N5 sends a heartbeat every second. Press Play, then pause it with GC or crash it, and watch both detectors."
              : down
                ? "No heartbeats: silence grows, and so does phi."
                : "Heartbeats arriving. Phi stays low while each gap looks like the gaps seen before."}
        </p>
      </Caption>
    </>
  );
}

function DetectorCard({ title, stats, now }: { title: string; stats: DetectorStats; now: string }) {
  return (
    <div className={cn("min-w-0 rounded-lg border px-2 py-1 text-xs", stats.suspect && "border-flow-failure")}>
      <dt className="truncate font-medium">{title}</dt>
      <dd className="font-mono text-[11px] tabular-nums">
        <span className={stats.suspect ? "text-flow-failure" : "text-flow-success"}>{stats.suspect ? "SUSPECT" : "trusted"}</span>
        <span className="text-muted-foreground"> · {now}</span>
      </dd>
      <dd className="font-mono text-[11px] text-muted-foreground tabular-nums">
        false +: <span className={stats.falsePositives ? "text-flow-failure" : undefined}>{stats.falsePositives}</span> · detect:{" "}
        {stats.detectedAfterMs === null ? "–" : `${(stats.detectedAfterMs / 1000).toFixed(1)} s`}
      </dd>
    </div>
  );
}

const PH = 140;
const PB = 14;

/** Phi over the last 24 s, the threshold, heartbeat arrivals, and when the fixed timeout suspects. */
function PhiChart({ world }: { world: FdWorld }) {
  const span = FD_HISTORY * FD_STEP_MS;
  const t0 = world.t - span;
  const x = (t: number) => PAD_L + ((t - t0) / span) * (W - PAD_L - 6);
  const y = (phi: number) => 4 + (1 - Math.min(phi, PHI_MAX) / PHI_MAX) * (PH - PB - 14);
  const s = world.samples;
  const path = s.map((p, i) => `${i === 0 ? "M" : "L"} ${x(p.t).toFixed(1)} ${y(p.phi).toFixed(1)}`).join(" ");
  const bandY = PH - PB - 8;
  return (
    <svg viewBox={`0 0 ${W} ${PH}`} className="mt-1 w-full" role="img" aria-label={`Phi now ${currentPhi(world).toFixed(1)}, threshold ${world.config.threshold}`}>
      {s.map((p) => (p.down ? <rect key={p.t} x={x(p.t - FD_STEP_MS)} y={4} width={x(p.t) - x(p.t - FD_STEP_MS) + 0.3} height={bandY - 4} fill="var(--muted)" /> : null))}
      {[0, 4, 8, 12].map((v) => (
        <text key={v} x={PAD_L - 4} y={y(v) + 3} textAnchor="end" className="fill-muted-foreground font-mono text-[8px]">
          {v}
        </text>
      ))}
      <line x1={PAD_L} x2={W - 6} y1={y(0)} y2={y(0)} stroke="var(--border)" />
      <line x1={PAD_L} x2={W - 6} y1={y(world.config.threshold)} y2={y(world.config.threshold)} stroke="var(--flow-failure)" strokeDasharray="4 3" />
      <text x={W - 8} y={y(world.config.threshold) - 3} textAnchor="end" className="fill-flow-failure font-mono text-[8px]">
        threshold
      </text>
      <path d={path} fill="none" stroke="var(--flow-primary)" strokeWidth={1.75} />
      {/* The fixed timeout's verdict as a strip under the plot. */}
      {s.map((p) =>
        p.fixedSuspect ? <rect key={`f${p.t}`} x={x(p.t - FD_STEP_MS)} y={bandY} width={x(p.t) - x(p.t - FD_STEP_MS) + 0.3} height={5} fill="var(--flow-side)" /> : null,
      )}
      <text x={2} y={bandY + 5} className="fill-muted-foreground font-mono text-[7px]">
        t/o
      </text>
      {world.arrivals.map((a) => (
        <line key={a} x1={x(a)} x2={x(a)} y1={PH - PB + 1} y2={PH - PB + 7} stroke="var(--flow-primary)" />
      ))}
      <text x={PAD_L} y={PH - 1} className="fill-muted-foreground font-mono text-[8px]">
        −24 s · ticks = heartbeats arriving
      </text>
      <text x={W - 6} y={PH - 1} textAnchor="end" className="fill-muted-foreground font-mono text-[8px]">
        now
      </text>
    </svg>
  );
}

function FdControls({ state, running, toggle }: { state: SimState; running: boolean; toggle: () => void }) {
  const { dispatch } = useGossipClocks();
  const s = state.fdSettings;
  const down = state.fd.crashedAt !== null;
  return (
    <>
      <div className="flex flex-wrap items-end gap-x-4 gap-y-2">
        <OptionPicker
          label="Network"
          options={[
            { value: "calm", label: "Calm" },
            { value: "jittery", label: "Jittery" },
          ]}
          value={s.network}
          onChange={(v) => dispatch({ type: "fd", patch: { network: v } })}
        />
        <OptionPicker
          label="Fixed timeout"
          options={[
            { value: "2000", label: "2 s" },
            { value: "5000", label: "5 s" },
          ]}
          value={String(s.timeoutMs)}
          onChange={(v) => dispatch({ type: "fd", patch: { timeoutMs: v === "2000" ? 2000 : 5000 } })}
        />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="sm" disabled={down || state.fd.pausedUntil !== null} onClick={() => dispatch({ type: "gc" })}>
          <Snail aria-hidden />
          GC pause
        </Button>
        <Button variant="outline" size="sm" onClick={() => dispatch({ type: "toggleCrash" })}>
          {down ? <Power aria-hidden /> : <ServerCrash aria-hidden />}
          {down ? "Restart N5" : "Crash N5"}
        </Button>
        <PlayButtons running={running} toggle={toggle} onStep={() => dispatch({ type: "step" })} stepLabel="Advance one second" resetLabel="Reset the detectors" />
      </div>
    </>
  );
}

// ---------------------------------------------------------------------------------------------
// Clocks
// ---------------------------------------------------------------------------------------------

const CK_H = 132;
const ROW_Y = [26, 66, 106];
const X0 = 58;
const X1 = W - 10;
const evX = (id: number) => X0 + (id / (MAX_EVENTS - 1)) * (X1 - X0);
const skewLabel = (p: number) => (SKEW_MS[p] === 0 ? "" : `${SKEW_MS[p] > 0 ? "+" : "−"}${Math.abs(SKEW_MS[p])}ms`);

function ClockView({ world }: { world: ClockWorld }) {
  const { dispatch } = useGossipClocks();
  const [sa, sb] = world.selected;
  const v = sa !== undefined && sb !== undefined ? verdict(world, Math.min(sa, sb), Math.max(sa, sb)) : null;
  const byId = (id: number) => world.events[id];
  return (
    <>
      <svg viewBox={`0 0 ${W} ${CK_H}`} className="mt-2 w-full" role="group" aria-label="Space-time diagram: one line per process, time to the right">
        <defs>
          <marker id="gc-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M0 0 L8 4 L0 8 z" fill="var(--muted-foreground)" />
          </marker>
        </defs>
        {ROW_Y.map((y, p) => (
          <g key={p}>
            <line x1={X0 - 10} x2={X1} y1={y} y2={y} stroke="var(--border)" />
            <text x={4} y={y + 3} className="font-mono text-[10px] font-medium" fill={entityColour(p)}>
              {proc(p)}
            </text>
            <text x={4} y={y + 14} className="fill-muted-foreground font-mono text-[7px]">
              {skewLabel(p) ? `clock ${skewLabel(p)}` : "clock ok"}
            </text>
          </g>
        ))}
        {world.events
          .filter((e) => e.kind === "recv")
          .map((r) => {
            const s = byId(r.sendId!);
            return (
              <line
                key={`m${r.id}`}
                x1={evX(s.id)}
                y1={ROW_Y[s.proc]}
                x2={evX(r.id)}
                y2={ROW_Y[r.proc] + (r.proc > s.proc ? -8 : 8)}
                stroke="var(--muted-foreground)"
                strokeWidth={1}
                markerEnd="url(#gc-arrow)"
              />
            );
          })}
        {world.pending.map((m) => {
          const s = byId(m.sendId);
          const ty = ROW_Y[m.to];
          return (
            <line
              key={`p${m.msg}`}
              x1={evX(s.id)}
              y1={ROW_Y[s.proc]}
              x2={evX(s.id) + 14}
              y2={ROW_Y[s.proc] + (ty - ROW_Y[s.proc]) * 0.45}
              stroke="var(--flow-side)"
              strokeDasharray="2 2"
              markerEnd="url(#gc-arrow)"
            />
          );
        })}
        {world.events.map((e) => (
          <EventDot key={e.id} e={e} selected={world.selected.includes(e.id)} onSelect={() => dispatch({ type: "select", id: e.id })} />
        ))}
      </svg>
      <VerdictPanel v={v} />
      <p className="mt-1.5 font-mono text-[10px] text-muted-foreground">
        Concurrent pairs that Lamport puts in an order: <span className="text-flow-side">{inventedOrders(world)}</span>
      </p>
    </>
  );
}

function EventDot({ e, selected, onSelect }: { e: ClockEvent; selected: boolean; onSelect: () => void }) {
  const x = evX(e.id);
  const y = ROW_Y[e.proc];
  return (
    <g
      role="button"
      tabIndex={0}
      aria-pressed={selected}
      aria-label={`Event ${e.label} on ${proc(e.proc)}, ${e.kind}, Lamport ${e.lamport}, vector [${e.vc.join(", ")}]`}
      className="cursor-pointer outline-none [&:focus-visible>circle.focus]:stroke-ring"
      onClick={onSelect}
      onKeyDown={(ev) => {
        if (ev.key === "Enter" || ev.key === " ") {
          ev.preventDefault();
          onSelect();
        }
      }}
    >
      <circle className="focus" cx={x} cy={y} r={10} fill="transparent" stroke={selected ? "var(--ring)" : "transparent"} strokeWidth={2} />
      <circle cx={x} cy={y} r={7} fill={e.kind === "local" ? entityColour(e.proc) : "var(--card)"} stroke={entityColour(e.proc)} strokeWidth={1.5} />
      <text x={x} y={y + 3} textAnchor="middle" className={cn("font-mono text-[8px] font-medium", e.kind === "local" ? "fill-background" : "fill-foreground")}>
        {e.label}
      </text>
      <text x={x} y={y - 10} textAnchor="middle" className="fill-muted-foreground font-mono text-[7px]">
        {e.lamport}
      </text>
    </g>
  );
}

const fmtWall = (ms: number) => `${ms < 0 ? "−" : ""}${(Math.abs(ms) / 1000).toFixed(2)}s`;

function VerdictPanel({ v }: { v: Verdict | null }) {
  if (!v)
    return (
      <div className="mt-2 flex min-h-[9.5rem] items-center rounded-lg border border-dashed px-3 text-xs text-muted-foreground">
        Add events with the buttons below, or click two events to compare them. Small numbers above each dot are Lamport timestamps.
      </div>
    );
  const { a, b } = v;
  const truth =
    v.relation === "concurrent" ? `${a.label} ∥ ${b.label} concurrent` : v.relation === "before" ? `${a.label} → ${b.label}` : `${b.label} → ${a.label}`;
  const first = (k: "a" | "b") => (k === "a" ? a.label : b.label);
  const lamportNote = !v.lamportAmbiguous
    ? "same process: order known"
    : a.lamport === b.lamport
      ? "equal: so concurrent (ties broken by process id)"
      : `${first(v.lamportFirst)} first, but causal or concurrent? can’t tell`;
  const vcNote = v.relation === "concurrent" ? "neither ≤ the other: concurrent" : `every entry ≤: ${truth}`;
  const wallNote =
    v.wallFirst === "tie"
      ? "tie"
      : v.relation === "concurrent"
        ? `LWW keeps ${v.wallFirst === "a" ? b.label : a.label}, drops the other`
        : v.wallWrong
          ? `says ${first(v.wallFirst)} first: wrong`
          : `${first(v.wallFirst)} first: right this time`;
  const rows: { name: string; va: string; vb: string; note: string; tone?: "success" | "failure" | "side" }[] = [
    { name: "Lamport", va: String(a.lamport), vb: String(b.lamport), note: lamportNote, tone: v.lamportAmbiguous && a.lamport !== b.lamport ? "side" : undefined },
    { name: "Vector", va: `[${a.vc.join(",")}]`, vb: `[${b.vc.join(",")}]`, note: vcNote, tone: "success" },
    {
      name: "Wall clock",
      va: fmtWall(a.wallMs),
      vb: fmtWall(b.wallMs),
      note: wallNote,
      tone: v.wallWrong || v.relation === "concurrent" ? "failure" : undefined,
    },
    { name: "HLC", va: `${a.hlc.l}.${a.hlc.c}`, vb: `${b.hlc.l}.${b.hlc.c}`, note: v.relation === "concurrent" ? `${first(v.hlcFirst)} first (close to wall time)` : "consistent with causality", tone: v.relation === "concurrent" ? undefined : "success" },
  ];
  return (
    <div className="mt-2 min-h-[9.5rem] rounded-lg border px-2.5 py-1.5 text-xs">
      <p className="font-medium">
        {a.label} ({proc(a.proc)}) vs {b.label} ({proc(b.proc)}):{" "}
        <span className={v.relation === "concurrent" ? "text-flow-side" : "text-flow-success"}>{truth}</span>
      </p>
      <table className="mt-1 w-full table-fixed font-mono text-[10px]">
        <tbody>
          {rows.map((r) => (
            <tr key={r.name} className="align-top">
              <th scope="row" className="w-[4.5rem] py-0.5 text-left font-normal text-muted-foreground">
                {r.name}
              </th>
              <td className="w-[7.5rem] py-0.5 break-all">
                {r.va} · {r.vb}
              </td>
              <td
                className={cn(
                  "py-0.5 font-sans text-[11px] leading-4",
                  r.tone === "success" && "text-flow-success",
                  r.tone === "failure" && "text-flow-failure",
                  r.tone === "side" && "text-flow-side",
                )}
              >
                {r.note}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ClockControls({ state }: { state: SimState }) {
  const { dispatch } = useGossipClocks();
  const p = state.clockProc;
  const w = state.clocks;
  const full = w.events.length >= MAX_EVENTS;
  const others = Array.from({ length: PROCESSES }, (_, i) => i).filter((i) => i !== p);
  return (
    <>
      <div className="flex flex-wrap items-end gap-x-3 gap-y-2">
        <OptionPicker
          label="Acting process"
          options={Array.from({ length: PROCESSES }, (_, i) => ({ value: String(i), label: proc(i) }))}
          value={String(p)}
          onChange={(v) => dispatch({ type: "clockProc", proc: Number(v) })}
        />
        <div className="flex flex-wrap items-center gap-1.5">
          <Button variant="outline" size="sm" disabled={full} onClick={() => dispatch({ type: "local" })}>
            <PenLine aria-hidden />
            Write
          </Button>
          {others.map((to) => (
            <Button key={to} variant="outline" size="sm" disabled={full} onClick={() => dispatch({ type: "send", to })}>
              <Mail aria-hidden />→ {proc(to)}
            </Button>
          ))}
          <Button variant="ghost" size="icon-sm" aria-label="Clear all events" onClick={() => dispatch({ type: "reset" })}>
            <RotateCcw aria-hidden />
          </Button>
        </div>
      </div>
      <div className="flex min-h-8 flex-wrap items-center gap-1.5 text-xs">
        <span className="text-muted-foreground">In flight:</span>
        {w.pending.length === 0 && <span className="text-muted-foreground">none</span>}
        {w.pending.map((m) => (
          <Button key={m.msg} variant="outline" size="sm" disabled={full} onClick={() => dispatch({ type: "deliver", msg: m.msg })}>
            Deliver {w.events[m.sendId].label} → {proc(m.to)}
          </Button>
        ))}
      </div>
    </>
  );
}

function Footnote({ mode }: { mode: Mode }) {
  if (mode === "gossip")
    return (
      <>
        <Legend
          items={[
            { label: "informed", colour: "var(--flow-primary)" },
            { label: "contact that informed", colour: "var(--flow-success)" },
            { label: "wasted contact", colour: "var(--muted-foreground)" },
          ]}
        />
        <p className="mt-1.5">Synchronous rounds, seeded random peers. Push: only informed nodes send.</p>
      </>
    );
  if (mode === "failure")
    return (
      <p>
        Heartbeat every 1 s; phi uses a normal distribution over the last 50 gaps (min σ 100 ms), threshold 8 as in Cassandra and Akka.
        Network delays, the 3 s GC pause and the 50-gap window are illustrative. Grey: node down. Orange strip: fixed timeout suspects.
      </p>
    );
  return (
    <p>
      Filled dot: local write; hollow: send or receive. Wall clocks are skewed (illustrative: P2 −250 ms, P3 +40 ms); 100 ms of true time
      passes per action. HLC shown as l.c (ms.counter).
    </p>
  );
}

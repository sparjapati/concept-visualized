"use client";

import { useId } from "react";
import { Clock, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { OptionPicker } from "@/components/viz/option-picker";
import { entityColour } from "@/components/viz/palette";
import { SimFrame } from "@/components/viz/sim-frame";
import { StepPlayer } from "@/components/viz/step-player";
import { useFramePlayer } from "@/components/viz/use-frame-player";
import { EDGES, SCENARIOS, availableMoves, dump, type Sim, type ThreadState } from "@/lib/sim/java-threads";
import { cn } from "@/lib/utils";
import type { Variant } from "./state";
import { useThreads } from "./store";

const STEP_MS = 1800;

const SCENARIO_OPTIONS: { value: Variant; label: string }[] = [
  { value: "free", label: "Your moves (all NEW)" },
  ...SCENARIOS.map((s) => ({ value: s.id, label: s.label })),
];

/** Three threads and one monitor, each thread's Thread.State computed from the calls it makes. */
export function ThreadsSim() {
  const store = useThreads();
  const { state, dispatch, simRef } = store;
  const player = useFramePlayer(store, state.frames.length - 1, STEP_MS);
  const sim = state.frames[player.step];
  const actor = state.actor;
  const moves = availableMoves(sim, actor);
  const own = moves.filter((m) => m.by === "thread");
  const main = moves.filter((m) => m.by === "main");

  const controls = (
    <>
      <div className="space-y-2">
        <OptionPicker
          label="Scenario"
          options={SCENARIO_OPTIONS}
          value={state.variant}
          onChange={(v) => dispatch({ type: "setVariant", variant: v, play: v !== "free" })}
        />
        <StepPlayer player={player} label={state.variant === "free" ? "Move" : "Step"} />
      </div>
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Thread making the calls">
          <span className="mr-1 text-xs font-medium">Calls by</span>
          {sim.threads.map((t) => (
            <Button
              key={t.id}
              variant={actor === t.id ? "secondary" : "ghost"}
              size="xs"
              aria-pressed={actor === t.id}
              onClick={() => dispatch({ type: "setActor", actor: t.id })}
              className={cn(actor === t.id && "ring-1 ring-ring")}
            >
              <Chip index={t.id} />
              {t.name}
            </Button>
          ))}
        </div>
        <div className="flex min-h-6 flex-wrap gap-1">
          {own.length === 0 ? (
            <span className="text-xs leading-6 text-muted-foreground">
              {sim.threads[actor].name} is {sim.threads[actor].state}: it can’t run code until something wakes it.
            </span>
          ) : (
            own.map((m) => (
              <Button key={m.id} variant="outline" size="xs" onClick={() => dispatch({ type: "act", action: m.action })} className="font-mono">
                {m.label}
              </Button>
            ))
          )}
        </div>
        <div className="flex flex-wrap items-center gap-1">
          {main.length > 0 && <span className="mr-1 text-xs text-muted-foreground">main calls</span>}
          {main.map((m) => (
            <Button key={m.id} variant="outline" size="xs" onClick={() => dispatch({ type: "act", action: m.action })} className="font-mono">
              {m.id === "interrupt" ? `${sim.threads[actor].name}.interrupt()` : `unpark(${sim.threads[actor].name})`}
            </Button>
          ))}
          <span className="ml-auto flex gap-1">
            <Button variant="outline" size="xs" onClick={() => dispatch({ type: "act", action: { type: "advance", seconds: 1 } })}>
              <Clock aria-hidden />
              +1 s
            </Button>
            <Button variant="ghost" size="icon-xs" aria-label="Reset: all threads NEW" onClick={() => dispatch({ type: "reset" })}>
              <RotateCcw aria-hidden />
            </Button>
          </span>
        </div>
      </div>
    </>
  );

  return (
    <SimFrame
      ref={simRef}
      label="Thread states"
      meta={`t = ${sim.time} s`}
      controls={controls}
      footnote="Seconds are illustrative. Where the JVM may pick any thread (notify, a freed monitor), the sim picks the longest waiter. The dump is abridged: native frames, line numbers and most header fields dropped."
    >
      <StateDiagram sim={sim} />
      <MonitorStrip sim={sim} />
      <Caption sim={sim} />
      <Dump sim={sim} />
    </SimFrame>
  );
}

// ---------------------------------------------------------------------------------------------

function Chip({ index, className }: { index: number; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn("inline-flex size-3.5 shrink-0 items-center justify-center rounded-full font-mono text-[9px] leading-none text-white", className)}
      style={{ backgroundColor: entityColour(index) }}
    >
      {index + 1}
    </span>
  );
}

type Box = { x: number; y: number; w: number };
const NODE_H = 36;
const NODES: Record<ThreadState, Box> = {
  BLOCKED: { x: 142, y: 4, w: 96 },
  WAITING: { x: 2, y: 76, w: 94 },
  RUNNABLE: { x: 142, y: 76, w: 96 },
  TIMED_WAITING: { x: 284, y: 76, w: 114 },
  NEW: { x: 40, y: 148, w: 96 },
  TERMINATED: { x: 264, y: 148, w: 96 },
};
const EDGE_PATHS: Record<string, string> = {
  "NEW>RUNNABLE": "M120,148 L163,113",
  "RUNNABLE>TERMINATED": "M217,112 L282,147",
  "RUNNABLE>BLOCKED": "M182,76 L182,41",
  "BLOCKED>RUNNABLE": "M198,40 L198,75",
  "RUNNABLE>WAITING": "M142,88 L97,88",
  "WAITING>RUNNABLE": "M96,100 L141,100",
  "RUNNABLE>TIMED_WAITING": "M238,88 L283,88",
  "TIMED_WAITING>RUNNABLE": "M284,100 L239,100",
  "WAITING>BLOCKED": "M58,76 Q66,22 141,22",
  "TIMED_WAITING>BLOCKED": "M336,76 Q328,22 239,22",
};

/** The six Thread.State values and the allowed transitions; the last move's transitions are highlighted. */
function StateDiagram({ sim }: { sim: Sim }) {
  const id = useId();
  const moved = new Set((sim.event?.transitions ?? []).map((t) => `${t.from}>${t.to}`));
  const landed = new Set((sim.event?.transitions ?? []).map((t) => t.to));
  const summary = sim.threads.map((t) => `${t.name} ${t.state}`).join(", ");
  return (
    <svg viewBox="0 0 400 186" className="mt-3 w-full" role="img" aria-label={`State diagram: ${summary}`}>
      <defs>
        {(["muted", "hot"] as const).map((k) => (
          <marker key={k} id={`${id}-${k}`} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M0,0 L8,4 L0,8 z" fill={k === "hot" ? "var(--flow-primary)" : "var(--muted-foreground)"} />
          </marker>
        ))}
      </defs>
      {EDGES.map((e) => {
        const key = `${e.from}>${e.to}`;
        const hot = moved.has(key);
        return (
          <path
            key={key}
            d={EDGE_PATHS[key]}
            fill="none"
            stroke={hot ? "var(--flow-primary)" : "var(--muted-foreground)"}
            strokeOpacity={hot ? 1 : 0.4}
            strokeWidth={hot ? 2.4 : 1}
            markerEnd={`url(#${id}-${hot ? "hot" : "muted"})`}
          >
            <title>{e.label}</title>
          </path>
        );
      })}
      {(Object.keys(NODES) as ThreadState[]).map((s) => {
        const n = NODES[s];
        const here = sim.threads.filter((t) => t.state === s);
        return (
          <g key={s}>
            <rect
              x={n.x}
              y={n.y}
              width={n.w}
              height={NODE_H}
              rx={8}
              fill={here.length ? "var(--muted)" : "var(--card)"}
              stroke={landed.has(s) ? "var(--flow-primary)" : "var(--border)"}
              strokeWidth={landed.has(s) ? 2 : 1}
            />
            <text x={n.x + n.w / 2} y={n.y + 13} textAnchor="middle" className="fill-foreground font-mono" fontSize={9.5}>
              {s}
            </text>
            {here.map((t, i) => {
              const cx = n.x + n.w / 2 + (i - (here.length - 1) / 2) * 17;
              return (
                <g key={t.id}>
                  <circle cx={cx} cy={n.y + 25} r={6.5} fill={entityColour(t.id)} />
                  <text x={cx} y={n.y + 28} textAnchor="middle" fontSize={8.5} className="fill-white font-mono">
                    {t.id + 1}
                  </text>
                </g>
              );
            })}
          </g>
        );
      })}
    </svg>
  );
}

function Chips({ ids, empty }: { ids: number[]; empty: string }) {
  if (ids.length === 0) return <span className="text-muted-foreground">{empty}</span>;
  return (
    <span className="inline-flex gap-0.5 align-middle">
      {ids.map((i) => (
        <Chip key={i} index={i} />
      ))}
    </span>
  );
}

/** The monitor of `inbox`: who owns it, who is blocked entering, who is in its wait set. */
function MonitorStrip({ sim }: { sim: Sim }) {
  const { owner, entry, waitSet } = sim.monitor;
  return (
    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border px-2.5 py-1.5 text-xs">
      <span className="font-mono text-[10px] tracking-wider text-muted-foreground uppercase">inbox monitor</span>
      <span>
        owner <Chips ids={owner === null ? [] : [owner]} empty="free" />
      </span>
      <span>
        entry set <Chips ids={entry} empty="–" />
      </span>
      <span>
        wait set <Chips ids={waitSet} empty="–" />
      </span>
    </div>
  );
}

function Caption({ sim }: { sim: Sim }) {
  const e = sim.event;
  return (
    <p
      className={cn(
        "mt-2 min-h-[54px] rounded-lg bg-muted px-2.5 py-1.5 text-xs leading-[18px]",
        e?.tone === "error" && "text-flow-failure",
      )}
      aria-live="polite"
    >
      {e?.error && <strong className="mr-1">{e.error}.</strong>}
      {e?.text}
    </p>
  );
}

/** What jstack would print for the live threads right now (abridged). */
function Dump({ sim }: { sim: Sim }) {
  const entries = dump(sim);
  return (
    <div className="mt-2 rounded-lg border bg-muted/40 px-2 py-1.5" aria-label="Thread dump, abridged">
      <p className="mb-0.5 font-mono text-[10px] tracking-wider text-muted-foreground uppercase">jstack, abridged</p>
      <pre className="font-mono text-[10px] leading-[13px] whitespace-pre-wrap [overflow-wrap:anywhere]">
        {entries.map((d) => {
          const t = sim.threads[d.thread];
          if (!d.live) {
            return (
              <span key={d.thread} className="block text-muted-foreground italic">
                {`// ${t.name}: ${t.state}, not alive, so not in the dump`}
              </span>
            );
          }
          return (
            <span key={d.thread} className="block border-l-2 pl-1.5" style={{ borderColor: entityColour(d.thread) }}>
              {d.lines.map((line, i) => (
                <span key={i} className={cn("block", i === 1 && "font-semibold")}>
                  {line.replace(/\t/g, "  ")}
                </span>
              ))}
            </span>
          );
        })}
      </pre>
    </div>
  );
}

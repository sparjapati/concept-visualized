"use client";

import { useRef } from "react";
import { PenLine, Pause, Play, Power, RotateCcw, ServerCrash, SkipForward, Unplug, Unlink2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Legend } from "@/components/viz/legend";
import { OptionPicker } from "@/components/viz/option-picker";
import { entityColour } from "@/components/viz/palette";
import { arcPath, fractionToAngle, polarPoint } from "@/components/viz/polar";
import { SimFrame } from "@/components/viz/sim-frame";
import { useReducedMotion } from "@/hooks/use-reduced-motion";
import { useSimClock } from "@/hooks/use-sim-clock";
import { useStopOnLeave } from "@/hooks/use-stop-on-leave";
import {
  ELECTION_MAX,
  MS_PER_TICK,
  isCut,
  isFigure8,
  nodeName,
  summary,
  type Packet,
  type RaftNode,
  type Role,
  type Tone,
  type World,
} from "@/lib/sim/raft-leader-election";
import { cn } from "@/lib/utils";
import { TICK_MS, faultTarget, writeTarget, type RaftSettings } from "./state";
import { useRaft } from "./store";

const W = 360;
const H = 212;
const CX = W / 2;
const CY = H / 2;
const RING = 78;
const NODE_R = 24;
/** How many log indices are drawn. */
const WINDOW = 10;

const TONE_TEXT: Record<Tone, string> = {
  neutral: "text-muted-foreground",
  primary: "text-foreground",
  success: "text-flow-success",
  failure: "text-flow-failure",
  side: "text-flow-side",
};

const ROLE_LABEL: Record<Role, string> = {
  follower: "follower",
  precandidate: "pre-cand.",
  candidate: "candidate",
  leader: "leader",
};

/** A term's colour: categorical, cycling through the entity palette. */
const termColour = (term: number) => entityColour(Math.max(0, term - 1));

const position = (i: number, count: number) => polarPoint(CX, CY, RING, fractionToAngle(i / count));

/** A 3- or 5-server Raft cluster: roles, terms, votes, logs and every message between them. */
export function RaftSim() {
  const { state, dispatch, simRef } = useRaft();
  const { settings, world, running, acc } = state;
  const reduced = useReducedMotion();
  const lastFrame = useRef<number | null>(null);
  const s = summary(world);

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

  const set = (patch: Partial<RaftSettings>) => dispatch({ type: "set", patch });
  const fault = faultTarget(state);
  const faultNode = fault === null ? null : world.nodes[fault];
  const writeTo = writeTarget(state);
  const split = world.cut.length > 0;
  const toggleRunning = () => {
    lastFrame.current = null;
    dispatch({ type: "setRunning", on: !running });
  };

  const controls = (
    <>
      <div className="flex flex-wrap items-end gap-x-5 gap-y-2">
        <OptionPicker
          label="Servers"
          options={[
            { value: "3", label: "3" },
            { value: "5", label: "5" },
          ]}
          value={String(settings.nodes)}
          onChange={(v) => set({ nodes: v === "3" ? 3 : 5 })}
        />
        <OptionPicker
          label="Pre-vote + check-quorum"
          options={[
            { value: "off", label: "Off" },
            { value: "on", label: "On" },
          ]}
          value={settings.preVote ? "on" : "off"}
          onChange={(v) => set({ preVote: v === "on" })}
        />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          disabled={writeTo === null}
          aria-label={writeTo === null ? "Write (no leader yet)" : `Client write to ${nodeName(writeTo)}`}
          onClick={() => dispatch({ type: "write" })}
        >
          <PenLine aria-hidden />
          Write{writeTo !== null && ` → ${nodeName(writeTo)}`}
        </Button>
        <Button variant="outline" size="sm" disabled={faultNode === null} onClick={() => dispatch({ type: "toggleNode" })}>
          {faultNode && !faultNode.alive ? <Power aria-hidden /> : <ServerCrash aria-hidden />}
          {faultNode === null ? "Crash" : `${faultNode.alive ? "Crash" : "Restart"} ${nodeName(faultNode.id)}`}
        </Button>
        <Button
          variant="outline"
          size="sm"
          aria-label={split ? "Heal the network partition" : "Partition the network, leader in the minority"}
          onClick={() => dispatch({ type: split ? "heal" : "split" })}
        >
          {split ? <Unlink2 aria-hidden /> : <Unplug aria-hidden />}
          {split ? "Heal" : "Split"}
        </Button>
        <div className="ml-auto flex items-center gap-1">
          <Button variant="outline" size="sm" onClick={toggleRunning}>
            {running ? <Pause aria-hidden /> : <Play aria-hidden />}
            {running ? "Pause" : "Play"}
          </Button>
          <Button variant="ghost" size="icon-sm" aria-label="Step one tick" onClick={() => dispatch({ type: "step" })}>
            <SkipForward aria-hidden />
          </Button>
          <Button variant="ghost" size="icon-sm" aria-label={world.scenario ? "Replay this scenario" : "Reset"} onClick={() => dispatch({ type: "reset" })}>
            <RotateCcw aria-hidden />
          </Button>
        </div>
      </div>
    </>
  );

  const frac = reduced ? 0 : acc / TICK_MS;

  return (
    <SimFrame
      ref={simRef}
      label={isFigure8(world.scenario) ? "Raft · Figure 8" : "Raft cluster"}
      meta={`${world.tick * MS_PER_TICK} ms`}
      controls={controls}
      footnote={
        <>
          <Legend
            items={[
              { label: "vote request", colour: "var(--flow-side)" },
              { label: "AppendEntries", colour: "var(--flow-primary)" },
              { label: "heartbeat", colour: "var(--flow-primary)", shape: "ring" },
              { label: "vote / ack", colour: "var(--flow-success)" },
              { label: "refused", colour: "var(--flow-failure)" },
            ]}
          />
          <p className="mt-1.5">
            Click a server to target it. Hollow dots: heartbeats and pre-votes. Log cells: colour and subscript = term, solid = committed.
            Election timeouts 150–300 ms (seeded random); 50 ms heartbeats and 40 ms message delay are illustrative.
            {world.config.commitRule === "count" && <strong className="text-flow-failure"> Unsafe rule: commits by counting copies.</strong>}
          </p>
        </>
      }
    >
      <ClusterView world={world} frac={frac} selected={state.selected} onSelect={(id) => dispatch({ type: "select", id })} />
      <LogTable world={world} />
      <Caption world={world} />
      <dl className="mt-2 grid grid-cols-5 gap-1.5 text-center">
        <Stat label="term" value={String(s.term)} />
        <Stat label="leader" value={s.leader ? nodeName(s.leader.id) : "none"} tone={s.leader ? undefined : "side"} />
        <Stat label="committed" value={String(s.committed)} tone={s.committed > 0 ? "success" : undefined} />
        <Stat label="elections" value={String(s.elections)} />
        <Stat label="safety" value={s.safe ? "ok" : "broken"} tone={s.safe ? "success" : "failure"} />
      </dl>
    </SimFrame>
  );
}

function packetColour(p: Packet): { colour: string; hollow: boolean; r: number } {
  const m = p.msg;
  switch (m.kind) {
    case "RequestVote":
      return { colour: "var(--flow-side)", hollow: m.pre, r: 4.5 };
    case "Vote":
      return { colour: m.granted ? "var(--flow-success)" : "var(--flow-failure)", hollow: m.pre, r: 3.5 };
    case "AppendEntries":
      return { colour: "var(--flow-primary)", hollow: m.entries.length === 0, r: m.entries.length === 0 ? 3.5 : 5 };
    case "AppendResp":
      return { colour: m.success ? "var(--flow-success)" : "var(--flow-failure)", hollow: false, r: 2.5 };
  }
}

/** The servers on a ring, the links between them, and the messages in flight. */
function ClusterView({
  world,
  frac,
  selected,
  onSelect,
}: {
  world: World;
  frac: number;
  selected: number | null;
  onSelect: (id: number) => void;
}) {
  const count = world.nodes.length;
  const pts = world.nodes.map((n) => position(n.id, count));
  const links: [number, number][] = [];
  for (let a = 0; a < count; a++) for (let b = a + 1; b < count; b++) links.push([a, b]);
  const now = world.tick + frac;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="mt-2 w-full" role="group" aria-label={describe(world)}>
      {links.map(([a, b]) => {
        const cut = isCut(world, a, b);
        return (
          <line
            key={`${a}-${b}`}
            x1={pts[a][0]}
            y1={pts[a][1]}
            x2={pts[b][0]}
            y2={pts[b][1]}
            stroke={cut ? "var(--flow-failure)" : "var(--border)"}
            strokeWidth={cut ? 1.25 : 1}
            strokeDasharray={cut ? "3 4" : undefined}
            opacity={cut ? 0.55 : 1}
          />
        );
      })}

      {world.packets.map((p) => {
        const [x1, y1] = pts[p.from];
        const [x2, y2] = pts[p.to];
        const t = Math.min(1, Math.max(0, (now - p.sentAt) / (p.deliverAt - p.sentAt)));
        const dx = x2 - x1;
        const dy = y2 - y1;
        const len = Math.hypot(dx, dy) || 1;
        // Travel from rim to rim, not centre to centre.
        const sx = x1 + (dx / len) * NODE_R;
        const sy = y1 + (dy / len) * NODE_R;
        const span = len - 2 * NODE_R;
        const x = Math.round((sx + (dx / len) * span * t) * 10) / 10;
        const y = Math.round((sy + (dy / len) * span * t) * 10) / 10;
        const c = packetColour(p);
        return (
          <circle
            key={p.id}
            cx={x}
            cy={y}
            r={c.r}
            fill={c.hollow ? "var(--card)" : c.colour}
            stroke={c.colour}
            strokeWidth={c.hollow ? 1.5 : 0}
          />
        );
      })}

      {world.nodes.map((n) => (
        <NodeMark key={n.id} n={n} at={pts[n.id]} world={world} selected={selected === n.id} onSelect={onSelect} />
      ))}
    </svg>
  );
}

function NodeMark({
  n,
  at,
  world,
  selected,
  onSelect,
}: {
  n: RaftNode;
  at: [number, number];
  world: World;
  selected: boolean;
  onSelect: (id: number) => void;
}) {
  const [x, y] = at;
  const stroke = !n.alive
    ? "var(--muted-foreground)"
    : n.role === "leader"
      ? "var(--flow-primary)"
      : n.role === "follower"
        ? "var(--foreground)"
        : "var(--flow-side)";
  const left = n.alive && n.role !== "leader" ? Math.max(0, Math.min(1, (n.electionDeadline - world.tick) / ELECTION_MAX)) : 0;
  const timerArc = left > 0 ? arcPath(x, y, NODE_R + 4, fractionToAngle(0), fractionToAngle(0) + left * 2 * Math.PI * 0.999) : null;

  return (
    <g
      role="button"
      tabIndex={0}
      aria-pressed={selected}
      aria-label={`${nodeName(n.id)}: ${n.alive ? ROLE_LABEL[n.role] : "crashed"}, term ${n.term}${
        n.votedFor !== null ? `, voted for ${nodeName(n.votedFor)}` : ""
      }, log length ${n.log.length}, commit index ${n.commitIndex}`}
      className="cursor-pointer outline-none [&:focus-visible>circle.focus]:stroke-ring"
      onClick={() => onSelect(n.id)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelect(n.id);
        }
      }}
    >
      <circle className="focus" cx={x} cy={y} r={NODE_R + 8} fill="transparent" stroke={selected ? "var(--ring)" : "transparent"} strokeWidth={2} strokeDasharray={selected ? "4 3" : undefined} />
      {timerArc && <path d={timerArc} fill="none" stroke="var(--flow-side)" strokeWidth={2} opacity={0.6} />}
      <circle
        cx={x}
        cy={y}
        r={NODE_R}
        fill={n.role === "leader" && n.alive ? "color-mix(in oklab, var(--flow-primary) 14%, var(--card))" : "var(--card)"}
        stroke={stroke}
        strokeWidth={n.role === "leader" && n.alive ? 2.5 : 1.25}
        strokeDasharray={n.role === "precandidate" && n.alive ? "3 2" : undefined}
        opacity={n.alive ? 1 : 0.45}
      />
      <text x={x} y={y - 5} textAnchor="middle" className="fill-foreground font-mono text-[11px] font-medium">
        {nodeName(n.id)}
      </text>
      <text x={x} y={y + 8} textAnchor="middle" className={cn("font-mono text-[9px]", n.alive ? "fill-muted-foreground" : "fill-flow-failure")}>
        {n.alive ? `t${n.term}` : "down"}
      </text>
      {n.alive && n.role !== "follower" && (
        <text
          x={x}
          y={y + NODE_R + 15}
          textAnchor="middle"
          className={cn("font-mono text-[9px]", n.role === "leader" ? "fill-flow-primary" : "fill-flow-side")}
        >
          {n.role === "leader" ? "LEADER" : n.role === "candidate" ? `${n.votes.length} votes` : `${n.votes.length} pre-votes`}
        </text>
      )}
    </g>
  );
}

function describe(world: World): string {
  const s = summary(world);
  return `${world.nodes.length} servers, term ${s.term}, ${s.leader ? `leader ${nodeName(s.leader.id)}` : "no leader"}${
    world.cut.length ? ", network partitioned" : ""
  }`;
}

/** One row per server: role, term, vote, then the last log indices coloured by term; committed cells are solid. */
function LogTable({ world }: { world: World }) {
  const longest = Math.max(0, ...world.nodes.map((n) => n.log.length));
  const start = Math.max(1, longest - WINDOW + 1);
  const indices = Array.from({ length: WINDOW }, (_, k) => start + k);
  return (
    <div className="mt-1 font-mono text-[10px]">
      <div className="flex items-center gap-1.5 text-muted-foreground">
        <span className="w-[5.5rem] shrink-0">server · term · vote</span>
        <ol className="grid min-w-0 flex-1 grid-cols-10 gap-0.5 text-center" aria-hidden>
          {indices.map((i) => (
            <li key={i}>{i}</li>
          ))}
        </ol>
      </div>
      <div role="list" aria-label="Logs" className="mt-0.5 space-y-0.5">
        {world.nodes.map((n) => (
          <div
            key={n.id}
            role="listitem"
            aria-label={`${nodeName(n.id)} log: ${n.log.map((e, i) => `${i + 1}:${e.cmd} term ${e.term}`).join(", ") || "empty"}; commit index ${n.commitIndex}`}
            className={cn("flex items-center gap-1.5", !n.alive && "opacity-45")}
          >
            <span className="w-[5.5rem] shrink-0 truncate leading-[22px]">
              <span className={cn("font-medium", n.alive && n.role === "leader" && "text-flow-primary")}>{nodeName(n.id)}</span>
              <span className="text-muted-foreground">
                {" "}
                t{n.term} · {n.votedFor === null ? "–" : nodeName(n.votedFor)}
              </span>
            </span>
            <ol className="grid min-w-0 flex-1 grid-cols-10 gap-0.5">
              {indices.map((i) => {
                const e = n.log[i - 1];
                if (!e) return <li key={i} className="h-[22px] rounded-sm border border-dashed border-border/50" />;
                const committed = i <= n.commitIndex;
                const colour = termColour(e.term);
                return (
                  <li
                    key={i}
                    title={`index ${i}: ${e.cmd}, term ${e.term}${committed ? ", committed" : ", not committed"}`}
                    className={cn(
                      "flex h-[22px] min-w-0 items-center justify-center overflow-hidden rounded-sm border leading-none",
                      !committed && "border-dashed",
                    )}
                    style={{
                      backgroundColor: `color-mix(in oklab, ${colour} ${committed ? 45 : 12}%, transparent)`,
                      borderColor: colour,
                    }}
                  >
                    <span className="font-medium">{e.cmd}</span>
                    <sub className="text-[7px] text-muted-foreground">{e.term}</sub>
                  </li>
                );
              })}
            </ol>
          </div>
        ))}
      </div>
    </div>
  );
}

const HINT =
  "Press Play: every server starts as a follower with a random election timeout (the orange arc). The first to time out asks for votes.";

/** What just happened, in words; announced politely. */
function Caption({ world }: { world: World }) {
  const last = world.events.at(-1);
  const broken = world.violations.at(-1);
  let text: React.ReactNode = HINT;
  if (last && (world.scenario || world.tick - last.tick <= 30)) text = <span className={TONE_TEXT[last.tone]}>{last.text}</span>;
  else if (world.tick > 0) {
    const l = summary(world).leader;
    text = l ? `${nodeName(l.id)} leads term ${l.term} and sends heartbeats; followers reset their timers on each one.` : "No leader: waiting for a timeout.";
  }
  return (
    <div className="mt-2 min-h-[3.75rem] rounded-lg bg-muted px-2.5 py-1.5 text-xs leading-5" aria-live="polite">
      <p>{text}</p>
      {broken && last?.text !== broken && <p className="text-flow-failure">{broken}</p>}
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: "failure" | "side" | "success" }) {
  return (
    <div className="min-w-0 rounded-lg border px-1 py-0.5">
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

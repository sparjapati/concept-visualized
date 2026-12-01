"use client";

import { useId } from "react";
import { CUSTOMER, ORCHESTRATOR, kindOf, type SagaMessage, type SagaState, type StepStatus } from "@/lib/sim/saga";
import { cn } from "@/lib/utils";
import type { SagaSimState } from "./state";

const W = 360;
const PAD = 36;
const BOX_W = 66;
const BOX_H = 36;
const ROW0 = 66;
const ROW_H = 26;
/** Messages shown at once; older ones scroll off the top. */
const MAX_ROWS = 5;
const H = ROW0 + MAX_ROWS * ROW_H + 4;

type Tone = "primary" | "success" | "failure" | "side" | "muted";

const BOX_TONES: Record<StepStatus, { tone: Tone; text: string; dashed?: boolean; thick?: boolean }> = {
  pending: { tone: "primary", text: "pending" },
  running: { tone: "primary", text: "in flight" },
  retrying: { tone: "primary", text: "retrying", dashed: true },
  done: { tone: "success", text: "done" },
  failed: { tone: "failure", text: "failed" },
  compensating: { tone: "side", text: "undo retrying", dashed: true },
  compensated: { tone: "side", text: "compensated" },
  stuck: { tone: "failure", text: "stuck", thick: true },
};

const FILL: Record<Tone, string> = {
  primary: "fill-flow-primary/10 stroke-flow-primary/70",
  success: "fill-flow-success/15 stroke-flow-success",
  failure: "fill-flow-failure/15 stroke-flow-failure",
  side: "fill-flow-side/15 stroke-flow-side",
  muted: "fill-muted stroke-border",
};
const STROKE: Record<Tone, string> = {
  primary: "stroke-flow-primary",
  success: "stroke-flow-success",
  failure: "stroke-flow-failure",
  side: "stroke-flow-side",
  muted: "stroke-muted-foreground",
};
const TEXT: Record<Tone, string> = {
  primary: "fill-flow-primary",
  success: "fill-flow-success",
  failure: "fill-flow-failure",
  side: "fill-flow-side",
  muted: "fill-muted-foreground",
};
const MARKER_COLOUR: Record<Tone, string> = {
  primary: "var(--flow-primary)",
  success: "var(--flow-success)",
  failure: "var(--flow-failure)",
  side: "var(--flow-side)",
  muted: "var(--muted-foreground)",
};

/** "Inventory Service" → "Inventory"; the orchestrator and customer get short names too. */
export function shortName(participant: string): string {
  if (participant === ORCHESTRATOR) return "Orchestrator";
  return participant.replace(/ Service$/, "");
}

function messageTone(m: SagaMessage, saga: SagaState): Tone {
  if (m.label.includes("failed")) return "failure";
  if (saga.steps.some((s) => s.compensation && m.label.startsWith(s.compensation))) return "side";
  if (m.label.includes("done")) return "success";
  return "primary";
}

/** One-line description of a message, for screen readers and the caption. */
function describe(m: SagaMessage): string {
  if (m.from === m.to) return `${shortName(m.from)} (on its own): ${m.label}`;
  return `${shortName(m.from)} → ${shortName(m.to)}: ${m.label}`;
}

function outcome(sim: SagaSimState): string | null {
  const { saga, mode } = sim;
  if (saga.crashed) return "The orchestrator is down. Its state is safe in the saga table: restart it to carry on.";
  switch (saga.phase) {
    case "committed":
      return "Saga complete: order 42 is CONFIRMED.";
    case "aborted":
      if (!Object.values(saga.status).includes("compensated")) return "The first step failed, so there is nothing to undo.";
      return mode === "orchestration"
        ? "Compensated in reverse order: order 42 is CANCELLED, not deleted. Steps that never ran need no undo."
        : "Each service undid its own work: order 42 is CANCELLED, not deleted. Steps that never ran need no undo.";
    case "compensation-failed":
      return mode === "orchestration"
        ? "The compensation keeps being rejected, for a reason retrying can’t fix: the saga moves to COMPENSATION_FAILED, an alert fires and it goes to a manual-review queue."
        : "The compensation keeps being rejected, for a reason retrying can’t fix, and is escalated for manual review. With no saga state stored, nothing else records where this saga stopped.";
    default:
      return null;
  }
}

/** Participants as vertical lanes, step boxes coloured by status, the latest messages as arrows. */
export function SagaLanes({ state: sim }: { state: SagaSimState }) {
  const { saga, mode, lastMoveFrom } = sim;
  const markerBase = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const participants =
    mode === "orchestration"
      ? [ORCHESTRATOR, ...saga.steps.map((s) => s.service)]
      : [...saga.steps.map((s) => s.service), CUSTOMER];
  const gap = (W - 2 * PAD) / (participants.length - 1);
  const cx = (name: string) => PAD + participants.indexOf(name) * gap;

  const firstShown = Math.max(0, saga.log.length - MAX_ROWS);
  const shown = saga.log.slice(firstShown);
  const latest = saga.log.slice(lastMoveFrom);
  const caption = latest.length > 0 ? latest.map(describe).join(" · ") : "Press Next or Play to start the saga.";
  const end = outcome(sim);

  const statusSummary = saga.steps.map((s) => `${shortName(s.service)} ${BOX_TONES[saga.status[s.id]].text}`).join(", ");

  return (
    <div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="mt-2 block w-full"
        role="img"
        aria-label={`${mode === "orchestration" ? "Orchestrated" : "Choreographed"} saga. ${statusSummary}.`}
      >
        <defs>
          {(Object.keys(MARKER_COLOUR) as Tone[]).map((tone) => (
            <marker
              key={tone}
              id={`${markerBase}-${tone}`}
              viewBox="0 0 8 8"
              refX={7}
              refY={4}
              markerWidth={6}
              markerHeight={6}
              orient="auto-start-reverse"
            >
              <path d="M0 0 L8 4 L0 8 z" fill={MARKER_COLOUR[tone]} />
            </marker>
          ))}
        </defs>

        {participants.map((p) => {
          const x = cx(p);
          const stepDef = saga.steps.find((s) => s.service === p);
          let look: { tone: Tone; text: string; dashed?: boolean; thick?: boolean };
          let caption = "";
          if (stepDef) {
            look = BOX_TONES[saga.status[stepDef.id]];
            const kind = kindOf(stepDef);
            caption = kind === "compensatable" ? "compensatable" : kind;
            const attempts = saga.attempts[stepDef.id];
            if (saga.status[stepDef.id] === "retrying") look = { ...look, text: `retry ${attempts}` };
          } else if (p === ORCHESTRATOR) {
            look = saga.crashed ? { tone: "failure", text: "down", thick: true } : { tone: "muted", text: "coordinates" };
            caption = "+ saga table";
          } else {
            look = { tone: "muted", text: "app" };
          }
          return (
            <g key={p}>
              <line x1={x} x2={x} y1={BOX_H + 18} y2={H} className="stroke-border" strokeDasharray="3 3" />
              <rect
                x={x - BOX_W / 2}
                y={2}
                width={BOX_W}
                height={BOX_H}
                rx={6}
                className={cn(FILL[look.tone], "transition-colors duration-300 motion-reduce:transition-none")}
                strokeWidth={look.thick ? 2.5 : 1.2}
                strokeDasharray={look.dashed ? "4 2" : undefined}
              />
              <text x={x} y={17} textAnchor="middle" className="fill-foreground text-[10px] font-medium">
                {shortName(p)}
              </text>
              <text x={x} y={30} textAnchor="middle" className={cn("text-[9px]", TEXT[look.tone])}>
                {look.text}
              </text>
              {caption && (
                <text x={x} y={BOX_H + 14} textAnchor="middle" className="fill-muted-foreground text-[8.5px]">
                  {caption}
                </text>
              )}
            </g>
          );
        })}

        {firstShown > 0 && (
          <text x={4} y={ROW0 - 2} className="fill-muted-foreground text-[7.5px]">
            +{firstShown} earlier
          </text>
        )}

        {shown.map((m, k) => {
          const index = firstShown + k;
          const isLatest = index >= lastMoveFrom;
          const tone = messageTone(m, saga);
          const y = ROW0 + k * ROW_H + 15;
          const x1 = cx(m.from);
          const x2 = cx(m.to);
          const labelW = m.label.length * 5.2;
          const marker = `url(#${markerBase}-${tone})`;
          if (x1 === x2) {
            const left = x1 > W / 2;
            const dir = left ? -1 : 1;
            return (
              <g key={index} className={cn(!isLatest && "opacity-60")}>
                <path
                  d={`M ${x1} ${y - 8} h ${12 * dir} v 8 h ${-10 * dir}`}
                  fill="none"
                  className={STROKE[tone]}
                  strokeWidth={isLatest ? 1.8 : 1.1}
                  markerEnd={marker}
                />
                <text
                  x={x1 + 16 * dir}
                  y={y - 1}
                  textAnchor={left ? "end" : "start"}
                  className={cn("stroke-card text-[10px]", isLatest ? "fill-foreground font-medium" : "fill-muted-foreground")}
                  strokeWidth={3}
                  paintOrder="stroke"
                >
                  {m.label}
                </text>
              </g>
            );
          }
          const dir = x2 > x1 ? 1 : -1;
          const mid = Math.min(Math.max((x1 + x2) / 2, labelW / 2 + 2), W - labelW / 2 - 2);
          return (
            <g key={index} className={cn(!isLatest && "opacity-60")}>
              <line
                x1={x1 + 3 * dir}
                x2={x2 - 4 * dir}
                y1={y}
                y2={y}
                className={STROKE[tone]}
                strokeWidth={isLatest ? 1.8 : 1.1}
                strokeDasharray={m.kind === "reply" ? "4 2" : undefined}
                markerEnd={marker}
              />
              <text
                x={mid}
                y={y - 4}
                textAnchor="middle"
                className={cn("stroke-card text-[10px]", isLatest ? "fill-foreground font-medium" : "fill-muted-foreground")}
                strokeWidth={3}
                paintOrder="stroke"
              >
                {m.label}
              </text>
            </g>
          );
        })}
      </svg>

      <p className="mt-2 min-h-14 rounded-lg bg-muted px-2.5 py-2 text-xs leading-5" aria-live="polite">
        <span className={cn(latest.length > 0 && "font-medium")}>{caption}</span>
        {end && (
          <span
            className={cn(
              "mt-1 block",
              saga.phase === "committed" ? "text-flow-success" : saga.crashed || saga.phase === "compensation-failed" ? "text-flow-failure" : "text-flow-side",
            )}
          >
            {end}
          </span>
        )}
      </p>
    </div>
  );
}

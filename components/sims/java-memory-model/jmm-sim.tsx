"use client";

import { useId, useMemo } from "react";
import { Legend } from "@/components/viz/legend";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import {
  SCENARIOS,
  analyse,
  dataRaces,
  focusOrdered,
  formatReg,
  hbEdges,
  nodeId,
  opText,
  reorderedThreads,
  scenarioById,
  variantById,
  type Analysis,
  type EdgeKind,
  type OutcomeInfo,
  type Program,
} from "@/lib/sim/java-memory-model";
import { cn } from "@/lib/utils";
import { useJmm } from "./store";

const EDGE_LABEL: Record<EdgeKind, string> = {
  program: "program order",
  volatile: "volatile write → read",
  monitor: "unlock → lock",
  start: "start()",
  join: "join()",
};

const cache = new Map<string, Analysis>();
function analysisFor(key: string, program: Program): Analysis {
  let a = cache.get(key);
  if (!a) {
    a = analyse(program);
    cache.set(key, a);
  }
  return a;
}

const W = 360;
const BOX_W = 148;
const BOX_H = 26;
const GAP = 14;
const TOP = 24;
const COLS = [88, 272];

const rowY = (i: number) => TOP + i * (BOX_H + GAP);

/** One litmus test: its threads as boxes, the happens-before edges of one execution, and every allowed outcome. */
export function JmmSim() {
  const { state, dispatch, simRef } = useJmm();
  const markerId = useId();
  const scenario = scenarioById(state.scenario);
  const variant = variantById(scenario, state.variant);
  const program = variant.program;
  const analysis = useMemo(() => analysisFor(`${scenario.id}/${variant.id}`, program), [scenario.id, variant.id, program]);
  const selected: OutcomeInfo = analysis.outcomes.find((o) => o.key === state.selected) ?? analysis.surprising[0] ?? analysis.outcomes[0];
  const exec = selected.witness;
  const edges = hbEdges(program, exec);
  const races = dataRaces(program, exec);
  const ordered = focusOrdered(program, exec);
  const seqOf = new Map(exec.events.map((e) => [nodeId(e.thread, e.index), e.seq + 1]));
  const reordered = reorderedThreads(exec);
  const rows = Math.max(...program.threads.map((t) => t.length));
  const height = TOP + rows * (BOX_H + GAP);
  const fmt = (o: OutcomeInfo) => program.watch.map((r) => `${r} = ${formatReg(program, r, o.regs[r])}`).join(", ");
  const racyVars = [...new Set(races.map((r) => r.var))];

  return (
    <SimFrame
      ref={simRef}
      label="What may a thread see?"
      meta={`${analysis.totalExecutions} executions`}
      controls={
        <>
          <OptionPicker
            label="Litmus test"
            options={SCENARIOS.map((s) => ({ value: s.id, label: s.title }))}
            value={scenario.id}
            onChange={(id) => dispatch({ type: "set", scenario: id })}
          />
          <OptionPicker
            label="How the fields are declared"
            options={scenario.variants.map((v) => ({ value: v.id, label: v.label }))}
            value={variant.id}
            onChange={(id) => dispatch({ type: "set", variant: id })}
          />
        </>
      }
      footnote="The model lets each thread run its operations in any order the reordering rules allow, interleaves the threads over one memory, and lists every outcome that results."
    >
      <p className="mt-2 text-sm leading-5 text-pretty">{scenario.blurb}</p>
      <p className="mt-1 text-xs leading-4 text-muted-foreground text-pretty">{variant.note}</p>

      <svg viewBox={`0 0 ${W} ${height}`} className="mt-2 block w-full" role="img" aria-label={`${scenario.title}, ${variant.label}: the two threads with the happens-before edges of one execution.`}>
        <defs>
          <marker id={markerId} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
            <path d="M0,0 L8,4 L0,8 z" className="fill-flow-primary" />
          </marker>
        </defs>
        {program.threadNames.map((name, t) => (
          <g key={name}>
            <text x={COLS[t]} y={12} textAnchor="middle" className="fill-foreground font-mono text-[9px] font-medium">
              {name}
            </text>
            {reordered.includes(t) && (
              <text x={COLS[t]} y={21} textAnchor="middle" className="fill-flow-side font-mono text-[7px]">
                ran out of program order
              </text>
            )}
          </g>
        ))}
        {edges
          .filter((e) => e.kind === "program")
          .map((e, i) => {
            const [t, a] = e.from.split(":").map(Number);
            const b = Number(e.to.split(":")[1]);
            return <line key={`p${i}`} x1={COLS[t]} x2={COLS[t]} y1={rowY(a) + BOX_H} y2={rowY(b)} className="stroke-border" strokeWidth={1.2} />;
          })}
        {program.threads.map((ops, t) =>
          ops.map((op, i) => {
            const n = seqOf.get(nodeId(t, i));
            const x = COLS[t] - BOX_W / 2;
            return (
              <g key={`${t}-${i}`} opacity={n === undefined ? 0.45 : 1}>
                <rect x={x} y={rowY(i)} width={BOX_W} height={BOX_H} rx={5} className={cn("fill-card", op.access === "volatile" || op.kind === "lock" || op.kind === "unlock" ? "stroke-flow-primary" : "stroke-border")} strokeWidth={1.2} />
                <text x={x + 6} y={rowY(i) + 16} className="fill-foreground font-mono text-[8.5px]">
                  {opText(op, program)}
                </text>
                {(op.access === "volatile" || op.access === "final") && (
                  <text x={x + BOX_W - 5} y={rowY(i) + 9} textAnchor="end" className="fill-flow-primary font-mono text-[6.5px]">
                    {op.access}
                  </text>
                )}
                <text x={x + BOX_W - 5} y={rowY(i) + 21} textAnchor="end" className="fill-muted-foreground font-mono text-[7px]">
                  {n === undefined ? "not run" : `#${n}`}
                </text>
              </g>
            );
          }),
        )}
        {edges
          .filter((e) => e.kind !== "program")
          .map((e, i) => {
            const [t1, a] = e.from.split(":").map(Number);
            const [t2, b] = e.to.split(":").map(Number);
            const dir = t1 < t2 ? 1 : -1;
            const x1 = COLS[t1] + (dir * BOX_W) / 2;
            const x2 = COLS[t2] - (dir * BOX_W) / 2;
            const y1 = rowY(a) + BOX_H / 2;
            const y2 = rowY(b) + BOX_H / 2;
            return (
              <g key={`e${i}`}>
                <line x1={x1} y1={y1} x2={x2} y2={y2} className="stroke-flow-primary" strokeWidth={1.5} markerEnd={`url(#${markerId})`} />
                <text x={(x1 + x2) / 2} y={(y1 + y2) / 2 - 3} textAnchor="middle" className="fill-flow-primary font-mono text-[6.5px]">
                  {EDGE_LABEL[e.kind]}
                </text>
              </g>
            );
          })}
      </svg>
      <Legend
        className="mt-1"
        items={[
          { label: "happens-before edge between threads", colour: "var(--flow-primary)" },
          { label: "program order", colour: "var(--border)" },
          { label: "#n = order it ran in", colour: "var(--muted-foreground)", shape: "ring" },
        ]}
      />

      <p className="mt-3 text-xs font-medium">Every outcome the model allows (click one to see an execution that produces it)</p>
      <ul className="mt-1 space-y-1">
        {analysis.outcomes.map((o) => {
          const on = o.key === selected.key;
          return (
            <li key={o.key}>
              <button
                type="button"
                aria-pressed={on}
                onClick={() => dispatch({ type: "select", key: o.key })}
                className={cn(
                  "flex w-full items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-left text-xs transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50 motion-reduce:transition-none",
                  on ? "border-flow-primary bg-flow-primary/10" : "hover:bg-muted",
                )}
              >
                <span className="font-mono">{fmt(o)}</span>
                <span className="flex shrink-0 items-center gap-2">
                  <span className="text-muted-foreground tabular-nums">
                    {o.executions} of {analysis.totalExecutions}
                  </span>
                  <span className={cn("rounded px-1.5 py-0.5 text-[10px] font-medium", o.sequential ? "bg-flow-success/15 text-flow-success" : "bg-flow-failure/15 text-flow-failure")}>
                    {o.sequential ? "in program order" : "needs reordering"}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>

      <div className="mt-2 min-h-[5.5rem] space-y-1 text-sm leading-5 text-pretty" aria-live="polite">
        <p>
          {analysis.surprising.length > 0 ? (
            <strong className="text-flow-failure">
              {analysis.surprising.map(fmt).join(" and ")} {analysis.surprising.length > 1 ? "are" : "is"} allowed, though no interleaving of the source order produces {analysis.surprising.length > 1 ? "them" : "it"}.
            </strong>
          ) : (
            <strong className="text-flow-success">Only outcomes some interleaving of the source order could produce.</strong>
          )}{" "}
          {analysis.correctlySynchronized
            ? "No data race exists, so the model gives sequential consistency."
            : analysis.surprising.length === 0
              ? "The program has a data race, but here no outcome needs reordering to appear."
              : "The program has a data race, so nothing rules these out."}
        </p>
        <p className="text-xs text-muted-foreground">
          In the selected run: {ordered === null ? "the guarded read did not run." : ordered ? "the write happens-before the read, so the read must see it." : "no happens-before path from the write to the read."}{" "}
          {races.length > 0 ? `Data race on ${racyVars.join(" and ")}.` : "No data race in this run."}
        </p>
      </div>
    </SimFrame>
  );
}

"use client";

import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { StepPlayer } from "@/components/viz/step-player";
import { useFramePlayer } from "@/components/viz/use-frame-player";
import {
  REPLICATION_MODES,
  REPLICATION_SCENARIOS,
  type NodeView,
  type ReplicationMode,
  type ReplicationScenario,
  type Tone,
} from "@/lib/sim/db-scaling";
import { cn } from "@/lib/utils";
import { replFrames } from "./state";
import { useReplication } from "./store";

export const MODE_LABELS: Record<ReplicationMode, string> = { sync: "Sync", "semi-sync": "Semi-sync", async: "Async" };

export const SCENARIO_LABELS: Record<ReplicationScenario, string> = {
  "read-your-writes": "Read your writes",
  "read-your-writes-fixed": "…read from leader",
  monotonic: "Monotonic reads",
  "monotonic-fixed": "…sticky routing",
  "leader-crash": "Leader crashes",
  "follower-down": "Follower down",
};

const OUTCOME: Record<Tone, string> = {
  success: "border-flow-success/50 bg-flow-success/10",
  failure: "border-flow-failure/50 bg-flow-failure/10",
  side: "border-flow-side/50 bg-flow-side/10",
};

const STEP_MS = 2600;

/** A leader and two followers under sync, semi-sync or async replication. */
export function ReplicationSim() {
  const store = useReplication();
  const { state, dispatch, simRef } = store;
  const frames = replFrames(state.variant);
  const player = useFramePlayer(store, frames.length - 1, STEP_MS);
  const frame = frames[player.step];
  const { mode, scenario } = state.variant;
  const newest = Math.max(...frame.nodes.filter((n) => !n.down).map((n) => n.log.length));

  return (
    <SimFrame
      ref={simRef}
      label="One leader, two followers"
      meta={`${MODE_LABELS[mode]} · ${SCENARIO_LABELS[scenario]}`}
      controls={
        <>
          <OptionPicker
            label="Replication"
            options={REPLICATION_MODES.map((m) => ({ value: m, label: MODE_LABELS[m] }))}
            value={mode}
            onChange={(m) => dispatch({ type: "setVariant", variant: { mode: m, scenario } })}
          />
          <OptionPicker
            label="Scenario"
            options={REPLICATION_SCENARIOS.map((s) => ({ value: s, label: SCENARIO_LABELS[s] }))}
            value={scenario}
            onChange={(s) => dispatch({ type: "setVariant", variant: { mode, scenario: s } })}
          />
          <StepPlayer player={player} />
        </>
      }
      footnote="Writes go to the leader; reads may go to any node. Semi-sync waits for one follower (f1 when it’s up). Leaving the tab pauses the run."
    >
      <ul className="mt-3 grid grid-cols-3 gap-2">
        {frame.nodes.map((n) => (
          <NodeCard key={n.name} node={n} behind={newest - n.log.length} readHere={frame.read?.from === n.name} readTone={frame.read?.tone} />
        ))}
      </ul>
      <p className="mt-2 min-h-8 rounded-lg bg-muted px-2.5 py-1.5 font-mono text-xs">{frame.client ?? "—"}</p>
      <div className="mt-2.5 min-h-15 space-y-1.5 text-sm leading-5 text-pretty" aria-live="polite">
        <p>{frame.caption}</p>
        {frame.outcome && <p className={cn("rounded-lg border px-2.5 py-1.5", OUTCOME[frame.outcome.tone])}>{frame.outcome.text}</p>}
      </div>
    </SimFrame>
  );
}

function NodeCard({ node, behind, readHere, readTone }: { node: NodeView; behind: number; readHere: boolean; readTone?: string }) {
  // The node that starts as leader keeps its name; once failed over it's the old leader.
  const title = node.name === "leader" ? (node.role === "leader" ? "leader" : "old leader") : node.name;
  const tag = node.down ? "down" : node.name === "leader" ? null : node.role;
  return (
    <li
      className={cn(
        "rounded-lg border p-2 text-xs",
        node.role === "leader" && "border-2 border-flow-primary/60",
        node.down && "border-dashed bg-muted/40 text-muted-foreground",
        readHere && readTone === "fresh" && "ring-2 ring-flow-success/60",
        readHere && readTone !== "fresh" && "ring-2 ring-flow-failure/60",
      )}
    >
      <p className="font-medium">
        {title}
        {tag && <span className="ml-1 font-normal text-muted-foreground">{tag}</span>}
      </p>
      <ul className="mt-1 min-h-16 space-y-0.5 font-mono text-[11px]">
        {node.log.map((w) => (
          <li key={w}>{w}</li>
        ))}
      </ul>
      {!node.down && node.role === "follower" && (
        <p className={cn("mt-1 font-mono text-[10px]", behind > 0 ? "text-flow-side" : "text-muted-foreground")}>
          {behind > 0 ? `${behind} behind` : "caught up"}
        </p>
      )}
      {readHere && <span className="sr-only"> (this read was served here)</span>}
    </li>
  );
}

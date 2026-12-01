"use client";

import { useId } from "react";
import { HeartPulse, RotateCcw, Scissors } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Legend } from "@/components/viz/legend";
import { SimFrame } from "@/components/viz/sim-frame";
import { QUORUM } from "@/lib/sim/cap-cluster";
import { cn } from "@/lib/utils";
import { ClusterDiagram } from "./cluster-diagram";
import { describeEvent, hasConcurrentVersions, replicaName, SPLIT_CUTS, type EventTone } from "./state";
import { useCap } from "./store";

const TONE_CLASS: Record<EventTone, string> = {
  success: "border-flow-success/40 bg-flow-success/10 text-flow-success",
  failure: "border-flow-failure/40 bg-flow-failure/10 text-flow-failure",
  side: "border-flow-side/50 bg-flow-side/10 text-flow-side",
};

/** Five replicas: cut links, pick CP or AP, write and read on any replica, then heal. */
export function CapSim() {
  const { state, dispatch, simRef } = useCap();
  const { cluster, last } = state;
  const modeId = useId();
  const result = last ? describeEvent(last) : null;
  const highlight = last && last.kind !== "heal" && result ? { at: last.at, tone: result.tone } : null;
  const isSplit = SPLIT_CUTS.every((k) => cluster.cut.includes(k)) && cluster.cut.length === SPLIT_CUTS.length;
  const awaitingHeal = hasConcurrentVersions(state);

  return (
    <SimFrame
      ref={simRef}
      label="Five-replica cluster"
      meta={`quorum ${QUORUM(cluster.size)} of ${cluster.size}`}
    >
      {/* The main action row sits at the top so it stays in view on short screens. */}
      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
        <div className="flex items-center gap-2 text-sm font-medium">
          <span id={modeId} className="sr-only">
            Mode: on means AP (availability), off means CP (consistency)
          </span>
          <span className={cn(cluster.mode === "CP" ? "text-foreground" : "text-muted-foreground")} aria-hidden>
            CP
          </span>
          <Switch
            aria-labelledby={modeId}
            checked={cluster.mode === "AP"}
            onCheckedChange={(on) => dispatch({ type: "setMode", mode: on ? "AP" : "CP" })}
          />
          <span className={cn(cluster.mode === "AP" ? "text-foreground" : "text-muted-foreground")} aria-hidden>
            AP
          </span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <Button variant="outline" size="sm" onClick={() => dispatch({ type: "split" })} disabled={isSplit}>
            <Scissors aria-hidden />
            Split 2 | 3
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="border-flow-success/50 text-flow-success hover:text-flow-success"
            onClick={() => dispatch({ type: "heal" })}
          >
            <HeartPulse aria-hidden />
            Heal
          </Button>
          <Button variant="ghost" size="icon-sm" aria-label="Reset" onClick={() => dispatch({ type: "reset" })}>
            <RotateCcw />
          </Button>
        </div>
      </div>

      <ClusterDiagram state={state} onToggleLink={(a, b) => dispatch({ type: "toggleLink", a, b })} highlight={highlight} />

      <ul className="grid grid-cols-5 gap-1" aria-label="Replica operations">
        {Array.from({ length: cluster.size }, (_, i) => (
          <li key={i} className="flex flex-col items-stretch gap-1">
            <span className="text-center font-mono text-[0.7rem] text-muted-foreground" aria-hidden>
              {replicaName(i)}
            </span>
            <Button
              variant="outline"
              size="xs"
              aria-label={`Write v${state.nextValue} on ${replicaName(i)}`}
              onClick={() => dispatch({ type: "write", at: i })}
            >
              Write
            </Button>
            <Button variant="outline" size="xs" aria-label={`Read on ${replicaName(i)}`} onClick={() => dispatch({ type: "read", at: i })}>
              Read
            </Button>
          </li>
        ))}
      </ul>

      <div className="mt-3 min-h-14 rounded-lg border bg-muted/30 px-3 py-2 text-sm" aria-live="polite">
        {result ? (
          <>
            <Badge variant="outline" className={cn("h-auto max-w-full whitespace-normal text-left", TONE_CLASS[result.tone])}>
              {result.badge}
            </Badge>
            <p className="mt-1 text-xs leading-5 text-muted-foreground">{result.text}</p>
          </>
        ) : awaitingHeal ? (
          <p className="text-xs leading-5 text-flow-side">
            Replicas that took writes on different sides of the split can reach each other again, but reconnecting
            doesn’t merge their values. Press Heal to reconcile.
          </p>
        ) : (
          <p className="text-xs leading-5 text-muted-foreground">
            Click a link’s midpoint to cut or restore it. Next write stores{" "}
            <span className="font-mono text-foreground">v{state.nextValue}</span>; ts is its logical timestamp.
          </p>
        )}
      </div>

      <Legend
        className="mt-3"
        items={[
          { label: "cut link", colour: "var(--flow-failure)", shape: "square" },
          { label: "no quorum (CP refuses)", colour: "var(--flow-failure)", shape: "ring" },
          { label: "behind the newest write", colour: "var(--flow-side)" },
        ]}
      />
    </SimFrame>
  );
}

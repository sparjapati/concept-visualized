"use client";

import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { StepPlayer } from "@/components/viz/step-player";
import { useFramePlayer } from "@/components/viz/use-frame-player";
import { RUNS, type AppNode, type Run } from "@/lib/sim/zookeeper";
import { cn } from "@/lib/utils";
import { runFrames } from "./state";
import { useElection } from "./store";

export const RUN_LABELS: Record<Run, string> = { crash: "Leader crashes", "gc-pause": "GC pause, no fencing", fenced: "GC pause, fenced" };

const PROCESS: Record<AppNode["process"], { label: string; className: string }> = {
  running: { label: "running", className: "text-muted-foreground" },
  crashed: { label: "crashed", className: "text-flow-failure" },
  paused: { label: "GC pause", className: "text-flow-side" },
};

const chip = "inline-flex items-center rounded border px-1 font-mono text-[10px] leading-4";

/** Captions run to two sentences; give each step time to be read. */
const STEP_MS = 3400;

/** Leader election with ephemeral sequential znodes: a crash, a GC pause, and a GC pause with fencing. */
export function ElectionSim() {
  const store = useElection();
  const { state, dispatch, simRef } = store;
  const frames = runFrames(state.variant);
  const player = useFramePlayer(store, frames.length - 1, STEP_MS);
  const f = frames[player.step];
  const lowest = f.election[0]?.owner;

  return (
    <SimFrame
      ref={simRef}
      label="Leader election"
      meta={`t = ${f.t} s`}
      controls={
        <>
          <OptionPicker
            label="Run"
            options={RUNS.map((r) => ({ value: r, label: RUN_LABELS[r] }))}
            value={state.variant}
            onChange={(run) => dispatch({ type: "setVariant", variant: run })}
          />
          <StepPlayer player={player} />
        </>
      }
      footnote="Session timeout 10 s. The lowest sequence number leads; each node watches only the znode just ahead of it."
    >
      <div className="mt-3 rounded-lg border p-2">
        <p className="font-mono text-[10px] tracking-wider text-muted-foreground uppercase">ZooKeeper</p>
        <div className="mt-1 flex flex-wrap items-center gap-1 font-mono text-[10px]">
          <span className="text-muted-foreground">/election:</span>
          {f.election.map((z) => (
            <span key={z.name} className={cn(chip, z.owner === lowest ? "border-flow-primary/70 bg-flow-primary/10" : "border-border")}>
              …{z.name.slice(-2)} {z.owner}
            </span>
          ))}
        </div>
        <p className="mt-1 font-mono text-[10px]">
          <span className="text-muted-foreground">/app/leader: </span>
          <span className="font-medium">{f.leaderZnode ?? "—"}</span>
        </p>
      </div>

      <div className="mt-2 grid grid-cols-3 gap-1.5">
        {f.nodes.map((n) => {
          const isLeader = f.leaderZnode === n.id;
          const wrongBelief = n.thinksLeader && !isLeader;
          return (
            <div
              key={n.id}
              className={cn(
                "min-w-0 rounded-lg border p-1.5 text-[11px] leading-4 transition-colors motion-reduce:transition-none",
                isLeader && "border-flow-primary/70 bg-flow-primary/5",
                wrongBelief && "border-flow-failure/60 bg-flow-failure/10",
                f.woken.includes(n.id) && "ring-2 ring-flow-side/60",
              )}
            >
              <p className="font-medium">
                Node {n.id}
                {n.thinksLeader && <span className={cn("ml-1 text-[10px]", wrongBelief ? "text-flow-failure" : "text-flow-primary")}>“leader”</span>}
              </p>
              <p className={PROCESS[n.process].className}>{PROCESS[n.process].label}</p>
              <p className={n.session === "expired" ? "text-flow-failure" : "text-muted-foreground"}>session {n.session}</p>
              <p className="truncate font-mono text-[10px] text-muted-foreground">{n.watching ? `watches …${n.watching.slice(-2)}` : " "}</p>
            </div>
          );
        })}
      </div>

      {f.storage && (
        <div className="mt-2 rounded-lg border p-2">
          <p className="font-mono text-[10px] tracking-wider text-muted-foreground uppercase">
            Storage{f.storage.fencing ? ` · highest token ${f.storage.highest}` : " · no fencing"}
          </p>
          <ul className="mt-1 space-y-0.5 font-mono text-[10px]">
            {f.storage.writes.map((w, i) => (
              <li key={i} className={cn(w.accepted ? "text-foreground" : "text-flow-failure line-through")}>
                {w.by} writes {w.what} (token {w.token}) {w.accepted ? "✓" : "rejected"}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="mt-2 min-h-[7rem] space-y-1.5 text-sm leading-5 text-pretty" aria-live="polite">
        <p>{f.caption}</p>
        {f.outcome && (
          <p
            className={cn(
              "rounded-lg border px-2.5 py-1.5 font-medium",
              f.outcome.tone === "success" ? "border-flow-success/50 bg-flow-success/10" : "border-flow-failure/50 bg-flow-failure/10",
            )}
          >
            {f.outcome.text}
          </p>
        )}
      </div>
    </SimFrame>
  );
}

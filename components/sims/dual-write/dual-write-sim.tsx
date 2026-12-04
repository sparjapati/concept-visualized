"use client";

import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { StepPlayer } from "@/components/viz/step-player";
import { useFramePlayer } from "@/components/viz/use-frame-player";
import { RUNS, type Actor, type DwFrame, type Run } from "@/lib/sim/dual-write";
import { cn } from "@/lib/utils";
import { runFrames } from "./state";
import { useDualWrite } from "./store";

export const RUN_LABELS: Record<Run, string> = {
  "publish-first": "Publish, then commit",
  "commit-first": "Commit, then publish",
  outbox: "Outbox only",
  "outbox-inbox": "Outbox + inbox",
};

const ORDER: Record<DwFrame["order"], { label: string; className: string }> = {
  none: { label: "no row", className: "border-dashed text-muted-foreground" },
  uncommitted: { label: "#42 uncommitted", className: "border-dashed border-flow-primary/70 text-flow-primary" },
  committed: { label: "#42", className: "border-flow-success/60 bg-flow-success/10 text-flow-success" },
  "rolled-back": { label: "#42 rolled back", className: "border-flow-failure/60 text-flow-failure line-through" },
};

const chip = "inline-flex items-center rounded border px-1 font-mono text-[10px] leading-4";
const active = "border-flow-primary/70 bg-flow-primary/5";

/** Captions run to two sentences; give each step time to be read. */
const STEP_MS = 3200;

/** Order #42 saved and announced to Inventory four ways, step by step. */
export function DualWriteSim() {
  const store = useDualWrite();
  const { state, dispatch, simRef } = store;
  const frames = runFrames(state.variant);
  const player = useFramePlayer(store, frames.length - 1, STEP_MS);
  const f = frames[player.step];
  const brokerActive = /publish|send\(/.test(f.statement ?? "");
  const isDown = (a: Actor) => f.down.includes(a);
  const doubled = f.reserved > 1 || (f.reserved > 0 && f.order === "rolled-back");

  return (
    <SimFrame
      ref={simRef}
      label="Save order #42, tell Inventory"
      meta={RUN_LABELS[state.variant]}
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
      footnote="Inventory should end with exactly 1 unit reserved, for an order that exists."
    >
      <div className="mt-3 grid grid-cols-3 gap-2 text-xs">
        <Box title="Order service" active={f.actor === "service" || f.actor === "relay"} down={isDown("service")}>
          <p className="text-[10px] text-muted-foreground">orders</p>
          <span className={cn(chip, ORDER[f.order].className)}>{ORDER[f.order].label}</span>
          {f.outbox && (
            <>
              <p className="mt-1.5 text-[10px] text-muted-foreground">outbox</p>
              {f.outbox.length === 0 ? (
                <span className={cn(chip, "border-dashed text-muted-foreground")}>empty</span>
              ) : (
                f.outbox.map((o) => (
                  <span key={o.id} className={cn(chip, o.status === "pending" ? "border-flow-side/60 text-flow-side" : "border-flow-success/60 text-flow-success")}>
                    {o.id} {o.status === "pending" ? "PENDING" : "PUBLISHED"}
                  </span>
                ))
              )}
              <p className={cn("mt-1.5 text-[10px]", isDown("relay") ? "text-flow-failure" : "text-muted-foreground")}>relay: {isDown("relay") ? "crashed" : "running"}</p>
            </>
          )}
        </Box>

        <Box title="Broker" active={brokerActive}>
          <p className="text-[10px] text-muted-foreground">orders topic</p>
          <div className="flex flex-wrap gap-1">
            {f.topic.length === 0 ? (
              <span className={cn(chip, "border-dashed text-muted-foreground")}>empty</span>
            ) : (
              f.topic.map((m, i) => (
                <span key={i} className={cn(chip, i > 0 ? "border-flow-side/60 text-flow-side" : "border-foreground/40")}>
                  {m}
                </span>
              ))
            )}
          </div>
        </Box>

        <Box title="Inventory" active={f.actor === "consumer"}>
          <p className="text-[10px] text-muted-foreground">reserved</p>
          <p className={cn("font-mono text-lg leading-6 tabular-nums", doubled ? "text-flow-failure" : f.reserved === 1 ? "text-flow-success" : "text-muted-foreground")}>{f.reserved}</p>
          {f.inbox && (
            <>
              <p className="mt-1 text-[10px] text-muted-foreground">inbox</p>
              <div className="flex flex-wrap gap-1">
                {f.inbox.length === 0 ? (
                  <span className={cn(chip, "border-dashed text-muted-foreground")}>empty</span>
                ) : (
                  f.inbox.map((id) => (
                    <span key={id} className={cn(chip, "border-flow-success/60 text-flow-success")}>
                      {id}
                    </span>
                  ))
                )}
              </div>
            </>
          )}
        </Box>
      </div>

      <pre className="mt-2 min-h-[4.5rem] overflow-x-auto rounded-lg border bg-muted/40 p-2 font-mono text-[10px] leading-4">
        {f.statement ?? (f.down.length > 0 ? `-- the ${f.down.join(", ")} process crashes` : " ")}
      </pre>

      <div className="mt-2 min-h-[7.5rem] space-y-1.5 text-sm leading-5 text-pretty" aria-live="polite">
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

function Box({ title, active: on, down, children }: { title: string; active: boolean; down?: boolean; children: React.ReactNode }) {
  return (
    <div
      className={cn(
        "min-w-0 space-y-0.5 rounded-lg border p-1.5 transition-colors motion-reduce:transition-none",
        on && active,
        down && "border-flow-failure/60 bg-flow-failure/10",
      )}
    >
      <p className="truncate text-[11px] font-medium">{title}</p>
      {children}
    </div>
  );
}

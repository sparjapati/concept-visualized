"use client";

import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { StepPlayer } from "@/components/viz/step-player";
import { useFramePlayer } from "@/components/viz/use-frame-player";
import { MODES, type BrokerItem, type ConsumerView, type Mode, type Status } from "@/lib/sim/message-queue-vs-pubsub";
import { cn } from "@/lib/utils";
import { modeFrames } from "./state";
import { useDelivery } from "./store";

export const MODE_LABELS: Record<Mode, string> = { queue: "Queue", pubsub: "Pub/sub", log: "Log + groups" };

const BROKER_LABELS: Record<Mode, string> = {
  queue: "Queue: kept until acked",
  pubsub: "Channel: stores nothing",
  log: "Log: every order retained",
};

const STATUS: Record<Status, { label: string; className: string }> = {
  idle: { label: "idle", className: "border-border text-muted-foreground" },
  busy: { label: "working", className: "border-flow-primary/60 text-flow-primary" },
  offline: { label: "offline", className: "border-flow-side/60 bg-flow-side/10 text-flow-side" },
  crashed: { label: "crashed", className: "border-flow-failure/60 bg-flow-failure/10 text-flow-failure" },
};

const ITEM: Record<BrokerItem["state"], string> = {
  waiting: "border-foreground/40",
  "in-flight": "border-dashed border-flow-primary/70 text-flow-primary",
  kept: "border-border bg-muted/50",
  passing: "border-flow-primary/70 bg-flow-primary/15",
};

const chip = "inline-flex items-center rounded border px-1 font-mono text-[10px] leading-4";

/** Captions run to two or three sentences; give each step time to be read. */
const STEP_MS = 3200;

/** Six orders sent through a queue, a basic pub/sub channel, or a retained log with consumer groups, tick by tick. */
export function DeliverySim() {
  const store = useDelivery();
  const { state, dispatch, simRef } = store;
  const frames = modeFrames(state.variant);
  const player = useFramePlayer(store, frames.length - 1, STEP_MS);
  const f = frames[player.step];
  const mode = state.variant;

  return (
    <SimFrame
      ref={simRef}
      label="Six orders, three deliveries"
      meta={`tick ${f.tick}`}
      controls={
        <>
          <OptionPicker
            label="Delivery"
            options={MODES.map((m) => ({ value: m, label: MODE_LABELS[m] }))}
            value={mode}
            onChange={(m) => dispatch({ type: "setVariant", variant: m })}
          />
          <StepPlayer player={player} label="Tick" />
        </>
      }
      footnote="One order is sent per tick. Green: finished or received. Struck through in red: missed for good."
    >
      <div className="mt-3 flex items-center justify-between gap-2 text-xs">
        <span className="font-medium">Producer</span>
        <span className="font-mono text-muted-foreground">{f.sent ? <span className={cn(chip, "border-flow-primary/70 text-foreground")}>sends #{f.sent}</span> : "idle"}</span>
      </div>

      <div className="mt-2 rounded-lg border p-2">
        <p className="font-mono text-[10px] tracking-wider text-muted-foreground uppercase">{BROKER_LABELS[mode]}</p>
        <div className="mt-1.5 flex min-h-5 flex-wrap gap-1">
          {f.broker.length === 0 ? (
            <span className="text-xs text-muted-foreground">empty</span>
          ) : (
            f.broker.map((b) => (
              <span key={b.id} className={cn(chip, ITEM[b.state])}>
                #{b.id}
                {b.by && <span className="ml-0.5 text-[9px]">→{b.by}</span>}
              </span>
            ))
          )}
        </div>
        {f.offsets && (
          <p className="mt-1.5 font-mono text-[10px] text-muted-foreground">
            {f.offsets.map((o) => `${o.group} read to ${o.read}`).join(" · ")}
          </p>
        )}
      </div>

      <ul className="mt-2 space-y-1.5">
        {f.consumers.map((c) => (
          <ConsumerRow key={c.id} c={c} />
        ))}
      </ul>

      <p className="mt-3 min-h-[7.5rem] text-sm leading-5 text-pretty" aria-live="polite">
        {f.caption}
      </p>
    </SimFrame>
  );
}

function ConsumerRow({ c }: { c: ConsumerView }) {
  const status = STATUS[c.status];
  return (
    <li className="rounded-lg border px-2 py-1.5">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="min-w-0 truncate font-medium">{c.label}</span>
        <span className="flex shrink-0 items-center gap-1">
          {c.holding !== undefined && (
            <span className={cn(chip, c.status === "crashed" ? "border-flow-failure/60 text-flow-failure" : "border-dashed border-flow-primary/70 text-flow-primary")}>
              #{c.holding}
            </span>
          )}
          <span className={cn("rounded-full border px-1.5 font-mono text-[10px] leading-4", status.className)}>{status.label}</span>
        </span>
      </div>
      <div className="mt-1 flex min-h-4 flex-wrap gap-1">
        {[...c.done.map((id) => ({ id, missed: false })), ...c.missed.map((id) => ({ id, missed: true }))]
          .sort((a, b) => a.id - b.id)
          .map(({ id, missed }) => (
            <span
              key={`${missed ? "m" : "d"}${id}`}
              className={cn(chip, missed ? "border-flow-failure/50 text-flow-failure line-through" : "border-flow-success/60 bg-flow-success/10 text-flow-success")}
            >
              #{id}
            </span>
          ))}
      </div>
    </li>
  );
}

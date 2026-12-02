"use client";

import { Boxes, Database, Send, Warehouse } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { StepPlayer } from "@/components/viz/step-player";
import { useFramePlayer } from "@/components/viz/use-frame-player";
import { RESERVE_QTY, type FrameTone, type Lane, type OutboxScenario, type PipelineState } from "@/lib/sim/outbox-inbox";
import { cn } from "@/lib/utils";
import { outboxFrames } from "./state";
import { useOutbox } from "./store";

const SCENARIOS: { value: OutboxScenario; label: string }[] = [
  { value: "happy", label: "Everything works" },
  { value: "relay-crash", label: "Publisher crashes after the ack" },
  { value: "offset-fail", label: "Offset commit fails" },
  { value: "consumer-crash", label: "Consumer crashes before COMMIT" },
];

const ACTIVE: Record<FrameTone, string> = {
  primary: "border-flow-primary ring-2 ring-flow-primary/30",
  success: "border-flow-success ring-2 ring-flow-success/30",
  failure: "border-flow-failure ring-2 ring-flow-failure/30",
  side: "border-flow-side ring-2 ring-flow-side/30",
};

const OUTBOX_TONE: Record<PipelineState["outbox"]["status"], string> = {
  none: "text-muted-foreground",
  PENDING: "text-foreground",
  PROCESSING: "text-flow-primary",
  PUBLISHED: "text-flow-success",
};

function LaneCard({
  title,
  icon: Icon,
  active,
  tone,
  children,
}: {
  title: string;
  icon: LucideIcon;
  active: boolean;
  tone: FrameTone;
  children: React.ReactNode;
}) {
  return (
    <li className={cn("min-w-0 rounded-lg border p-2.5 motion-safe:transition-shadow", active && ACTIVE[tone])}>
      <p className="flex items-center gap-1.5 text-sm font-medium">
        <Icon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
        {title}
      </p>
      <div className="mt-1.5 space-y-0.5 font-mono text-[0.7rem] leading-5">{children}</div>
    </li>
  );
}

/** One order's OrderPlaced event from the outbox, through Kafka, into Inventory's inbox, under four failure cases. */
export function OutboxInboxSim() {
  const store = useOutbox();
  const { state, dispatch, simRef } = store;
  const frames = outboxFrames(state.variant);
  const player = useFramePlayer(store, frames.length - 1, 1600);
  const f = frames[player.step];
  const s = f.state;
  const on = (lane: Lane) => f.lane === lane;
  const publisher = s.publisherDown
    ? s.outbox.claimedBy === "publisher-1"
      ? "publisher-1: crashed"
      : "publisher-1 down; publisher-2 up"
    : "publisher-1 up";

  return (
    <SimFrame
      ref={simRef}
      label="Outbox → Kafka → inbox"
      meta="order 42 · event e-77"
      controls={
        <OptionPicker
          label="What goes wrong"
          options={SCENARIOS}
          value={state.variant}
          onChange={(variant) => dispatch({ type: "setVariant", variant })}
        />
      }
    >
      <div className="mt-3">
        <StepPlayer player={player} />
      </div>

      <ol className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 md:grid-cols-4" aria-label="The pipeline">
        <LaneCard title="Order Service" icon={Database} active={on("order")} tone={f.tone}>
          <p className="text-muted-foreground">orders DB</p>
          <p>order 42: {s.order === "none" ? "—" : s.order}</p>
          <p className={OUTBOX_TONE[s.outbox.status]}>outbox: {s.outbox.status === "none" ? "—" : s.outbox.status}</p>
          {s.outbox.claimedBy && <p className="text-muted-foreground lg:truncate">claimed_by {s.outbox.claimedBy}</p>}
        </LaneCard>
        <LaneCard title="Outbox publisher" icon={Send} active={on("publisher")} tone={f.tone}>
          <p className={s.publisherDown ? "text-flow-failure" : undefined}>{publisher}</p>
          <p className="text-muted-foreground">polls every 500 ms</p>
        </LaneCard>
        <LaneCard title="Kafka" icon={Boxes} active={on("kafka")} tone={f.tone}>
          {s.kafka.length === 0 && <p className="text-muted-foreground">no messages</p>}
          {s.kafka.map((e, i) => (
            <p key={i} className={i > 0 ? "text-flow-failure" : "text-flow-success"}>
              {e} OrderPlaced{i > 0 && " (dup)"}
            </p>
          ))}
          <p className="text-muted-foreground">deliveries: {s.deliveries}</p>
        </LaneCard>
        <LaneCard title="Inventory Service" icon={Warehouse} active={on("inventory")} tone={f.tone}>
          <p>inbox: {s.inbox.length ? s.inbox.join(", ") : "—"}</p>
          {s.lastInboxInsert !== null && (
            <p className={s.lastInboxInsert ? "text-flow-success" : "text-flow-side"}>
              last insert: {s.lastInboxInsert} row{s.lastInboxInsert === 1 ? "" : "s"}
            </p>
          )}
          <p className={s.reserved > RESERVE_QTY ? "text-flow-failure" : undefined}>SKU-1 reserved: {s.reserved}</p>
          <p className={s.offsetCommitted < s.deliveries ? "text-flow-side" : "text-muted-foreground"}>
            offset: {s.deliveries === 0 ? "—" : s.offsetCommitted < s.deliveries ? "not committed" : "committed"}
          </p>
        </LaneCard>
      </ol>

      <p className="mt-3 min-h-[3rem] text-sm leading-6 text-pretty" aria-live="polite">
        {f.caption}
      </p>
    </SimFrame>
  );
}

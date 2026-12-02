"use client";

import { Lock } from "lucide-react";
import { Legend } from "@/components/viz/legend";
import { OptionPicker } from "@/components/viz/option-picker";
import { entityColourOf } from "@/components/viz/palette";
import { SimFrame } from "@/components/viz/sim-frame";
import { StepPlayer } from "@/components/viz/step-player";
import { useFramePlayer } from "@/components/viz/use-frame-player";
import {
  BATCH_SIZE,
  describeClaimLine,
  duplicateSends,
  isFinished,
  pendingCounts,
  waitTicks,
  type ClaimMode,
  type ClaimTone,
  type JobRow,
  type Worker,
} from "@/lib/sim/work-claiming";
import { cn } from "@/lib/utils";
import { claimingFrames } from "./state";
import { useClaiming } from "./store";

const MODES: { value: ClaimMode; label: string }[] = [
  { value: "for-update", label: "FOR UPDATE" },
  { value: "skip-locked", label: "SKIP LOCKED only" },
  { value: "atomic", label: "Atomic claim" },
];

const WORKER_NAMES = ["A", "B"] as const;

const TEXT: Record<ClaimTone, string> = {
  primary: "text-flow-primary",
  success: "text-flow-success",
  failure: "text-flow-failure",
  side: "text-flow-side",
  muted: "text-muted-foreground",
};

const CARD: Record<ClaimTone, string> = {
  primary: "border-flow-primary/50 bg-flow-primary/10",
  success: "border-flow-success/50 bg-flow-success/10",
  failure: "border-flow-failure/50 bg-flow-failure/10",
  side: "border-flow-side/50 bg-flow-side/10",
  muted: "border-border bg-muted/40",
};

/** Log lines shown at once; older ones scroll off the top. */
const MAX_ROWS = 4;

function workerLook(w: Worker, mode: ClaimMode): { text: string; tone: ClaimTone } {
  const batch = w.batch.join(", ");
  switch (w.phase) {
    case "idle":
      return { text: "about to poll", tone: "muted" };
    case "waiting":
      return { text: `blocked on row ${w.waitingOn}`, tone: "side" };
    case "selected":
      return { text: `locks rows ${batch}`, tone: "primary" };
    case "ready":
      return mode === "atomic" ? { text: `claimed ${batch}`, tone: "primary" } : { text: `committed: ${batch} free`, tone: "side" };
    case "publishing":
      return { text: `publishing ${batch} (slow)`, tone: "primary" };
    case "sent":
      return { text: `Kafka acked ${batch}`, tone: "success" };
    case "done":
      return { text: "done", tone: "muted" };
  }
}

function rowLook(r: JobRow): { tone: ClaimTone } {
  if (r.sends > 1) return { tone: "failure" };
  if (r.status === "PUBLISHED") return { tone: "success" };
  if (r.status === "PROCESSING") return { tone: "primary" };
  return { tone: "muted" };
}

/** Two publishers draining a six-row outbox table: FOR UPDATE, SKIP LOCKED alone, or atomic claiming. */
export function WorkClaimingSim() {
  const store = useClaiming();
  const { state, dispatch, simRef } = store;
  const frames = claimingFrames(state.variant);
  const player = useFramePlayer(store, frames.length - 1);
  const s = frames[player.step];
  const mode = state.variant;
  const dups = duplicateSends(s);
  const waited = waitTicks(s);
  const counts = pendingCounts(s);
  const previousLog = player.step > 0 ? frames[player.step - 1].log.length : 0;
  const firstShown = Math.max(0, s.log.length - MAX_ROWS);
  const shown = s.log.slice(firstShown);

  return (
    <SimFrame
      ref={simRef}
      label="Workers claiming rows"
      meta={`outbox · LIMIT ${BATCH_SIZE}`}
      controls={
        <OptionPicker
          label="How each publisher takes its batch"
          options={MODES}
          value={mode}
          onChange={(variant) => dispatch({ type: "setVariant", variant })}
        />
      }
    >
      <div className="mt-3">
        <StepPlayer player={player} label="Tick" />
      </div>

      <p className="mt-2 flex flex-wrap gap-x-3 font-mono text-xs font-medium lg:flex-nowrap lg:overflow-hidden lg:whitespace-nowrap" aria-live="polite">
        <span className={waited ? "text-flow-side" : "text-flow-success"}>waited {waited} ticks</span>
        <span className={dups.length ? "text-flow-failure" : "text-flow-success"}>
          duplicates: {dups.length ? `rows ${dups.join(",")}` : "none"}
        </span>
        {isFinished(s) && <span className="text-muted-foreground">finished</span>}
      </p>

      <ul className="mt-2 grid grid-cols-2 gap-1.5" aria-label="Publishers">
        {s.workers.map((w) => {
          const look = workerLook(w, mode);
          return (
            <li key={w.name} className={cn("min-w-0 rounded-lg border px-2 py-1.5 text-xs", CARD[look.tone])}>
              <p className="flex items-center justify-between gap-1.5 text-sm font-medium">
                <span className="flex items-center gap-1.5">
                  <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ backgroundColor: entityColourOf(WORKER_NAMES, w.name) }} />
                  Publisher {w.name}
                </span>
                <span className={cn("font-mono text-[0.65rem] font-normal", w.txnOpen ? "text-flow-side" : "text-muted-foreground opacity-60")}>
                  {w.txnOpen ? "txn open" : "no txn"}
                </span>
              </p>
              <p title={look.text} className={cn("mt-0.5 font-mono text-[0.7rem] leading-4 lg:truncate", TEXT[look.tone])}>
                {look.text}
              </p>
            </li>
          );
        })}
      </ul>

      <ul className="mt-2 grid grid-cols-3 gap-1.5" aria-label="Outbox rows">
        {s.rows.map((r) => {
          const look = rowLook(r);
          return (
            <li key={r.id} className={cn("min-w-0 rounded-lg border px-1.5 py-1 font-mono text-[0.7rem] leading-4", CARD[look.tone])}>
              <p className="flex items-center justify-between gap-1">
                <span className="font-sans text-xs font-medium">row {r.id}</span>
                {r.lockedBy ? (
                  <span className="flex items-center gap-0.5" style={{ color: entityColourOf(WORKER_NAMES, r.lockedBy) }}>
                    <Lock aria-hidden className="size-3" />
                    <span className="sr-only">locked by</span>
                    {r.lockedBy}
                  </span>
                ) : (
                  <span className="sr-only">unlocked</span>
                )}
              </p>
              <p className={cn("lg:truncate", TEXT[look.tone])}>
                {r.status === "PROCESSING" ? `PROC · ${r.claimedBy}` : r.status}
              </p>
              <p className={cn(r.sends > 1 ? "text-flow-failure" : "text-muted-foreground")}>
                Kafka ×{r.sends}
              </p>
            </li>
          );
        })}
      </ul>

      <p className="mt-2 font-mono text-[0.7rem] text-muted-foreground lg:truncate">
        COUNT PENDING: {counts.all} · with SKIP LOCKED:{" "}
        <span className={counts.skipLocked < counts.all ? "text-flow-side" : undefined}>{counts.skipLocked}</span>
      </p>

      <ol
        className="mt-2 min-h-[6rem] rounded-lg border bg-muted/30 px-2 py-1.5 font-mono text-[0.7rem] leading-5 lg:h-[6rem] lg:overflow-hidden"
        aria-label="What the publishers did"
      >
        {shown.length === 0 && <li className="text-muted-foreground">Press Next or Play: both publishers poll at once.</li>}
        {shown.map((line, i) => (
          <li
            key={firstShown + i}
            title={describeClaimLine(line)}
            className={cn("lg:truncate", TEXT[line.tone], firstShown + i < previousLog && "opacity-55")}
          >
            {describeClaimLine(line)}
          </li>
        ))}
      </ol>
      <p className="sr-only" aria-live="polite">
        {s.log.slice(previousLog).map(describeClaimLine).join(". ")}
      </p>

      <Legend
        className="mt-2"
        items={[
          { label: "publisher A (slow Kafka)", colour: entityColourOf(WORKER_NAMES, "A") },
          { label: "publisher B", colour: entityColourOf(WORKER_NAMES, "B") },
          { label: "published once", colour: "var(--flow-success)", shape: "square" },
          { label: "duplicate", colour: "var(--flow-failure)", shape: "square" },
          { label: "waiting, locks held", colour: "var(--flow-side)", shape: "square" },
        ]}
      />
    </SimFrame>
  );
}

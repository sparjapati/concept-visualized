"use client";

import { ArrowRight } from "lucide-react";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { StepPlayer } from "@/components/viz/step-player";
import { useFramePlayer } from "@/components/viz/use-frame-player";
import { PATTERNS, type Actor, type Entry, type Hop, type Tone } from "@/lib/sim/caching";
import { cn } from "@/lib/utils";
import { cachingFrames } from "./state";
import { useCaching } from "./store";

export const PATTERN_LABELS: Record<(typeof PATTERNS)[number], string> = {
  "cache-aside": "Cache-aside",
  "read-through": "Read-through",
  "write-through": "Write-through",
  "write-behind": "Write-behind",
  "write-around": "Write-around",
};

const ACTOR: Record<Actor, string> = { app: "App", cache: "Cache", db: "Database", background: "Background" };

const HOP_TONE: Record<NonNullable<Hop["tone"]>, string> = {
  hit: "text-flow-success",
  miss: "text-flow-side",
  lost: "text-flow-failure line-through",
};

const OUTCOME: Record<Tone, string> = {
  success: "border-flow-success/50 bg-flow-success/10",
  failure: "border-flow-failure/50 bg-flow-failure/10",
  side: "border-flow-side/50 bg-flow-side/10",
};

/** Captions run to two sentences; give each step time to be read. */
const STEP_MS = 2600;

/** One key moving through a cache and a database under each read/write pattern, a step at a time. */
export function CacheSim() {
  const store = useCaching();
  const { state, dispatch, simRef } = store;
  const frames = cachingFrames(state.variant);
  const player = useFramePlayer(store, frames.length - 1, STEP_MS);
  const frame = frames[player.step];

  return (
    <SimFrame
      ref={simRef}
      label="A cache in front of a database"
      meta={PATTERN_LABELS[state.variant]}
      controls={
        <>
          <OptionPicker
            label="Pattern"
            options={PATTERNS.map((p) => ({ value: p, label: PATTERN_LABELS[p] }))}
            value={state.variant}
            onChange={(pattern) => dispatch({ type: "setVariant", variant: pattern })}
          />
          <StepPlayer player={player} />
        </>
      }
      footnote="Picking a pattern restarts the run. Leaving the tab pauses it."
    >
      <div className="mt-3 grid grid-cols-2 gap-2">
        <Store title="Cache" subtitle="fast, small, a copy" entries={frame.cache} changed={frame.changed.cache} />
        <Store title="Database" subtitle="slow, the source of truth" entries={frame.db} changed={frame.changed.db} />
      </div>
      {frame.pending.length > 0 && (
        <p className="mt-2 rounded-lg border border-dashed border-flow-side/60 px-2.5 py-1.5 font-mono text-xs text-flow-side">
          queued for the database: {frame.pending.map((e) => `${e.key} = ${e.value}`).join(", ")}
        </p>
      )}

      <div className="mt-3 rounded-lg bg-muted px-2.5 py-2">
        <p className="flex items-baseline justify-between gap-2 font-mono text-xs">
          <span className="font-medium">{frame.op ?? "—"}</span>
          <span className="text-muted-foreground tabular-nums">
            trips: cache {frame.trips.cache} · db {frame.trips.db}
          </span>
        </p>
        <ol className="mt-1.5 min-h-[3.75rem] space-y-0.5 font-mono text-xs" aria-label="Hops in this step">
          {frame.hops.map((h, i) => (
            <li key={i} className="flex items-center gap-1.5">
              <span className="w-[4.5rem] shrink-0 text-right text-muted-foreground">{ACTOR[h.from]}</span>
              <ArrowRight aria-label="to" className="size-3 shrink-0 text-muted-foreground" />
              <span className="w-[4.25rem] shrink-0">{ACTOR[h.to]}</span>
              <span className={cn("min-w-0 break-words", h.tone && HOP_TONE[h.tone])}>{h.label}</span>
            </li>
          ))}
        </ol>
      </div>

      <div className="mt-2.5 min-h-15 space-y-1.5 text-sm leading-5 text-pretty" aria-live="polite">
        <p>{frame.caption}</p>
        {frame.outcome && <p className={cn("rounded-lg border px-2.5 py-1.5", OUTCOME[frame.outcome.tone])}>{frame.outcome.text}</p>}
      </div>
    </SimFrame>
  );
}

function Store({ title, subtitle, entries, changed }: { title: string; subtitle: string; entries: Entry[]; changed: string[] }) {
  return (
    <div className="rounded-lg border p-2">
      <p className="text-sm font-medium">{title}</p>
      <p className="text-[11px] leading-4 text-muted-foreground">{subtitle}</p>
      <ul className="mt-1.5 min-h-[4.5rem] space-y-1 font-mono text-xs">
        {entries.length === 0 && <li className="text-muted-foreground">empty</li>}
        {entries.map((e) => (
          <li
            key={e.key}
            className={cn(
              "rounded border px-1.5 py-0.5 transition-colors motion-reduce:transition-none",
              changed.includes(e.key) ? "border-flow-primary/60 bg-flow-primary/10" : "border-border",
            )}
          >
            {e.key} = {e.value}
          </li>
        ))}
      </ul>
    </div>
  );
}

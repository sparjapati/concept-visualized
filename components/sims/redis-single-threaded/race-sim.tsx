"use client";

import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { StepPlayer } from "@/components/viz/step-player";
import { useFramePlayer } from "@/components/viz/use-frame-player";
import { EXPECTED, RACES, type ClientId, type LogEntry, type Race, type Tone } from "@/lib/sim/redis-single-threaded";
import { cn } from "@/lib/utils";
import { raceRunFrames } from "./state";
import { useRedisRace } from "./store";

export const RACE_LABELS: Record<Race, string> = {
  "get-set": "GET + SET",
  incr: "INCR",
  watch: "WATCH",
  lua: "Lua",
};

/** Client A in the primary colour, B in the side colour, everywhere in the sim. */
const CLIENT: Record<ClientId, { badge: string; card: string }> = {
  A: { badge: "bg-flow-primary text-background", card: "border-flow-primary/70 bg-flow-primary/10" },
  B: { badge: "bg-flow-side text-background", card: "border-flow-side/70 bg-flow-side/10" },
};

const OUTCOME: Record<Tone, string> = {
  success: "border-flow-success/50 bg-flow-success/10",
  failure: "border-flow-failure/50 bg-flow-failure/10",
};

/** Captions run to two sentences; give each step time to be read. */
const STEP_MS = 3000;

function Badge({ client }: { client: ClientId }) {
  return <span className={cn("inline-grid size-4 shrink-0 place-items-center rounded font-mono text-[10px] font-semibold", CLIENT[client].badge)}>{client}</span>;
}

/** Two clients adding one to the same counter, four ways, through Redis’s single execution thread. */
export function RaceSim() {
  const store = useRedisRace();
  const { state, dispatch, simRef } = store;
  const frames = raceRunFrames(state.variant);
  const player = useFramePlayer(store, frames.length - 1, STEP_MS);
  const frame = frames[player.step];
  const counterChanged = frame.changed.includes("counter");

  return (
    <SimFrame
      ref={simRef}
      label="Two clients, one counter"
      meta={RACE_LABELS[state.variant]}
      controls={
        <>
          <OptionPicker
            label="Run"
            options={RACES.map((r) => ({ value: r, label: RACE_LABELS[r] }))}
            value={state.variant}
            onChange={(race) => dispatch({ type: "setVariant", variant: race })}
          />
          <StepPlayer player={player} />
        </>
      }
      footnote="One execution thread runs every command, start to finish, one at a time."
    >
      <div className="mt-3 grid grid-cols-2 gap-2">
        {(["A", "B"] as const).map((c) => {
          const view = frame.clients[c];
          return (
            <div key={c} className={cn("rounded-lg border p-2 transition-colors motion-reduce:transition-none", frame.changed.includes(c) ? CLIENT[c].card : "border-border")}>
              <p className="flex items-center gap-1.5 text-sm font-medium">
                <Badge client={c} /> Client {c}
              </p>
              <dl className="mt-1 space-y-0.5 font-mono text-[11px] leading-4">
                <div>
                  <dt className="inline text-muted-foreground">holds: </dt>
                  <dd className="inline">{view.holds ?? "—"}</dd>
                </div>
                <div>
                  <dt className="inline text-muted-foreground">last reply: </dt>
                  <dd className="inline">{view.last ?? "—"}</dd>
                </div>
              </dl>
            </div>
          );
        })}
      </div>

      <div className="mt-2 rounded-lg border p-2">
        <div className="flex items-baseline justify-between gap-2">
          <p className="text-sm font-medium">Redis</p>
          <p
            className={cn(
              "rounded border px-1.5 font-mono text-xs tabular-nums transition-colors motion-reduce:transition-none",
              counterChanged ? "border-flow-primary/70 bg-flow-primary/10" : "border-transparent",
            )}
            aria-live="polite"
          >
            counter = {frame.counter}
            <span className="text-muted-foreground"> (want {EXPECTED})</span>
          </p>
        </div>
        <div className="mt-1.5 grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-2 gap-y-1 font-mono text-[11px]">
          <span className="text-muted-foreground">thread</span>
          <span className="flex min-h-5 items-center gap-1.5">
            {frame.executing ? (
              <>
                <Badge client={frame.executing.client} />
                <span className="min-w-0 break-words">{frame.executing.text}</span>
              </>
            ) : (
              <span className="text-muted-foreground">idle</span>
            )}
          </span>
          <span className="text-muted-foreground">waiting</span>
          <span className="flex min-h-5 flex-wrap items-center gap-1.5">
            {frame.waiting.length === 0 && <span className="text-muted-foreground">—</span>}
            {frame.waiting.map((w, i) => (
              <span key={i} className="flex items-center gap-1 rounded border border-dashed px-1">
                <Badge client={w.client} />
                {w.text}
              </span>
            ))}
          </span>
        </div>
      </div>

      <div className="mt-2 rounded-lg border p-2">
        <p className="text-sm font-medium">
          Commands run <span className="text-[11px] font-normal text-muted-foreground">in the order the thread ran them</span>
        </p>
        <ol className="mt-1.5 min-h-[8.25rem] space-y-1 font-mono text-[11px]" aria-label="Commands the thread ran, oldest first">
          {frame.log.length === 0 && <li className="text-muted-foreground">none yet</li>}
          {frame.log.map((e, i) => (
            <LogRow key={i} entry={e} changed={frame.changed.includes(`log:${i}`)} />
          ))}
        </ol>
      </div>

      <div className="mt-3 min-h-[7.5rem] space-y-1.5 text-sm leading-5 text-pretty" aria-live="polite">
        <p className="font-mono text-xs font-medium">{frame.step}</p>
        <p>{frame.caption}</p>
        {frame.outcome && <p className={cn("rounded-lg border px-2.5 py-1.5", OUTCOME[frame.outcome.tone])}>{frame.outcome.text}</p>}
      </div>
    </SimFrame>
  );
}

function LogRow({ entry, changed }: { entry: LogEntry; changed: boolean }) {
  return (
    <li
      className={cn(
        "grid grid-cols-[1rem_minmax(0,1fr)_auto] items-baseline gap-1.5 rounded border px-1.5 py-0.5 transition-colors motion-reduce:transition-none",
        changed ? CLIENT[entry.client].card : "border-border",
      )}
    >
      <Badge client={entry.client} />
      <span className="min-w-0 break-words">{entry.text}</span>
      <span className={cn("text-[10px]", entry.aborted ? "text-flow-failure" : "text-muted-foreground")}>→ {entry.reply}</span>
    </li>
  );
}

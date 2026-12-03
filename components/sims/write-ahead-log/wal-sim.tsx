"use client";

import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { StepPlayer } from "@/components/viz/step-player";
import { useFramePlayer } from "@/components/viz/use-frame-player";
import { RUNS, type Client, type LogRecord, type Page, type Phase, type RecordState, type Tone, type WalRun } from "@/lib/sim/write-ahead-log";
import { cn } from "@/lib/utils";
import { walRunFrames } from "./state";
import { useWal } from "./store";

export const RUN_LABELS: Record<WalRun, string> = {
  "no-log": "No log",
  wal: "WAL",
  "ack-early": "Ack before fsync",
  "crash-mid": "REDO + UNDO",
};

const PHASE: Record<Phase, { label: string; className: string }> = {
  running: { label: "running", className: "border-flow-primary/50 text-flow-primary" },
  crashed: { label: "power off", className: "border-flow-failure/60 bg-flow-failure/10 text-flow-failure" },
  recovering: { label: "recovering", className: "border-flow-side/60 text-flow-side" },
  done: { label: "recovered", className: "border-border text-muted-foreground" },
};

const CLIENT: Record<Client, string> = { idle: "—", waiting: "waiting", ok: "told OK", dropped: "connection lost" };

const RECORD: Record<RecordState, { label: string; row: string; badge: string }> = {
  cached: { label: "page cache", row: "border-dashed border-muted-foreground/50", badge: "text-muted-foreground" },
  durable: { label: "fsynced", row: "border-border", badge: "text-flow-success" },
  lost: { label: "lost", row: "border-flow-failure/50 text-muted-foreground line-through", badge: "text-flow-failure no-underline" },
  torn: { label: "torn", row: "border-flow-failure/60 bg-flow-failure/10", badge: "text-flow-failure" },
  truncated: { label: "truncated", row: "border-border text-muted-foreground line-through", badge: "text-muted-foreground" },
};

const OUTCOME: Record<Tone, string> = {
  success: "border-flow-success/50 bg-flow-success/10",
  failure: "border-flow-failure/50 bg-flow-failure/10",
};

const outlined = "border-flow-primary/70 bg-flow-primary/10";

/** Captions run to two sentences; give each step time to be read. */
const STEP_MS = 3000;

/** One ₹500 transfer between two accounts: memory, the log and the data files, across a crash. */
export function WalSim() {
  const store = useWal();
  const { state, dispatch, simRef } = store;
  const frames = walRunFrames(state.variant);
  const player = useFramePlayer(store, frames.length - 1, STEP_MS);
  const frame = frames[player.step];
  const hasLog = frame.log.length > 0;

  return (
    <SimFrame
      ref={simRef}
      label="Committing a transfer"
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
      footnote="A page’s LSN is the last log record it reflects."
    >
      <div className="mt-3 flex items-center justify-between gap-2 font-mono text-xs">
        <span className={cn("rounded-full border px-2 py-0.5", PHASE[frame.phase].className)}>{PHASE[frame.phase].label}</span>
        <span className="text-muted-foreground">
          client: <span className={cn(frame.client === "ok" && "text-foreground")}>{CLIENT[frame.client]}</span>
        </span>
      </div>

      <div className="mt-2 grid grid-cols-2 gap-2">
        <Pages title="Memory" subtitle="lost on a crash" pages={frame.memory} prefix="mem" changed={frame.changed} />
        <Pages title="Data files" subtitle="random writes" pages={frame.disk} prefix="disk" changed={frame.changed} />
      </div>

      <div className="mt-2 rounded-lg border p-2">
        <p className="text-sm font-medium">
          Log <span className="text-[11px] font-normal text-muted-foreground">append-only, one sequential file</span>
        </p>
        {hasLog ? (
          <ol className="mt-1.5 space-y-1 font-mono text-[11px]" aria-label="Log records, oldest first">
            {frame.log.map((r) => (
              <LogRow key={r.lsn} record={r} changed={frame.changed.includes(`log:${r.lsn}`)} />
            ))}
          </ol>
        ) : (
          <p className="mt-1.5 font-mono text-xs text-muted-foreground">no log: pages are written in place</p>
        )}
      </div>

      <div className="mt-3 min-h-[7rem] space-y-1.5 text-sm leading-5 text-pretty" aria-live="polite">
        <p className="font-mono text-xs font-medium">{frame.step}</p>
        <p>{frame.caption}</p>
        {frame.outcome && <p className={cn("rounded-lg border px-2.5 py-1.5", OUTCOME[frame.outcome.tone])}>{frame.outcome.text}</p>}
      </div>
    </SimFrame>
  );
}

function Pages({
  title,
  subtitle,
  pages,
  prefix,
  changed,
}: {
  title: string;
  subtitle: string;
  pages: Page[] | null;
  prefix: "mem" | "disk";
  changed: string[];
}) {
  return (
    <div className="rounded-lg border p-2">
      <p className="text-sm font-medium">{title}</p>
      <p className="text-[11px] leading-4 text-muted-foreground">{subtitle}</p>
      <ul className="mt-1.5 min-h-[3.25rem] space-y-1 font-mono text-xs">
        {pages === null && <li className="py-1 text-flow-failure">empty: power off</li>}
        {pages?.map((p) => (
          <li
            key={p.id}
            className={cn(
              "flex items-baseline justify-between gap-1 rounded border px-1.5 py-0.5 transition-colors motion-reduce:transition-none",
              changed.includes(`${prefix}:${p.id}`) ? outlined : "border-border",
            )}
          >
            <span>
              {p.id} = ₹{p.balance.toLocaleString("en-IN")}
            </span>
            <span className="text-[10px] text-muted-foreground">LSN {p.lsn}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function LogRow({ record, changed }: { record: LogRecord; changed: boolean }) {
  const look = RECORD[record.state];
  return (
    <li
      className={cn(
        "grid grid-cols-[2rem_minmax(0,1fr)_auto] items-baseline gap-1.5 rounded border px-1.5 py-0.5 transition-colors motion-reduce:transition-none",
        look.row,
        changed && record.state !== "lost" && record.state !== "torn" && outlined,
        record.kind === "checkpoint" && "text-muted-foreground",
      )}
    >
      <span className="text-muted-foreground">{record.lsn}</span>
      <span className="min-w-0 break-words">{record.text}</span>
      <span className={cn("text-[10px]", look.badge)}>{look.label}</span>
    </li>
  );
}

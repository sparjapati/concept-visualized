"use client";

import { useId, useRef } from "react";
import { Pause, Play, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { singleValue } from "@/components/ui/slider-value";
import { Switch } from "@/components/ui/switch";
import { OptionPicker } from "@/components/viz/option-picker";
import { entityColour } from "@/components/viz/palette";
import { SimFrame } from "@/components/viz/sim-frame";
import { useSimClock } from "@/hooks/use-sim-clock";
import { useStopOnLeave } from "@/hooks/use-stop-on-leave";
import {
  loadAggregate,
  nextApplyIn,
  projectionStatus,
  stateAt,
  type CommandResult,
  type DomainEvent,
  type ProjectionStatus,
} from "@/lib/sim/event-sourcing-cqrs";
import { cn } from "@/lib/utils";
import { DEPOSIT, LAGS, WITHDRAW, isRunning, type EsState, type LastAction } from "./state";
import { useEventSourcing } from "./store";

const ROWS_SHOWN = 6;

const secs = (ms: number) => `${(ms / 1000).toFixed(ms < 1000 ? 1 : 0)} s`;

function eventText(e: DomainEvent): string {
  switch (e.type) {
    case "AccountOpened":
      return `AccountOpened  owner=${e.owner}`;
    case "Deposited":
      return `Deposited      +${e.amount}`;
    case "Withdrawn":
      return `Withdrawn      −${e.amount}`;
    case "OwnerRenamed":
      return `OwnerRenamed   ${e.owner}`;
  }
}

/** A bank account stored as events: commands, the stream, a fold, a lagging read model and snapshots. */
export function EventSourcingSim() {
  const { state, dispatch, simRef } = useEventSourcing();
  const { world, projectorOn, lagMs, readYourWrites, travel } = state;
  const lastFrame = useRef<number | null>(null);
  const running = isRunning(state);
  const sliderId = useId();

  useSimClock(
    (frameMs) => {
      const prev = lastFrame.current;
      lastFrame.current = frameMs;
      if (prev !== null) dispatch({ type: "tick", dtMs: frameMs - prev });
    },
    { running, target: simRef },
  );

  useStopOnLeave({
    running,
    stop: () => dispatch({ type: "setProjector", on: false }),
    resume: () => dispatch({ type: "setProjector", on: true }),
  });

  const version = world.events.length;
  const shownAt = travel ?? version;
  const writeState = stateAt(world.events, shownAt);
  const load = loadAggregate(world);
  const status = projectionStatus(world, readYourWrites);

  const controls = (
    <>
      <div className="space-y-1.5">
        <p className="text-xs font-medium">Client A sends a command</p>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => dispatch({ type: "command", command: { type: "deposit", amount: DEPOSIT } })}>
            Deposit {DEPOSIT}
          </Button>
          <Button variant="outline" size="sm" onClick={() => dispatch({ type: "command", command: { type: "withdraw", amount: WITHDRAW } })}>
            Withdraw {WITHDRAW}
          </Button>
          <Button variant="outline" size="sm" onClick={() => dispatch({ type: "command", command: { type: "rename" } })}>
            Rename
          </Button>
        </div>
      </div>
      <div className="flex flex-wrap items-end gap-x-5 gap-y-2">
        <OptionPicker
          label="Projector lag"
          options={LAGS.map((l) => ({ value: String(l), label: secs(l) }))}
          value={String(lagMs)}
          onChange={(v) => dispatch({ type: "setLag", lagMs: Number(v) })}
        />
        <label className="flex h-7 items-center gap-2 text-sm">
          <Switch checked={readYourWrites} onCheckedChange={(on) => dispatch({ type: "setReadYourWrites", on })} />
          Read your writes
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          title={`Client B loaded the account one event ago and withdraws ${WITHDRAW}`}
          onClick={() => dispatch({ type: "stale" })}
        >
          B: stale −{WITHDRAW}
        </Button>
        <Button variant="ghost" size="sm" onClick={() => dispatch({ type: "snapshot" })}>
          Snapshot
        </Button>
        <Button variant="ghost" size="sm" onClick={() => dispatch({ type: "rebuild" })}>
          Rebuild
        </Button>
        <span className="ml-auto flex gap-1">
          <Button
            variant="outline"
            size="icon-sm"
            aria-label={projectorOn ? "Pause projector" : "Run projector"}
            title={projectorOn ? "Pause projector" : "Run projector"}
            onClick={() => dispatch({ type: "setProjector", on: !projectorOn })}
          >
            {projectorOn ? <Pause aria-hidden /> : <Play aria-hidden />}
          </Button>
          <Button variant="ghost" size="icon-sm" aria-label="Reset" title="Reset" onClick={() => dispatch({ type: "reset" })}>
            <RotateCcw aria-hidden />
          </Button>
        </span>
      </div>
    </>
  );

  return (
    <SimFrame
      ref={simRef}
      label="An event-sourced account"
      meta={`${world.streamId} · v${version}`}
      controls={controls}
      footnote="Appends check the expected version, as event stores do. The projector applies each event a fixed lag after it was written. Lags and amounts are illustrative."
    >
      <EventLog state={state} />

      <div className="mt-2 space-y-1">
        <p className="flex flex-wrap justify-between gap-x-2 text-[11px] text-muted-foreground" id={sliderId}>
          <span>Time travel: state at event {shownAt}</span>
          {travel !== null && (
            <button type="button" className="underline underline-offset-2 hover:text-foreground" onClick={() => dispatch({ type: "travel", to: null })}>
              back to latest
            </button>
          )}
        </p>
        <Slider
          aria-labelledby={sliderId}
          aria-valuetext={`event ${shownAt} of ${version}`}
          min={1}
          max={Math.max(version, 2)}
          step={1}
          value={shownAt}
          onValueChange={(v) => dispatch({ type: "travel", to: singleValue(v) })}
        />
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2">
        <div className="min-w-0 rounded-lg border p-2">
          <p className="text-[10px] font-medium tracking-wider text-muted-foreground uppercase">Write side · fold</p>
          <p className="mt-0.5 font-mono text-[11px] text-muted-foreground">{travel === null ? "current state" : `as of v${shownAt}`}</p>
          <p className="mt-1 font-mono text-lg tabular-nums">{writeState.balance}</p>
          <p className="truncate text-xs">{writeState.owner}</p>
          <p className="mt-1 text-[10px] leading-4 text-muted-foreground">
            Next load: {load.fromSnapshot !== null ? `snapshot v${load.fromSnapshot} + ` : ""}
            {load.replayed} event{load.replayed === 1 ? "" : "s"}
          </p>
        </div>
        <div className="min-w-0 rounded-lg border p-2">
          <p className="text-[10px] font-medium tracking-wider text-muted-foreground uppercase">Read model · view</p>
          <p className="mt-0.5 font-mono text-[11px] text-muted-foreground">at v{world.projection.position}</p>
          <ReadValue status={status} balance={world.projection.view.balance} />
          <p className="truncate text-xs">
            {world.projection.view.owner || "—"} · {world.projection.view.transactions} tx
          </p>
          <StatusLine status={status} next={nextApplyIn(world, lagMs)} projectorOn={projectorOn} />
        </div>
      </div>

      <Caption last={state.last} />

      <dl className="mt-2 grid grid-cols-4 gap-1.5 text-center">
        <Stat label="version" value={version} />
        <Stat label="load replays" value={world.stats.aggregateReplayed} />
        <Stat label="projected" value={world.stats.projectionApplied} />
        <Stat label="conflicts" value={world.stats.conflicts} tone={world.stats.conflicts > 0 ? "failure" : undefined} />
      </dl>
    </SimFrame>
  );
}

/** The stream: the last few events, with where the snapshot and the projection stand. */
function EventLog({ state }: { state: EsState }) {
  const { world, travel } = state;
  const shown = world.events.slice(-ROWS_SHOWN);
  const hidden = world.events.length - shown.length;
  const pos = world.projection.position;
  return (
    <div className="mt-2 rounded-lg border bg-muted/40 px-2 py-1.5">
      <p className="flex flex-wrap justify-between gap-x-2 text-[10px] text-muted-foreground">
        <span>Event stream (append-only)</span>
        <span>
          <span className="text-flow-success">●</span> projected <span className="text-flow-side">●</span> pending
        </span>
      </p>
      <ol className="mt-1 h-[7.5rem] font-mono text-[10.5px] leading-[17px]" aria-label="Events in the stream">
        {hidden > 0 && <li className="text-muted-foreground">… {hidden} earlier</li>}
        {shown.map((e) => {
          const future = travel !== null && e.version > travel;
          return (
            <li key={e.version} className={cn("flex min-w-0 items-baseline gap-1.5", future && "opacity-35")}>
              <span aria-hidden className={e.version <= pos ? "text-flow-success" : "text-flow-side"}>
                ●
              </span>
              <span className="w-6 shrink-0 text-muted-foreground tabular-nums">v{e.version}</span>
              <span className="min-w-0 flex-1 truncate whitespace-pre">{eventText(e)}</span>
              {e.by === "B" && <span style={{ color: entityColour(2) }}>B</span>}
              {world.snapshot?.version === e.version && <span className="text-flow-primary">snap</span>}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function ReadValue({ status, balance }: { status: ProjectionStatus; balance: number }) {
  if (status.kind === "waiting") {
    return <p className="mt-1 font-mono text-lg text-muted-foreground">…</p>;
  }
  return (
    <p className={cn("mt-1 font-mono text-lg tabular-nums", status.kind !== "fresh" && "text-flow-side")}>
      {status.kind === "rebuilding" && status.done === 0 ? "—" : balance}
    </p>
  );
}

function StatusLine({ status, next, projectorOn }: { status: ProjectionStatus; next: number | null; projectorOn: boolean }) {
  const paused = !projectorOn ? " (paused)" : "";
  let text: string;
  let tone = "text-muted-foreground";
  switch (status.kind) {
    case "fresh":
      text = "up to date";
      tone = "text-flow-success";
      break;
    case "stale":
      text = `stale: ${status.behind} behind${next !== null && projectorOn ? `, next in ${secs(next)}` : paused}`;
      tone = "text-flow-side";
      break;
    case "waiting":
      text = `UI waits for v${status.forVersion}${paused}`;
      tone = "text-flow-primary";
      break;
    case "rebuilding":
      text = `rebuilding ${status.done}/${status.total}${paused}`;
      tone = "text-flow-primary";
      break;
  }
  return (
    <p className={cn("mt-1 text-[10px] leading-4", tone)} aria-live="polite">
      {text}
    </p>
  );
}

function loadText(r: { replayed: number; fromSnapshot: number | null }): string {
  return `${r.fromSnapshot !== null ? `snapshot v${r.fromSnapshot} + ` : ""}${r.replayed} event${r.replayed === 1 ? "" : "s"} replayed`;
}

function resultText(r: Exclude<CommandResult, { kind: "conflict" }>): React.ReactNode {
  if (r.kind === "appended") {
    return (
      <>
        <span className="text-flow-success">appended v{r.version}</span> ({loadText(r)})
      </>
    );
  }
  return <span className="text-flow-failure">rejected: {r.reason}</span>;
}

/** What the last action did, in words. */
function Caption({ last }: { last: LastAction }) {
  let text: React.ReactNode =
    "Send a command: it is checked against the state folded from the events and, if accepted, appended as a new event. Watch the read model catch up.";
  if (last?.kind === "snapshot") {
    text = (
      <>
        <strong>Snapshot at v{last.version}.</strong> The next command loads it and replays only the events after it; the events
        themselves stay.
      </>
    );
  } else if (last?.kind === "rebuild") {
    text = (
      <>
        <strong>Rebuild:</strong> the read model is emptied and every event is replayed into it from v1. Until it catches up, queries see
        partial data.
      </>
    );
  } else if (last?.kind === "command") {
    const r = last.result;
    const name = last.command.type === "rename" ? "Rename" : `${last.command.type === "deposit" ? "Deposit" : "Withdraw"} ${last.command.amount}`;
    if (r.kind === "conflict") {
      text = (
        <>
          <strong>B: {name}</strong> decided on balance {r.staleBalance} (v{r.expected}) and appended with expected version {r.expected}
          , but the stream is at v{r.actual}: <span className="text-flow-failure">wrong expected version</span>. B reloads and decides
          again: {resultText(r.retry)}.
        </>
      );
    } else {
      text = (
        <>
          <strong>
            {last.who}: {name}
          </strong>{" "}
          → {resultText(r)}.
        </>
      );
    }
  }
  return (
    <p className="mt-2 min-h-[4.5rem] rounded-lg bg-muted px-2.5 py-2 text-xs leading-5" aria-live="polite">
      {text}
    </p>
  );
}

function Stat({ label, value, tone }: { label: string; value: number; tone?: "failure" }) {
  return (
    <div className="rounded-lg border px-1 py-0.5">
      <dt className="font-mono text-[9.5px] tracking-wider text-muted-foreground uppercase">{label}</dt>
      <dd className={cn("font-mono text-sm tabular-nums", tone === "failure" && "text-flow-failure")}>{value}</dd>
    </div>
  );
}

"use client";

import { useId, useRef } from "react";
import { FileCheck2, Lock, Pause, Play, Power, PowerOff, RotateCcw, ScrollText, SkipForward } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Legend } from "@/components/viz/legend";
import { entityColourOf } from "@/components/viz/palette";
import { SimFrame } from "@/components/viz/sim-frame";
import { useReducedMotion } from "@/hooks/use-reduced-motion";
import { useSimClock } from "@/hooks/use-sim-clock";
import { useStopOnLeave } from "@/hooks/use-stop-on-leave";
import {
  COORDINATOR,
  DEFAULT_PARTICIPANTS,
  describeMessage,
  isBlocked,
  locksHeld,
  outcome,
  phaseOf,
  type CoordinatorFault,
  type MessageKind,
  type Participant,
  type ParticipantFault,
  type TwoPhaseState,
} from "@/lib/sim/two-phase-commit";
import { cn } from "@/lib/utils";
import { FAULTY_PARTICIPANT, PLAY_INTERVAL_MS, isStopped } from "./state";
import { useTwoPhaseCommit } from "./store";

const PARTICIPANT_OPTIONS: { value: ParticipantFault; label: string }[] = [
  { value: "none", label: "YES" },
  { value: "vote-no", label: "NO" },
  { value: "crash-before-vote", label: "Crash before vote" },
  { value: "crash-after-vote", label: "Crash after YES" },
  { value: "crash-after-commit", label: "Crash after COMMIT" },
];

const COORDINATOR_OPTIONS: { value: CoordinatorFault; label: string }[] = [
  { value: "none", label: "Works" },
  { value: "crash-before-log", label: "Crash before log" },
  { value: "crash-after-log", label: "Crash after deciding" },
];

type Tone = "primary" | "success" | "failure" | "side" | "muted";

const TEXT: Record<Tone, string> = {
  primary: "text-flow-primary",
  success: "text-flow-success",
  failure: "text-flow-failure",
  side: "text-flow-side",
  muted: "text-muted-foreground",
};

const CARD: Record<Tone, string> = {
  primary: "border-flow-primary/50 bg-flow-primary/10",
  success: "border-flow-success/50 bg-flow-success/10",
  failure: "border-flow-failure/50 bg-flow-failure/10",
  side: "border-flow-side/50 bg-flow-side/10",
  muted: "border-border bg-muted/40",
};

const MESSAGE_TONE: Record<MessageKind, Tone> = {
  prepare: "primary",
  yes: "success",
  no: "failure",
  crash: "failure",
  timeout: "side",
  "log-commit": "success",
  "decide-abort": "failure",
  commit: "success",
  abort: "failure",
  ack: "muted",
  undelivered: "side",
  restart: "side",
  ask: "side",
  reapply: "side",
  "presumed-abort": "failure",
  replay: "success",
  forget: "muted",
};

/** Messages shown at once; older ones scroll off the top. */
const MAX_ROWS = 4;

function participantLook(p: Participant, blocked: boolean): { tone: Tone; text: string } {
  switch (p.status) {
    case "idle":
      return { tone: "muted", text: p.up ? "not prepared" : "down" };
    case "prepared":
      if (!p.up) return { tone: "side", text: "down, prepared" };
      return blocked ? { tone: "failure", text: "BLOCKED" } : { tone: "primary", text: "in doubt" };
    case "refused":
      return { tone: "failure", text: "voted NO" };
    case "committed":
      return p.up ? { tone: "success", text: "committed" } : { tone: "side", text: "down, committed" };
    case "aborted":
      return { tone: "failure", text: "aborted" };
  }
}

function statusLine(txn: TwoPhaseState): { text: string; tone: Tone } {
  if (isBlocked(txn)) return { text: "BLOCKED: in doubt until the coordinator returns", tone: "failure" };
  const result = outcome(txn);
  if (result) return result === "commit" ? { text: "Done: T committed everywhere", tone: "success" } : { text: "Done: T aborted everywhere", tone: "failure" };
  if (!txn.coordinator.up) return { text: "Coordinator down", tone: "failure" };
  return phaseOf(txn) === "prepare"
    ? { text: "Phase 1 · Prepare (voting)", tone: "primary" }
    : { text: "Phase 2 · Commit / Abort (decision)", tone: "primary" };
}

/** A coordinator and three participants running one transaction T through prepare and commit/abort. */
export function TwoPhaseCommitSim() {
  const { state, dispatch, simRef } = useTwoPhaseCommit();
  const { txn } = state;
  const reducedMotion = useReducedMotion();
  const lastAdvance = useRef<number | null>(null);
  const participantId = useId();
  const coordinatorId = useId();
  const stopped = isStopped(txn);
  const blocked = isBlocked(txn);
  const status = statusLine(txn);

  useSimClock(
    (now) => {
      if (reducedMotion) {
        dispatch({ type: "runToEnd" });
        return;
      }
      if (lastAdvance.current === null || now - lastAdvance.current >= PLAY_INTERVAL_MS) {
        lastAdvance.current = now;
        dispatch({ type: "next" });
      }
    },
    { running: state.playing, target: simRef },
  );

  useStopOnLeave({
    running: state.playing,
    stop: () => dispatch({ type: "setPlaying", on: false }),
    resume: () => {
      lastAdvance.current = null;
      dispatch({ type: "setPlaying", on: true });
    },
  });

  const togglePlay = () => {
    if (state.playing) {
      dispatch({ type: "setPlaying", on: false });
      return;
    }
    lastAdvance.current = null;
    if (reducedMotion) dispatch({ type: "runToEnd" });
    else dispatch({ type: "setPlaying", on: true });
  };

  const latest = txn.log.slice(state.lastMoveFrom);
  const firstShown = Math.max(0, txn.log.length - MAX_ROWS);
  const shown = txn.log.slice(firstShown);
  const c = txn.coordinator;

  return (
    <SimFrame
      ref={simRef}
      label="Two-phase commit"
      meta="transaction T"
      controls={
        <>
          <FaultPicker
            id={participantId}
            label={`${FAULTY_PARTICIPANT} votes or crashes`}
            options={PARTICIPANT_OPTIONS}
            value={state.participantFault}
            onChange={(fault) => dispatch({ type: "setParticipantFault", fault })}
          />
          <FaultPicker
            id={coordinatorId}
            label="Coordinator, once the votes are in"
            options={COORDINATOR_OPTIONS}
            value={state.coordinatorFault}
            onChange={(fault) => dispatch({ type: "setCoordinatorFault", fault })}
          />
        </>
      }
    >
      {/* Primary row first, so it stays in view on short screens. */}
      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        <Button variant="ghost" size="icon-sm" aria-label="Reset" onClick={() => dispatch({ type: "reset" })}>
          <RotateCcw />
        </Button>
        <Button variant="outline" size="sm" onClick={togglePlay} aria-pressed={state.playing} disabled={stopped}>
          {state.playing ? <Pause aria-hidden /> : <Play aria-hidden />}
          {state.playing ? "Pause" : "Play"}
        </Button>
        <Button variant="outline" size="sm" onClick={() => dispatch({ type: "next" })} disabled={stopped}>
          <SkipForward aria-hidden />
          Next
        </Button>
        <Button
          variant="outline"
          size="sm"
          className="border-flow-success/50 text-flow-success hover:text-flow-success"
          onClick={() => dispatch({ type: "recoverCoordinator" })}
          disabled={c.up}
        >
          <Power aria-hidden />
          Restart coordinator
        </Button>
      </div>

      <p className={cn("mt-3 font-mono lg:truncate text-xs font-medium", TEXT[status.tone])} aria-live="polite">
        {status.text}
      </p>

      <div
        className={cn(
          "mt-2 flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm",
          c.up ? CARD.primary : CARD.failure,
        )}
      >
        <span className="flex items-center gap-1.5 font-medium">
          {c.up ? <Power aria-hidden className="size-3.5 text-flow-primary" /> : <PowerOff aria-hidden className="size-3.5 text-flow-failure" />}
          {COORDINATOR}
          {!c.up && <span className="text-xs font-normal text-flow-failure">down</span>}
        </span>
        <span className="flex items-center gap-1 font-mono text-xs text-muted-foreground">
          <ScrollText aria-hidden className="size-3.5" />
          log:{" "}
          <span className={c.loggedDecision === "commit" ? "text-flow-success" : undefined}>
            {c.loggedDecision === "commit" ? "COMMIT T" : "empty"}
          </span>
        </span>
      </div>

      <ul className="mt-2 grid grid-cols-3 gap-1.5" aria-label="Participants">
        {txn.participants.map((p) => {
          const look = participantLook(p, blocked);
          return (
            <li
              key={p.name}
              className={cn("min-w-0 rounded-lg border px-1.5 py-1.5 text-xs", CARD[look.tone], (!p.up || blocked) && p.status === "prepared" && "border-dashed")}
            >
              <p className="flex items-center gap-1.5 text-sm font-medium">
                <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ backgroundColor: entityColourOf(DEFAULT_PARTICIPANTS, p.name) }} />
                {p.name}
              </p>
              <p title={look.text} className={cn("mt-0.5 font-mono lg:truncate text-[0.7rem] leading-4", TEXT[look.tone])}>
                {look.text}
              </p>
              <p className="mt-1 flex items-center gap-2 text-muted-foreground">
                <span className={cn("flex items-center gap-0.5", p.locks ? "text-flow-side" : "opacity-40")}>
                  <Lock aria-hidden className="size-3" />
                  <span className="sr-only">{p.locks ? "holding locks" : "no locks"}</span>
                  <span aria-hidden>{p.locks ? "locks" : "—"}</span>
                </span>
                <span className={cn("flex items-center gap-0.5", p.prepareRecord ? "text-foreground" : "opacity-40")}>
                  <FileCheck2 aria-hidden className="size-3" />
                  <span className="sr-only">{p.prepareRecord ? "prepare record written" : "no prepare record"}</span>
                </span>
              </p>
            </li>
          );
        })}
      </ul>

      <p className="mt-2 font-mono lg:truncate text-[0.7rem] text-muted-foreground">
        rows locked in {locksHeld(txn)} of {txn.participants.length} DBs
        {blocked && <span className="text-flow-failure">: other transactions wait</span>}
      </p>

      <ol className="mt-2 min-h-[5.75rem] space-y-0 rounded-lg lg:h-[5.75rem] lg:overflow-hidden border bg-muted/30 px-2 py-1.5 font-mono text-[0.7rem] leading-5" aria-label="Messages so far">
        {shown.length === 0 && <li className="text-muted-foreground">Press Next or Play to send PREPARE.</li>}
        {shown.map((m, i) => {
          const isLatest = firstShown + i >= state.lastMoveFrom;
          return (
            <li key={firstShown + i} title={describeMessage(m)} className={cn("lg:truncate", TEXT[MESSAGE_TONE[m.kind]], !isLatest && "opacity-55")}>
              {describeMessage(m)}
            </li>
          );
        })}
      </ol>
      <p className="sr-only" aria-live="polite">
        {latest.map(describeMessage).join(". ")}
      </p>

      <Legend
        className="mt-2"
        items={[
          { label: "prepare", colour: "var(--flow-primary)", shape: "square" },
          { label: "commit", colour: "var(--flow-success)", shape: "square" },
          { label: "abort / crash", colour: "var(--flow-failure)", shape: "square" },
          { label: "locks, recovery", colour: "var(--flow-side)", shape: "square" },
        ]}
      />
    </SimFrame>
  );
}

function FaultPicker<T extends string>({
  id,
  label,
  options,
  value,
  onChange,
}: {
  id: string;
  label: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div className="space-y-1.5">
      <p className="text-xs font-medium" id={id}>
        {label}
      </p>
      <ToggleGroup
        aria-labelledby={id}
        variant="outline"
        size="sm"
        className="flex-wrap"
        value={[value]}
        onValueChange={(picked) => {
          const v = picked[0] as T | undefined;
          if (v) onChange(v);
        }}
      >
        {options.map((o) => (
          <ToggleGroupItem key={o.value} value={o.value}>
            {o.label}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </div>
  );
}

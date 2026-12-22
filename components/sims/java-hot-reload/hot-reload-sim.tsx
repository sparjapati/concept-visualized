"use client";

import { useRef } from "react";
import { RotateCcw, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { useSimClock } from "@/hooks/use-sim-clock";
import { useStopOnLeave } from "@/hooks/use-stop-on-leave";
import {
  BASE_HITS,
  CHANGES,
  MECHANISMS,
  PLAYBACK_SPEEDUP,
  outcome,
  playbackMs,
  resultAfter,
  type Change,
  type HotReloadState,
  type Mechanism,
  type Outcome,
} from "@/lib/sim/java-hot-reload";
import { cn } from "@/lib/utils";
import { EDITED, type SourceLine } from "./source";
import { useHotReload } from "./store";

const CHANGE_LABELS: Record<Change, string> = {
  body: "Edit record()’s body (+1 → +2)",
  addMethod: "Add a method: reset()",
  addField: "Add a field: createdBy",
  signature: "Change record()’s signature",
  initValue: "Change a static initial value",
  lambda: "Add a lambda inside record()",
};

const MAX_TICK_MS = 100;

const MECH_LABELS: Record<Mechanism, string> = { hotswap: "HotSwap", enhanced: "Enhanced", devtools: "DevTools", restart: "Restart" };
const MECH_HINT: Record<Mechanism, string> = {
  hotswap: "JDWP RedefineClasses, any JDK",
  enhanced: "JetBrains Runtime, enhanced redefinition",
  devtools: "Spring Boot DevTools restart, same JVM",
  restart: "stop the JVM, start a new one",
};
const APPLY_LABEL: Record<Mechanism, string> = {
  hotswap: "Reload changed classes",
  enhanced: "Reload changed classes",
  devtools: "Build project → restart",
  restart: "Stop and rerun",
};

/** A JVM paused at a breakpoint in HitCounter.record("/home"), and what each reload does to it. */
export function HotReloadSim() {
  const { state, dispatch, simRef } = useHotReload();
  const { change, mechanism, phase, frozen } = state;
  const lastFrame = useRef<number | null>(null);
  const working = phase === "working" && !frozen;

  useSimClock(
    (frameMs) => {
      const prev = lastFrame.current;
      lastFrame.current = frameMs;
      // Capped, so the first frame after a pause doesn't jump ahead.
      if (prev !== null) dispatch({ type: "tick", dtMs: Math.min(frameMs - prev, MAX_TICK_MS) });
    },
    { running: working, target: simRef },
  );

  useStopOnLeave({
    running: working,
    stop: () => dispatch({ type: "freeze" }),
    resume: () => dispatch({ type: "unfreeze" }),
    settle: () => dispatch({ type: "settle" }),
  });

  const o = outcome(change, mechanism);

  const controls = (
    <>
      <OptionPicker
        label="Code change"
        dropdown
        options={CHANGES.map((c) => ({ value: c, label: CHANGE_LABELS[c] }))}
        value={change}
        onChange={(c) => dispatch({ type: "setChange", change: c })}
      />
      <OptionPicker
        label={`Mechanism: ${MECH_HINT[mechanism]}`}
        options={MECHANISMS.map((m) => ({ value: m, label: MECH_LABELS[m] }))}
        value={mechanism}
        onChange={(m) => dispatch({ type: "setMechanism", mechanism: m })}
      />
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" onClick={() => dispatch({ type: "apply" })} disabled={phase === "working"}>
          {APPLY_LABEL[mechanism]}
        </Button>
        {o.canResetFrame && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => dispatch({ type: "resetFrame" })}
            disabled={phase !== "done" || state.frameReset}
          >
            <Undo2 aria-hidden />
            Reset Frame
          </Button>
        )}
        <Button variant="ghost" size="icon-sm" aria-label="Reset" onClick={() => dispatch({ type: "reset" })} className="ml-auto">
          <RotateCcw aria-hidden />
        </Button>
      </div>
    </>
  );

  return (
    <SimFrame
      ref={simRef}
      label="A JVM paused at a breakpoint"
      meta="HitCounter.kt"
      controls={controls}
      footnote={`Times are illustrative, not measured, and play ${PLAYBACK_SPEEDUP}× faster. The rules are real: JVMTI RedefineClasses, JBR’s enhanced redefinition, DevTools’ restart classloader.`}
    >
      <Source lines={EDITED[change]} />
      <Result state={state} o={o} />
      <Jvm state={state} o={o} />
    </SimFrame>
  );
}

// ---------------------------------------------------------------------------------------------

const LINE_TONE: Record<SourceLine["kind"], string> = {
  same: "",
  changed: "bg-flow-side/15",
  added: "bg-flow-success/15",
};

/** The edited source, with changed lines orange, added lines green and the breakpoint marked. */
function Source({ lines }: { lines: SourceLine[] }) {
  return (
    <pre
      className="mt-3 overflow-x-auto rounded-lg border bg-muted/40 py-2 font-mono text-[11px] leading-4"
      aria-label="The edited source of HitCounter"
    >
      {lines.map((line, i) => (
        <div key={i} className={cn("flex min-h-4 pr-2", LINE_TONE[line.kind])}>
          <span aria-hidden className="w-5 shrink-0 text-center">
            {line.paused ? <span className="inline-block size-2 rounded-full bg-flow-failure" /> : line.kind === "added" ? "+" : line.kind === "changed" ? "~" : ""}
          </span>
          <code className="whitespace-pre">{line.text}</code>
        </div>
      ))}
    </pre>
  );
}

function Result({ state, o }: { state: HotReloadState; o: Outcome }) {
  const { phase, elapsedMs, mechanism } = state;
  const total = playbackMs(o);
  const shownSeconds = ((phase === "idle" ? 0 : elapsedMs) * PLAYBACK_SPEEDUP) / 1000;
  let body: React.ReactNode;
  if (phase === "idle") {
    body = (
      <>
        You edited the source while the thread is paused. Press <strong>{APPLY_LABEL[mechanism]}</strong> to try it.
      </>
    );
  } else if (phase === "working") {
    body = <>{WORKING_TEXT[mechanism]}{state.frozen ? " (paused while you were away)" : "…"}</>;
  } else if (!o.accepted && o.error) {
    body = (
      <>
        <strong className="text-flow-failure">Rejected, nothing changed:</strong> {o.error.why}.{" "}
        <code className="text-[11px] [overflow-wrap:anywhere]">{o.error.jvmti.replace("JVMTI_ERROR_", "")}</code>
      </>
    );
  } else {
    body = (
      <>
        <strong className="text-flow-success">Applied</strong>. {DONE_TEXT[mechanism]}
      </>
    );
  }
  return (
    <div className="mt-2 rounded-lg bg-muted px-2.5 py-2 text-xs leading-5" aria-live="polite">
      <div className="mb-1 flex items-center gap-2">
        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-background" aria-hidden>
          <div
            className={cn("h-full rounded-full", phase === "done" && !o.accepted ? "bg-flow-failure" : "bg-flow-primary")}
            style={{ width: `${phase === "idle" ? 0 : Math.min(100, (elapsedMs / total) * 100)}%` }}
          />
        </div>
        <span className="font-mono tabular-nums text-muted-foreground">~{shownSeconds.toFixed(1)} s</span>
      </div>
      <p className="min-h-15">{body}</p>
    </div>
  );
}

const WORKING_TEXT: Record<Mechanism, string> = {
  hotswap: "Compiling the changed file, then sending JDWP RedefineClasses",
  enhanced: "Compiling, then redefining with the enhanced (DCEVM) code path",
  devtools: "Build wrote new .class files; DevTools closes the context and drops the restart classloader",
  restart: "Stopping the JVM, then starting a new one from scratch",
};

const DONE_TEXT: Record<Mechanism, string> = {
  hotswap: "The class was redefined in place; objects and static values are untouched.",
  enhanced: "Redefined in place, structure included; existing objects keep their values.",
  devtools: "A new restart classloader loaded fresh classes and main ran again on a new thread, in the same JVM.",
  restart: "A new JVM loaded everything from scratch. The debugger had to attach again.",
};

const FRAME_TEXT = {
  "old-code": "obsolete frame: runs the old record() until it returns",
  untouched: "still paused; record() itself didn’t change",
  rejected: "still paused in the unchanged record()",
  "old-app": "belongs to the old, closed context: resend the request",
  gone: "gone with the old JVM",
} as const;

/** The paused thread and the objects in memory, after the reload. */
function Jvm({ state, o }: { state: HotReloadState; o: Outcome }) {
  const done = state.phase === "done";
  const r = resultAfter(state.change, state.mechanism, state.frameReset);
  const lost = done && o.state === "lost";
  const frameKey = !done ? null : !o.accepted ? "rejected" : o.frame;
  const frameText = state.frameReset ? "popped (PopFrames) and re-entered: runs the new record()" : frameKey ? FRAME_TEXT[frameKey] : "paused in record(\"/home\") at the breakpoint";
  const hitsNow = lost ? "{}" : `{"/home"=${BASE_HITS}, "/cart"=7}`;
  return (
    <div className="mt-2 grid gap-2 text-xs sm:grid-cols-2">
      <div className="rounded-lg border p-2">
        <p className="font-mono text-[10px] tracking-wider text-muted-foreground uppercase">Thread http-nio-exec-1</p>
        <p
          className={cn(
            "mt-1 min-h-10 leading-5",
            frameKey === "old-code" && !state.frameReset && "text-flow-side",
            frameKey === "gone" && "text-flow-failure",
          )}
        >
          {frameText}
        </p>
        <p className="mt-1 border-t pt-1 leading-5 text-muted-foreground">
          {!done ? (
            <>Debugger attached over JDWP</>
          ) : o.debuggerKept ? (
            <>Debugger: same JVM, still attached</>
          ) : (
            <span className="text-flow-failure">Debugger disconnected: reattach</span>
          )}
        </p>
      </div>
      <div className="rounded-lg border p-2">
        <p className="font-mono text-[10px] tracking-wider text-muted-foreground uppercase">
          In memory {done && <span className={lost ? "text-flow-failure" : "text-flow-success"}>({lost ? "lost, rebuilt" : "kept"})</span>}
        </p>
        <dl className="mt-1 space-y-0.5 font-mono text-[11px] leading-5 [overflow-wrap:anywhere]">
          <div>
            <dt className="inline text-muted-foreground">hits = </dt>
            <dd className="inline">{done ? hitsNow : `{"/home"=${BASE_HITS}, "/cart"=7}`}</dd>
          </div>
          <div>
            <dt className="inline text-muted-foreground">LIMIT = </dt>
            <dd className="inline">{done ? r.limit : 100}</dd>
          </div>
          {done && r.newField !== null && (
            <div>
              <dt className="inline text-muted-foreground">createdBy = </dt>
              <dd className={cn("inline", r.newField === "null" && "text-flow-side")}>{r.newField}</dd>
            </div>
          )}
        </dl>
        <p className="mt-1 border-t pt-1 leading-5">
          {done ? (
            <>
              {lost ? "next request" : "on resume"}: <code className="text-[11px]">/home</code> → {r.hits}{" "}
              <span className="text-muted-foreground">({r.code === "new" ? "new code" : "old code"})</span>
            </>
          ) : (
            <span className="text-muted-foreground">on resume: /home → {BASE_HITS + 1}</span>
          )}
        </p>
      </div>
    </div>
  );
}

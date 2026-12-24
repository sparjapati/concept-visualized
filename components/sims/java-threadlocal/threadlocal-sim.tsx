"use client";

import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { StepPlayer } from "@/components/viz/step-player";
import { useFramePlayer } from "@/components/viz/use-frame-player";
import { requestsFor, type Entry, type Mode, type TlConfig, type ThreadView } from "@/lib/sim/java-threadlocal";
import { cn } from "@/lib/utils";
import { cachedTlFrames, useTl } from "./store";

const MODES: { value: Mode; label: string }[] = [
  { value: "threadlocal", label: "ThreadLocal" },
  { value: "inheritable", label: "Inheritable" },
  { value: "scoped", label: "ScopedValue" },
  { value: "dropped", label: "Dropped key" },
];

const KIND_LABEL: Record<ThreadView["kind"], string> = {
  worker: "pooled",
  virtual: "virtual",
  child: "child thread",
  mail: "mail pool",
};

function EntryRow({ entry }: { entry: Entry }) {
  return (
    <li className="flex flex-wrap items-center gap-1 font-mono text-[10px]">
      <span
        className={cn(
          "rounded border border-dashed px-1",
          entry.keyAlive ? "border-flow-primary/70" : "border-flow-side bg-flow-side/15 text-flow-side",
        )}
        title="The key: a weak reference to the ThreadLocal object"
      >
        {entry.keyAlive ? entry.key : "null (key collected)"}
      </span>
      <span aria-hidden className="text-muted-foreground">
        →
      </span>
      <span className="rounded border border-foreground/40 px-1" title="The value: a strong reference">
        {entry.value}
      </span>
      {entry.kb > 0 && <span className="text-muted-foreground">{entry.kb} KB</span>}
    </li>
  );
}

function ThreadCard({ thread, mode }: { thread: ThreadView; mode: Mode }) {
  const mapName = mode === "inheritable" ? "inheritableThreadLocals" : "threadLocals";
  return (
    <li className={cn("rounded-lg border px-2 py-1.5", thread.running && "border-flow-primary bg-flow-primary/5")}>
      <p className="flex items-baseline justify-between gap-2">
        <span className="font-mono text-[11px] font-medium">{thread.name}</span>
        <span className="text-[9px] text-muted-foreground uppercase">{KIND_LABEL[thread.kind]}</span>
      </p>
      <p className="text-[10px] text-muted-foreground">{thread.running ? `running ${thread.running}` : "idle"}</p>
      {mode === "scoped" ? (
        <p className="mt-1 font-mono text-[10px]">
          <span className="text-muted-foreground">USER: </span>
          {thread.binding ? (
            <span className="rounded border border-flow-success px-1">{thread.binding} (bound in this scope)</span>
          ) : (
            <span className="text-muted-foreground">unbound</span>
          )}
        </p>
      ) : null}
      <p className="mt-1 font-mono text-[9px] text-muted-foreground">{mapName}</p>
      <ul className="mt-0.5 min-h-4 space-y-0.5">
        {thread.entries.length === 0 ? (
          <li className="text-[10px] text-muted-foreground italic">empty</li>
        ) : (
          thread.entries.map((e) => <EntryRow key={e.key} entry={e} />)
        )}
      </ul>
    </li>
  );
}

/** A small pool serving requests from different users, with every thread's ThreadLocalMap shown entry by entry. */
export function ThreadLocalSim() {
  const store = useTl();
  const { state, dispatch, simRef } = store;
  const config = state.variant;
  const frames = cachedTlFrames(config);
  const player = useFramePlayer(store, frames.length - 1, 1500);
  const f = frames[player.step];
  const requests = requestsFor(config);
  const set = (patch: Partial<TlConfig>) => dispatch({ type: "setVariant", variant: { ...config, ...patch } });
  const wrong = f.outcomes.filter((o) => !o.ok).length;
  const showRemove = config.mode === "inheritable" || (config.mode === "threadlocal" && config.threads === "pool");

  return (
    <SimFrame
      ref={simRef}
      label="Threads and their ThreadLocalMaps"
      meta={`step ${player.step} of ${frames.length - 1}`}
      controls={
        <>
          <OptionPicker label="Mode" options={MODES} value={config.mode} onChange={(mode) => set({ mode })} />
          {(config.mode === "threadlocal" || config.mode === "inheritable") && (
            <div className="flex flex-wrap gap-x-5 gap-y-3">
              {config.mode === "threadlocal" && (
                <OptionPicker
                  label="Threads"
                  options={[
                    { value: "pool", label: "Pool of 2" },
                    { value: "virtual", label: "Virtual per request" },
                  ]}
                  value={config.threads}
                  onChange={(threads) => set({ threads })}
                />
              )}
              {config.mode === "inheritable" && (
                <OptionPicker
                  label="Email task runs on"
                  options={[
                    { value: "child", label: "new Thread" },
                    { value: "pool", label: "Mail pool" },
                  ]}
                  value={config.handoff}
                  onChange={(handoff) => set({ handoff })}
                />
              )}
              {showRemove && (
                <OptionPicker
                  label="remove() in finally"
                  options={[
                    { value: "off", label: "Off" },
                    { value: "on", label: "On" },
                  ]}
                  value={config.remove ? "on" : "off"}
                  onChange={(v) => set({ remove: v === "on" })}
                />
              )}
              {config.mode === "threadlocal" && (
                <OptionPicker
                  label="Buffer cache"
                  options={[
                    { value: "off", label: "Off" },
                    { value: "on", label: "On" },
                  ]}
                  value={config.buffer ? "on" : "off"}
                  onChange={(v) => set({ buffer: v === "on" })}
                />
              )}
            </div>
          )}
          <StepPlayer player={player} label="Step" />
        </>
      }
      footnote="Sizes are illustrative. Dashed: the weak key; solid: the strong value. Simplified: a stale entry goes at the thread’s next set(); the real map scans only part of its table."
    >
      <ol className="mt-3 flex flex-wrap gap-1" aria-label="Requests">
        {requests.map((r) => {
          const outcome = f.outcomes.find((o) => o.id === r.id);
          const active = f.active === r.id;
          return (
            <li
              key={r.id}
              className={cn(
                "rounded-md border px-1.5 py-0.5 font-mono text-[10px]",
                active && "border-flow-primary bg-flow-primary/10",
                outcome && outcome.ok && "border-flow-success/60",
                outcome && !outcome.ok && "border-flow-failure bg-flow-failure/15",
                !outcome && !active && "text-muted-foreground",
              )}
            >
              #{r.id} {r.user ?? "anon"}
              {outcome && config.mode !== "dropped" && (
                <span className={cn("ml-1", outcome.ok ? "text-flow-success" : "text-flow-failure")}>
                  {outcome.ok ? "✓" : `✗ saw ${outcome.read}`}
                </span>
              )}
            </li>
          );
        })}
      </ol>

      <ul className="mt-3 grid grid-cols-1 gap-2 min-[360px]:grid-cols-2" aria-label="Threads">
        {f.threads.map((t) => (
          <ThreadCard key={t.name} thread={t} mode={config.mode} />
        ))}
        {f.threads.length === 0 && (
          <li className="rounded-lg border border-dashed px-2 py-3 text-[11px] text-muted-foreground">No live threads</li>
        )}
      </ul>

      <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
        <div className="rounded-md bg-muted/40 px-1 py-1">
          <dt className="text-[9px] text-muted-foreground uppercase">Held by maps</dt>
          <dd className="font-mono text-xs tabular-nums">{f.retainedKb} KB</dd>
        </div>
        <div className="rounded-md bg-muted/40 px-1 py-1">
          <dt className="text-[9px] text-muted-foreground uppercase">{config.threads === "virtual" && config.mode === "threadlocal" ? "Threads ended" : "Buffers made"}</dt>
          <dd className="font-mono text-xs tabular-nums">
            {config.threads === "virtual" && config.mode === "threadlocal" ? f.endedThreads : f.allocations}
            {config.threads === "virtual" && config.mode === "threadlocal" && config.buffer ? ` · ${f.allocations} buffers` : ""}
          </dd>
        </div>
        <div className={cn("rounded-md bg-muted/40 px-1 py-1", wrong > 0 && "bg-flow-failure/15")}>
          <dt className="text-[9px] text-muted-foreground uppercase">Wrong reads</dt>
          <dd className={cn("font-mono text-xs tabular-nums", wrong > 0 && "text-flow-failure")}>{wrong}</dd>
        </div>
      </dl>

      <p className={cn("mt-2 min-h-[5rem] text-sm leading-5 text-pretty", f.leak && "text-flow-failure")} aria-live="polite">
        {f.leak && <strong>Data leak. </strong>}
        {f.caption}
      </p>
    </SimFrame>
  );
}

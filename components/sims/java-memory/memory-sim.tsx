"use client";

import { entityColour } from "@/components/viz/palette";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { StepPlayer } from "@/components/viz/step-player";
import { useFramePlayer } from "@/components/viz/use-frame-player";
import { HEAP_CAPACITY, MAX_DEPTH, PROGRAMS, SCENARIOS, SCENARIO_LABEL, type Value } from "@/lib/sim/java-memory";
import { cn } from "@/lib/utils";
import { cachedMemoryFrames, useMemory } from "./store";

function ValueChip({ name, value }: { name: string; value: Value }) {
  if (value.kind === "int") {
    return (
      <span className="rounded border px-1.5 py-0.5 font-mono text-[10px]">
        {name} = {value.value}
      </span>
    );
  }
  return (
    <span
      className="rounded border-2 px-1.5 py-0.5 font-mono text-[10px]"
      style={value.id === null ? undefined : { borderColor: entityColour(value.id) }}
    >
      {name} {value.id === null ? "= null" : `→ #${value.id}`}
    </span>
  );
}

/** A small program run one operation at a time, showing stack frames, heap objects and metaspace as they change. */
export function MemorySim() {
  const store = useMemory();
  const { state, dispatch, simRef } = store;
  const frames = cachedMemoryFrames(state.variant);
  const player = useFramePlayer(store, frames.length - 1, 1400);
  const f = frames[player.step];
  const program = PROGRAMS[state.variant];
  const stackTopFirst = [...f.stack].reverse();
  const failed = f.error !== null;

  return (
    <SimFrame
      ref={simRef}
      label="Stack, heap and metaspace"
      meta={`step ${player.step} of ${frames.length - 1}`}
      controls={
        <>
          <OptionPicker
            label="Program"
            options={SCENARIOS.map((s) => ({ value: s, label: SCENARIO_LABEL[s] }))}
            value={state.variant}
            onChange={(variant) => dispatch({ type: "setVariant", variant })}
          />
          <StepPlayer player={player} label="Step" />
        </>
      }
      footnote={`A toy JVM: the stack holds ${MAX_DEPTH} frames and the heap ${HEAP_CAPACITY} bytes so limits are reachable (a real 1 MB stack takes roughly 10-20 thousand frames). Object sizes assume compressed oops. The GC marks from stack locals, statics and the string pool. In HotSpot the statics’ values live in the class’s mirror object on the heap; they are shown with the class they belong to.`}
    >
      <ol className="mt-3 rounded-lg border bg-muted/30 py-1 font-mono text-[10px] leading-[14px]" aria-label="Source, current line highlighted">
        {program.source.map((text, i) => (
          <li
            key={i}
            aria-current={i === f.line ? "step" : undefined}
            className={cn("flex gap-2 px-2 whitespace-pre", i === f.line && "bg-flow-primary/15 font-medium")}
          >
            <span aria-hidden className="w-3 shrink-0 text-right text-muted-foreground">
              {i === f.line ? "▶" : ""}
            </span>
            {text || " "}
          </li>
        ))}
      </ol>

      <div className="mt-3 grid grid-cols-[minmax(0,5fr)_minmax(0,6fr)] gap-3">
        <section aria-label="Thread stack" className="min-h-[13rem]">
          <p className="flex justify-between text-[10px] font-medium text-muted-foreground uppercase">
            <span>Stack (this thread)</span>
            <span className="font-mono tabular-nums">
              {f.stack.length}/{MAX_DEPTH}
            </span>
          </p>
          <ul className="mt-1 space-y-1">
            {stackTopFirst.length === 0 && <li className="rounded-md border border-dashed px-2 py-1 text-[11px] text-muted-foreground">empty: main has returned</li>}
            {stackTopFirst.map((fr, i) => {
              const top = i === 0;
              return (
                <li
                  key={f.stack.length - i}
                  className={cn(
                    "rounded-md border px-2 py-1 motion-safe:transition-colors",
                    top && !failed && "border-flow-primary bg-flow-primary/10",
                    top && failed && f.error === "StackOverflowError" && "border-flow-failure bg-flow-failure/15",
                  )}
                >
                  <p className="font-mono text-[11px] font-medium">{fr.method}()</p>
                  <div className="mt-0.5 flex flex-wrap gap-1">
                    {fr.locals.length === 0 ? (
                      <span className="text-[10px] text-muted-foreground">no locals</span>
                    ) : (
                      fr.locals.map((l) => <ValueChip key={l.name} name={l.name} value={l.value} />)
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>

        <section aria-label="Heap">
          <p className="flex justify-between text-[10px] font-medium text-muted-foreground uppercase">
            <span>Heap (shared)</span>
            <span className="font-mono tabular-nums">
              {f.heapUsed}/{HEAP_CAPACITY} B
            </span>
          </p>
          <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
            <div
              className={cn("h-full motion-safe:transition-[width]", f.error === "OutOfMemoryError" ? "bg-flow-failure" : "bg-flow-primary")}
              style={{ width: `${(f.heapUsed / HEAP_CAPACITY) * 100}%` }}
            />
          </div>
          <ul className="mt-1.5 space-y-1">
            {f.heap.length === 0 && <li className="rounded-md border border-dashed px-2 py-1 text-[11px] text-muted-foreground">no objects yet</li>}
            {f.heap.map((o) => (
              <li
                key={o.id}
                className={cn("rounded-md border border-l-4 px-2 py-0.5", o.garbage && "border-dashed bg-flow-side/10")}
                style={{ borderLeftColor: entityColour(o.id) }}
              >
                <p className="flex items-baseline justify-between gap-2 font-mono text-[10px]">
                  <span className="font-medium">
                    #{o.id} {o.label}
                  </span>
                  <span className="text-muted-foreground tabular-nums">{o.size} B</span>
                </p>
                {(o.fields.length > 0 || o.pooled || o.garbage) && (
                  <div className="flex flex-wrap gap-1 py-0.5">
                    {o.pooled && <span className="rounded bg-muted px-1 text-[9px]">string pool</span>}
                    {o.garbage && <span className="rounded bg-flow-side/20 px-1 text-[9px]">unreachable: GC may free</span>}
                    {o.fields.slice(0, 6).map((fl) => (
                      <ValueChip key={fl.name} name={fl.name} value={fl.value} />
                    ))}
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>
      </div>

      <section aria-label="Metaspace" className="mt-3">
        <p className="text-[10px] font-medium text-muted-foreground uppercase">Metaspace (one copy per class)</p>
        <ul className="mt-1 flex flex-wrap gap-1">
          {f.classes.map((c) => (
            <li key={c.name} className="rounded-md border px-1.5 py-0.5 font-mono text-[10px]">
              {c.name}
              {c.statics.map((s) => (
                <span key={s.field} className="ml-1 rounded border-2 px-1" style={{ borderColor: entityColour(s.id) }}>
                  static {s.field} → #{s.id}
                </span>
              ))}
            </li>
          ))}
        </ul>
      </section>

      {f.output.length > 0 && (
        <pre className="mt-2 rounded-md bg-muted/40 px-2 py-1 font-mono text-[10px] leading-4" aria-label="Program output">
          {f.output.join("\n")}
        </pre>
      )}

      <p className={cn("mt-2 min-h-[5.5rem] text-sm leading-5 text-pretty", failed && "text-flow-failure")} aria-live="polite">
        {f.error && <strong>{f.error}. </strong>}
        {f.caption}
      </p>
    </SimFrame>
  );
}

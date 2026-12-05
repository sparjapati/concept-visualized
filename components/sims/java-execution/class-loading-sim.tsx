"use client";

import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { StepPlayer } from "@/components/viz/step-player";
import { useFramePlayer } from "@/components/viz/use-frame-player";
import { CLASSES, LOADER_LABEL, loaderChain, type LoadPhase, type Setup } from "@/lib/sim/java-execution";
import { cn } from "@/lib/utils";
import { cachedLoadFrames, useLoading } from "./store";

const SETUP_LABEL: Record<Setup, string> = {
  plain: "java Demo (no container)",
  "parent-first": "Web app, parent-first",
  "child-first": "Web app, child-first",
};
const CLASS_LABEL: Record<string, string> = {
  "java.lang.String": "String",
  "java.sql.Connection": "java.sql.Connection",
  "com.example.Demo": "Demo",
  "org.lib.Widget": "Widget (two copies)",
  "com.example.Ghost": "Ghost (missing)",
};
const PHASES: { phase: LoadPhase[]; label: string }[] = [
  { phase: ["delegation", "failed"], label: "Delegate" },
  { phase: ["loading"], label: "Load" },
  { phase: ["linking"], label: "Link" },
  { phase: ["initialization", "done"], label: "Initialize" },
];
const LOADER_STATE_STYLE = {
  asking: "border-flow-primary bg-flow-primary/15",
  missed: "border-dashed text-muted-foreground",
  defined: "border-flow-success bg-flow-success/15",
} as const;
const STATE_WORD = { asking: "asked", missed: "not found here", defined: "defined the class" } as const;

/** Steps `loadClass(name)` up the loader chain and down again, then through link and initialise. */
export function ClassLoadingSim() {
  const store = useLoading();
  const { state, dispatch, simRef } = store;
  const frames = cachedLoadFrames(state.variant);
  const player = useFramePlayer(store, frames.length - 1, 1500);
  const f = frames[player.step];
  const chain = [...loaderChain(state.variant.setup)].reverse(); // parent on top

  return (
    <SimFrame
      ref={simRef}
      label="Loading one class"
      meta={state.variant.name}
      controls={
        <>
          <OptionPicker
            label="Where the program runs"
            options={(["plain", "parent-first", "child-first"] as Setup[]).map((s) => ({ value: s, label: SETUP_LABEL[s] }))}
            value={state.variant.setup}
            onChange={(setup) => dispatch({ type: "setVariant", variant: { ...state.variant, setup } })}
          />
          <OptionPicker
            label="Class to load"
            options={CLASSES.map((c) => ({ value: c.name, label: CLASS_LABEL[c.name] }))}
            value={state.variant.name}
            onChange={(name) => dispatch({ type: "setVariant", variant: { ...state.variant, name } })}
          />
          <StepPlayer player={player} label="Step" />
        </>
      }
      footnote="Each loader asks its parent before looking itself, so the request climbs to Bootstrap and the class is defined by the first loader on the way back down that can find it. Widget exists in two places: the container's copy (v1.0) and the web app's own (v2.0)."
    >
      <ol className="mt-3 space-y-1" aria-label="Class loaders, parent first">
        {chain.map((loader, i) => {
          const st = f.loaders[loader];
          return (
            <li key={loader} className="flex items-center gap-2">
              <span aria-hidden className="w-3 text-center font-mono text-xs text-muted-foreground">
                {i > 0 ? "↓" : ""}
              </span>
              <span
                className={cn(
                  "flex flex-1 items-center justify-between rounded-md border px-2 py-1 text-xs transition-colors motion-reduce:transition-none",
                  st ? LOADER_STATE_STYLE[st] : "text-muted-foreground",
                )}
              >
                <span className="font-mono">{LOADER_LABEL[loader]}</span>
                <span>{st ? STATE_WORD[st] : "idle"}</span>
              </span>
            </li>
          );
        })}
      </ol>

      <ol className="mt-3 flex flex-wrap gap-1.5 text-[11px]" aria-label="Phases">
        {PHASES.map((p) => (
          <li
            key={p.label}
            aria-current={p.phase.includes(f.phase) ? "step" : undefined}
            className={cn(
              "rounded-md border px-2 py-0.5 font-mono",
              p.phase.includes(f.phase) ? (f.phase === "failed" ? "border-flow-failure bg-flow-failure/15" : "border-flow-primary bg-flow-primary/15") : "text-muted-foreground",
            )}
          >
            {p.label}
          </li>
        ))}
      </ol>

      <p className="mt-3 font-mono text-xs">
        static field: <span className="tabular-nums">{f.staticValue === null ? "—" : `${staticName(state.variant.name)} = ${f.staticValue}`}</span>
      </p>

      <div className="mt-2 min-h-[6.5rem] text-sm leading-5 text-pretty" aria-live="polite">
        <p className={cn("font-medium", f.phase === "failed" && "text-flow-failure")}>{f.title}</p>
        <p className="mt-1 text-muted-foreground">{f.detail}</p>
      </div>
    </SimFrame>
  );
}

function staticName(className: string): string {
  return CLASSES.find((c) => c.name === className)?.staticField?.name ?? "";
}

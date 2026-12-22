"use client";

import { useRef, useState } from "react";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { StepPlayer, useStepPlayer } from "@/components/viz/step-player";
import { cn } from "@/lib/utils";

type Path = "resume" | "reset";

type Frame = { method: string; version?: "v1" | "v2"; obsolete?: boolean; note?: string };
type Step = { text: string; classVersion: "v1" | "v2"; stack: Frame[]; hits: number };

const HANDLE: Frame = { method: "handle()" };

const COMMON: Step[] = [
  {
    text: "Paused at the breakpoint inside record(\"/home\"). The class holds version 1 (adds 1); hits[\"/home\"] is 41.",
    classVersion: "v1",
    stack: [HANDLE, { method: "record()", version: "v1", note: "● paused" }],
    hits: 41,
  },
  {
    text: "You change +1 to +2 and reload. The class now holds version 2 for every new call, but the paused frame is obsolete: it is still executing version 1’s bytecode.",
    classVersion: "v2",
    stack: [HANDLE, { method: "record()", version: "v1", obsolete: true, note: "obsolete" }],
    hits: 41,
  },
];

const PATHS: Record<Path, Step[]> = {
  resume: [
    {
      text: "Resume: the obsolete frame runs version 1 to the end and returns 42. Your fix didn’t run for this request.",
      classVersion: "v2",
      stack: [{ ...HANDLE, note: "got 42" }],
      hits: 42,
    },
    {
      text: "The next call to record() pushes a new frame, which runs version 2: 42 + 2 = 44.",
      classVersion: "v2",
      stack: [HANDLE, { method: "record()", version: "v2" }],
      hits: 44,
    },
  ],
  reset: [
    {
      text: "Reset Frame (JDWP PopFrames): the frame is discarded and handle() is back at the call instruction, arguments restored. Anything record() had already changed elsewhere would stay changed.",
      classVersion: "v2",
      stack: [{ ...HANDLE, note: "at the call" }],
      hits: 41,
    },
    {
      text: "Step into: handle() calls record() again, and the new frame runs version 2: 41 + 2 = 43. Same request, new code.",
      classVersion: "v2",
      stack: [HANDLE, { method: "record()", version: "v2" }],
      hits: 43,
    },
  ],
};

/** Steps through what happens to a frame that is already on the stack when its method is redefined. */
export function FrameSteps() {
  const ref = useRef<HTMLDivElement>(null);
  const [path, setPath] = useState<Path>("resume");
  const steps = [...COMMON, ...PATHS[path]];
  const player = useStepPlayer(steps.length - 1, { sequence: path, initialStep: 0, intervalMs: 2200, target: ref });
  const step = steps[player.step];
  return (
    <SimFrame
      ref={ref}
      label="Frames keep the old code"
      controls={
        <>
          <OptionPicker
            label="After the reload"
            options={[
              { value: "resume", label: "Resume" },
              { value: "reset", label: "Reset Frame" },
            ]}
            value={path}
            onChange={setPath}
          />
          <StepPlayer player={player} />
        </>
      }
    >
      <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_auto]">
        <div>
          <p className="font-mono text-[10px] tracking-wider text-muted-foreground uppercase">Thread stack (top last)</p>
          <ol className="mt-1 space-y-1">
            {step.stack.map((f, i) => (
              <li
                key={i}
                className={cn(
                  "flex flex-wrap items-center justify-between gap-2 rounded-md border px-2 py-1 font-mono text-xs",
                  f.obsolete ? "border-flow-side/60 bg-flow-side/10" : f.version === "v2" ? "border-flow-success/50 bg-flow-success/10" : "bg-card",
                )}
              >
                <span>
                  {f.method}
                  {f.version && <span className="text-muted-foreground"> {f.version}</span>}
                </span>
                {f.note && <span className="text-muted-foreground">{f.note}</span>}
              </li>
            ))}
          </ol>
        </div>
        <dl className="grid grid-cols-2 gap-2 text-center sm:grid-cols-1">
          <div className="rounded-lg border px-3 py-1">
            <dt className="font-mono text-[10px] tracking-wider text-muted-foreground uppercase">class holds</dt>
            <dd className={cn("font-mono text-sm", step.classVersion === "v2" && "text-flow-success")}>record() {step.classVersion}</dd>
          </div>
          <div className="rounded-lg border px-3 py-1">
            <dt className="font-mono text-[10px] tracking-wider text-muted-foreground uppercase">hits[&quot;/home&quot;]</dt>
            <dd className="font-mono text-sm tabular-nums">{step.hits}</dd>
          </div>
        </dl>
      </div>
      <p className="mt-3 min-h-[4.5rem] text-sm leading-6" aria-live="polite">
        {step.text}
      </p>
    </SimFrame>
  );
}

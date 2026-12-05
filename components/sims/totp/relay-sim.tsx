"use client";

import { useState } from "react";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { Slider } from "@/components/ui/slider";
import { singleValue } from "@/components/ui/slider-value";
import { DEMO_SECRET, PERIOD_SECONDS, relay } from "@/lib/sim/totp";
import { cn } from "@/lib/utils";

const MAX_DELAY = 120;

/** A phishing proxy relays a code the victim just typed; how long does the server keep accepting it? */
export function RelaySim() {
  const [window, setWindow] = useState(1);
  const [delay, setDelay] = useState(8);
  const typed = 10;
  const r = relay(DEMO_SECRET, typed, delay, window);
  const pct = (s: number) => `${(Math.min(s, MAX_DELAY) / MAX_DELAY) * 100}%`;

  return (
    <SimFrame
      label="Relaying a typed code"
      meta={`victim types ${r.code}`}
      controls={
        <>
          <div className="space-y-1.5">
            <p className="flex justify-between text-xs font-medium">
              <span id="relay-delay">Attacker submits after</span>
              <span className="font-mono font-normal text-muted-foreground tabular-nums">{delay} s</span>
            </p>
            <Slider aria-labelledby="relay-delay" aria-valuetext={`${delay} seconds`} min={0} max={MAX_DELAY} step={1} value={delay} onValueChange={(v) => setDelay(singleValue(v))} />
          </div>
          <OptionPicker
            label="Server accepts"
            options={[0, 1, 2].map((w) => ({ value: String(w), label: w === 0 ? "this step only" : `± ${w} step${w > 1 ? "s" : ""}` }))}
            value={String(window)}
            onChange={(w) => setWindow(Number(w))}
          />
        </>
      }
      footnote={`The victim types the code ${typed} s into its 30-second step. A proxy that forwards it within a second or two is accepted in every setting.`}
    >
      <div className="mt-3 relative h-6 rounded-sm bg-muted/40" aria-hidden>
        {Array.from({ length: Math.floor(MAX_DELAY / PERIOD_SECONDS) }, (_, i) => (
          <span key={i} className="absolute inset-y-0 w-px bg-border" style={{ left: pct((i + 1) * PERIOD_SECONDS - typed) }} />
        ))}
        <span className="absolute inset-y-0 left-0 rounded-sm bg-flow-success/40" style={{ width: pct(r.lastGoodDelay + 1) }} />
        <span className="absolute inset-y-0 w-0.5 bg-foreground" style={{ left: pct(delay) }} />
      </div>
      <p className="mt-1 flex justify-between text-[10px] text-muted-foreground" aria-hidden>
        <span>typed</span>
        <span>green: relay accepted · thin lines: step boundaries</span>
      </p>
      <p
        className={cn("mt-2 rounded-lg border px-2.5 py-2 text-sm", r.accepted ? "border-flow-failure/50 bg-flow-failure/10" : "border-flow-success/50 bg-flow-success/10")}
        aria-live="polite"
      >
        {r.accepted
          ? `Accepted: the code is still live at the server (step ${r.serverStep}, victim's was ${r.victimStep}). The phishing proxy is in.`
          : `Rejected: the server is on step ${r.serverStep} and no longer accepts step ${r.victimStep}.`}{" "}
        <span className="text-muted-foreground">The relay works for up to {r.lastGoodDelay} s after typing.</span>
      </p>
    </SimFrame>
  );
}

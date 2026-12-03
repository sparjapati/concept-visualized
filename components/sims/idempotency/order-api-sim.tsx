"use client";

import { ArrowLeft, ArrowRight } from "lucide-react";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { StepPlayer } from "@/components/viz/step-player";
import { useFramePlayer } from "@/components/viz/use-frame-player";
import { CLIENT_SCENARIOS, SERVER_MODES, type ClientScenario, type Hop, type ServerMode, type Tone } from "@/lib/sim/idempotency";
import { cn } from "@/lib/utils";
import { idemFrames } from "./state";
import { useIdem } from "./store";

export const MODE_LABELS: Record<ServerMode, string> = {
  "no-key": "No key",
  "exists-process": "Exists → process",
  "delete-after-use": "Delete after use",
  "three-outcomes": "Three outcomes",
};

export const SCENARIO_LABELS: Record<ClientScenario, string> = {
  "lost-response": "Lost response",
  "double-click": "Double-click",
  "new-key-retry": "Retry, new key",
};

const HOP_TONE: Record<NonNullable<Hop["tone"]>, string> = {
  lost: "text-flow-failure line-through",
  ok: "text-flow-success",
  error: "text-flow-failure",
};

const OUTCOME: Record<Tone, string> = {
  success: "border-flow-success/50 bg-flow-success/10",
  failure: "border-flow-failure/50 bg-flow-failure/10",
};

const STEP_MS = 2600;

/** One user’s Pay click through an order API, under one way of handling idempotency keys. */
export function OrderApiSim() {
  const store = useIdem();
  const { state, dispatch, simRef } = store;
  const frames = idemFrames(state.variant);
  const player = useFramePlayer(store, frames.length - 1, STEP_MS);
  const frame = frames[player.step];
  const { mode, scenario } = state.variant;

  return (
    <SimFrame
      ref={simRef}
      label="One click on Pay"
      meta={`${MODE_LABELS[mode]} · ${SCENARIO_LABELS[scenario]}`}
      controls={
        <>
          <OptionPicker
            label="Server"
            options={SERVER_MODES.map((m) => ({ value: m, label: MODE_LABELS[m] }))}
            value={mode}
            onChange={(m) => dispatch({ type: "setVariant", variant: { mode: m, scenario } })}
          />
          <OptionPicker
            label="What happens"
            options={CLIENT_SCENARIOS.map((s) => ({ value: s, label: SCENARIO_LABELS[s] }))}
            value={scenario}
            onChange={(s) => dispatch({ type: "setVariant", variant: { mode, scenario: s } })}
          />
          <StepPlayer player={player} />
        </>
      }
      footnote="The server issues a key when the checkout page loads. Changing either picker restarts the run; leaving the tab pauses it."
    >
      <p className="mt-3 rounded-lg border px-2.5 py-1.5 text-sm">
        <span className="text-muted-foreground">Client: </span>
        <span className="font-medium">{frame.client}</span>
      </p>

      <ol className="mt-2 min-h-[4.5rem] space-y-1 rounded-lg bg-muted px-2.5 py-2 font-mono text-xs" aria-label="Messages in this step">
        {frame.hops.length === 0 && <li className="text-muted-foreground">—</li>}
        {frame.hops.map((h, i) => (
          <li key={i} className="flex items-start gap-1.5">
            {h.from === "client" ? (
              <ArrowRight aria-label="client to server" className="mt-0.5 size-3 shrink-0 text-muted-foreground" />
            ) : (
              <ArrowLeft aria-label="server to client" className="mt-0.5 size-3 shrink-0 text-muted-foreground" />
            )}
            <span className={cn("min-w-0 break-words", h.tone && HOP_TONE[h.tone])}>
              {h.label}
              {h.tone === "lost" && <span className="sr-only"> (lost)</span>}
            </span>
          </li>
        ))}
      </ol>

      <div className="mt-2 grid grid-cols-2 gap-2">
        <div className="rounded-lg border p-2">
          <p className="text-sm font-medium">idempotency_keys</p>
          <ul className="mt-1.5 min-h-12 space-y-1 font-mono text-[11px]">
            {mode === "no-key" && <li className="text-muted-foreground">not used</li>}
            {mode !== "no-key" && frame.keys.length === 0 && <li className="text-muted-foreground">empty</li>}
            {frame.keys.map((k) => (
              <li key={k.key} className="rounded border px-1.5 py-0.5">
                {k.key} · {k.status}
                {k.response && ` → ${k.response}`}
              </li>
            ))}
          </ul>
        </div>
        <div className="rounded-lg border p-2">
          <p className="text-sm font-medium">orders</p>
          <ul className="mt-1.5 min-h-12 space-y-1 font-mono text-[11px]">
            {frame.orders.length === 0 && <li className="text-muted-foreground">none</li>}
            {frame.orders.map((o, i) => (
              <li
                key={o}
                className={cn("rounded border px-1.5 py-0.5", i > 0 && "border-flow-failure/60 bg-flow-failure/10 text-flow-failure")}
              >
                order {o} · charged
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className="mt-2.5 min-h-15 space-y-1.5 text-sm leading-5 text-pretty" aria-live="polite">
        <p>{frame.caption}</p>
        {frame.outcome && <p className={cn("rounded-lg border px-2.5 py-1.5", OUTCOME[frame.outcome.tone])}>{frame.outcome.text}</p>}
      </div>
    </SimFrame>
  );
}

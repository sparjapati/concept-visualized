"use client";

import { Check, Minus, X } from "lucide-react";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { StepPlayer } from "@/components/viz/step-player";
import { useFramePlayer } from "@/components/viz/use-frame-player";
import {
  ATTACKS,
  ATTACK_LABELS,
  CATEGORY_LABELS,
  FACTOR_INFO,
  METHODS,
  METHOD_FACTORS,
  METHOD_LABELS,
  RECOVERY_LABELS,
  RECOVERY_PATHS,
  type Actor,
  type AttemptResult,
  type FactorId,
  type StepTone,
  type Verdict,
} from "@/lib/sim/mfa";
import { cn } from "@/lib/utils";
import { mfaRun } from "./state";
import { useMfa } from "./store";

const ACTORS: Actor[] = ["attacker", "victim", "server"];
const ACTOR_LABELS: Record<Actor, string> = { attacker: "Attacker", victim: "You", server: "Server" };

const ACTOR_ACTIVE: Record<Actor, string> = {
  attacker: "border-flow-side bg-flow-side/15 font-medium",
  victim: "border-flow-primary bg-flow-primary/15 font-medium",
  server: "border-flow-primary bg-flow-primary/15 font-medium",
};

const TONE: Record<StepTone, string> = {
  primary: "border-flow-primary/50 bg-flow-primary/10",
  side: "border-flow-side/50 bg-flow-side/10",
  success: "border-flow-success/50 bg-flow-success/10",
  failure: "border-flow-failure/50 bg-flow-failure/10",
};

const VERDICT: Record<Verdict, { label: string; className: string }> = {
  stopped: { label: "attacker stopped", className: "border-flow-success/50 bg-flow-success/10" },
  breached: { label: "account taken", className: "border-flow-failure/50 bg-flow-failure/10" },
};

const RESULT_TEXT: Record<AttemptResult, string> = { obtained: "attacker has it", blocked: "stopped the attacker" };

/** One takeover attempt, a step at a time: which factors the attacker gets and which one (if any) stops them. */
export function MfaSim() {
  const store = useMfa();
  const { state, dispatch, simRef } = store;
  const { method, attack, recovery } = state.variant;
  const run = mfaRun(state.variant);
  const player = useFramePlayer(store, run.steps.length - 1, 2600);
  const step = run.steps[player.step];
  const atEnd = player.step === run.steps.length - 1;

  const results = new Map<FactorId, AttemptResult>();
  for (const s of run.steps.slice(0, player.step + 1)) if (s.factor) results.set(s.factor.id, s.factor.result);
  const bypassNote = attack === "cookieTheft" ? "passed by you, then bypassed" : attack === "recovery" ? "never asked" : null;

  return (
    <SimFrame
      ref={simRef}
      label="One takeover attempt"
      controls={
        <>
          <OptionPicker
            label="The login asks for"
            options={METHODS.map((m) => ({ value: m, label: METHOD_LABELS[m] }))}
            value={method}
            onChange={(m) => dispatch({ type: "setVariant", variant: { ...state.variant, method: m } })}
          />
          <OptionPicker
            label="The attack"
            options={ATTACKS.map((a) => ({ value: a, label: ATTACK_LABELS[a] }))}
            value={attack}
            onChange={(a) => dispatch({ type: "setVariant", variant: { ...state.variant, attack: a } })}
          />
          {attack === "recovery" && (
            <OptionPicker
              label="Recovery path"
              options={RECOVERY_PATHS.map((r) => ({ value: r, label: RECOVERY_LABELS[r] }))}
              value={recovery}
              onChange={(r) => dispatch({ type: "setVariant", variant: { ...state.variant, recovery: r } })}
            />
          )}
          <StepPlayer player={player} />
        </>
      }
      footnote="Each result is computed from what the attacker holds and how the factor works. Changing a picker restarts the run."
    >
      <ul className="mt-3 grid grid-cols-3 gap-1" aria-label="Who acts in this step">
        {ACTORS.map((a) => (
          <li
            key={a}
            aria-current={step.actor === a ? "step" : undefined}
            className={cn(
              "truncate rounded-md border px-1 py-1 text-center text-[11px] transition-colors motion-reduce:transition-none",
              step.actor === a ? ACTOR_ACTIVE[a] : "text-muted-foreground",
            )}
          >
            {ACTOR_LABELS[a]}
          </li>
        ))}
      </ul>

      <div className={cn("mt-2 min-h-[9.5rem] rounded-lg border px-2.5 py-2", TONE[step.tone])} aria-live="polite">
        <p className="text-sm font-medium text-pretty">{step.title}</p>
        <p className="mt-0.5 text-xs leading-5 text-pretty">{step.detail}</p>
      </div>

      <div className="mt-2">
        <p className="text-[11px] text-muted-foreground">Factors this login asks for</p>
        <ol className="mt-1 space-y-1">
          {METHOD_FACTORS[method].map((id) => {
            const r = results.get(id);
            const info = FACTOR_INFO[id];
            return (
              <li key={id} className="flex items-start gap-1.5 text-xs">
                <span
                  aria-hidden
                  className={cn(
                    "mt-px flex size-4 shrink-0 items-center justify-center rounded-full border",
                    r === "blocked" && "border-flow-success bg-flow-success/20 text-flow-success",
                    r === "obtained" && "border-flow-failure bg-flow-failure/20 text-flow-failure",
                  )}
                >
                  {r === "blocked" ? <Check className="size-3" /> : r === "obtained" ? <X className="size-3" /> : bypassNote ? <Minus className="size-3" /> : null}
                </span>
                <span>
                  <span className={cn(!r && "text-muted-foreground", r && "font-medium")}>{info.label}</span>
                  <span className="text-muted-foreground"> · {CATEGORY_LABELS[info.category]}</span>
                  <span className={cn("block text-[11px]", r ? "text-foreground" : "text-muted-foreground")}>
                    {r ? RESULT_TEXT[r] : (bypassNote ?? "not reached yet")}
                  </span>
                </span>
              </li>
            );
          })}
        </ol>
      </div>

      <p
        className={cn(
          "mt-2 min-h-[6rem] rounded-lg border px-2.5 py-2 text-xs leading-5 text-pretty",
          atEnd ? VERDICT[run.verdict].className : "border-dashed text-muted-foreground",
        )}
        aria-live="polite"
      >
        {atEnd ? (
          <>
            <span className="font-medium">{VERDICT[run.verdict].label}</span>
            {run.stoppedBy && (
              <span className="text-muted-foreground">
                {" "}
                · stopped by: {run.stoppedBy in FACTOR_INFO ? FACTOR_INFO[run.stoppedBy as FactorId].label : RECOVERY_LABELS[run.stoppedBy as keyof typeof RECOVERY_LABELS]}
              </span>
            )}
            <span className="block">{run.summary}</span>
          </>
        ) : (
          `Step ${player.step + 1} of ${run.steps.length}. The outcome appears at the last step.`
        )}
      </p>
    </SimFrame>
  );
}

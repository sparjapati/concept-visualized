"use client";

import { Check, X } from "lucide-react";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { StepPlayer } from "@/components/viz/step-player";
import { useFramePlayer } from "@/components/viz/use-frame-player";
import {
  CHECK_LABELS,
  attacksFor,
  type Actor,
  type Attack,
  type Ceremony,
  type CheckName,
  type CheckResult,
  type StepTone,
  type Verdict,
} from "@/lib/sim/passkeys";
import { cn } from "@/lib/utils";
import { passkeyRun } from "./state";
import { usePasskey } from "./store";

export const CEREMONY_LABELS: Record<Ceremony, string> = { register: "Register", login: "Log in" };

export const ATTACK_LABELS: Record<Attack, string> = {
  none: "No attack",
  phish: "Phishing site",
  replay: "Replayed signature",
  breach: "Stolen server database",
  locked: "Stolen, locked phone",
  clone: "Cloned key",
  session: "Stolen session cookie",
};

const ACTORS: Actor[] = ["server", "browser", "authenticator", "attacker"];
const ACTOR_LABELS: Record<Actor, string> = { server: "Server", browser: "Browser", authenticator: "Authenticator", attacker: "Attacker" };

const TONE: Record<StepTone, string> = {
  primary: "border-flow-primary/50 bg-flow-primary/10",
  success: "border-flow-success/50 bg-flow-success/10",
  failure: "border-flow-failure/50 bg-flow-failure/10",
  side: "border-flow-side/50 bg-flow-side/10",
};

const ACTOR_ACTIVE: Record<Actor, string> = {
  server: "border-flow-primary bg-flow-primary/15 font-medium",
  browser: "border-flow-primary bg-flow-primary/15 font-medium",
  authenticator: "border-flow-primary bg-flow-primary/15 font-medium",
  attacker: "border-flow-side bg-flow-side/15 font-medium",
};

const VERDICT: Record<Verdict, { label: string; className: string }> = {
  accepted: { label: "accepted", className: "border-flow-success/50 bg-flow-success/10" },
  blocked: { label: "attack stopped", className: "border-flow-success/50 bg-flow-success/10" },
  breached: { label: "account taken", className: "border-flow-failure/50 bg-flow-failure/10" },
};

const FIELD_FLAG = { ok: "text-flow-success", bad: "text-flow-failure" } as const;

const CHECK_ORDER: Record<Ceremony, CheckName[]> = {
  login: ["challenge", "origin", "rpIdHash", "userVerified", "signature", "signCount"],
  register: ["challenge", "origin", "rpIdHash", "userVerified"],
};

/** A WebAuthn ceremony run a step at a time, with the server's checks ticking over as they happen. */
export function PasskeySim() {
  const store = usePasskey();
  const { state, dispatch, simRef } = store;
  const { ceremony, attack } = state.variant;
  const run = passkeyRun(state.variant);
  const player = useFramePlayer(store, run.steps.length - 1, 2800);
  const step = run.steps[player.step];
  const atEnd = player.step === run.steps.length - 1;

  const results = new Map<CheckName, CheckResult>();
  for (const s of run.steps.slice(0, player.step + 1)) if (s.check) results.set(s.check.name, s.check);

  return (
    <SimFrame
      ref={simRef}
      label="One ceremony, step by step"
      meta={`${CEREMONY_LABELS[ceremony]} · ${ATTACK_LABELS[attack]}`}
      controls={
        <>
          <OptionPicker
            label="Ceremony"
            options={(["register", "login"] as const).map((c) => ({ value: c, label: c === "register" ? "Register a passkey" : "Log in with it" }))}
            value={ceremony}
            onChange={(c) => dispatch({ type: "setVariant", variant: { ceremony: c, attack: attacksFor(c).includes(attack) ? attack : "none" } })}
          />
          <OptionPicker
            label="What goes wrong"
            options={attacksFor(ceremony).map((a) => ({ value: a, label: ATTACK_LABELS[a] }))}
            value={attack}
            onChange={(a) => dispatch({ type: "setVariant", variant: { ceremony, attack: a } })}
          />
          <StepPlayer player={player} />
        </>
      }
      footnote="Signatures are symbolic here: a signature verifies only with the matching public key and the exact bytes signed. Changing either picker restarts the run."
    >
      <ul className="mt-3 grid grid-cols-4 gap-1" aria-label="Who acts in this step">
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

      <div className={cn("mt-2 min-h-[11.5rem] rounded-lg border px-2.5 py-2", TONE[step.tone])} aria-live="polite">
        <p className="text-sm font-medium text-pretty">{step.title}</p>
        <p className="mt-0.5 text-xs leading-5 text-pretty">{step.detail}</p>
        <dl className="mt-1.5 space-y-0.5 font-mono text-[11px] leading-4">
          {step.fields.map((fld) => (
            <div key={fld.label} className="grid grid-cols-[7rem_minmax(0,1fr)] gap-2">
              <dt className="font-sans text-muted-foreground">{fld.label}</dt>
              <dd className={cn("break-words", fld.flag && FIELD_FLAG[fld.flag])}>{fld.value}</dd>
            </div>
          ))}
        </dl>
      </div>

      <div className="mt-2">
        <p className="text-[11px] text-muted-foreground">Server checks (in order, stops at the first failure)</p>
        <ol className="mt-1 space-y-0.5">
          {CHECK_ORDER[ceremony].map((name) => {
            const r = results.get(name);
            return (
              <li key={name} className="flex items-center gap-1.5 text-xs">
                <span
                  aria-hidden
                  className={cn(
                    "flex size-4 shrink-0 items-center justify-center rounded-full border",
                    r?.passed && "border-flow-success bg-flow-success/20 text-flow-success",
                    r && !r.passed && "border-flow-failure bg-flow-failure/20 text-flow-failure",
                  )}
                >
                  {r ? r.passed ? <Check className="size-3" /> : <X className="size-3" /> : null}
                </span>
                <span className={cn(!r && "text-muted-foreground", r && !r.passed && "font-medium")}>{CHECK_LABELS[name]}</span>
                <span className="sr-only">{r ? (r.passed ? ": passed" : ": failed") : ": not run yet"}</span>
              </li>
            );
          })}
        </ol>
      </div>

      <p
        className={cn("mt-2 min-h-[5.5rem] rounded-lg border px-2.5 py-2 text-xs leading-5 text-pretty", atEnd ? VERDICT[run.verdict].className : "border-dashed text-muted-foreground")}
        aria-live="polite"
      >
        {atEnd ? (
          <>
            <span className="font-medium">{VERDICT[run.verdict].label}</span>
            {run.stoppedBy && <span className="text-muted-foreground"> · stopped by: {run.stoppedBy}</span>}
            <span className="block">{run.summary}</span>
          </>
        ) : (
          `Step ${player.step + 1} of ${run.steps.length}. The outcome appears at the last step.`
        )}
      </p>
    </SimFrame>
  );
}

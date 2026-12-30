"use client";

import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { ATTACKS, MECHANISMS, MECHANISM_INFO, outcome, type Attack, type Mechanism, type Verdict } from "@/lib/sim/auth";
import { cn } from "@/lib/utils";
import { useAttack } from "./store";

export const MECHANISM_LABELS: Record<Mechanism, string> = {
  basic: "Basic auth",
  session: "Password + session",
  jwt: "JWT, 1 day",
  "jwt-refresh": "JWT 15 min + refresh",
  totp: "Password + TOTP",
  passkey: "Passkey",
};

export const ATTACK_LABELS: Record<Attack, string> = {
  intercept: "Sniffed request",
  breach: "Server breach",
  phish: "Phishing site",
  revoke: "Log out after theft",
};

const SHORT_ATTACK: Record<Attack, string> = { intercept: "sniff", breach: "breach", phish: "phish", revoke: "logout" };

const VERDICT: Record<Verdict, { label: string; cell: string; card: string }> = {
  safe: { label: "nothing usable", cell: "bg-flow-success/50", card: "border-flow-success/50 bg-flow-success/10" },
  limited: { label: "limited", cell: "bg-flow-side/50", card: "border-flow-side/50 bg-flow-side/10" },
  owned: { label: "account owned", cell: "bg-flow-failure/60", card: "border-flow-failure/50 bg-flow-failure/10" },
};

/** Six ways of logging in against four attacks: what the attacker ends up holding, and for how long. */
export function AttackSim() {
  const { state, dispatch, simRef } = useAttack();
  const o = outcome(state.mechanism, state.attack);
  const info = MECHANISM_INFO[state.mechanism];

  return (
    <SimFrame
      ref={simRef}
      label="What does a thief get?"
      meta={VERDICT[o.verdict].label}
      controls={
        <>
          <OptionPicker
            label="Login"
            options={MECHANISMS.map((m) => ({ value: m, label: MECHANISM_LABELS[m] }))}
            value={state.mechanism}
            onChange={(mechanism) => dispatch({ type: "set", mechanism })}
          />
          <OptionPicker
            label="Attack"
            options={ATTACKS.map((a) => ({ value: a, label: ATTACK_LABELS[a] }))}
            value={state.attack}
            onChange={(attack) => dispatch({ type: "set", attack })}
          />
        </>
      }
      footnote="Green: nothing usable. Orange: something, but small or short-lived. Red: the account. Click a cell to jump to it."
    >
      <dl className="mt-3 space-y-1 text-xs">
        <div className="flex gap-2">
          <dt className="w-24 shrink-0 text-muted-foreground">On each request</dt>
          <dd>{info.perRequest}</dd>
        </div>
        <div className="flex gap-2">
          <dt className="w-24 shrink-0 text-muted-foreground">Server keeps</dt>
          <dd>{info.serverKeeps}</dd>
        </div>
      </dl>

      <div className={cn("mt-3 rounded-lg border px-2.5 py-2", VERDICT[o.verdict].card)} aria-live="polite">
        <p className="text-[10px] leading-3 tracking-wider text-muted-foreground uppercase">The attacker gets</p>
        <p className="mt-0.5 text-sm font-medium">{o.gets}</p>
        <p className="mt-1 text-[10px] leading-3 tracking-wider text-muted-foreground uppercase">For how long</p>
        <p className="mt-0.5 text-sm">{o.lasts}</p>
      </div>
      <p className="mt-2 min-h-[4.5rem] text-sm leading-5 text-pretty">{o.why}</p>

      <div className="mt-2 grid grid-cols-[min(38%,7.5rem)_repeat(4,minmax(0,1fr))] gap-1 text-[10px] leading-3">
        <span />
        {ATTACKS.map((a) => (
          <span key={a} className="pb-0.5 text-center font-mono text-muted-foreground">
            {SHORT_ATTACK[a]}
          </span>
        ))}
        {MECHANISMS.map((m) => (
          <div key={m} className="contents">
            <span className={cn("self-center truncate pr-1", m === state.mechanism ? "font-medium text-foreground" : "text-muted-foreground")}>{MECHANISM_LABELS[m]}</span>
            {ATTACKS.map((a) => {
              const v = outcome(m, a).verdict;
              const selected = m === state.mechanism && a === state.attack;
              return (
                <button
                  key={a}
                  type="button"
                  aria-label={`${MECHANISM_LABELS[m]}, ${ATTACK_LABELS[a]}: ${VERDICT[v].label}`}
                  aria-pressed={selected}
                  onClick={() => dispatch({ type: "set", mechanism: m, attack: a })}
                  className={cn("h-10 rounded-sm transition-shadow focus-visible:outline-2 focus-visible:outline-offset-2 motion-reduce:transition-none", VERDICT[v].cell, selected && "ring-2 ring-foreground")}
                />
              );
            })}
          </div>
        ))}
      </div>
    </SimFrame>
  );
}

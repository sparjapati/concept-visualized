"use client";

import { useId } from "react";
import { Button } from "@/components/ui/button";
import { Legend } from "@/components/viz/legend";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { MODES, PAYLOADS, login, type Mode, type Verdict } from "@/lib/sim/sql-injection";
import { cn } from "@/lib/utils";
import { ROLE_LEGEND, SqlText } from "./sql-text";
import { useLogin } from "./store";

const MODE_LABEL: Record<Mode, string> = {
  concat: "String concatenation",
  prepared: "PreparedStatement ?",
  jpql: "JPQL :named parameter",
  derived: "Derived query method",
};

const VERDICT_STYLE: Record<Verdict, string> = {
  ok: "border-flow-success/50 bg-flow-success/10",
  denied: "border-flow-primary/50 bg-flow-primary/10",
  bypass: "border-flow-failure/60 bg-flow-failure/10",
  error: "border-flow-side/60 bg-flow-side/10",
  union: "border-flow-failure/60 bg-flow-failure/10",
};

const inputClass =
  "mt-1 h-8 w-full rounded-lg border bg-background px-2.5 font-mono text-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

/** The reader types a login; the sim shows the SQL the database parses, which characters became code, and what the query matched. */
export function LoginSim() {
  const { state, dispatch, simRef } = useLogin();
  const nameId = useId();
  const passwordId = useId();
  const r = login(state.mode, state.name, state.password, state.dialect);
  const set = (patch: Partial<typeof state>) => dispatch({ type: "set", patch });

  return (
    <SimFrame
      ref={simRef}
      label="What the database parses"
      meta={r.built.bound ? "bound" : r.brokeOut ? "input became code" : "text only"}
      controls={
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor={nameId} className="text-xs font-medium">
                Name
              </label>
              <input id={nameId} value={state.name} onChange={(e) => set({ name: e.target.value })} spellCheck={false} autoComplete="off" autoCapitalize="off" className={inputClass} />
            </div>
            <div>
              <label htmlFor={passwordId} className="text-xs font-medium">
                Password
              </label>
              <input id={passwordId} value={state.password} onChange={(e) => set({ password: e.target.value })} spellCheck={false} autoComplete="off" autoCapitalize="off" className={inputClass} />
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Example inputs">
            {PAYLOADS.map((p) => (
              <Button key={p.label} type="button" variant="outline" size="sm" onClick={() => set({ name: p.name, password: p.password })}>
                {p.label}
              </Button>
            ))}
          </div>
          <OptionPicker label="How the query is built" options={MODES.map((m) => ({ value: m, label: MODE_LABEL[m] }))} value={state.mode} onChange={(mode) => set({ mode })} />
          <OptionPicker
            label="Database dialect (how -- comments)"
            options={[
              { value: "postgres", label: "PostgreSQL / SQL Server / Oracle" },
              { value: "mysql", label: "MySQL" },
            ]}
            value={state.dialect}
            onChange={(dialect) => set({ dialect })}
          />
        </>
      }
      footnote="Sample users: John, alice, admin and O'Brien. The evaluator is a tiny SQL WHERE interpreter, not a real database."
    >
      <pre className="mt-3 overflow-x-auto rounded-lg border bg-muted/30 p-2 font-mono text-[11px] leading-5">{r.built.code}</pre>

      {r.built.layers.length > 0 && (
        <dl className="mt-2 space-y-0.5 text-xs">
          {r.built.layers.map((l) => (
            <div key={l.label} className="flex gap-2">
              <dt className="w-24 shrink-0 text-muted-foreground">{l.label}</dt>
              <dd className="font-mono break-all">{l.text}</dd>
            </div>
          ))}
        </dl>
      )}

      <div className="mt-3">
        <p className="text-xs font-medium">The SQL text the database receives</p>
        <div className="mt-1 rounded-lg border bg-card p-2" aria-live="polite">
          <SqlText sql={r.built.sql} tokens={r.marked} />
        </div>
        {r.built.bound ? (
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs">
            <span className="text-muted-foreground">Sent separately, never parsed:</span>
            {r.built.params.map((p, i) => (
              <code key={i} className="rounded-sm bg-flow-success/20 px-1 py-0.5 font-mono text-flow-success">
                {i + 1}: {JSON.stringify(p)}
              </code>
            ))}
          </div>
        ) : (
          <Legend className="mt-1.5" items={ROLE_LEGEND.map((l) => ({ label: l.label, colour: l.colour, shape: "square" as const }))} />
        )}
      </div>

      <p aria-live="polite" className={cn("mt-3 rounded-lg border px-2.5 py-2 text-sm leading-5", VERDICT_STYLE[r.verdict])}>
        {r.headline}
      </p>

      <div className="mt-2 text-[11px] leading-5 text-muted-foreground">
        <p className="font-medium text-foreground/80">On the wire</p>
        {r.built.wire.map((w, i) => (
          <p key={i} className="font-mono break-all">
            {w}
          </p>
        ))}
      </div>
    </SimFrame>
  );
}

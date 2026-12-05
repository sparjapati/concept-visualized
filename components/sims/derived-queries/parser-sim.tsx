"use client";

import { useId } from "react";
import { Legend } from "@/components/viz/legend";
import { SimFrame } from "@/components/viz/sim-frame";
import { PRESETS, USER, parseMethodName, type Entity, type Parsed, type TokenRole } from "@/lib/sim/derived-queries";
import { cn } from "@/lib/utils";
import { useQuery } from "./store";

const ROLE_STYLE: Record<TokenRole, string> = {
  prefix: "border-flow-primary/60 bg-flow-primary/15",
  subject: "border-border bg-muted text-muted-foreground",
  modifier: "border-flow-side/60 bg-flow-side/15",
  by: "border-border bg-muted",
  property: "border-flow-success/60 bg-flow-success/15",
  operator: "border-flow-side/60 bg-flow-side/15",
  "ignore-case": "border-flow-side/60 bg-flow-side/15",
  connector: "border-flow-primary/60 bg-flow-primary/15 font-semibold",
  "order-by": "border-flow-primary/60 bg-flow-primary/15",
  direction: "border-flow-side/60 bg-flow-side/15",
  unknown: "border-flow-failure/70 bg-flow-failure/15",
  unparsed: "border-dashed border-border text-muted-foreground line-through",
};

const ROLE_NAME: Record<TokenRole, string> = {
  prefix: "verb",
  subject: "ignored subject word",
  modifier: "modifier",
  by: "By",
  property: "property",
  operator: "operator",
  "ignore-case": "IgnoreCase",
  connector: "And / Or",
  "order-by": "OrderBy",
  direction: "direction",
  unknown: "not understood",
  unparsed: "never reached",
};

function propertyList(entity: Entity, prefix = ""): string[] {
  return entity.props.flatMap((p) => (p.embedded ? propertyList(p.embedded, `${prefix}${p.name}.`) : [`${prefix}${p.name}`]));
}
const PROPERTIES = propertyList(USER);

function Summary({ r }: { r: Parsed }) {
  const where = r.groups.length
    ? r.groups.map((g) => g.map((p) => `${p.path} ${p.keyword || "="}${p.ignoreCase ? " (ignore case)" : ""}`).join(" AND ")).join("  OR  ")
    : "no filter";
  const kind = { find: "select", count: "count", exists: "exists", delete: "delete" }[r.kind];
  const extras = [r.distinct && "distinct", r.limit !== null && `limit ${r.limit}`].filter(Boolean).join(", ");
  return (
    <dl className="mt-3 space-y-1 text-xs">
      <div className="flex gap-2">
        <dt className="w-16 shrink-0 text-muted-foreground">Subject</dt>
        <dd>
          {kind}
          {extras && <span className="text-muted-foreground"> · {extras}</span>}
        </dd>
      </div>
      <div className="flex gap-2">
        <dt className="w-16 shrink-0 text-muted-foreground">Predicate</dt>
        <dd className="font-mono text-[11px] leading-4">{where}</dd>
      </div>
      <div className="flex gap-2">
        <dt className="w-16 shrink-0 text-muted-foreground">Sort</dt>
        <dd className="font-mono text-[11px] leading-4">{r.orderBy.length ? r.orderBy.map((o) => `${o.path} ${o.direction}`).join(", ") : "none"}</dd>
      </div>
    </dl>
  );
}

function Code({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="mt-2">
      <p className="text-[10px] leading-3 tracking-wider text-muted-foreground uppercase">{label}</p>
      <pre className="mt-0.5 overflow-x-auto rounded-md border bg-muted/40 px-2 py-1.5 font-mono text-[11px] leading-4 whitespace-pre-wrap break-words">{children}</pre>
    </div>
  );
}

/** Types or picks a repository method name; shows how Spring Data splits it and what query it builds. */
export function ParserSim() {
  const { state, dispatch, simRef } = useQuery();
  const inputId = useId();
  const r = parseMethodName(state.name);
  const roles = [...new Set(r.tokens.map((t) => t.role))];

  return (
    <SimFrame
      ref={simRef}
      label="Method name to query"
      meta={r.ok ? "valid: the app starts" : "startup fails"}
      controls={
        <>
          <div className="space-y-1.5">
            <p className="text-xs font-medium" id={`${inputId}-presets`}>
              Try a name
            </p>
            <div role="group" aria-labelledby={`${inputId}-presets`} className="flex flex-wrap gap-1">
              {PRESETS.map((p) => (
                <button
                  key={p.name}
                  type="button"
                  aria-pressed={p.name === state.name}
                  onClick={() => dispatch({ type: "set", name: p.name })}
                  className={cn(
                    "rounded-md border px-2 py-0.5 text-xs transition-colors outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 motion-reduce:transition-none",
                    p.name === state.name && "border-foreground bg-muted font-medium",
                  )}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>
          <p className="text-xs text-muted-foreground">
            <span className="font-medium text-foreground">User</span> has: <span className="font-mono">{PROPERTIES.join(", ")}</span>
          </p>
        </>
      }
      footnote="Aliases and column order in the SQL vary by Hibernate version; the parsing rules are Spring Data's own."
    >
      <label htmlFor={inputId} className="mt-3 block text-xs font-medium">
        Repository method name
      </label>
      <input
        id={inputId}
        value={state.name}
        onChange={(e) => dispatch({ type: "set", name: e.target.value.replace(/\s/g, "") })}
        spellCheck={false}
        autoCapitalize="off"
        autoCorrect="off"
        autoComplete="off"
        className="mt-1 w-full rounded-md border bg-background px-2 py-1.5 font-mono text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      />

      <div className="mt-3 flex flex-wrap gap-0.5 font-mono text-sm" role="img" aria-label={`Split into: ${r.tokens.map((t) => `${t.text} (${ROLE_NAME[t.role]})`).join(", ")}`}>
        {r.tokens.map((t) => (
          <span key={t.start} className={cn("rounded border px-1 py-0.5", ROLE_STYLE[t.role])}>
            {t.text}
          </span>
        ))}
      </div>
      <Legend
        className="mt-2 gap-x-3 text-[10px]"
        items={roles.map((role) => ({
          label: ROLE_NAME[role],
          colour: role === "unknown" ? "var(--flow-failure)" : role === "property" ? "var(--flow-success)" : role === "modifier" || role === "operator" || role === "direction" || role === "ignore-case" ? "var(--flow-side)" : role === "unparsed" || role === "subject" || role === "by" ? "var(--border)" : "var(--flow-primary)",
          shape: "square",
        }))}
      />

      <div aria-live="polite">
        {r.ok ? (
          <>
            <Summary r={r} />
            <Code label="Kotlin signature">{r.signature}</Code>
            <Code label="JPQL (Spring Data)">{r.jpql}</Code>
            <Code label="SQL (Hibernate, via JDBC)">
              {r.statements.map((s) => `${s.sql}${s.note ? `   -- ${s.note}` : ""}`).join("\n")}
            </Code>
          </>
        ) : (
          <div className="mt-3 rounded-lg border border-flow-failure/50 bg-flow-failure/10 px-2.5 py-2">
            <p className="text-[10px] leading-3 tracking-wider text-muted-foreground uppercase">Application fails to start</p>
            <p className="mt-1 font-mono text-[11px] leading-4 break-words">
              BeanCreationException: Error creating bean &apos;userRepository&apos;
              <br />
              Caused by: {r.exception}: {r.message}
            </p>
            {r.hint && <p className="mt-1 text-sm">{r.hint}</p>}
            <p className="mt-1 text-xs text-muted-foreground">No SQL is ever sent: the name was rejected while the repository bean was being created.</p>
          </div>
        )}
      </div>
    </SimFrame>
  );
}

"use client";

import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { INTENTS, STYLES, buildUrl, type Intent, type Style, type Verdict } from "@/lib/sim/rest-params";
import { cn } from "@/lib/utils";
import { useUrl } from "./store";

export const INTENT_LABELS: Record<Intent, string> = {
  one: "User 42",
  filter: "Admins in Pune",
  page: "Page 2, newest first",
  nested: "User 42’s order 7",
  email: "User by email",
};

export const STYLE_LABELS: Record<Style, string> = { path: "In the path", query: "In the query" };

const VERDICT: Record<Verdict, { label: string; className: string }> = {
  fits: { label: "fits the convention", className: "border-flow-success/50 bg-flow-success/10" },
  works: { label: "works, signals the wrong thing", className: "border-flow-side/50 bg-flow-side/10" },
  avoid: { label: "avoid", className: "border-flow-failure/50 bg-flow-failure/10" },
};

/** A users API request built with the value in the path or the query, and what follows from each. */
export function UrlSim() {
  const { state, dispatch, simRef } = useUrl();
  const r = buildUrl(state.intent, state.style);
  const rows = [
    { label: "Reads as", value: r.reads },
    { label: "Route template", value: r.template, mono: true },
    { label: "Nothing matches", value: r.noMatch },
    {
      label: "CDN ignoring query strings",
      value: r.collides
        ? `keys it as ${r.cacheKeyIgnoringQuery.replace("GET https://api.example.com", "")}, shared with every other request to that path: wrong answers`
        : "unaffected: everything that matters is in the path",
      bad: r.collides,
    },
  ];

  return (
    <SimFrame
      ref={simRef}
      label="Build the request"
      meta={VERDICT[r.verdict].label}
      controls={
        <>
          <OptionPicker
            label="The client wants"
            options={INTENTS.map((i) => ({ value: i, label: INTENT_LABELS[i] }))}
            value={state.intent}
            onChange={(intent) => dispatch({ type: "set", intent })}
          />
          <OptionPicker
            label="The value goes"
            options={STYLES.map((s) => ({ value: s, label: STYLE_LABELS[s] }))}
            value={state.style}
            onChange={(style) => dispatch({ type: "set", style })}
          />
        </>
      }
      footnote="Route template: what API gateways, route matching, per-route metrics and rate limits group the request under."
    >
      <pre className={cn("mt-3 overflow-x-auto rounded-lg border px-2.5 py-2 font-mono text-xs", VERDICT[r.verdict].className)}>GET {r.url}</pre>

      <dl className="mt-3 space-y-1.5">
        {rows.map((row) => (
          <div key={row.label} className={cn("grid grid-cols-[7.5rem_minmax(0,1fr)] gap-2 rounded-lg border px-2.5 py-1.5", row.bad && "border-flow-failure/50 bg-flow-failure/10")}>
            <dt className="text-xs text-muted-foreground">{row.label}</dt>
            <dd className={cn("text-xs leading-4 break-words", row.mono && "font-mono")}>{row.value}</dd>
          </div>
        ))}
      </dl>

      {r.better && (
        <p className="mt-2 rounded-lg border border-flow-success/50 bg-flow-success/10 px-2.5 py-1.5 text-xs">
          <span className="text-muted-foreground">Better: </span>
          <span className="font-mono break-words">{r.better}</span>
        </p>
      )}

      <p className="mt-3 min-h-[6.5rem] text-sm leading-5 text-pretty" aria-live="polite">
        {r.caption}
      </p>
    </SimFrame>
  );
}

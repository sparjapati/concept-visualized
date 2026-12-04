"use client";

import { useState } from "react";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { FRESHNESS, SCOPES, cachePolicy, type CacheScope, type Freshness } from "@/lib/sim/http-headers";
import { cn } from "@/lib/utils";

const SCOPE_LABELS: Record<CacheScope, string> = { public: "public", private: "private", "no-store": "no-store" };
const FRESH_LABELS: Record<Freshness, string> = { "max-age": "max-age=3600", "no-cache": "no-cache", immutable: "1 year, immutable" };

/** Build a Cache-Control value and see who may store the response, and what happens when it’s needed again. */
export function CacheControlWidget() {
  const [scope, setScope] = useState<CacheScope>("public");
  const [freshness, setFreshness] = useState<Freshness>("max-age");
  const p = cachePolicy(scope, freshness);
  const rows = [
    { label: "Browser may store it", ok: p.browserStores, value: p.browserStores ? "yes" : "no" },
    { label: "CDN may store it", ok: p.cdnStores, value: p.cdnStores ? "yes" : "no" },
    { label: "Needed again 10 min later", ok: p.tenMinutesLater !== "full download", value: p.tenMinutesLater },
  ];

  return (
    <SimFrame
      label="Cache-Control"
      meta={p.header}
      controls={
        <>
          <OptionPicker label="Who may store it" options={SCOPES.map((s) => ({ value: s, label: SCOPE_LABELS[s] }))} value={scope} onChange={setScope} />
          {scope !== "no-store" && (
            <OptionPicker label="Freshness" options={FRESHNESS.map((f) => ({ value: f, label: FRESH_LABELS[f] }))} value={freshness} onChange={setFreshness} />
          )}
        </>
      }
    >
      <p className="mt-3 rounded-lg border bg-muted/30 px-2.5 py-1.5 font-mono text-xs">Cache-Control: {p.header}</p>
      <dl className="mt-2 space-y-1.5 text-sm">
        {rows.map((r) => (
          <div key={r.label} className={cn("flex justify-between gap-2 rounded-lg border px-2.5 py-1.5", r.ok ? "border-flow-success/50 bg-flow-success/10" : "border-border")}>
            <dt className="text-xs text-muted-foreground">{r.label}</dt>
            <dd className="text-right text-xs font-medium">{r.value}</dd>
          </div>
        ))}
      </dl>
    </SimFrame>
  );
}

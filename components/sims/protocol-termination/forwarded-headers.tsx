"use client";

import { useState } from "react";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { STRATEGIES, appView, type Strategy } from "@/lib/sim/protocol-termination";
import { cn } from "@/lib/utils";

const STRATEGY_LABELS: Record<Strategy, string> = { none: "Not set", framework: "framework" };

/** What a Spring Boot app behind a TLS-terminating proxy believes about each request, with and without forwarded headers. */
export function ForwardedHeaders() {
  const [strategy, setStrategy] = useState<Strategy>("none");
  const rows = appView(strategy);
  const allOk = rows.every((r) => r.ok);

  return (
    <SimFrame
      label="What the app believes"
      meta={allOk ? "sees the real request" : "sees the proxy"}
      controls={
        <OptionPicker
          label="server.forward-headers-strategy"
          options={STRATEGIES.map((s) => ({ value: s, label: STRATEGY_LABELS[s] }))}
          value={strategy}
          onChange={setStrategy}
        />
      }
      footnote="The proxy sets X-Forwarded-For and X-Forwarded-Proto: https on every request it forwards."
    >
      <dl className="mt-3 space-y-1.5 text-sm">
        {rows.map((r) => (
          <div key={r.label} className={cn("grid grid-cols-[8rem_minmax(0,1fr)] gap-2 rounded-lg border px-2.5 py-1.5", r.ok ? "border-flow-success/50 bg-flow-success/10" : "border-flow-failure/50 bg-flow-failure/10")}>
            <dt className="text-xs text-muted-foreground">{r.label}</dt>
            <dd className="text-xs leading-4">{r.value}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-2 text-sm text-pretty" aria-live="polite">
        {allOk
          ? "With the setting on, Spring reads X-Forwarded-* and every request looks as the browser sent it. Turn it on only when a proxy you control is definitely in front."
          : "Without it, the app takes the connection at face value: plain HTTP, from the proxy’s address. Redirects, cookies and per-client limits all go wrong."}
      </p>
    </SimFrame>
  );
}

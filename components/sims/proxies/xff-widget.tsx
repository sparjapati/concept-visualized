"use client";

import { useState } from "react";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { CLIENT_IP, READS, readXff, type XffRead } from "@/lib/sim/proxies";
import { cn } from "@/lib/utils";

const READ_LABELS: Record<XffRead, string> = { leftmost: "Leftmost entry", "rightmost-untrusted": "Entry our proxy added" };

/** A client forging X-Forwarded-For, and two ways the app behind the proxy can read it. */
export function XffWidget() {
  const [forged, setForged] = useState(true);
  const [read, setRead] = useState<XffRead>("leftmost");
  const r = readXff(forged, read);

  return (
    <SimFrame
      label="Reading X-Forwarded-For"
      meta={r.fooled ? "spoofed" : "real client"}
      controls={
        <>
          <OptionPicker
            label="The client sends"
            options={[
              { value: "forged", label: "A forged header" },
              { value: "honest", label: "No header" },
            ]}
            value={forged ? "forged" : "honest"}
            onChange={(v) => setForged(v === "forged")}
          />
          <OptionPicker label="The app takes" options={READS.map((x) => ({ value: x, label: READ_LABELS[x] }))} value={read} onChange={setRead} />
        </>
      }
      footnote={`The client really connects from ${CLIENT_IP}. The proxy appends the address it actually saw, like nginx’s $proxy_add_x_forwarded_for.`}
    >
      <div className="mt-3 space-y-1.5 font-mono text-[11px]">
        <p className="text-muted-foreground">Header as it reaches the app:</p>
        <p className="flex flex-wrap items-center gap-1 rounded-lg border bg-muted/40 px-2 py-1.5">
          <span>X-Forwarded-For:</span>
          {r.header.map((ip, i) => (
            <span
              key={i}
              className={cn(
                "rounded border px-1",
                ip === r.appSees ? (r.fooled ? "border-flow-failure/60 bg-flow-failure/10 text-flow-failure" : "border-flow-success/60 bg-flow-success/10 text-flow-success") : "border-border",
              )}
            >
              {ip}
              <span className="ml-1 text-[9px] text-muted-foreground">{ip === CLIENT_IP ? "added by proxy" : "sent by client"}</span>
            </span>
          ))}
        </p>
      </div>
      <p
        className={cn(
          "mt-3 rounded-lg border px-2.5 py-1.5 text-sm text-pretty",
          r.fooled ? "border-flow-failure/50 bg-flow-failure/10" : "border-flow-success/50 bg-flow-success/10",
        )}
        aria-live="polite"
      >
        {r.fooled
          ? `The app thinks the client is ${r.appSees}. Anyone can type that header, so rate limits, IP allow-lists and audit logs keyed on it are trivially bypassed.`
          : `The app sees the real client, ${r.appSees}: the one address no client can forge is the one its own trusted proxy wrote.`}
      </p>
    </SimFrame>
  );
}

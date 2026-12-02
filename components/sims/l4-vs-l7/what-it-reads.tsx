"use client";

import { useState } from "react";
import { Lock } from "lucide-react";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { cn } from "@/lib/utils";

type Reader = "l4" | "sni" | "l7";

/** One HTTPS request as it crosses the wire, outermost layer first. `from` is the least capable reader that sees it. */
const BANDS: { layer: string; fields: string; from: Reader; encrypted?: boolean }[] = [
  { layer: "IP", fields: "src 203.0.113.7 → dst 198.51.100.1", from: "l4" },
  { layer: "TCP", fields: "src port 51544 → dst port 443", from: "l4" },
  { layer: "TLS ClientHello", fields: "server name: shop.example.com", from: "sni" },
  { layer: "HTTP request", fields: "GET /api/orders/42 · Host: shop.example.com", from: "l7", encrypted: true },
  { layer: "Headers", fields: "Cookie: SRV=a1 · Authorization: Bearer <JWT>", from: "l7", encrypted: true },
  { layer: "Body", fields: "{ … }", from: "l7", encrypted: true },
];

const ORDER: Record<Reader, number> = { l4: 0, sni: 1, l7: 2 };

const DECIDES: Record<Reader, string> = {
  l4: "the 5-tuple: source and destination IP and port, and the protocol. Nothing about the content.",
  sni: "the 5-tuple plus the hostname the client asked for, still without decrypting anything.",
  l7: "anything in the request: path, Host, headers, cookies, JWT claims, even the body.",
};

/** The layers of one HTTPS request, and which of them each kind of balancer can read. */
export function WhatItReads() {
  const [reader, setReader] = useState<Reader>("l4");
  return (
    <SimFrame
      label="What the balancer can read"
      meta="one HTTPS request"
      controls={
        <OptionPicker
          label="Balancer"
          options={[
            { value: "l4", label: "L4" },
            { value: "sni", label: "L4 + SNI peek" },
            { value: "l7", label: "L7" },
          ]}
          value={reader}
          onChange={setReader}
        />
      }
    >
      <ol className="mt-3 space-y-1 font-mono text-xs">
        {BANDS.map((band) => {
          const read = ORDER[band.from] <= ORDER[reader];
          return (
            <li
              key={band.layer}
              className={cn(
                "grid grid-cols-[8rem_minmax(0,1fr)] gap-2 rounded border px-2 py-1.5 transition-colors motion-reduce:transition-none",
                read ? "border-flow-primary/60 bg-flow-primary/10" : "border-dashed text-muted-foreground",
              )}
            >
              <span className="font-sans">
                {band.layer}
                <span className="sr-only">{read ? " (read)" : " (not read)"}</span>
              </span>
              <span className="flex min-w-0 items-center gap-1 break-words">
                {!read && band.encrypted && <Lock aria-hidden className="size-3 shrink-0" />}
                {read || !band.encrypted ? band.fields : "encrypted"}
              </span>
            </li>
          );
        })}
      </ol>
      <p className="mt-3 text-sm text-pretty" aria-live="polite">
        <span className="font-medium">Decides using </span>
        {DECIDES[reader]}
      </p>
    </SimFrame>
  );
}

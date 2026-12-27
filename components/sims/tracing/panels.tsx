"use client";

import { useId, useState } from "react";
import { Switch } from "@/components/ui/switch";
import { entityColour } from "@/components/viz/palette";
import { SimFrame } from "@/components/viz/sim-frame";

/** Three requests' log lines as they land in three services' logs, interleaved by time. */
const LOG_LINES = [
  { ms: 0, service: "gateway", req: 0, msg: "POST /checkout" },
  { ms: 2, service: "gateway", req: 1, msg: "POST /checkout" },
  { ms: 3, service: "gateway", req: 2, msg: "POST /checkout" },
  { ms: 41, service: "payment", req: 1, msg: "charge declined: 503" },
  { ms: 44, service: "payment", req: 0, msg: "charge ok" },
  { ms: 47, service: "inventory", req: 2, msg: "stock query 812 ms" },
  { ms: 90, service: "payment", req: 1, msg: "charge declined: 503" },
  { ms: 92, service: "gateway", req: 0, msg: "200 in 92 ms" },
  { ms: 141, service: "gateway", req: 1, msg: "502 in 141 ms" },
  { ms: 862, service: "gateway", req: 2, msg: "200 in 862 ms" },
] as const;
const TRACE_IDS = ["4bf92f35…", "0af76519…", "9c1e22d0…"];

/**
 * Per-service logs without and with a shared trace id: without it, which "charge declined" line
 * belongs to which checkout is guesswork; with it, every line of one request is one search away.
 */
export function UncorrelatedLogs() {
  const [correlated, setCorrelated] = useState(false);
  const id = useId();
  return (
    <SimFrame
      label="Three requests, three services"
      controls={
        <div className="flex items-center gap-2 text-sm">
          <Switch id={id} checked={correlated} onCheckedChange={setCorrelated} />
          <label htmlFor={id}>Propagate a trace id and log it</label>
        </div>
      }
      footnote="Illustrative lines. With the switch off, all that links lines across services is the timestamp."
    >
      <ul className="mt-3 space-y-1 font-mono text-xs">
        {LOG_LINES.map((l) => (
          <li key={`${l.ms}-${l.service}`} className="flex flex-wrap gap-x-2">
            <span className="text-muted-foreground">+{l.ms}ms</span>
            <span className="font-semibold">{l.service}</span>
            {correlated && <span style={{ color: entityColour(l.req) }}>trace_id={TRACE_IDS[l.req]}</span>}
            <span>{l.msg}</span>
          </li>
        ))}
      </ul>
    </SimFrame>
  );
}

const PARTS = [
  { text: "00", name: "version", detail: "1 byte, 2 hex chars; ff is forbidden" },
  { text: "4bf92f3577b34da6a3ce929d0e0e4736", name: "trace-id", detail: "16 bytes, 32 hex chars; the whole request's id" },
  { text: "00f067aa0ba902b7", name: "parent-id", detail: "8 bytes, 16 hex chars; the caller's span id" },
  { text: "01", name: "trace-flags", detail: "8 bits; lowest bit = sampled" },
];

/** The four dash-separated fields of a W3C traceparent header, from the spec's own example. */
export function TraceparentAnatomy() {
  return (
    <SimFrame label="traceparent, field by field" footnote="Example value from the W3C Trace Context Recommendation. All-zero trace-id or parent-id values are invalid.">
      <p className="mt-3 font-mono text-sm break-all">
        {PARTS.map((p, i) => (
          <span key={p.name}>
            {i > 0 && <span className="text-muted-foreground">-</span>}
            <span style={{ color: entityColour(i) }}>{p.text}</span>
          </span>
        ))}
      </p>
      <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
        {PARTS.map((p, i) => (
          <div key={p.name} className="border-l-2 pl-2" style={{ borderColor: entityColour(i) }}>
            <dt className="font-mono text-xs font-medium">{p.name}</dt>
            <dd className="text-xs text-muted-foreground">{p.detail}</dd>
          </div>
        ))}
      </dl>
    </SimFrame>
  );
}

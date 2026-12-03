"use client";

import { Legend } from "@/components/viz/legend";
import { OptionPicker } from "@/components/viz/option-picker";
import { entityColour } from "@/components/viz/palette";
import { SimFrame } from "@/components/viz/sim-frame";
import {
  LOSS_STALL_MS,
  PROTOCOLS,
  RTT_MS,
  SUBRESOURCES,
  loadPage,
  type AssetKind,
  type ConnectionRow,
  type Protocol,
} from "@/lib/sim/http-versions";
import { cn } from "@/lib/utils";
import { usePageLoad } from "./store";

export const PROTOCOL_LABELS: Record<Protocol, string> = {
  "h1.0": "HTTP/1.0",
  "h1.1": "HTTP/1.1",
  "h1.1-sharded": "1.1 + sharding",
  h2: "HTTP/2",
  h3: "HTTP/3",
};

const KINDS: AssetKind[] = ["html", "css", "js", "font", "img", "api"];
const kindColour = (k: AssetKind) => entityColour(KINDS.indexOf(k));

/** Every run shares one time scale, so switching protocol shows the difference in length. */
const SCALE_MS = 1500;
const pct = (ms: number) => `${(Math.min(ms, SCALE_MS) / SCALE_MS) * 100}%`;

/**
 * HTTP/1.x rows are connections, each carrying one request at a time. HTTP/2 and HTTP/3 carry
 * everything on one connection, so that connection is split into a row per stream (odd IDs, as
 * client-initiated streams are), with the lost packet’s stall drawn on every stream it held up.
 */
function displayRows(protocol: Protocol, rows: ConnectionRow[], stalled: string[]): ConnectionRow[] {
  if (protocol !== "h2" && protocol !== "h3") return rows;
  const [conn] = rows;
  const stall = conn.segments.find((s) => s.kind === "stall");
  const handshake = conn.segments.filter((s) => s.kind === "handshake");
  const requests = conn.segments.filter((s) => s.kind === "request");
  return [
    { label: protocol === "h2" ? "TCP + TLS" : "QUIC", segments: handshake },
    ...requests.map((r, i) => ({
      label: `stream ${2 * i + 1}`,
      segments: stall && stalled.includes(r.asset!) ? [r, { ...stall }] : [r],
    })),
  ];
}

/** One page load as a waterfall: a row per connection, its handshake, queueing, requests and stalls. */
export function WaterfallSim() {
  const { state, dispatch, simRef } = usePageLoad();
  const load = loadPage(state.protocol, state.lossy);
  const rows = displayRows(state.protocol, load.rows, load.stalled);

  return (
    <SimFrame
      ref={simRef}
      label="Loading one page"
      meta={`${load.totalMs.toLocaleString("en")} ms`}
      controls={
        <>
          <OptionPicker
            label="Protocol"
            options={PROTOCOLS.map((p) => ({ value: p, label: PROTOCOL_LABELS[p] }))}
            value={state.protocol}
            onChange={(protocol) => dispatch({ type: "set", protocol })}
          />
          <OptionPicker
            label="Network"
            options={[
              { value: "clean", label: "No loss" },
              { value: "lossy", label: "One lost packet" },
            ]}
            value={state.lossy ? "lossy" : "clean"}
            onChange={(v) => dispatch({ type: "set", lossy: v === "lossy" })}
          />
        </>
      }
      footnote={`index.html, then the ${SUBRESOURCES.length} files it references, over a ${RTT_MS} ms round trip; the API call spends 300 ms on the server. The link is never the bottleneck. A lost packet is resent ${LOSS_STALL_MS} ms later.`}
    >
      <dl className="mt-3 grid grid-cols-3 gap-2 text-center" aria-live="polite">
        {[
          { label: "page loaded", value: `${load.totalMs.toLocaleString("en")} ms` },
          { label: "connections", value: String(load.connections) },
          { label: "stalled by loss", value: state.lossy ? String(load.stalled.length) : "–" },
        ].map((s) => (
          <div key={s.label} className="rounded-lg border px-1 py-1.5">
            <dt className="font-mono text-[10px] tracking-wider text-muted-foreground uppercase">{s.label}</dt>
            <dd className={cn("font-mono text-sm tabular-nums", s.label === "stalled by loss" && load.stalled.length > 1 && "text-flow-failure")}>
              {s.value}
            </dd>
          </div>
        ))}
      </dl>

      <div className="mt-3 space-y-0.5" role="img" aria-label={`${load.connections} connection${load.connections === 1 ? "" : "s"}; the page finishes at ${load.totalMs} ms.`}>
        {rows.map((row, i) => (
          <div key={`${row.label}-${i}`} className="grid grid-cols-[5.5rem_minmax(0,1fr)] items-center gap-1.5">
            <span className="truncate font-mono text-[9px] text-muted-foreground">{row.label}</span>
            <div className="relative h-3 rounded-sm bg-muted/40">
              {row.segments.map((s, j) => (
                <span
                  key={j}
                  title={s.asset ? `${s.asset}: ${Math.round(s.start)}–${Math.round(s.end)} ms` : `${s.kind}: ${Math.round(s.start)}–${Math.round(s.end)} ms`}
                  className={cn(
                    "absolute",
                    s.kind === "handshake" && "inset-y-0.5 rounded-sm bg-muted-foreground/45",
                    s.kind === "queued" && "top-1/2 h-px -translate-y-1/2 border-t border-dashed border-muted-foreground/60",
                    s.kind === "request" && "inset-y-0 rounded-sm opacity-80",
                    s.kind === "stall" && "inset-y-0 rounded-sm bg-flow-failure/35 ring-1 ring-flow-failure",
                  )}
                  style={{
                    left: pct(s.start),
                    width: `calc(${pct(s.end)} - ${pct(s.start)})`,
                    backgroundColor: s.kind === "request" && s.assetKind ? kindColour(s.assetKind) : undefined,
                  }}
                />
              ))}
            </div>
          </div>
        ))}
        <div className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-1.5">
          <span />
          <div className="relative h-4">
            {[0, 500, 1000, 1500].map((t, i, all) => (
              <span
                key={t}
                className={cn("absolute top-0.5 font-mono text-[9px] whitespace-nowrap text-muted-foreground", i === all.length - 1 ? "-translate-x-full" : i > 0 && "-translate-x-1/2")}
                style={{ left: pct(t) }}
              >
                {t} ms
              </span>
            ))}
            <span className="absolute -top-px h-1.5 w-px bg-foreground" style={{ left: pct(load.totalMs) }} aria-hidden />
          </div>
        </div>
      </div>

      <Legend
        className="mt-2"
        items={[
          { label: "handshake", colour: "var(--muted-foreground)", shape: "square" },
          ...KINDS.map((k) => ({ label: k, colour: kindColour(k), shape: "square" as const })),
          ...(state.lossy ? [{ label: "stalled by the lost packet", colour: "var(--flow-failure)", shape: "ring" as const }] : []),
        ]}
      />
    </SimFrame>
  );
}

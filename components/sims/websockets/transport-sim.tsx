"use client";

import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { INCOMING, OUTGOING, TRANSPORTS, WINDOW_SECONDS, runTransport, type Exchange, type Transport } from "@/lib/sim/websockets";
import { cn } from "@/lib/utils";
import { useChat } from "./store";

export const TRANSPORT_LABELS: Record<Transport, string> = {
  "poll-10": "Poll 10 s",
  "poll-2": "Poll 2 s",
  "long-poll": "Long poll",
  sse: "SSE",
  websocket: "WebSocket",
};

const W = 360;
const H = 104;
const X0 = 8;
const X1 = W - 8;
const x = (t: number) => X0 + (t / WINDOW_SECONDS) * (X1 - X0);
const Y_SERVER = 14;
const Y_WIRE = 50;
const Y_CLIENT = 84;

export const delay = (s: number) => (s < 1 ? `${Math.round(s * 1000)} ms` : `${+s.toFixed(1)} s`);
export const bytes = (b: number) => (b >= 1000 ? `${+(b / 1000).toFixed(1)} KB` : `${b} B`);

/** One minute of the same chat delivered by polling, long polling, SSE or a WebSocket. */
export function TransportSim() {
  const { state, dispatch, simRef } = useChat();
  const r = runTransport(state.transport);
  const all = TRANSPORTS.map((t) => ({ t, r: runTransport(t) }));
  const connection = r.exchanges.find((e) => e.kind === "open");

  return (
    <SimFrame
      ref={simRef}
      label="One minute of chat"
      meta={`${r.httpRequests} HTTP request${r.httpRequests === 1 ? "" : "s"}`}
      controls={
        <OptionPicker
          label="Delivered by"
          options={TRANSPORTS.map((t) => ({ value: t, label: TRANSPORT_LABELS[t] }))}
          value={state.transport}
          onChange={(transport) => dispatch({ type: "set", transport })}
        />
      }
      footnote={`Tall marks: an HTTP request (hollow: it came back empty). Short ticks: frames on an open connection, the shaded band. Green lines: how late each message arrives. ${INCOMING.length} messages arrive and the user sends ${OUTGOING.length}, 60 bytes each; headers ≈ 650 bytes per request and response; 100 ms round trip.`}
    >
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-3 block w-full" role="img" aria-label={`Timeline: ${r.caption}`}>
        <text x={X0} y={Y_SERVER - 7} className="fill-muted-foreground font-mono text-[8px]">
          server has a message
        </text>
        <text x={X1} y={Y_WIRE - 11} textAnchor="end" className="fill-muted-foreground font-mono text-[8px]">
          on the wire
        </text>
        <text x={X0} y={Y_CLIENT + 13} className="fill-muted-foreground font-mono text-[8px]">
          user sends
        </text>
        <line x1={X0} x2={X1} y1={Y_WIRE} y2={Y_WIRE} className="stroke-border" />
        {connection && (
          <rect x={x(0)} y={Y_WIRE - 3} width={x(WINDOW_SECONDS) - x(0)} height={6} rx={3} className="fill-flow-primary/15 stroke-flow-primary/40" strokeWidth={0.5} />
        )}
        {r.deliveries
          .filter((d) => d.direction === "in")
          .map((d) => (
            <line key={`d${d.arrivedAt}`} x1={x(d.arrivedAt)} y1={Y_SERVER} x2={x(d.deliveredAt)} y2={Y_WIRE} className="stroke-flow-success/70" strokeWidth={1} />
          ))}
        {INCOMING.map((m) => (
          <circle key={`i${m}`} cx={x(m)} cy={Y_SERVER} r={2.5} className="fill-flow-side" />
        ))}
        {OUTGOING.map((m) => (
          <g key={`o${m}`}>
            <line x1={x(m)} y1={Y_CLIENT} x2={x(m)} y2={Y_WIRE} className="stroke-flow-side/50" strokeDasharray="2 2" />
            <circle cx={x(m)} cy={Y_CLIENT} r={2.5} className="fill-flow-side" />
          </g>
        ))}
        {r.exchanges.map((e, i) => (
          <Mark key={i} e={e} />
        ))}
      </svg>
      <div className="flex justify-between font-mono text-[9px] text-muted-foreground">
        <span>0 s</span>
        <span>30 s</span>
        <span>60 s</span>
      </div>

      <div className="mt-2 grid grid-cols-3 gap-2">
        {[
          { label: "Header bytes", value: bytes(r.overheadBytes) },
          { label: "Average delay", value: delay(r.avgDelay) },
          { label: "Worst delay", value: delay(r.maxDelay) },
        ].map((t) => (
          <div key={t.label} className="rounded-lg border px-2 py-1.5">
            <p className="text-[10px] leading-3 text-muted-foreground">{t.label}</p>
            <p className="mt-0.5 font-mono text-sm tabular-nums">{t.value}</p>
          </div>
        ))}
      </div>

      <p className="mt-3 min-h-[6.5rem] text-sm leading-5 text-pretty" aria-live="polite">
        {r.caption}
      </p>

      <table className="mt-2 w-full font-mono text-[10px] leading-4 tabular-nums">
        <thead>
          <tr className="text-left text-muted-foreground">
            <th className="px-1 font-normal"></th>
            <th className="px-1 text-right font-normal">requests</th>
            <th className="px-1 text-right font-normal">headers</th>
            <th className="px-1 text-right font-normal">worst delay</th>
            <th className="px-1 text-right font-normal">held open</th>
          </tr>
        </thead>
        <tbody>
          {all.map(({ t, r: row }) => (
            <tr key={t} className={cn(t === state.transport && "bg-flow-primary/10 font-medium text-foreground", t !== state.transport && "text-muted-foreground")}>
              <td className="px-1">{TRANSPORT_LABELS[t]}</td>
              <td className="px-1 text-right">{row.httpRequests}</td>
              <td className="px-1 text-right">{bytes(row.overheadBytes)}</td>
              <td className="px-1 text-right">{delay(row.maxDelay)}</td>
              <td className="px-1 text-right">{row.heldOpen ? "yes" : "no"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </SimFrame>
  );
}

function Mark({ e }: { e: Exchange }) {
  if (e.kind === "open") return <rect x={x(e.at) - 1.5} y={Y_WIRE - 8} width={3} height={16} className="fill-flow-primary" />;
  if (e.kind === "frame") return <line x1={x(e.at)} x2={x(e.at)} y1={Y_WIRE - 4} y2={Y_WIRE + 4} className="stroke-flow-primary" strokeWidth={1.5} />;
  // A full HTTP request: a taller mark, hollow when it came back empty.
  return (
    <rect
      x={x(e.at) - 1.5}
      y={Y_WIRE - 8}
      width={3}
      height={16}
      className={cn(e.carried || e.kind === "post" ? "fill-flow-primary" : "fill-background stroke-flow-primary/70")}
      strokeWidth={0.75}
    />
  );
}

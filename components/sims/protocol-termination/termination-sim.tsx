"use client";

import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { BACKENDS, BROWSERS, EDGES, REQUESTS, REQUESTS_PER_PAGE, terminate, type Backend, type Edge } from "@/lib/sim/protocol-termination";
import { cn } from "@/lib/utils";
import { useTermination } from "./store";

export const EDGE_LABELS: Record<Edge, string> = { h1: "HTTP/1.1", h2: "HTTP/2" };
export const BACKEND_LABELS: Record<Backend, string> = { keepalive: "HTTP/1.1 keep-alive", http10: "nginx default (1.0)", h2: "HTTP/2" };

const fmt = (n: number) => n.toLocaleString("en-IN");

/** 1,000 browsers through a reverse proxy: connections on each side, and how the load lands on three instances. */
export function TerminationSim() {
  const { state, dispatch, simRef } = useTermination();
  const r = terminate(state.edge, state.backend);
  const hot = r.hottestShare > 0.4;

  return (
    <SimFrame
      ref={simRef}
      label="Two connections, two protocols"
      meta={`${fmt(REQUESTS)} requests`}
      controls={
        <>
          <OptionPicker
            label="Browser ↔ proxy"
            options={EDGES.map((e) => ({ value: e, label: EDGE_LABELS[e] }))}
            value={state.edge}
            onChange={(edge) => dispatch({ type: "set", edge })}
          />
          <OptionPicker
            label="Proxy ↔ apps"
            options={BACKENDS.map((b) => ({ value: b, label: BACKEND_LABELS[b] }))}
            value={state.backend}
            onChange={(backend) => dispatch({ type: "set", backend })}
          />
        </>
      }
      footnote={`${fmt(BROWSERS)} browsers each load a page of ${REQUESTS_PER_PAGE} requests over a 100 ms mobile round trip. Behind the proxy, a connection-level (L4) balancer sends each new connection to the next of three app instances.`}
    >
      <div className="mt-3 grid grid-cols-[1fr_auto_1fr_auto_1fr] items-center gap-1 text-center text-[11px] leading-4">
        <span className="rounded-md border px-1 py-1.5 font-medium">Browsers</span>
        <span className="font-mono text-[10px] text-muted-foreground">TLS + {EDGE_LABELS[state.edge]} →</span>
        <span className="rounded-md border-2 border-flow-primary/60 px-1 py-1.5 font-medium">Reverse proxy</span>
        <span className="font-mono text-[10px] text-muted-foreground">plain →</span>
        <span className="rounded-md border px-1 py-1.5 font-medium">L4 balancer</span>
      </div>
      <p className="mt-1 text-center font-mono text-[10px] text-muted-foreground">connection #1 ends at the proxy; connection #2 starts there</p>

      <div className="mt-3 grid grid-cols-3 gap-2">
        {[
          { label: "Edge connections", value: fmt(r.edgeConnections) },
          { label: "Edge handshake time", value: `${fmt(r.edgeSetupSeconds)} s total` },
          { label: "Backend connections", value: fmt(r.backendConnections), bad: state.backend === "http10" },
        ].map((t) => (
          <div key={t.label} className={cn("rounded-lg border px-2 py-1.5", t.bad && "border-flow-failure/50 bg-flow-failure/10")}>
            <p className="text-[10px] leading-3 text-muted-foreground">{t.label}</p>
            <p className="mt-0.5 font-mono text-sm tabular-nums">{t.value}</p>
          </div>
        ))}
      </div>

      <p className="mt-3 font-mono text-[10px] tracking-wider text-muted-foreground uppercase">Requests per app instance</p>
      <ul className="mt-1 space-y-1.5">
        {r.perInstance.map((n, i) => {
          const share = n / REQUESTS;
          const isHot = hot && share === r.hottestShare;
          return (
            <li key={i}>
              <div className="flex justify-between text-xs">
                <span>App {i + 1}</span>
                <span className={cn("font-mono tabular-nums", isHot && "text-flow-failure")}>
                  {fmt(n)} · {Math.round(share * 100)}%
                </span>
              </div>
              <div className="relative mt-0.5 h-2.5 rounded-sm bg-muted/40" aria-hidden>
                <span
                  className={cn("absolute inset-y-0 left-0 rounded-sm transition-[width] motion-reduce:transition-none", isHot ? "bg-flow-failure/70" : "bg-flow-primary/60")}
                  style={{ width: `${share * 100}%` }}
                />
              </div>
            </li>
          );
        })}
      </ul>

      <p className="mt-3 min-h-[7.5rem] text-sm leading-5 text-pretty" aria-live="polite">
        {r.caption}
      </p>
    </SimFrame>
  );
}

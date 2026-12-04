"use client";

import { Fragment } from "react";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { FACTS, OBSERVERS, PATHS, runPath, type Fact, type Hop, type Path, type Visibility } from "@/lib/sim/proxies";
import { cn } from "@/lib/utils";
import { usePath } from "./store";

export const PATH_LABELS: Record<Path, string> = {
  direct: "Direct",
  forward: "Forward proxy",
  "forward-mitm": "Proxy + corporate CA",
  vpn: "VPN",
  reverse: "Shop’s reverse proxy",
};

const FACT_LABELS: Record<Fact, string> = { ip: "Your IP", site: "Which site", content: "Content" };

const CARRIES: Record<Hop["carries"], { label: string; className: string }> = {
  tls: { label: "TLS", className: "border-flow-success/60 text-flow-success" },
  "connect-tls": { label: "CONNECT, then TLS", className: "border-flow-success/60 text-flow-success" },
  tunnel: { label: "VPN tunnel: all traffic", className: "border-flow-primary/60 text-flow-primary" },
  "tls-reissued": { label: "TLS, proxy’s own cert", className: "border-flow-side/60 text-flow-side" },
  plain: { label: "plain HTTP, private net", className: "border-border text-muted-foreground" },
};

const CELL: Record<Visibility, string> = {
  sees: "border-flow-side/50 bg-flow-side/10",
  hidden: "border-flow-success/50 bg-flow-success/10 text-flow-success",
  substituted: "border-flow-primary/50 bg-flow-primary/10",
  none: "border-dashed text-muted-foreground",
};

/** One HTTPS request sent five ways, and what each observer can see of it. */
export function PathSim() {
  const { state, dispatch, simRef } = usePath();
  const r = runPath(state.path);
  const observerName = { local: r.localName, middle: r.middleName ?? "No middle box", destination: r.destinationName };

  return (
    <SimFrame
      ref={simRef}
      label="Who sees what"
      meta={`acts for ${r.actsFor}`}
      controls={
        <OptionPicker
          label="The request goes"
          options={PATHS.map((p) => ({ value: p, label: PATH_LABELS[p] }))}
          value={state.path}
          onChange={(path) => dispatch({ type: "set", path })}
        />
      }
      footnote="Orange: sees the real thing. Blue: sees the middle box’s address instead of yours. Green: can’t see it."
    >
      <div className="mt-3 flex flex-wrap items-center gap-1 text-xs">
        {r.hops.map((h, i) => (
          <Fragment key={i}>
            {i === 0 && <span className="rounded-md border px-1.5 py-0.5 font-medium">{h.from}</span>}
            <span className={cn("rounded-full border px-1.5 py-0.5 font-mono text-[10px]", CARRIES[h.carries].className)}>{CARRIES[h.carries].label} →</span>
            <span className="rounded-md border px-1.5 py-0.5 font-medium">{h.to}</span>
          </Fragment>
        ))}
      </div>
      <p className="mt-1.5 text-[11px] text-muted-foreground">Set up by {r.configuredBy}.</p>

      <div className="mt-3 grid grid-cols-[5.5rem_repeat(3,minmax(0,1fr))] gap-1 text-[11px] leading-4">
        <span />
        {FACTS.map((f) => (
          <span key={f} className="px-1 font-mono text-[10px] text-muted-foreground">
            {FACT_LABELS[f]}
          </span>
        ))}
        {OBSERVERS.map((o) => (
          <Fragment key={o}>
            <span className="self-center pr-1 font-medium">{observerName[o]}</span>
            {FACTS.map((f) => {
              const cell = r.view[o][f];
              return (
                <span key={f} className={cn("min-w-0 rounded border px-1 py-1 break-words transition-colors motion-reduce:transition-none", CELL[cell.visibility])}>
                  {cell.text}
                </span>
              );
            })}
          </Fragment>
        ))}
      </div>

      <p className="mt-3 min-h-[7.5rem] text-sm leading-5 text-pretty" aria-live="polite">
        {r.caption}
      </p>
    </SimFrame>
  );
}

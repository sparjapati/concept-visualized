"use client";

import { OptionPicker } from "@/components/viz/option-picker";
import { createSimStore } from "@/components/viz/sim-store";
import { SimFrame } from "@/components/viz/sim-frame";
import { CATALOGUE, redirectTraffic, type RedirectStatus } from "@/lib/sim/url-shortener";
import { big, pct } from "./format";

type RedirectState = { status: RedirectStatus; cachedPct: number; skew: number };

const initial: RedirectState = { status: "302", cachedPct: 1, skew: 1 };
const store = createSimStore("Redirect", (s: RedirectState, patch: Partial<RedirectState>) => ({ ...s, ...patch }), () => initial);
export const RedirectProvider = store.Provider;
export const ShowRedirect = store.ShowMe;

const VISITORS = 10_000;
const CLICKS_EACH = 4;

function Bar({ label, value, of, className }: { label: string; value: number; of: number; className: string }) {
  return (
    <div className="space-y-1">
      <p className="flex justify-between gap-2 text-xs"><span>{label}</span><span className="font-mono tabular-nums">{big(value)}</span></p>
      <div className="h-2.5 overflow-hidden rounded-full bg-muted" aria-hidden>
        <div className={`h-full rounded-full transition-[width] duration-300 motion-reduce:transition-none ${className}`} style={{ width: `${(value / of) * 100}%` }} />
      </div>
    </div>
  );
}

export function RedirectSim() {
  const { state: s, dispatch, simRef } = store.useSim();
  const r = redirectTraffic({ visitors: VISITORS, clicksPerVisitor: CLICKS_EACH, ...s });
  return (
    <SimFrame
      ref={simRef}
      label="Redirect read path"
      meta={<>cache hit {pct(r.hitRatio)}</>}
      controls={
        <div className="flex flex-wrap gap-x-6 gap-y-4">
          <OptionPicker label="Redirect status" value={s.status} onChange={(status) => dispatch({ status })}
            options={[{ value: "302", label: "302" }, { value: "301", label: "301" }, { value: "301-no-store", label: "301 + no-store" }]} />
          <OptionPicker label="Cache holds the top" value={String(s.cachedPct)} onChange={(v) => dispatch({ cachedPct: Number(v) })}
            options={["0.1", "1", "10"].map((v) => ({ value: v, label: `${v}%` }))} />
          <OptionPicker label="Popularity skew (Zipf s)" value={String(s.skew)} onChange={(v) => dispatch({ skew: Number(v) })}
            options={["0.8", "1", "1.2"].map((v) => ({ value: v, label: v }))} />
        </div>
      }
      footnote={`Illustrative: ${big(VISITORS)} visitors each click a link ${CLICKS_EACH} times; ${big(CATALOGUE)} active links whose popularity follows Zipf(s); the cache holds the most popular ones. A cached 301 is assumed to last the whole period in each browser.`}
    >
      <div aria-live="polite" className="mt-4 space-y-3">
        <Bar label="Clicks in browsers" value={r.clicks} of={r.clicks} className="bg-flow-primary" />
        <Bar label="Requests reaching the service (and the click counter)" value={r.reachServer} of={r.clicks} className="bg-flow-side" />
        <Bar label="Answered by the cache" value={r.cacheHits} of={r.clicks} className="bg-flow-success" />
        <Bar label="Database reads (cache misses)" value={r.dbReads} of={r.clicks} className="bg-flow-failure" />
        <p className="text-sm">
          {r.uncounted > 0
            ? <>Analytics never sees <strong className="text-flow-failure">{big(r.uncounted)}</strong> of {big(r.clicks)} clicks: browsers followed the stored 301 without asking.</>
            : <>Every click reaches the service, so analytics can count all {big(r.clicks)}, and the service carries all of that load.</>}
        </p>
      </div>
    </SimFrame>
  );
}

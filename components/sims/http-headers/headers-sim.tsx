"use client";

import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { StepPlayer } from "@/components/viz/step-player";
import { useFramePlayer } from "@/components/viz/use-frame-player";
import { SCENARIOS, type Mark, type NodeId, type Scenario } from "@/lib/sim/http-headers";
import { cn } from "@/lib/utils";
import { scenarioOf } from "./state";
import { useHeaders } from "./store";

export const SCENARIO_LABELS: Record<Scenario, string> = {
  cache: "Cacheable asset",
  revalidate: "ETag → 304",
  vary: "Missing Vary",
  leak: "Personal page, public",
  hop: "Through a proxy",
  cors: "CORS preflight",
};

const NODE_LABELS: Record<NodeId, string> = { browser: "Browser", browser2: "Another client", cdn: "CDN", proxy: "Reverse proxy", app: "App" };

const MARK: Record<Mark, { label: string; className: string }> = {
  sent: { label: "", className: "" },
  added: { label: "added", className: "border-flow-success/60 text-flow-success" },
  removed: { label: "stripped", className: "border-flow-failure/60 text-flow-failure" },
  read: { label: "acted on", className: "border-flow-primary/60 text-flow-primary" },
};

const bytes = (b: number) => (b === 0 ? "no body" : b >= 1000 ? `${+(b / 1000).toFixed(1)} KB body` : `${b} B body`);

/** Captions run to two sentences; give each step time to be read. */
const STEP_MS = 3400;

/** One request and response through a browser, CDN, proxy and app: which headers each hop sends, adds, strips or acts on. */
export function HeadersSim() {
  const store = useHeaders();
  const { state, dispatch, simRef } = store;
  const { nodes, steps } = scenarioOf(state.variant);
  const player = useFramePlayer(store, steps.length - 1, STEP_MS);
  const st = steps[player.step];

  return (
    <SimFrame
      ref={simRef}
      label="Headers on the wire"
      meta={st.kind}
      controls={
        <>
          <OptionPicker
            label="Scenario"
            options={SCENARIOS.map((s) => ({ value: s, label: SCENARIO_LABELS[s] }))}
            value={state.variant}
            onChange={(s) => dispatch({ type: "setVariant", variant: s })}
          />
          <StepPlayer player={player} />
        </>
      }
      footnote="Green: this hop added it. Red: this hop stripped it. Blue: the receiver acts on it."
    >
      <div className="mt-3 flex flex-wrap gap-1">
        {nodes.map((n) => (
          <span
            key={n}
            className={cn(
              "rounded-md border px-1.5 py-0.5 text-[11px] font-medium transition-colors motion-reduce:transition-none",
              n === st.from && "border-flow-primary/70 bg-flow-primary/10",
              n === st.to && "border-flow-side/70 bg-flow-side/10",
            )}
          >
            {NODE_LABELS[n]}
          </span>
        ))}
      </div>
      <p className="mt-2 text-xs">
        <span className="font-medium">{NODE_LABELS[st.from]}</span> → <span className="font-medium">{NODE_LABELS[st.to]}</span>
        <span className="text-muted-foreground"> · {st.kind}</span>
      </p>

      <div className="mt-1.5 rounded-lg border bg-muted/30 p-2 font-mono text-[11px] leading-4">
        <p className="font-medium">{st.line}</p>
        <ul className="mt-1 space-y-0.5">
          {st.headers.map((hd) => (
            <li key={hd.name} className="flex items-start gap-1.5">
              <span className={cn("min-w-0 flex-1 break-words", hd.mark === "removed" && "text-muted-foreground line-through")}>
                {hd.name}: {hd.value}
              </span>
              {hd.mark !== "sent" && <span className={cn("shrink-0 rounded border px-1 text-[9px]", MARK[hd.mark].className)}>{MARK[hd.mark].label}</span>}
            </li>
          ))}
        </ul>
        {st.bodyBytes !== undefined && <p className="mt-1 text-muted-foreground">({bytes(st.bodyBytes)})</p>}
      </div>

      <div className="mt-2 min-h-[8rem] space-y-1.5 text-sm leading-5 text-pretty" aria-live="polite">
        <p>{st.caption}</p>
        {st.outcome && (
          <p
            className={cn(
              "rounded-lg border px-2.5 py-1.5 font-medium",
              st.outcome.tone === "success" ? "border-flow-success/50 bg-flow-success/10" : "border-flow-failure/50 bg-flow-failure/10",
            )}
          >
            {st.outcome.text}
          </p>
        )}
      </div>
    </SimFrame>
  );
}

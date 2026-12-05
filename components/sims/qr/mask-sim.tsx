"use client";

import { useMemo } from "react";
import { Button } from "@/components/ui/button";
import { SimFrame } from "@/components/viz/sim-frame";
import { MASK_COUNT, MASK_RULES, encode } from "@/lib/sim/qr";
import { cn } from "@/lib/utils";
import { darkPath } from "./qr-grid";
import { useQr } from "./store";

/** The same code under all 8 masks, each scored by the four penalty rules; the lowest score is what the encoder prints. */
export function MaskSim() {
  const { state, dispatch } = useQr();
  const codes = useMemo(() => {
    const out = [];
    for (let m = 0; m < MASK_COUNT; m++) {
      const r = encode(state.text, state.level, m);
      if (!r.ok) return null;
      out.push(r.code);
    }
    return out;
  }, [state.text, state.level]);

  if (!codes) {
    return (
      <SimFrame label="Eight masks, one winner" footnote="Shorten the text in the main sim first.">
        <p className="mt-3 text-sm">This text does not fit a version 1 to 3 code at this level.</p>
      </SimFrame>
    );
  }
  const penalties = codes[0].penalties;
  const best = penalties.indexOf(Math.min(...penalties));
  const chosen = state.mask ?? best;
  const detail = codes[0].penaltyDetail[chosen];

  return (
    <SimFrame
      label="Eight masks, one winner"
      meta={state.mask === null ? `auto picks ${best}` : `forced ${state.mask}`}
      controls={
        <Button variant="outline" size="sm" disabled={state.mask === null} onClick={() => dispatch({ type: "set", patch: { mask: null } })}>
          Let the encoder choose
        </Button>
      }
      footnote="Every mask scans, because the mask number is stored in the format information. The penalty only decides which looks least like a finder pattern or a blank block."
    >
      <ul className="mt-3 grid grid-cols-4 gap-2">
        {codes.map((code, m) => {
          const size = code.size;
          return (
            <li key={m}>
              <button
                type="button"
                onClick={() => dispatch({ type: "set", patch: { mask: m } })}
                aria-pressed={chosen === m}
                aria-label={`Mask ${m}, penalty ${penalties[m]}${m === best ? ", lowest" : ""}`}
                className={cn(
                  "block w-full rounded-md border p-1 text-center transition-colors outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 motion-reduce:transition-none",
                  chosen === m && "border-foreground bg-muted",
                  m === best && chosen !== m && "border-flow-success/60",
                )}
              >
                <svg viewBox={`-1 -1 ${size + 2} ${size + 2}`} className="block w-full rounded-sm bg-white" shapeRendering="crispEdges" aria-hidden>
                  <path d={darkPath(code.modules)} fill="black" />
                </svg>
                <span className="mt-1 block font-mono text-[10px] leading-3">mask {m}</span>
                <span className={cn("block font-mono text-[11px] leading-4 tabular-nums", m === best ? "font-medium text-flow-success" : "text-muted-foreground")}>{penalties[m]}</span>
              </button>
            </li>
          );
        })}
      </ul>

      <div className="mt-3 text-sm" aria-live="polite">
        <p>
          <strong>Mask {chosen}</strong> flips every data module where <span className="font-mono text-xs">{MASK_RULES[chosen]}</span> (x is the column, y the row).
        </p>
        <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 font-mono text-xs">
          <dt className="text-muted-foreground">runs of 5+ same colour</dt>
          <dd className="tabular-nums">{detail.runs}</dd>
          <dt className="text-muted-foreground">2×2 same-colour blocks</dt>
          <dd className="tabular-nums">{detail.blocks}</dd>
          <dt className="text-muted-foreground">finder-like 1:1:3:1:1</dt>
          <dd className="tabular-nums">{detail.finderLike}</dd>
          <dt className="text-muted-foreground">dark/light imbalance</dt>
          <dd className="tabular-nums">{detail.balance}</dd>
          <dt className="font-medium">total</dt>
          <dd className="font-medium tabular-nums">{detail.total}</dd>
        </dl>
      </div>
    </SimFrame>
  );
}

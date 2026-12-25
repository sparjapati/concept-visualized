"use client";

import { useId, useMemo } from "react";
import { Button } from "@/components/ui/button";
import { Legend } from "@/components/viz/legend";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import {
  LEVELS,
  applyDamage,
  blockBudgets,
  damagedCodewords,
  encode,
  logoBounds,
  logoSide,
  modulesOfCodeword,
  scan,
  scuffModules,
  type Layer,
  type Level,
} from "@/lib/sim/qr";
import { cn } from "@/lib/utils";
import { LAYER_COLOUR, LAYER_LABEL } from "./qr-grid";

/** Short names for the colour key, so it fits in two rows. */
const LEGEND_LABEL: Partial<Record<Layer, string>> = { finder: "Finder", timing: "Timing", alignment: "Alignment", format: "Format info", data: "Data", ecc: "Error correction" };
import { LOGO_PERCENTS, useQr, type QrView } from "./store";

const QUIET = 2;
const VIEWS: { value: QrView; label: string }[] = [
  { value: "layers", label: "Layers" },
  { value: "scan", label: "As scanned" },
];
const LEVEL_NOTE: Record<Level, string> = { L: "L ~7%", M: "M ~15%", Q: "Q ~25%", H: "H ~30%" };
const SCUFF_COUNT = 6;

function describeHits(layers: Layer[], counts: Map<Layer, number>): string {
  const parts = layers.filter((l) => counts.has(l)).map((l) => `${counts.get(l)} ${LAYER_LABEL[l].toLowerCase()}`);
  return parts.join(", ");
}

/** A real QR encoder: type text, pick a level, see every layer, then damage it and watch a real Reed-Solomon decoder cope or fail. */
export function QrSim() {
  const { state, dispatch, simRef } = useQr();
  const inputId = useId();
  const result = useMemo(() => encode(state.text, state.level, state.mask ?? undefined), [state.text, state.level, state.mask]);

  const flips = useMemo(() => new Set(state.flips), [state.flips]);
  const analysis = useMemo(() => {
    if (!result.ok) return null;
    const code = result.code;
    const logo = logoSide(code.size, state.logo);
    const grid = applyDamage(code, { flips, logo });
    const hit = damagedCodewords(code, grid.changed);
    const budgets = blockBudgets(code, hit);
    const outcome = scan(code, grid);
    const counts = new Map<Layer, number>();
    for (const i of grid.changed) {
      const layer = code.layers[Math.floor(i / code.size)][i % code.size];
      counts.set(layer, (counts.get(layer) ?? 0) + 1);
    }
    return { code, logo, grid, hit: new Set(hit), budgets, outcome, counts };
  }, [result, flips, state.logo]);

  const size = analysis?.code.size ?? 21;
  const view = size + QUIET * 2;
  const toggleModule = (e: React.MouseEvent<SVGSVGElement>) => {
    const i = (e.target as SVGElement).dataset.i;
    if (i !== undefined) dispatch({ type: "toggle", indices: [Number(i)] });
  };

  const totalChanged = analysis?.grid.changed.size ?? 0;
  const budget = analysis?.code.info.correctable ?? 0;
  const tone = !analysis
    ? "border-flow-failure/50 bg-flow-failure/10"
    : analysis.outcome.ok && analysis.outcome.intact
      ? "border-flow-success/50 bg-flow-success/10"
      : analysis.outcome.ok
        ? "border-flow-side/50 bg-flow-side/10"
        : "border-flow-failure/50 bg-flow-failure/10";

  return (
    <SimFrame
      ref={simRef}
      label="Encode it, then damage it"
      meta={analysis ? `version ${analysis.code.version} · ${size}×${size} · mask ${analysis.code.mask}${analysis.code.maskForced ? " (forced)" : ""}` : "too long"}
      controls={
        <>
          <div className="space-y-1.5">
            <label htmlFor={inputId} className="text-xs font-medium">
              Text to encode (UTF-8 bytes)
            </label>
            <input
              id={inputId}
              value={state.text}
              onChange={(e) => dispatch({ type: "set", patch: { text: e.target.value } })}
              spellCheck={false}
              autoCapitalize="off"
              autoCorrect="off"
              autoComplete="off"
              className="w-full rounded-md border bg-background px-2 py-1.5 font-mono text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
            />
          </div>
          <OptionPicker label="Error-correction level" options={LEVELS.map((l) => ({ value: l, label: LEVEL_NOTE[l] }))} value={state.level} onChange={(level) => dispatch({ type: "set", patch: { level } })} />
          <div className="flex flex-wrap gap-x-6 gap-y-3">
            <OptionPicker label="Show" options={VIEWS} value={state.view} onChange={(v) => dispatch({ type: "set", patch: { view: v } })} />
            <OptionPicker
              label="Logo over the centre"
              options={LOGO_PERCENTS.map((p) => ({ value: String(p), label: p === 0 ? "None" : `${p}%` }))}
              value={String(state.logo)}
              onChange={(v) => dispatch({ type: "set", patch: { logo: Number(v) } })}
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={!analysis}
              onClick={() => analysis && dispatch({ type: "scuff", indices: scuffModules(analysis.code, SCUFF_COUNT, state.scuffs + 1) })}
            >
              Scuff {SCUFF_COUNT} random modules
            </Button>
            <Button variant="outline" size="sm" disabled={state.flips.length === 0 && state.logo === 0} onClick={() => dispatch({ type: "clear" })}>
              Repair everything
            </Button>
          </div>
        </>
      }
      footnote="Click a module, or a codeword square below, to flip it. The decoder is real: Reed-Solomon over GF(256), not a percentage."
    >
      {analysis ? (
        <>
          <svg
            viewBox={`${-QUIET} ${-QUIET} ${view} ${view}`}
            className="mx-auto mt-3 block aspect-square max-h-[200px] w-full cursor-pointer touch-manipulation rounded-md"
            role="img"
            aria-label={`QR code, version ${analysis.code.version}, ${size} by ${size} modules, mask ${analysis.code.mask}. ${totalChanged} modules damaged.`}
            shapeRendering="crispEdges"
            onClick={toggleModule}
          >
            <rect x={-QUIET} y={-QUIET} width={view} height={view} fill="white" />
            {analysis.grid.modules.map((row, y) =>
              row.map((dark, x) => {
                const layer = analysis.code.layers[y][x];
                const i = y * size + x;
                const colour = LAYER_COLOUR[layer];
                const layered = state.view === "layers";
                const changed = analysis.grid.changed.has(i);
                return (
                  <rect
                    key={i}
                    data-i={i}
                    x={x}
                    y={y}
                    width={1}
                    height={1}
                    fill={layered ? colour : "black"}
                    fillOpacity={dark ? 1 : layered ? 0.14 : 0}
                    stroke={changed ? "var(--flow-failure)" : "none"}
                    strokeWidth={changed ? 0.22 : 0}
                  />
                );
              }),
            )}
            {analysis.logo > 0 && (
              <rect
                x={logoBounds(size, analysis.logo).from}
                y={logoBounds(size, analysis.logo).from}
                width={analysis.logo}
                height={analysis.logo}
                fill="none"
                stroke="var(--flow-failure)"
                strokeWidth={0.2}
                strokeDasharray="0.6 0.4"
                pointerEvents="none"
              />
            )}
          </svg>

          {state.view === "layers" && (
            <Legend
              className="mt-2 justify-center"
              items={(["finder", "timing", "alignment", "format", "data", "ecc"] as Layer[])
                .filter((l) => l !== "alignment" || analysis.code.version >= 2)
                .map((l) => ({ label: LEGEND_LABEL[l] ?? LAYER_LABEL[l], colour: LAYER_COLOUR[l], shape: "square" as const }))}
            />
          )}

          <div className="mt-3">
            <p className="text-[10px] leading-3 tracking-wider text-muted-foreground uppercase">
              Codewords: {analysis.code.info.totalData} data, {analysis.code.info.totalEcc} ECC (red = damaged)
            </p>
            {/* With a mouse the squares sit 3px apart; on touch screens each button grows to a 24px target around the
                same 12px square, so a finger can hit one codeword without its neighbour. */}
            <div className="mt-1 flex flex-wrap gap-[3px] pointer-coarse:gap-0">
              {analysis.code.codewords.map((_, cw) => {
                const isEcc = cw >= analysis.code.info.totalData;
                const damaged = analysis.hit.has(cw);
                return (
                  <button
                    key={cw}
                    type="button"
                    title={`codeword ${cw} (${isEcc ? "ECC" : "data"})`}
                    aria-label={`Codeword ${cw}, ${isEcc ? "error correction" : "data"}, ${damaged ? "damaged" : "intact"}`}
                    aria-pressed={damaged}
                    onClick={() => dispatch({ type: "toggle", indices: [modulesOfCodeword(analysis.code, cw)[0]] })}
                    className="group grid size-3 place-items-center outline-none pointer-coarse:size-6"
                  >
                    <span
                      aria-hidden
                      className={cn(
                        "size-3 rounded-[2px] border transition-colors group-focus-visible:ring-2 group-focus-visible:ring-ring motion-reduce:transition-none",
                        damaged ? "border-flow-failure bg-flow-failure" : isEcc ? "border-flow-success/60 bg-flow-success/30" : cw < Math.ceil((12 + analysis.code.bytes.length * 8) / 8) ? "border-foreground/40 bg-foreground/30" : "border-foreground/20 bg-foreground/10",
                      )}
                    />
                  </button>
                );
              })}
            </div>
          </div>

          <div className={cn("mt-3 rounded-lg border px-2.5 py-2", tone)} aria-live="polite">
            {totalChanged === 0 ? (
              <p className="text-sm">
                Undamaged: {analysis.code.info.totalEcc} ECC codewords can repair up to <strong>{budget}</strong> wrong codewords
                {analysis.code.info.blocks > 1 ? ` in each of ${analysis.code.info.blocks} blocks` : ""}.
              </p>
            ) : (
              <>
                <p className="text-sm">
                  {totalChanged} modules hit ({describeHits(["data", "ecc", "format", "finder", "timing", "alignment", "dark", "remainder", "separator"], analysis.counts)}) →{" "}
                  <strong>{analysis.hit.size}</strong> codewords damaged
                  {analysis.code.info.blocks > 1 ? ` (${analysis.budgets.map((b) => `block ${b.block + 1}: ${b.damaged}`).join(", ")})` : ""}, budget{" "}
                  <strong>{budget}</strong>
                  {analysis.code.info.blocks > 1 ? " per block" : ""}.
                </p>
                <p className="mt-1 text-sm font-medium">
                  {analysis.outcome.ok
                    ? analysis.outcome.intact
                      ? `Scans: “${analysis.outcome.text}”${analysis.outcome.repaired.length ? `, ${analysis.outcome.repaired.length} codewords repaired` : ""}`
                      : `Misread as “${analysis.outcome.text}”`
                    : `Won't scan: ${analysis.outcome.reason}`}
                </p>
              </>
            )}
          </div>
        </>
      ) : (
        <div className="mt-3 rounded-lg border border-flow-failure/50 bg-flow-failure/10 px-3 py-6 text-sm" aria-live="polite">
          {result.ok ? null : result.reason} Shorten the text or lower the level.
        </div>
      )}
    </SimFrame>
  );
}

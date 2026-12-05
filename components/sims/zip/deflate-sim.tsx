"use client";

import { DEFLATE_PRESETS } from "./presets";
import { useMemo } from "react";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { deflate, lz77, utf8 } from "@/lib/sim/zip";
import { cn } from "@/lib/utils";
import { useDeflate } from "./store";

const MAX_TOKENS_SHOWN = 90;
const MAX_CHARS = 300;

const show = (s: string) => s.replace(/\n/g, "⏎").replace(/ /g, "␣");

/** LZ77 as the reader sees it: literals stay, repeats become (distance, length) pointers; then the real DEFLATE size of the result. */
export function DeflateSim() {
  const { state, dispatch, simRef } = useDeflate();
  const bytes = useMemo(() => utf8(state.text), [state.text]);
  const result = useMemo(() => {
    const tokens = lz77(bytes);
    const { data, ratio } = deflate(bytes);
    const matches = tokens.filter((t) => t.kind === "match");
    const covered = matches.reduce((n, t) => n + (t.kind === "match" ? t.length : 0), 0);
    return { tokens, packed: data.length, ratio, matches: matches.length, covered };
  }, [bytes]);
  const active = DEFLATE_PRESETS.find((p) => p.text === state.text)?.id ?? "custom";
  const stored = bytes.length > 0 && result.packed >= bytes.length;
  const text = new TextDecoder();

  return (
    <SimFrame
      ref={simRef}
      label="Finding repeats"
      meta={bytes.length === 0 ? "empty" : `${bytes.length} → ${stored ? bytes.length : result.packed} bytes`}
      controls={
        <OptionPicker
          label="Input"
          options={[...DEFLATE_PRESETS.map((p) => ({ value: p.id, label: p.label })), { value: "custom", label: "My own" }]}
          value={active}
          onChange={(id) => {
            const preset = DEFLATE_PRESETS.find((p) => p.id === id);
            if (preset) dispatch({ type: "set", text: preset.text });
          }}
        />
      }
      footnote="Greedy LZ77 over the whole input (real DEFLATE looks back at most 32 KiB, and matches run 3 to 258 bytes). The size is a real DEFLATE stream with the fixed Huffman code; zip tools use per-file Huffman tables and usually do better."
    >
      <label htmlFor="deflate-text" className="mt-3 block text-xs font-medium">
        Text to compress
      </label>
      <textarea
        id="deflate-text"
        value={state.text}
        maxLength={MAX_CHARS}
        rows={2}
        onChange={(e) => dispatch({ type: "set", text: e.target.value })}
        spellCheck={false}
        className="mt-1 w-full resize-none rounded-md border bg-background px-2 py-1.5 font-mono text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      />
      <p className="mt-2 text-[10px] leading-3 tracking-wider text-muted-foreground uppercase">What the compressor writes</p>
      <ul className="mt-1 flex flex-wrap gap-1 font-mono text-xs" aria-label="LZ77 tokens">
        {result.tokens.slice(0, MAX_TOKENS_SHOWN).map((t, i) =>
          t.kind === "literal" ? (
            <li key={i} className="rounded border px-1 py-0.5">
              {show(String.fromCharCode(t.byte))}
            </li>
          ) : (
            <li
              key={i}
              className={cn("rounded border border-flow-primary/50 bg-flow-primary/10 px-1 py-0.5 text-flow-primary")}
              title={`go back ${t.distance}, copy ${t.length}: “${show(text.decode(bytes.slice(t.at, t.at + t.length)))}”`}
            >
              <span className="sr-only">go back {t.distance}, copy {t.length}: </span>
              ({t.distance},{t.length})
              <span className="ml-1 text-muted-foreground">{show(text.decode(bytes.slice(t.at, t.at + Math.min(t.length, 8))))}{t.length > 8 ? "…" : ""}</span>
            </li>
          ),
        )}
        {result.tokens.length > MAX_TOKENS_SHOWN && <li className="px-1 py-0.5 text-muted-foreground">… {result.tokens.length - MAX_TOKENS_SHOWN} more</li>}
      </ul>
      <p className="mt-3 text-sm" aria-live="polite">
        {bytes.length === 0 ? (
          "Type something."
        ) : (
          <>
            {result.tokens.length - result.matches} literals and <strong>{result.matches}</strong> pointers cover {bytes.length} bytes ({result.covered} of them
            copied). DEFLATE output: <strong>{result.packed} bytes</strong>, {Math.round(result.ratio * 100)}% of the original
            {stored ? ", so a zip tool would store it uncompressed instead" : ""}.
          </>
        )}
      </p>
    </SimFrame>
  );
}

"use client";

import { useMemo } from "react";
import { SimFrame } from "@/components/viz/sim-frame";
import { buildDataCodewords, chooseVersion, interleave, utf8Bytes } from "@/lib/sim/qr";
import { cn } from "@/lib/utils";
import { useQr } from "./store";

const hex = (n: number) => n.toString(16).toUpperCase().padStart(2, "0");

function Row({ label, tone, children }: { label: string; tone?: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="text-[10px] leading-3 tracking-wider text-muted-foreground uppercase">{label}</p>
      <p className={cn("mt-0.5 flex flex-wrap gap-1 font-mono text-xs", tone)}>{children}</p>
    </div>
  );
}

/** From text to the codewords that get drawn: the byte-mode header, the payload, padding, then each block's Reed-Solomon remainder. */
export function CodewordsView() {
  const { state } = useQr();
  const view = useMemo(() => {
    const bytes = utf8Bytes(state.text);
    const version = chooseVersion(bytes.length, state.level);
    if (version === null) return null;
    const { codewords, usedCount } = buildDataCodewords(bytes, version, state.level);
    const { blockEcc } = interleave(codewords, version, state.level);
    return { bytes, version, codewords, usedCount, blockEcc };
  }, [state.text, state.level]);

  if (!view) {
    return (
      <SimFrame label="From text to codewords" footnote="Shorten the text in the main sim first.">
        <p className="mt-3 text-sm">This text does not fit a version 1 to 3 code at this level.</p>
      </SimFrame>
    );
  }
  const payloadStart = 2;
  const headerBits = `0100 ${view.bytes.length.toString(2).padStart(8, "0")}`;

  return (
    <SimFrame
      label="From text to codewords"
      meta={`version ${view.version}-${state.level}`}
      footnote="Edit the text in the main sim. The 4-bit mode and 8-bit length shift the payload by half a byte, which is why the first two codewords look unlike the text."
    >
      <div className="mt-3 space-y-2.5">
        <Row label="1. Header: mode 0100 (byte), then the length">
          <span>{headerBits}</span>
        </Row>
        <Row label={`2. Message bytes (UTF-8): ${view.bytes.length}`}>
          {view.bytes.length === 0 ? <span className="text-muted-foreground">none</span> : view.bytes.map((b, i) => <span key={i}>{hex(b)}</span>)}
        </Row>
        <Row label={`3. Data codewords (${view.codewords.length}): header + message, a 0000 terminator, then EC 11 padding`}>
          {view.codewords.map((c, i) => (
            <span key={i} className={i >= view.usedCount ? "text-muted-foreground" : i < payloadStart ? "text-flow-side" : undefined}>
              {hex(c)}
            </span>
          ))}
        </Row>
        {view.blockEcc.map((ecc, b) => (
          <Row key={b} label={`4. ${view.blockEcc.length > 1 ? `Block ${b + 1}: ` : ""}${ecc.length} Reed-Solomon remainder codewords`} tone="text-flow-success">
            {ecc.map((c, i) => (
              <span key={i}>{hex(c)}</span>
            ))}
          </Row>
        ))}
      </div>
    </SimFrame>
  );
}

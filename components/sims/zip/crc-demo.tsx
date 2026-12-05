"use client";

import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { SimFrame } from "@/components/viz/sim-frame";
import { crc32, crcHex, utf8 } from "@/lib/sim/zip";

const bits = (n: number) => n.toString(2).padStart(32, "0");

/** CRC-32 of some text, and of the same text with one bit flipped: a tiny change makes an unrelated checksum. */
export function CrcDemo() {
  const id = useId();
  const [text, setText] = useState("Hello, ZIP!");
  const [flip, setFlip] = useState(0);
  const bytes = utf8(text);
  const total = bytes.length * 8;
  const flipped = Uint8Array.from(bytes);
  if (total > 0) flipped[Math.floor((flip % total) / 8)] ^= 1 << (flip % 8);
  const a = crc32(bytes);
  const b = crc32(flipped);
  let differing = 0;
  for (let v = (a ^ b) >>> 0; v; v >>>= 1) differing += v & 1;

  return (
    <SimFrame
      label="What the CRC-32 notices"
      meta="IEEE 802.3 polynomial"
      controls={
        <Button variant="outline" size="sm" disabled={total === 0} onClick={() => setFlip((f) => f + 5)}>
          Flip a different bit
        </Button>
      }
      footnote="A CRC catches accidents (bit rot, truncation) very well. It is not a security check: anyone can craft changes that keep it equal."
    >
      <label htmlFor={id} className="mt-3 block text-xs font-medium">
        Bytes in the file
      </label>
      <input
        id={id}
        value={text}
        onChange={(e) => setText(e.target.value)}
        spellCheck={false}
        className="mt-1 w-full rounded-md border bg-background px-2 py-1.5 font-mono text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      />
      <dl className="mt-3 space-y-1 font-mono text-xs" aria-live="polite">
        <div className="flex gap-2">
          <dt className="w-28 shrink-0 text-muted-foreground">CRC-32</dt>
          <dd className="min-w-0 break-all">
            0x{crcHex(a)} <span className="text-muted-foreground">{bits(a)}</span>
          </dd>
        </div>
        <div className="flex gap-2">
          <dt className="w-28 shrink-0 text-muted-foreground">bit {total === 0 ? "-" : flip % total} flipped</dt>
          <dd className="min-w-0 break-all">
            0x{crcHex(b)} <span className="text-muted-foreground">{bits(b)}</span>
          </dd>
        </div>
      </dl>
      <p className="mt-2 text-sm">{total === 0 ? "Type something." : <>One flipped input bit changed <strong>{differing}</strong> of the 32 checksum bits.</>}</p>
    </SimFrame>
  );
}

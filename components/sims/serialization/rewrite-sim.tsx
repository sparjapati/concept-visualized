"use client";

import { useState } from "react";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { rewriteDemo, type RewriteMode } from "@/lib/sim/serialization";
import { cn } from "@/lib/utils";

const MODES: { value: RewriteMode; label: string }[] = [
  { value: "plain", label: "writeObject twice" },
  { value: "reset", label: "reset() between" },
  { value: "unshared", label: "writeUnshared" },
];

const CODE: Record<RewriteMode, string> = {
  plain: "out.writeObject(order)\norder.status = SHIPPED\nout.writeObject(order)",
  reset: "out.writeObject(order)\norder.status = SHIPPED\nout.reset()\nout.writeObject(order)",
  unshared: "out.writeObject(order)\norder.status = SHIPPED\nout.writeUnshared(order)",
};

/** The same object written twice on one stream with a change between: the handle table sends only a back-reference. */
export function RewriteSim() {
  const [mode, setMode] = useState<RewriteMode>("plain");
  const d = rewriteDemo(mode);
  const stale = d.secondRead !== "SHIPPED";

  return (
    <SimFrame
      label="Writing a changed object twice"
      meta={`${d.stream.bytes} bytes`}
      controls={<OptionPicker label="Sender" options={MODES} value={mode} onChange={setMode} />}
      footnote="A long-lived ObjectOutputStream keeps a strong reference to everything it has written, so reset() also stops that leak."
    >
      <pre className="mt-3 overflow-x-auto rounded-lg border bg-muted/30 p-2 font-mono text-xs leading-5">{CODE[mode]}</pre>
      <div className="mt-2 max-h-40 overflow-y-auto rounded-lg border bg-muted/30 p-2 font-mono text-[11px] leading-[1.35rem]" tabIndex={0} role="region" aria-label="The stream">
        {d.stream.entries.map((e, i) => (
          <div key={i} className={cn("flex gap-2 whitespace-nowrap", e.kind === "reference" && "font-medium text-flow-side", e.kind === "reset" && "font-medium text-flow-failure")} style={{ paddingLeft: `${e.depth * 0.9}rem` }}>
            <span className="w-8 shrink-0 text-right text-muted-foreground tabular-nums">{e.offset}</span>
            <span>{e.label}</span>
            <span className="ml-auto pl-3 text-muted-foreground tabular-nums">{e.size}b</span>
          </div>
        ))}
      </div>
      <p
        aria-live="polite"
        className={cn("mt-3 rounded-lg border px-2.5 py-2 text-sm leading-5", stale ? "border-flow-failure/50 bg-flow-failure/10" : "border-flow-success/50 bg-flow-success/10")}
      >
        The receiver reads <strong>{d.firstRead}</strong>, then <strong>{d.secondRead}</strong>.{" "}
        {d.secondWriteWasReference
          ? "The second write was a 5-byte back-reference to the first object, so the change never left the sender."
          : "The second write sent the contents again, so the receiver sees the change."}
      </p>
    </SimFrame>
  );
}

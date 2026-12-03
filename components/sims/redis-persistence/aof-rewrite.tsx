"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { collapse, replay, rewrite } from "@/lib/sim/redis-persistence";
import { cn } from "@/lib/utils";

const INITIAL: string[] = [
  ...Array<string>(40).fill("INCR views"),
  "SET cart:1 item-1",
  "SET cart:2 item-2",
  "DEL cart:1",
  ...Array<string>(20).fill("INCR views"),
];

/** The AOF holds a preamble (hybrid, after a rewrite) and then the commands appended since. */
type File = { preambleKeys: string[] | null; base: string[]; log: string[] };

const fresh = (): File => ({ preambleKeys: null, base: [], log: INITIAL });

/** An AOF growing one command at a time, and BGREWRITEAOF compacting it, as plain commands or an RDB preamble. */
export function AofRewrite() {
  const [file, setFile] = useState<File>(fresh);
  const [format, setFormat] = useState<"plain" | "hybrid">("plain");
  const all = [...file.base, ...file.log];
  const data = replay(all);
  // The next cart number: one past the highest ever set, so a rewrite or a DEL never reuses one.
  const cartCount = Math.max(0, ...all.map((c) => Number(/^SET cart:(\d+)/.exec(c)?.[1] ?? 0)));
  const append = (...commands: string[]) => setFile((f) => ({ ...f, log: [...f.log, ...commands] }));
  const lines = collapse(file.log);
  const replayed = file.preambleKeys ? file.log.length : all.length;

  return (
    <SimFrame
      label="AOF rewrite"
      meta={`${replayed} command${replayed === 1 ? "" : "s"} to replay`}
      controls={
        <>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={() => append(...Array<string>(10).fill("INCR views"))}>
              INCR views ×10
            </Button>
            <Button variant="outline" size="sm" onClick={() => append(`SET cart:${cartCount + 1} item-${cartCount + 1}`)}>
              SET a cart
            </Button>
            <Button
              size="sm"
              onClick={() => {
                const r = rewrite(all, format === "hybrid");
                setFile(format === "hybrid" ? { preambleKeys: [...data.keys()], base: r.commands, log: [] } : { preambleKeys: null, base: [], log: r.commands });
              }}
            >
              BGREWRITEAOF
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setFile(fresh())}>
              Reset
            </Button>
          </div>
          <OptionPicker
            label="Rewrite format"
            options={[
              { value: "plain", label: "Plain commands" },
              { value: "hybrid", label: "RDB preamble (hybrid)" },
            ]}
            value={format}
            onChange={setFormat}
          />
        </>
      }
      footnote="Runs of the same command are drawn once with a count. A rewrite keeps the data identical; only the file gets shorter."
    >
      <div className="mt-3 grid grid-cols-[minmax(0,1fr)] gap-2 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <div className="rounded-lg border p-2">
          <p className="text-sm font-medium">appendonly.aof</p>
          <ol className="mt-1.5 max-h-44 space-y-0.5 overflow-y-auto font-mono text-[11px]" aria-label="The AOF, oldest first">
            {file.preambleKeys && (
              <li className="rounded border border-flow-primary/50 bg-flow-primary/10 px-1.5 py-0.5">
                RDB preamble: {file.preambleKeys.length} key{file.preambleKeys.length === 1 ? "" : "s"} (binary)
              </li>
            )}
            {lines.map((l, i) => (
              <li key={i} className={cn("flex justify-between gap-2 rounded px-1.5 py-0.5", l.count > 1 && "bg-muted")}>
                <span className="min-w-0 break-words">{l.text}</span>
                {l.count > 1 && <span className="shrink-0 text-muted-foreground">×{l.count}</span>}
              </li>
            ))}
            {!file.preambleKeys && lines.length === 0 && <li className="text-muted-foreground">empty</li>}
          </ol>
        </div>
        <div className="rounded-lg border p-2">
          <p className="text-sm font-medium">The data it rebuilds</p>
          <ul className="mt-1.5 space-y-0.5 font-mono text-[11px]">
            {[...data].map(([k, v]) => (
              <li key={k}>
                {k} = {v}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </SimFrame>
  );
}

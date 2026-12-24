"use client";

import { cn } from "@/lib/utils";

type Row = { key: string; held: string; value: string; stale?: boolean };

const ROWS: Row[] = [
  { key: "ThreadLocal currentUser", held: "also held by a static final field", value: "User(alice)" },
  { key: "ThreadLocal requestId", held: "also held by a static final field", value: "\"req-7f3a\"" },
  { key: "null", held: "the ThreadLocal object was collected", value: "512 KB buffer, still held", stale: true },
];

/** Thread → threadLocals → Entry[] table, each entry a weak key and a strong value. Static, responsive HTML. */
export function MapDiagram() {
  return (
    <figure className="rounded-xl border bg-card p-4" aria-label="How a thread stores its ThreadLocal values">
      <div className="flex flex-col gap-3 md:flex-row md:items-stretch">
        <div className="rounded-lg border-2 border-flow-primary px-3 py-2 md:w-40 md:shrink-0">
          <p className="font-mono text-xs font-medium">Thread worker-1</p>
          <p className="mt-1 font-mono text-[11px] text-muted-foreground">field threadLocals ↓</p>
          <p className="font-mono text-[11px] text-muted-foreground">field inheritableThreadLocals</p>
        </div>
        <div className="min-w-0 flex-1 rounded-lg border px-3 py-2">
          <p className="font-mono text-xs font-medium">ThreadLocalMap: Entry[] table (open addressing, linear probing)</p>
          <ul className="mt-2 space-y-1.5">
            {ROWS.map((r) => (
              <li
                key={r.value}
                className={cn("grid grid-cols-1 gap-1 rounded-md border p-1.5 sm:grid-cols-2", r.stale && "border-flow-side bg-flow-side/10")}
              >
                <div className="rounded border border-dashed border-flow-primary/70 px-1.5 py-0.5 text-[11px]">
                  <span className="font-mono">key ⇢ {r.key}</span>
                  <span className="block text-muted-foreground">weak reference · {r.held}</span>
                </div>
                <div className="rounded border border-foreground/50 px-1.5 py-0.5 text-[11px]">
                  <span className="font-mono">value → {r.value}</span>
                  <span className="block text-muted-foreground">strong reference</span>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </div>
      <figcaption className="mt-3 text-xs text-muted-foreground text-pretty">
        The map belongs to the thread, not to the ThreadLocal. The key is weak, so a ThreadLocal nobody else references can be collected; the
        value is strong, so it stays reachable from the thread until <code>remove()</code>, a cleanup that happens to reach the stale entry, or
        the thread’s end. The orange row is a stale entry.
      </figcaption>
    </figure>
  );
}

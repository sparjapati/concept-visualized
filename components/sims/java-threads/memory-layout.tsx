import { entityColour } from "@/components/viz/palette";

/** One labelled box. */
function Block({ x, y, w, h, label, sub, fill }: { x: number; y: number; w: number; h: number; label: string; sub?: string; fill?: string }) {
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} rx={6} fill={fill ?? "var(--muted)"} stroke="var(--border)" />
      <text x={x + w / 2} y={y + (sub ? h / 2 - 2 : h / 2 + 4)} textAnchor="middle" fontSize={11} className="fill-foreground">
        {label}
      </text>
      {sub && (
        <text x={x + w / 2} y={y + h / 2 + 11} textAnchor="middle" fontSize={9} className="fill-muted-foreground">
          {sub}
        </text>
      )}
    </g>
  );
}

function Process({ x, title, threads, wide }: { x: number; title: string; threads: number[]; wide: number }) {
  const stackW = (wide - 16 - (threads.length - 1) * 6) / threads.length;
  return (
    <g>
      <rect x={x} y={22} width={wide} height={196} rx={10} fill="none" stroke="var(--muted-foreground)" strokeDasharray="4 3" />
      <text x={x + 8} y={16} fontSize={11} className="fill-muted-foreground font-mono">
        {title}
      </text>
      <Block x={x + 8} y={32} w={wide - 16} h={44} label="Heap: objects" sub={threads.length > 1 ? "shared by all its threads" : "this process only"} />
      <Block x={x + 8} y={82} w={wide - 16} h={30} label="Code, classes" />
      {threads.map((t, i) => {
        const sx = x + 8 + i * (stackW + 6);
        return (
          <g key={t}>
            <rect x={sx} y={120} width={stackW} height={90} rx={6} fill="var(--card)" stroke={entityColour(t)} strokeWidth={2} />
            <text x={sx + stackW / 2} y={136} textAnchor="middle" fontSize={10} className="fill-foreground">
              Thread {t + 1}
            </text>
            <text x={sx + stackW / 2} y={156} textAnchor="middle" fontSize={9} className="fill-muted-foreground">
              own stack
            </text>
            <text x={sx + stackW / 2} y={170} textAnchor="middle" fontSize={9} className="fill-muted-foreground">
              (frames,
            </text>
            <text x={sx + stackW / 2} y={182} textAnchor="middle" fontSize={9} className="fill-muted-foreground">
              locals)
            </text>
            <text x={sx + stackW / 2} y={200} textAnchor="middle" fontSize={9} className="fill-muted-foreground font-mono">
              PC
            </text>
          </g>
        );
      })}
    </g>
  );
}

/** Two single-threaded processes (nothing shared) next to one process with three threads sharing a heap. */
export function MemoryLayout() {
  return (
    <figure className="rounded-xl border bg-card p-4">
      <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
        <svg viewBox="0 0 300 222" className="w-full" role="img" aria-label="Two processes, each with its own heap, code and a single thread with its own stack.">
          <Process x={2} title="Process A" threads={[0]} wide={144} />
          <Process x={154} title="Process B" threads={[1]} wide={144} />
        </svg>
        <svg viewBox="0 0 312 222" className="w-full" role="img" aria-label="One process with three threads: a single shared heap and code, and a separate stack and program counter per thread.">
          <Process x={2} title="One process, three threads" threads={[0, 1, 2]} wide={308} />
        </svg>
      </div>
      <figcaption className="mt-2 text-sm text-muted-foreground">
        Left: two processes share nothing, so passing data means IPC (pipes, sockets, shared-memory segments). Right: threads in one process
        read and write the same heap directly; only the stack and program counter (PC) are per thread.
      </figcaption>
    </figure>
  );
}

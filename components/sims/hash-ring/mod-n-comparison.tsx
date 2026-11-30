import { Legend } from "@/components/viz/legend";
import { assignKeys, createRing, modNOwner, movedKeys } from "@/lib/sim/hash-ring";

const KEYS = Array.from({ length: 60 }, (_, i) => `key-${i + 1}`);
const RING_VNODES = 16;

function movedUnderModN(): Set<string> {
  return new Set(KEYS.filter((k) => modNOwner(k, 4) !== modNOwner(k, 5)));
}

function movedOnRing(): Set<string> {
  const before = assignKeys(createRing(["N1", "N2", "N3", "N4"], RING_VNODES), KEYS);
  const after = assignKeys(createRing(["N1", "N2", "N3", "N4", "N5"], RING_VNODES), KEYS);
  return new Set(movedKeys(before, after));
}

function Panel({ title, subtitle, moved }: { title: React.ReactNode; subtitle: string; moved: Set<string> }) {
  const pct = Math.round((moved.size / KEYS.length) * 100);
  return (
    <div className="min-w-0 rounded-xl border bg-card p-3 sm:p-4">
      <p className="text-sm font-medium">{title}</p>
      <p className="text-xs text-muted-foreground">{subtitle}</p>
      <p className="mt-2 text-2xl font-semibold tabular-nums">
        <span className={moved.size > KEYS.length / 2 ? "text-flow-failure" : "text-flow-success"}>{moved.size}</span>
        <span className="text-base font-normal text-muted-foreground"> / {KEYS.length} moved ({pct}%)</span>
      </p>
      <div className="mt-3 grid grid-cols-10 gap-1" aria-hidden>
        {KEYS.map((key) => (
          <span
            key={key}
            className={`aspect-square rounded-[3px] ${moved.has(key) ? "bg-flow-failure" : "bg-muted-foreground/20"}`}
          />
        ))}
      </div>
    </div>
  );
}

/** The same 60 keys going from 4 to 5 servers: `hash(key) mod N` versus a ring with 16 vnodes per server. */
export function ModNComparison() {
  return (
    <figure className="space-y-2">
      <div className="grid grid-cols-2 gap-3">
        <Panel title={<code>hash(key) mod N</code>} subtitle="4 → 5 servers" moved={movedUnderModN()} />
        <Panel title="Hash ring" subtitle={`4 → 5 servers, ${RING_VNODES} vnodes each`} moved={movedOnRing()} />
      </div>
      <figcaption>
        <Legend
          items={[
            { label: "key changed server", colour: "var(--flow-failure)", shape: "square" },
            { label: "key stayed", colour: "color-mix(in oklch, var(--muted-foreground) 20%, transparent)", shape: "square" },
          ]}
        />
      </figcaption>
    </figure>
  );
}

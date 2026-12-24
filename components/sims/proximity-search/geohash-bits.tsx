import { geohashBounds, geohashSteps } from "@/lib/sim/proximity-search";
import { cn } from "@/lib/utils";

/**
 * How a geohash is built, bit by bit: each bit halves the longitude (x) or latitude (y) range,
 * alternating, and every five bits become one base32 character. Static: computed from the real encoder.
 */
export function GeohashBits({ hash = "ezs42" }: { hash?: string }) {
  const steps = geohashSteps(hash);
  const b = geohashBounds(hash);
  return (
    <figure className="rounded-xl border p-4">
      <div className="flex flex-wrap gap-3">
        {steps.map((s, i) => (
          <div key={i} className="rounded-lg border px-2 py-1.5 text-center">
            <div className="flex gap-0.5 font-mono text-sm">
              {[...s.bits].map((bit, j) => (
                <span key={j} className={cn("w-4", s.kinds[j] === "x" ? "text-flow-primary" : "text-flow-side")}>
                  {bit}
                </span>
              ))}
            </div>
            <div className="flex gap-0.5 font-mono text-[10px] text-muted-foreground">
              {[...s.kinds].map((k, j) => (
                <span key={j} className="w-4">
                  {k === "x" ? "lng" : "lat"}
                </span>
              ))}
            </div>
            <div className="mt-1 font-mono text-lg font-semibold">{s.char}</div>
          </div>
        ))}
      </div>
      <figcaption className="mt-3 text-sm text-muted-foreground">
        <span className="text-flow-primary">Blue</span> bits halve the longitude range (1 = east half),{" "}
        <span className="text-flow-side">orange</span> bits the latitude range (1 = north half). The 25 bits of{" "}
        <code>{hash}</code> narrow the world to latitude {b.latMin.toFixed(3)}…{b.latMax.toFixed(3)}, longitude {b.lngMin.toFixed(3)}…
        {b.lngMax.toFixed(3)}: a cell about 3.6 km wide and 4.9 km tall at that latitude, containing (42.6, −5.6).
      </figcaption>
    </figure>
  );
}

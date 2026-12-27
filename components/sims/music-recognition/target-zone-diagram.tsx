import { DEFAULT_PARAMS, FREQ_BINS, SONGS, type Peak } from "@/lib/sim/music-recognition";

const SPAN = 40;
const W = 400;
const H = 150;
const PAD = { l: 8, r: 8, t: 8, b: 8 };
const F = 3;
const x = (t: number) => PAD.l + (t * (W - PAD.l - PAD.r)) / SPAN;
const y = (f: number) => PAD.t + ((FREQ_BINS - 1 - f) * (H - PAD.t - PAD.b)) / (FREQ_BINS - 1);

/** One anchor peak, its target zone and the F peaks it is paired with (first 4 s of a synthetic song). */
export function TargetZoneDiagram() {
  const peaks = SONGS[0].peaks.filter((p) => p.t < SPAN);
  const anchor = peaks.find((p) => p.t >= 8 && p.f >= 8 && p.f <= 20) ?? peaks[0];
  const { minDt, maxDt, maxDf } = DEFAULT_PARAMS;
  const targets: Peak[] = [];
  for (const p of peaks) {
    if (targets.length === F) break;
    const dt = p.t - anchor.t;
    if (dt >= minDt && dt <= maxDt && Math.abs(p.f - anchor.f) <= maxDf) targets.push(p);
  }
  const zoneTop = Math.min(FREQ_BINS - 1, anchor.f + maxDf);
  const zoneBottom = Math.max(0, anchor.f - maxDf);
  return (
    <figure className="rounded-xl border bg-card p-4">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full"
        role="img"
        aria-label={`An anchor peak at frame ${anchor.t}, bin ${anchor.f}, paired with the first ${F} peaks in its target zone`}
      >
        <rect
          x={x(anchor.t + minDt)}
          y={y(zoneTop)}
          width={x(anchor.t + maxDt) - x(anchor.t + minDt)}
          height={y(zoneBottom) - y(zoneTop)}
          rx={4}
          className="fill-flow-primary/10 stroke-flow-primary/60"
          strokeDasharray="4 3"
        />
        <text x={x(anchor.t + maxDt) - 4} y={y(zoneTop) + 11} textAnchor="end" className="fill-flow-primary text-[10px]">
          target zone
        </text>
        {peaks.map((p) => (
          <circle key={`${p.t}:${p.f}`} cx={x(p.t)} cy={y(p.f)} r={2} className="fill-muted-foreground/50" />
        ))}
        {targets.map((p) => (
          <g key={`t${p.t}:${p.f}`}>
            <line x1={x(anchor.t)} y1={y(anchor.f)} x2={x(p.t)} y2={y(p.f)} className="stroke-flow-success" strokeWidth={1.2} />
            <circle cx={x(p.t)} cy={y(p.f)} r={3} className="fill-flow-success" />
          </g>
        ))}
        <circle cx={x(anchor.t)} cy={y(anchor.f)} r={4.5} className="fill-flow-side" />
        <text x={x(anchor.t) - 6} y={y(anchor.f) - 7} textAnchor="end" className="fill-flow-side text-[10px]">
          anchor
        </text>
      </svg>
      <figcaption className="mt-2 text-sm text-muted-foreground">
        F = {F}: the anchor (f1 = {anchor.f}, t1 = {anchor.t}) gives the hashes{" "}
        {targets.map((p, i) => (
          <span key={i}>
            {i > 0 && ", "}
            <code>
              [{anchor.f}:{p.f}:{p.t - anchor.t}]
            </code>
          </span>
        ))}
        , each stored with t1 = {anchor.t}. Zone: Δt 1–16 frames, |Δf| ≤ 12 bins (illustrative; first 4 s of a synthetic song).
      </figcaption>
    </figure>
  );
}

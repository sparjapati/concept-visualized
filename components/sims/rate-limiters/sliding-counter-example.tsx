import { slidingWindowView } from "@/lib/sim/rate-limiters";

const WINDOW = 1000;
/** The worked example: 80 in the previous window, 20 so far in this one, 70% of the way through it. */
const VIEW = slidingWindowView({ windowStart: WINDOW, prevCount: 80, currCount: 20 }, WINDOW + 0.7 * WINDOW, WINDOW);

const W = 360;
const H = 118;
const PAD = 10;
const BASE = 80;
const WIN_W = (W - 2 * PAD) / 2;
const BAR_SCALE = 0.6;
const x = (t: number) => PAD + (t / WINDOW) * WIN_W;

/** Two fixed windows and the sliding view straddling them: the previous count is weighted by its overlap. */
export function SlidingCounterExample() {
  const viewStart = x(0.7 * WINDOW);
  const viewEnd = x(1.7 * WINDOW);
  const weight = VIEW.prevWeight;
  return (
    <figure className="rounded-xl border bg-card p-4">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="block w-full"
        role="img"
        aria-label={`Previous window: ${VIEW.prevCount} requests, ${Math.round(weight * 100)}% of it inside the sliding view. Current window: ${VIEW.currCount}. Effective count ${VIEW.estimate}.`}
      >
        {/* bars: previous window (only the overlapping part counts) and current window */}
        <rect x={x(0) + 8} y={BASE - VIEW.prevCount * BAR_SCALE} width={WIN_W - 16} height={VIEW.prevCount * BAR_SCALE} rx={3} className="fill-muted-foreground/20" />
        <rect x={viewStart} y={BASE - VIEW.prevCount * BAR_SCALE} width={x(WINDOW) - 8 - viewStart} height={VIEW.prevCount * BAR_SCALE} className="fill-flow-side/70" />
        <rect x={x(WINDOW) + 8} y={BASE - VIEW.currCount * BAR_SCALE} width={WIN_W - 16} height={VIEW.currCount * BAR_SCALE} rx={3} className="fill-flow-primary/70" />
        <text x={x(WINDOW / 2)} y={BASE - VIEW.prevCount * BAR_SCALE - 5} textAnchor="middle" className="fill-foreground font-mono text-[11px]">
          previous: {VIEW.prevCount}
        </text>
        <text x={x(1.5 * WINDOW)} y={BASE - VIEW.currCount * BAR_SCALE - 5} textAnchor="middle" className="fill-foreground font-mono text-[11px]">
          current: {VIEW.currCount}
        </text>

        {/* window boundaries */}
        {[0, WINDOW, 2 * WINDOW].map((t) => (
          <line key={t} x1={x(t)} x2={x(t)} y1={6} y2={BASE + 4} className="stroke-muted-foreground/60" strokeDasharray="2 3" />
        ))}
        <line x1={PAD} x2={W - PAD} y1={BASE} y2={BASE} className="stroke-border" />

        {/* sliding view bracket */}
        <path
          d={`M${viewStart} ${BASE + 12} v6 H${viewEnd} v-6`}
          fill="none"
          className="stroke-flow-primary"
          strokeWidth={1.5}
        />
        <text x={(viewStart + viewEnd) / 2} y={BASE + 32} textAnchor="middle" className="fill-flow-primary text-[11px]">
          sliding view (one window long, ends now)
        </text>
        <text x={(viewStart + x(WINDOW)) / 2} y={BASE - 6} textAnchor="middle" className="fill-foreground text-[10px] font-medium">
          {Math.round(weight * 100)}%
        </text>
      </svg>
      <figcaption className="mt-2 text-center font-mono text-sm">
        {VIEW.currCount} + ({weight.toFixed(1)} × {VIEW.prevCount}) ={" "}
        <span className="font-semibold">{Math.round(VIEW.estimate)}</span>
      </figcaption>
    </figure>
  );
}

import { BASE_SEC, CAP_SEC, backoffDelay, type Strategy } from "@/lib/sim/retries";
import { Legend } from "@/components/viz/legend";
import { SimFrame } from "@/components/viz/sim-frame";

const RETRIES = [0, 1, 2, 3, 4, 5];
const ROWS: { strategy: Strategy; label: string; colour: string }[] = [
  { strategy: "exponential", label: "No jitter", colour: "var(--flow-failure)" },
  { strategy: "equal-jitter", label: "Equal", colour: "var(--flow-side)" },
  { strategy: "full-jitter", label: "Full", colour: "var(--flow-success)" },
];

const W = 340;
const ROW_H = 7;
const GROUP_H = ROWS.length * ROW_H + 6;
const PAD = { l: 44, r: 8, t: 6, b: 16 };
const H = PAD.t + RETRIES.length * GROUP_H + PAD.b;
const x = (sec: number) => PAD.l + (sec / CAP_SEC) * (W - PAD.l - PAD.r);

/** The range each retry's wait can fall in, for exponential backoff with no, equal and full jitter. */
export function BackoffWindows() {
  return (
    <SimFrame
      label="Where each retry's wait can land"
      footnote={`Base ${BASE_SEC} s, cap ${CAP_SEC} s. Without jitter every client waits exactly the same; equal jitter keeps at least half the backoff; full jitter can land anywhere from 0 to the backoff.`}
    >
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-3 block w-full max-w-lg" role="img" aria-label="For retries 1 to 6, the wait without jitter is a single point; with equal jitter it is the top half of the backoff; with full jitter it is anywhere from zero to the backoff, capped at 8 seconds.">
        {RETRIES.map((n) => {
          const top = PAD.t + n * GROUP_H;
          return (
            <g key={n}>
              <text x={PAD.l - 4} y={top + GROUP_H / 2} textAnchor="end" className="fill-muted-foreground font-mono text-[8px]">
                retry {n + 1}
              </text>
              {ROWS.map((r, i) => {
                const lo = backoffDelay(r.strategy, n, BASE_SEC, () => 0) ?? 0;
                const hi = backoffDelay(r.strategy, n, BASE_SEC, () => 1) ?? 0;
                const cy = top + i * ROW_H + ROW_H / 2;
                return hi - lo < 1e-9 ? (
                  <circle key={r.strategy} cx={x(lo)} cy={cy} r={2.4} style={{ fill: r.colour }} />
                ) : (
                  <rect key={r.strategy} x={x(lo)} y={cy - 2} width={Math.max(1, x(hi) - x(lo))} height={4} rx={1.5} style={{ fill: r.colour }} />
                );
              })}
            </g>
          );
        })}
        {[0, 2, 4, 6, 8].map((t, i, all) => (
          <text key={t} x={x(t)} y={H - 4} textAnchor={i === 0 ? "start" : i === all.length - 1 ? "end" : "middle"} className="fill-muted-foreground font-mono text-[8px]">
            {t} s
          </text>
        ))}
      </svg>
      <Legend className="mt-2" items={ROWS.map((r) => ({ label: r.label, colour: r.colour, shape: "square" }))} />
    </SimFrame>
  );
}

import { entityColour } from "@/components/viz/palette";

const W = 160;
const H = 90;
const PAD = { l: 6, r: 6, t: 14, b: 14 };

/** Origin load with a burst at every TTL expiry. */
const SAWTOOTH = Array.from({ length: 60 }, (_, i) => (i % 20 === 9 || i % 20 === 10 ? 0.95 : 0.12));
/** Per-node load: one node permanently hot, its peers steady. */
const NODES = [0.85, 0.3, 0.28, 0.32];

const x = (i: number, n: number) => PAD.l + (i / (n - 1)) * (W - PAD.l - PAD.r);
const y = (v: number) => H - PAD.b - v * (H - PAD.t - PAD.b);

/** The single most useful diagnostic: stampedes are spikes, a celebrity key is a plateau. */
export function SpikeVsPlateau() {
  return (
    <figure className="grid gap-3 rounded-xl border p-4 sm:grid-cols-2">
      <div>
        <svg viewBox={`0 0 ${W} ${H}`} className="block w-full" role="img" aria-label="Stampede: origin load is flat with a spike at every TTL expiry">
          <text x={PAD.l} y={9} className="fill-foreground text-[8px] font-medium">
            Stampede / avalanche: a spike
          </text>
          <polyline
            fill="none"
            stroke="var(--flow-failure)"
            strokeWidth={1.5}
            points={SAWTOOTH.map((v, i) => `${x(i, SAWTOOTH.length)},${y(v)}`).join(" ")}
          />
          <line x1={PAD.l} x2={W - PAD.r} y1={H - PAD.b} y2={H - PAD.b} className="stroke-muted-foreground" strokeWidth={0.5} />
          <text x={W / 2} y={H - 3} textAnchor="middle" className="fill-muted-foreground font-mono text-[7px]">
            origin load, over time
          </text>
        </svg>
      </div>
      <div>
        <svg viewBox={`0 0 ${W} ${H}`} className="block w-full" role="img" aria-label="Celebrity key: one node's load is permanently higher than its peers'">
          <text x={PAD.l} y={9} className="fill-foreground text-[8px] font-medium">
            Celebrity / hot key: a plateau
          </text>
          {NODES.map((v, i) => (
            <line
              key={i}
              x1={PAD.l}
              x2={W - PAD.r}
              y1={y(v) + (i === 0 ? 0 : i * 2)}
              y2={y(v) + (i === 0 ? 0 : i * 2)}
              stroke={entityColour(i)}
              strokeWidth={1.5}
            />
          ))}
          <line x1={PAD.l} x2={W - PAD.r} y1={H - PAD.b} y2={H - PAD.b} className="stroke-muted-foreground" strokeWidth={0.5} />
          <text x={W / 2} y={H - 3} textAnchor="middle" className="fill-muted-foreground font-mono text-[7px]">
            load per node, over time
          </text>
        </svg>
      </div>
    </figure>
  );
}

import { Legend } from "@/components/viz/legend";

/** One character per time slot: . thinking, h holds/tries a lock, w finishes its work, b blocked, s backing off. */
type Lane = { thread: string; slots: string };
type Panel = { title: string; caption: string; lanes: Lane[] };

const PANELS: Panel[] = [
  {
    title: "Deadlock",
    caption: "Both stop for good. No CPU used; the dump shows BLOCKED threads and a deadlock report.",
    lanes: [
      { thread: "T1", slots: "hhw...hbbbbbbb" },
      { thread: "T2", slots: "...hhw.hbbbbbb" },
    ],
  },
  {
    title: "Livelock",
    caption: "Both stay busy, take, fail, release and retry in step, and finish nothing.",
    lanes: [
      { thread: "T1", slots: "hhsshhsshhsshh" },
      { thread: "T2", slots: "hhsshhsshhsshh" },
    ],
  },
  {
    title: "Starvation",
    caption: "The system makes progress, just never for T2: the others keep getting the lock first.",
    lanes: [
      { thread: "T1", slots: "hw..hw..hw..hw" },
      { thread: "T2", slots: "bbbbbbbbbbbbbb" },
      { thread: "T3", slots: "..hw..hw..hw.." },
    ],
  },
];

const FILL: Record<string, string | null> = {
  ".": null,
  h: "var(--flow-primary)",
  w: "var(--flow-success)",
  b: "var(--muted-foreground)",
  s: "var(--flow-side)",
};
const WORD: Record<string, string> = { ".": "idle", h: "holds or tries a lock", w: "finishes work", b: "blocked", s: "backs off" };

const SLOT = 18;
const LABEL = 26;
const ROW = 16;

function describe(panel: Panel): string {
  return `${panel.title}: ${panel.lanes
    .map((l) => `${l.thread} ${[...new Set(l.slots.split(""))].map((c) => WORD[c]).join(", ")}`)
    .join("; ")}. ${panel.caption}`;
}

/** Deadlock vs livelock vs starvation as three small, static thread timelines (illustrative). */
export function LivenessTimelines() {
  return (
    <div className="rounded-xl border p-3 sm:p-4">
      <div className="grid gap-4 md:grid-cols-3">
        {PANELS.map((panel) => {
          const width = LABEL + panel.lanes[0].slots.length * SLOT;
          const height = panel.lanes.length * (ROW + 4);
          return (
            <figure key={panel.title} className="min-w-0">
              <figcaption className="text-sm font-medium">{panel.title}</figcaption>
              <svg viewBox={`0 0 ${width} ${height}`} className="mt-1.5 h-auto w-full" role="img" aria-label={describe(panel)}>
                {panel.lanes.map((lane, r) => (
                  <g key={lane.thread} transform={`translate(0 ${r * (ROW + 4)})`}>
                    <text x={0} y={ROW - 4} className="fill-muted-foreground font-mono text-[10px]">
                      {lane.thread}
                    </text>
                    <line x1={LABEL} x2={width} y1={ROW / 2} y2={ROW / 2} stroke="var(--border)" />
                    {lane.slots.split("").map((c, i) => {
                      const fill = FILL[c];
                      return fill ? (
                        <rect key={i} x={LABEL + i * SLOT + 1} y={1} width={SLOT - 2} height={ROW - 2} rx={3} style={{ fill, opacity: c === "b" ? 0.45 : 0.85 }} />
                      ) : null;
                    })}
                  </g>
                ))}
              </svg>
              <p className="mt-1.5 text-xs leading-5 text-muted-foreground">{panel.caption}</p>
            </figure>
          );
        })}
      </div>
      <Legend
        className="mt-3"
        items={[
          { label: "holds or tries a lock", colour: "var(--flow-primary)", shape: "square" },
          { label: "finishes work", colour: "var(--flow-success)", shape: "square" },
          { label: "blocked", colour: "var(--muted-foreground)", shape: "square" },
          { label: "backs off", colour: "var(--flow-side)", shape: "square" },
        ]}
      />
    </div>
  );
}

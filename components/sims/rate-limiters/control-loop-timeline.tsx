"use client";

import { useRef } from "react";
import { Legend } from "@/components/viz/legend";
import { SimFrame } from "@/components/viz/sim-frame";
import { StepPlayer, useStepPlayer } from "@/components/viz/step-player";
import { dropRatio, simulateControlLoop, type ControlSecond } from "@/lib/sim/probabilistic-drop";
import { CONTROL_LOOP_CAPACITY as CAPACITY, SPIKE_TRAFFIC } from "./state";

type Scenario = {
  label: string;
  intro: string;
  seconds: ControlSecond[];
  /** Extra explanation for particular seconds. */
  notes: Record<number, string>;
  summary: string;
};

const SCENARIOS = {
  spike: {
    label: "A traffic spike",
    intro: "Traffic is steady at 800 RPS, under the 1,000 RPS capacity, so the policy in force is drop 0%.",
    seconds: simulateControlLoop({ traffic: SPIKE_TRAFFIC, capacity: CAPACITY }),
    notes: {
      3: "The spike reaches the proxies before any new policy does: they still apply drop 0%, so 250 RPS over capacity get through.",
      4: "One reporting interval later, the controller has seen the spike and pushed drop 20% (250 / 1,250): traffic is back at capacity.",
      6: "Traffic falls back, but the proxies hold the old drop 20% until the next update, so some requests that were within capacity are rejected.",
      7: "The next update arrives: drop 0% again.",
    },
    summary:
      "The policy always lags the traffic by about one reporting interval: a spike gets through briefly before the new drop ratio arrives, and a stale ratio briefly outlives the spike.",
  },
  controllerDown: {
    label: "The controller goes down",
    intro: "Traffic is 1,200 RPS against 1,000 RPS of capacity, and the proxies hold the policy drop 16.7%.",
    seconds: simulateControlLoop({
      traffic: [1200, 1200, 1200, 1200, 1500, 1500, 1500, 1500],
      capacity: CAPACITY,
      initialRatio: dropRatio(1200, CAPACITY),
      controllerUp: [true, true, false, false, false, false, false, false],
    }),
    notes: {
      2: "The controller becomes unavailable. The proxies keep using the policy they already have, so traffic keeps flowing at capacity.",
      4: "Traffic grows to 1,500 RPS. No new policy is distributed, so the proxies still drop 16.7% and about 1,250 RPS get through: over capacity, but nothing is blocked wholesale.",
    },
    summary:
      "With the controller gone, the proxies carry on with the last policy they received. The limiter fails open, so it never becomes a single point of failure that blocks all traffic.",
  },
} satisfies Record<string, Scenario>;

export type ControlLoopScenario = keyof typeof SCENARIOS;

const W = 360;
const TOP = 14;
const BOTTOM = 128;
const MAX = 1600;
/** Left margin holding the capacity line’s label, clear of the bars. */
const GUTTER = 40;
const y = (rps: number) => BOTTOM - (rps / MAX) * (BOTTOM - TOP);

const fmt = (n: number) => Math.round(n).toLocaleString("en-US");
const pct = (x: number) => `${(Math.round(x * 1000) / 10).toFixed(1).replace(".0", "")}%`;

function captionFor(s: Scenario, step: number): string {
  if (step === 0) return s.intro;
  const sec = s.seconds[step - 1];
  const base = `Second ${sec.second + 1}: ${fmt(sec.incoming)} RPS in, proxies drop ${pct(sec.ratio)}, ${fmt(sec.admitted)} RPS through.`;
  const parts = [base, s.notes[sec.second], step === s.seconds.length ? s.summary : undefined];
  return parts.filter(Boolean).join(" ");
}

/**
 * Second by second, the drop ratio the proxies apply against the traffic arriving, for a
 * scenario where the policy can't keep up instantly: a spike, or the controller failing.
 */
export function ControlLoopTimeline({ scenario }: { scenario: ControlLoopScenario }) {
  const s: Scenario = SCENARIOS[scenario];
  const frameRef = useRef<HTMLDivElement>(null);
  const player = useStepPlayer(s.seconds.length, { target: frameRef, intervalMs: 1100 });
  const { step } = player;
  const colW = (W - GUTTER) / s.seconds.length;
  const barW = 24;
  const showController = scenario === "controllerDown";
  const caption = captionFor(s, step);
  const H = showController ? 168 : 156;

  return (
    <SimFrame
      ref={frameRef}
      label={s.label}
      meta={`capacity ${fmt(CAPACITY)} RPS`}
      controls={<StepPlayer player={player} label="Second" />}
    >
      <svg viewBox={`0 0 ${W} ${H}`} className="mx-auto mt-3 block w-full max-w-xl" role="img" aria-label={caption}>
        <line x1={GUTTER} x2={W} y1={BOTTOM} y2={BOTTOM} className="stroke-border" />
        {s.seconds.map((sec, i) => {
          const cx = GUTTER + i * colW + colW / 2;
          const shown = i < step;
          const withinCap = Math.min(sec.admitted, CAPACITY);
          return (
            <g key={i}>
              {shown ? (
                <>
                  <rect x={cx - barW / 2} y={y(withinCap)} width={barW} height={BOTTOM - y(withinCap)} fill="var(--flow-success)" />
                  {sec.overCapacity > 0 && (
                    <rect
                      x={cx - barW / 2}
                      y={y(sec.admitted)}
                      width={barW}
                      height={y(withinCap) - y(sec.admitted)}
                      fill="var(--flow-side)"
                    />
                  )}
                  {sec.incoming > sec.admitted && (
                    <rect
                      x={cx - barW / 2}
                      y={y(sec.incoming)}
                      width={barW}
                      height={y(sec.admitted) - y(sec.incoming)}
                      fill="color-mix(in oklch, var(--flow-failure) 55%, transparent)"
                    />
                  )}
                </>
              ) : (
                <rect
                  x={cx - barW / 2}
                  y={y(sec.incoming)}
                  width={barW}
                  height={BOTTOM - y(sec.incoming)}
                  className="fill-muted/60 stroke-border"
                  strokeDasharray="2 2"
                />
              )}
              <text x={cx} y={BOTTOM + 11} textAnchor="middle" className="fill-muted-foreground font-mono text-[8px]">
                {shown ? pct(sec.ratio) : "?"}
              </text>
              {showController && (
                <text
                  x={cx}
                  y={BOTTOM + 22}
                  textAnchor="middle"
                  className={sec.controllerUp ? "fill-flow-success font-mono text-[8px]" : "fill-flow-failure font-mono text-[8px]"}
                >
                  {sec.controllerUp ? "up" : "down"}
                </text>
              )}
              <text x={cx} y={BOTTOM + (showController ? 33 : 22)} textAnchor="middle" className="fill-muted-foreground font-mono text-[8px]">
                s{i + 1}
              </text>
            </g>
          );
        })}
        <line x1={GUTTER} x2={W} y1={y(CAPACITY)} y2={y(CAPACITY)} className="stroke-foreground" strokeDasharray="4 3" />
        <text x={0} y={y(CAPACITY) + 3} className="fill-foreground font-mono text-[8px]">
          capacity
        </text>
      </svg>
      <p className="mt-1 font-mono text-[10px] leading-4 text-muted-foreground">
        Under each bar: drop ratio in force{showController ? ", controller status" : ""}, second.
      </p>

      <p className="mt-2 min-h-16 rounded-lg bg-muted p-2.5 text-sm" aria-live="polite">
        {caption}
      </p>
      <Legend
        className="mt-3"
        items={[
          { label: "let through, within capacity", colour: "var(--flow-success)", shape: "square" },
          { label: "let through, over capacity", colour: "var(--flow-side)", shape: "square" },
          { label: "dropped", colour: "var(--flow-failure)", shape: "square" },
        ]}
      />
    </SimFrame>
  );
}

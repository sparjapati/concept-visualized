"use client";

import { OptionPicker } from "@/components/viz/option-picker";
import { Legend } from "@/components/viz/legend";
import { SimFrame } from "@/components/viz/sim-frame";
import { APIS, ERAS, PROFILES, READY_BITS, creditedBits, hexStream, read, readyAt, unseededSeed, type Api, type Era, type Profile } from "@/lib/sim/dev-random";
import { cn } from "@/lib/utils";
import { useDevRandom } from "./store";

export const ERA_LABELS: Record<Era, string> = { legacy: "Linux before 5.6", modern: "Linux 5.18+" };
export const PROFILE_LABELS: Record<Profile, string> = { busy: "Busy server", idle: "Idle VM", embedded: "Embedded first boot" };
export const API_LABELS: Record<Api, string> = { getrandom: "getrandom()", "dev-random": "/dev/random", "dev-urandom": "/dev/urandom" };
const TIMES = [0.1, 1, 5, 30];

const W = 320;
const H = 110;

const fmt = (s: number) => (s === Infinity ? "never" : s < 10 ? `${s.toFixed(1)} s` : `${Math.round(s)} s`);

/** One boot: how fast the pool is credited, when the CSPRNG is seeded, and what each API does if you ask at a given second. */
export function BootSim() {
  const { state, dispatch, simRef } = useDevRandom();
  const cfg = { era: state.era, profile: state.profile, cpuRng: state.cpuRng };
  const ready = readyAt(cfg);
  const threshold = READY_BITS[state.era];
  const result = read(cfg, state.api, state.t);
  const xMax = Math.max(state.t * 1.2, Math.min(ready === Infinity ? 0 : ready, 200) * 1.2, 2);
  const x = (t: number) => (Math.min(t, xMax) / xMax) * W;
  const y = (bits: number) => H - (Math.min(bits, threshold * 1.25) / (threshold * 1.25)) * H;
  const steps = 40;
  const points = Array.from({ length: steps + 1 }, (_, i) => {
    const t = (i / steps) * xMax;
    return `${x(t).toFixed(1)},${y(creditedBits(cfg, t)).toFixed(1)}`;
  }).join(" ");
  const bytes = result.state === "ok" ? hexStream(0xc0ffee ^ Math.floor(state.t * 1000), 16) : result.state === "predictable" ? hexStream(unseededSeed(state.t), 16) : null;

  const tone = result.state === "ok" ? "border-flow-success/50 bg-flow-success/10" : result.state === "blocked" ? "border-flow-side/50 bg-flow-side/10" : "border-flow-failure/50 bg-flow-failure/10";

  return (
    <SimFrame
      ref={simRef}
      label="One boot, three ways to ask"
      meta={ready === 0 ? "seeded at boot" : ready === Infinity ? "never seeded" : `seeded at ${fmt(ready)}`}
      controls={
        <>
          <OptionPicker label="Kernel" options={ERAS.map((v) => ({ value: v, label: ERA_LABELS[v] }))} value={state.era} onChange={(era) => dispatch({ type: "set", patch: { era } })} />
          <OptionPicker label="Machine" options={PROFILES.map((v) => ({ value: v, label: PROFILE_LABELS[v] }))} value={state.profile} onChange={(profile) => dispatch({ type: "set", patch: { profile } })} />
          <OptionPicker
            label="CPU hardware RNG (RDSEED)"
            options={[
              { value: "off", label: "Absent or untrusted" },
              { value: "on", label: "Trusted" },
            ]}
            value={state.cpuRng ? "on" : "off"}
            onChange={(v) => dispatch({ type: "set", patch: { cpuRng: v === "on" } })}
          />
          <OptionPicker label="Program asks at" options={TIMES.map((t) => ({ value: String(t), label: `${t} s` }))} value={String(state.t)} onChange={(v) => dispatch({ type: "set", patch: { t: Number(v) } })} />
          <OptionPicker label="It calls" options={APIS.map((v) => ({ value: v, label: API_LABELS[v] }))} value={state.api} onChange={(api) => dispatch({ type: "set", patch: { api } })} />
        </>
      }
      footnote="Rates are illustrative. Entropy credited to the pool is needed once, to seed the generator; after that it is never consumed."
    >
      <svg viewBox={`0 0 ${W} ${H + 14}`} className="mt-3 w-full" role="img" aria-label={`Entropy credited to the pool over the first ${fmt(xMax)} of boot, against the ${threshold}-bit seeding threshold`}>
        <line x1={0} x2={W} y1={y(threshold)} y2={y(threshold)} stroke="var(--flow-success)" strokeDasharray="4 3" />
        <text x={2} y={y(threshold) - 3} fontSize="9" fill="var(--flow-success)">{`seeded at ${threshold} bits`}</text>
        <polyline points={points} fill="none" stroke="var(--flow-primary)" strokeWidth={2} />
        <line x1={x(state.t)} x2={x(state.t)} y1={0} y2={H} stroke="var(--foreground)" strokeWidth={1.5} />
        <text x={Math.min(x(state.t) + 3, W - 60)} y={10} fontSize="9" fill="var(--foreground)">{`read at ${state.t} s`}</text>
        <text x={0} y={H + 11} fontSize="9" fill="var(--muted-foreground)">0 s</text>
        <text x={W} y={H + 11} fontSize="9" textAnchor="end" fill="var(--muted-foreground)">{fmt(xMax)}</text>
      </svg>
      <Legend
        className="mt-1"
        items={[
          { label: "bits credited to the pool", colour: "var(--flow-primary)" },
          { label: "seeding threshold", colour: "var(--flow-success)" },
        ]}
      />

      <div className={cn("mt-3 rounded-lg border px-2.5 py-2 transition-colors motion-reduce:transition-none", tone)} aria-live="polite">
        <p className="text-[10px] leading-3 tracking-wider text-muted-foreground uppercase">{API_LABELS[state.api]} at {state.t} s</p>
        {result.state === "blocked" && (
          <p className="mt-0.5 text-sm font-medium">Blocked until {fmt(result.waitsUntil ?? 0)}: the process sleeps, then gets seeded bytes.</p>
        )}
        {result.state === "predictable" && (
          <p className="mt-0.5 text-sm font-medium">Returns at once, but the generator is unseeded: these bytes are guessable.</p>
        )}
        {result.state === "ok" && <p className="mt-0.5 text-sm font-medium">Returns at once. Seeded, unpredictable. All three APIs behave the same now.</p>}
        {bytes && <p className={cn("mt-1 font-mono text-xs break-all", result.state === "predictable" && "text-flow-failure")}>{bytes}</p>}
      </div>
    </SimFrame>
  );
}

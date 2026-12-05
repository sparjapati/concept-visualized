"use client";

import { useId } from "react";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { Slider } from "@/components/ui/slider";
import { singleValue } from "@/components/ui/slider-value";
import {
  BASE_UNIX,
  DEMO_SECRET,
  PERIOD_SECONDS,
  guaranteedSkewSeconds,
  guessOdds,
  hotp,
  phoneUnix,
  timeStep,
  toHex,
  totpTrace,
  verifyTotp,
} from "@/lib/sim/totp";
import { cn } from "@/lib/utils";
import { ELAPSED_MAX, SKEW_MAX, useClock } from "./store";

const byteHex = (b: number) => b.toString(16).padStart(2, "0");

/** Drag the clocks: watch the counter, the HMAC bytes, the offset nibble and the 4 extracted bytes, then the server's verdict. */
export function TotpSim() {
  const { state, dispatch, simRef } = useClock();
  const { elapsed, skew, window, used } = state;
  const serverUnix = BASE_UNIX + elapsed;
  const phoneNow = phoneUnix(serverUnix, skew);
  const trace = totpTrace(DEMO_SECRET, phoneNow);
  const serverStep = timeStep(serverUnix);
  const secondsLeft = PERIOD_SECONDS - (phoneNow % PERIOD_SECONDS);
  const verdict = verifyTotp(DEMO_SECRET, trace.code, serverUnix, { window, lastAcceptedStep: used ? trace.counter : undefined });
  const tolerated = guaranteedSkewSeconds(window);
  const candidates = Array.from({ length: 2 * window + 1 }, (_, i) => serverStep - window + i);
  const set = (patch: Partial<typeof state>) => dispatch({ type: "set", patch });

  return (
    <SimFrame
      ref={simRef}
      label="Phone and server, no network"
      meta={`T = ${trace.counter}`}
      controls={
        <>
          <Row label="Real time" value={`+${elapsed} s`}>
            <Slider aria-label="Real time in seconds" aria-valuetext={`${elapsed} seconds`} min={0} max={ELAPSED_MAX} step={1} value={elapsed} onValueChange={(v) => set({ elapsed: singleValue(v) })} />
          </Row>
          <Row label="Phone clock is" value={skew === 0 ? "in sync" : `${Math.abs(skew)} s ${skew > 0 ? "fast" : "slow"}`}>
            <Slider aria-label="Phone clock skew in seconds" aria-valuetext={`${skew} seconds`} min={-SKEW_MAX} max={SKEW_MAX} step={5} value={skew} onValueChange={(v) => set({ skew: singleValue(v) })} />
          </Row>
          <OptionPicker
            label="Server accepts"
            options={[0, 1, 2].map((w) => ({ value: String(w), label: w === 0 ? "this step only" : `± ${w} step${w > 1 ? "s" : ""}` }))}
            value={String(window)}
            onChange={(w) => set({ window: Number(w) })}
          />
          <OptionPicker
            label="Server has seen this code"
            options={[
              { value: "no", label: "No (first try)" },
              { value: "yes", label: "Yes (a replay)" },
            ]}
            value={used ? "yes" : "no"}
            onChange={(v) => set({ used: v === "yes" })}
          />
        </>
      }
      footnote="The secret is the RFC 6238 test secret, so these are real HMAC-SHA1 bytes. The time step is floor(unix / 30)."
    >
      <div className="mt-3 flex items-end justify-between gap-3 rounded-lg border p-2.5">
        <div>
          <p className="text-xs text-muted-foreground">Phone shows</p>
          <p className="font-mono text-3xl leading-none font-semibold tracking-widest tabular-nums" aria-live="polite">
            {trace.code}
          </p>
        </div>
        <div className="min-w-0 flex-1 text-right text-xs text-muted-foreground">
          <p className="font-mono tabular-nums">
            floor({phoneNow} / 30) = <span className="text-foreground">{trace.counter}</span>
          </p>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
            <div className="h-full bg-flow-primary transition-[width] duration-200 motion-reduce:transition-none" style={{ width: `${(secondsLeft / PERIOD_SECONDS) * 100}%` }} />
          </div>
          <p className="mt-0.5">next code in {secondsLeft} s</p>
        </div>
      </div>

      <div className="mt-2.5 space-y-1.5 font-mono text-[11px] leading-4">
        <ByteRow label="counter" caption="8 bytes, big-endian">
          {Array.from(trace.counterBytes, (b, i) => (
            <Byte key={i} tone={i >= 4 ? "set" : "dim"}>
              {byteHex(b)}
            </Byte>
          ))}
        </ByteRow>
        <ByteRow label="HMAC-SHA1" caption="20 bytes">
          <div className="grid grid-cols-10 gap-0.5">
            {Array.from(trace.mac, (b, i) => (
              <Byte key={i} tone={i >= trace.offset && i < trace.offset + 4 ? "chunk" : i === 19 ? "offset" : "plain"}>
                {byteHex(b)}
              </Byte>
            ))}
          </div>
        </ByteRow>
        <p className="font-sans text-xs text-pretty" aria-live="polite">
          <span className="font-mono text-flow-side">last byte {byteHex(trace.mac[19])}</span> → low nibble <span className="font-mono">{trace.offset.toString(16)}</span> = offset{" "}
          <span className="font-mono">{trace.offset}</span>, so take bytes <span className="font-mono text-flow-primary">{trace.offset}–{trace.offset + 3}</span> = <span className="font-mono">{toHex(trace.chunk)}</span>
          .
        </p>
        <p className="font-sans text-xs text-pretty" aria-live="polite">
          Clear the top bit: <span className="font-mono">{trace.masked}</span>. Last 6 digits: <span className="font-mono font-semibold">{trace.code}</span>.
        </p>
      </div>

      <div className={cn("mt-2.5 rounded-lg border px-2.5 py-2", verdict.accepted ? "border-flow-success/50 bg-flow-success/10" : "border-flow-failure/50 bg-flow-failure/10")} aria-live="polite">
        <p className="flex justify-between gap-2 text-xs">
          <span className="font-medium">Server at T = {serverStep} checks</span>
          <span className="font-mono text-muted-foreground">{candidates.map((c) => hotp(DEMO_SECRET, c)).join(" ")}</span>
        </p>
        <p className="mt-0.5 text-sm">
          {verdict.accepted
            ? verdict.drift === 0
              ? "Accepted: same step."
              : `Accepted: the phone is ${Math.abs(verdict.drift)} step${Math.abs(verdict.drift) > 1 ? "s" : ""} ${verdict.drift > 0 ? "ahead" : "behind"}, still inside the window.`
            : verdict.reason === "replayed"
              ? "Rejected: this code was already used. A valid code works once."
              : `Rejected: the phone is ${Math.abs(trace.counter - serverStep)} steps ${trace.counter > serverStep ? "ahead" : "behind"}, past the window. Always safe up to ±${tolerated} s of skew.`}
        </p>
        <p className="mt-0.5 text-[11px] text-muted-foreground">
          {2 * window + 1} live code{window > 0 ? "s" : ""}: a blind guess succeeds {(guessOdds(window) * 1_000_000).toFixed(0)} in 1,000,000.
        </p>
      </div>
    </SimFrame>
  );
}

function Row({ label, value, children }: { label: string; value: string; children: React.ReactNode }) {
  const id = useId();
  return (
    <div className="space-y-1.5">
      <p className="flex justify-between text-xs font-medium" id={id}>
        <span>{label}</span>
        <span className="font-mono font-normal text-muted-foreground tabular-nums">{value}</span>
      </p>
      <div aria-labelledby={id}>{children}</div>
    </div>
  );
}

function ByteRow({ label, caption, children }: { label: string; caption: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="font-sans text-[11px] text-muted-foreground">
        {label} <span className="opacity-70">({caption})</span>
      </p>
      <div className="mt-0.5 flex gap-0.5">{children}</div>
    </div>
  );
}

const TONES = {
  plain: "border-border",
  dim: "border-border text-muted-foreground",
  set: "border-flow-primary/40",
  chunk: "border-flow-primary bg-flow-primary/20 font-semibold",
  offset: "border-flow-side bg-flow-side/20 font-semibold",
} as const;

function Byte({ tone, children }: { tone: keyof typeof TONES; children: React.ReactNode }) {
  return <span className={cn("rounded border px-0.5 py-0.5 text-center", TONES[tone])}>{children}</span>;
}

"use client";

import { useId } from "react";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { singleValue } from "@/components/ui/slider-value";
import { OptionPicker } from "@/components/viz/option-picker";
import { entityColour } from "@/components/viz/palette";
import { createSimStore } from "@/components/viz/sim-store";
import { SimFrame } from "@/components/viz/sim-frame";
import { cn } from "@/lib/utils";
import {
  BLOCK_SIZE,
  birthdayCollision,
  encodeBase62,
  expectedAttempts,
  initialCodes,
  keySpace,
  reduceCodes,
  sha256Hex,
  storedCount,
  type CodesAction,
  type CodesState,
  type Strategy,
} from "@/lib/sim/url-shortener";
import { big, pct, tries } from "./format";

const store = createSimStore<CodesState, CodesAction>("Codes", reduceCodes, () => initialCodes);
export const CodesProvider = store.Provider;
export const ShowCodes = store.ShowMe;

const STRATEGIES: readonly { value: Strategy; label: string }[] = [
  { value: "hash", label: "Hash" },
  { value: "counter", label: "Counter" },
  { value: "range", label: "Ranges" },
  { value: "random", label: "Random" },
];

const BLURB: Record<Strategy, string> = {
  hash: "SHA-256 of the long URL, first 64 bits mod 62^k. On a clash, append #1, #2… and hash again.",
  counter: "One shared counter. Each new URL gets the next integer, written in base62.",
  range: "Each app server leases 1,000 IDs from a coordinator and spends them locally.",
  random: "k random base62 characters. Check the table, draw again if the code is taken.",
};

function SliderField({ label, value, text, min, max, step, onChange }: {
  label: string; value: number; text: string; min: number; max: number; step: number; onChange: (v: number) => void;
}) {
  const id = useId();
  return (
    <div className="min-w-36 flex-1 space-y-1.5">
      <p id={id} className="flex justify-between gap-2 text-xs font-medium">
        <span>{label}</span>
        <span className="font-mono tabular-nums" aria-hidden>{text}</span>
      </p>
      <Slider aria-labelledby={id} aria-valuetext={text} min={min} max={max} step={step} value={value} onValueChange={(v) => onChange(singleValue(v))} />
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: "good" | "bad" }) {
  return (
    <div className="rounded-lg bg-muted/60 px-2.5 py-1.5">
      <p className="text-[0.7rem] leading-4 text-muted-foreground">{label}</p>
      <p className={cn("font-mono text-sm font-medium tabular-nums", tone === "good" && "text-flow-success", tone === "bad" && "text-flow-failure")}>{value}</p>
    </div>
  );
}

export function CodesSim() {
  const { state: s, dispatch, simRef } = store.useSim();
  const n = storedCount(s);
  const N = keySpace(s.k);
  const load = n / N;
  const full = n >= N;
  const latest = s.issued[0];
  const nextId = n + s.turn;
  const collides = s.strategy === "hash" || s.strategy === "random";

  return (
    <SimFrame
      ref={simRef}
      label="Short code generator"
      meta={<>k = {s.k}</>}
      controls={
        <>
          <OptionPicker label="Strategy" value={s.strategy} options={STRATEGIES} onChange={(strategy) => dispatch({ type: "set", strategy })} />
          <div className="flex flex-wrap gap-4">
            <SliderField label="Code length k" value={s.k} text={`${s.k} chars`} min={3} max={10} step={1} onChange={(k) => dispatch({ type: "set", k })} />
            <SliderField label="URLs already stored" value={s.logN} text={big(n)} min={2} max={12} step={0.1} onChange={(logN) => dispatch({ type: "set", logN })} />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => dispatch({ type: "generate" })}>Shorten a URL</Button>
            <Button size="sm" variant="outline" onClick={() => { for (let i = 0; i < 10; i++) dispatch({ type: "generate" }); }}>Shorten 10</Button>
            <Button size="sm" variant="ghost" onClick={() => dispatch({ type: "reset" })}>Reset</Button>
          </div>
        </>
      }
      footnote={
        collides
          ? "The stored URLs are modelled, not kept: each code counts as taken with probability n / N, so retries match a table at that fill level. Hashing is real SHA-256."
          : "IDs start after the stored URLs. Block size and server count are illustrative."
      }
    >
      <p className="mt-3 text-sm leading-6 text-muted-foreground">{BLURB[s.strategy]}</p>

      <div className="mt-3 grid grid-cols-2 gap-2">
        <Stat label="Key space 62^k" value={big(N)} />
        <Stat label="Table fill n / N" value={pct(load)} tone={full ? "bad" : undefined} />
        {collides ? (
          <>
            <Stat label="Next insert clashes" value={pct(Math.min(load, 1))} tone={load > 0.1 ? "bad" : "good"} />
            <Stat label="Expected tries" value={tries(expectedAttempts(n, N))} tone={load > 0.1 ? "bad" : undefined} />
            <div className="col-span-2">
              <Stat label="Chance of any repeat among n codes if never checked" value={pct(birthdayCollision(n, N))} tone={birthdayCollision(n, N) > 0.01 ? "bad" : "good"} />
            </div>
          </>
        ) : s.strategy === "counter" ? (
          <>
            <Stat label="Next code (guessable)" value={encodeBase62(BigInt(nextId)).padStart(s.k, "0")} tone="bad" />
            <Stat label="Clashes" value="none" tone="good" />
            <div className="col-span-2">
              <Stat label="Writes through the one counter" value="every one: a single point of failure and contention" tone="bad" />
            </div>
          </>
        ) : (
          <>
            <Stat label="Coordinator calls" value={`${s.leases} for ${s.turn} codes`} tone="good" />
            <Stat label="IDs wasted by restarts" value={big(s.wasted)} tone={s.wasted ? "bad" : undefined} />
          </>
        )}
      </div>

      {s.strategy === "range" && (
        <ul className="mt-3 space-y-1.5" aria-label="App servers and their leased blocks">
          {s.servers.map((lease, i) => (
            <li key={i} className="flex items-center gap-2 text-xs">
              <span className="w-12 font-medium" style={{ color: entityColour(i) }}>App {i + 1}</span>
              <div className="relative h-2 flex-1 overflow-hidden rounded-full bg-muted" aria-hidden>
                {lease && <div className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${((lease.next - (lease.end - BLOCK_SIZE)) / BLOCK_SIZE) * 100}%`, background: entityColour(i) }} />}
              </div>
              <span className="w-24 font-mono tabular-nums text-muted-foreground">
                {lease ? `${big(lease.end - lease.next)} left` : "no block"}
              </span>
              <Button size="xs" variant="outline" disabled={!lease} onClick={() => dispatch({ type: "restart", server: i })} aria-label={`Restart app server ${i + 1}`}>
                Restart
              </Button>
            </li>
          ))}
        </ul>
      )}

      <div aria-live="polite" className="mt-3 min-h-[11.5rem] rounded-lg border p-2.5 text-xs">
        {s.issued.length === 0 ? (
          <p className="text-muted-foreground">Press Shorten a URL to issue codes.</p>
        ) : (
          <>
            {latest && s.strategy === "hash" && latest.url && !latest.failed && (
              <p className="mb-2 font-mono break-all text-muted-foreground">
                sha256({latest.attempts > 1 ? `url#${latest.attempts - 1}` : "url"}) = {sha256Hex(latest.attempts > 1 ? `${latest.url}#${latest.attempts - 1}` : latest.url).slice(0, 16)}…
              </p>
            )}
            <ol className="space-y-1">
              {s.issued.map((item, i) => (
                <li key={s.turn - i} className="flex flex-wrap items-baseline gap-x-2">
                  {item.failed ? (
                    <span className="font-medium text-flow-failure">gave up: key space too full</span>
                  ) : (
                    <span className={cn("font-mono text-sm font-medium", item.overflow && "text-flow-failure")}>/{item.code}</span>
                  )}
                  {item.server !== undefined && <span style={{ color: entityColour(item.server) }}>App {item.server + 1}</span>}
                  {item.id !== undefined && <span className="text-muted-foreground">id {item.id.toLocaleString("en")}</span>}
                  {item.overflow && <span className="text-flow-failure">longer than k</span>}
                  {item.url && <span className="min-w-0 truncate text-muted-foreground">{item.url.replace("https://", "")}</span>}
                  {collides && !item.failed && (
                    <span className={cn("ml-auto", item.attempts > 1 ? "text-flow-failure" : "text-flow-success")}>
                      {item.attempts === 1 ? "1st try" : `${item.attempts} tries`}
                    </span>
                  )}
                </li>
              ))}
            </ol>
          </>
        )}
      </div>
    </SimFrame>
  );
}

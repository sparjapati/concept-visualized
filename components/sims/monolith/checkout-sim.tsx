"use client";

import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import {
  ARCHS,
  PARTS,
  SITUATIONS,
  PAYMENT_TIMEOUT_MS,
  SLOW_PROVIDER_MS,
  runCheckout,
  type Arch,
  type Call,
  type CallStatus,
  type Part,
  type Situation,
  type Tone,
} from "@/lib/sim/monolith-vs-microservices";
import { cn } from "@/lib/utils";
import { useCheckout } from "./store";

export const ARCH_LABELS: Record<Arch, string> = { monolith: "Monolith", microservices: "Microservices" };
export const SITUATION_LABELS: Record<Situation, string> = {
  normal: "Normal day",
  "payment-slow": "Card provider slow",
  "payment-leak": "Payment memory leak",
  "ship-fix": "Ship a payment fix",
};

const PART_LABELS: Record<Part, string> = { order: "Order", inventory: "Inventory", payment: "Payment", notify: "Notify" };

const STATUS: Record<CallStatus, { label: string; bar: string; text: string }> = {
  ok: { label: "ok", bar: "bg-flow-primary/60", text: "text-muted-foreground" },
  slow: { label: "slow", bar: "bg-flow-side/70", text: "text-flow-side" },
  "timed-out": { label: "timed out", bar: "bg-flow-side/70", text: "text-flow-side" },
  refused: { label: "refused", bar: "bg-flow-failure/70", text: "text-flow-failure" },
  down: { label: "down", bar: "bg-flow-failure/70", text: "text-flow-failure" },
  skipped: { label: "skipped", bar: "bg-transparent", text: "text-muted-foreground" },
};

const TONE: Record<Tone, string> = {
  success: "border-flow-success/50 bg-flow-success/10",
  warning: "border-flow-side/50 bg-flow-side/10",
  failure: "border-flow-failure/50 bg-flow-failure/10",
};

/** The longest checkout any case takes, so bars compare across choices. */
const MAX_MS = SLOW_PROVIDER_MS + 10;

const fmtMs = (ms: number) => (ms >= 1000 ? `${(ms / 1000).toFixed(1)} s` : `${ms} ms`);

/** One checkout, run as modules in one process or as separate services, in four situations. */
export function CheckoutSim() {
  const { state, dispatch, simRef } = useCheckout();
  const r = runCheckout(state.arch, state.situation);
  const mono = state.arch === "monolith";
  const partClass = (p: Part) =>
    cn(
      "min-w-0 rounded-md border px-1 py-1 text-center text-[11px] font-medium transition-colors motion-reduce:transition-none",
      r.down.includes(p) && "border-flow-failure/60 bg-flow-failure/10 text-flow-failure",
      r.affected.includes(p) && !r.down.includes(p) && (state.situation === "ship-fix" ? "border-flow-primary/70 bg-flow-primary/10" : "border-flow-side/60 bg-flow-side/10"),
    );

  return (
    <SimFrame
      ref={simRef}
      label="One checkout"
      meta={r.checkoutMs === null ? "no answer" : fmtMs(r.checkoutMs)}
      controls={
        <>
          <OptionPicker
            label="Built as"
            options={ARCHS.map((a) => ({ value: a, label: ARCH_LABELS[a] }))}
            value={state.arch}
            onChange={(arch) => dispatch({ type: "set", arch })}
          />
          <OptionPicker
            label="Situation"
            options={SITUATIONS.map((s) => ({ value: s, label: SITUATION_LABELS[s] }))}
            value={state.situation}
            onChange={(situation) => dispatch({ type: "set", situation })}
          />
        </>
      }
      footnote="Order calls Inventory, Payment and Notify in turn. Own work: 5, 3, 40 and 2 ms; a network call adds about 1 ms; Order’s timeout on Payment is 500 ms."
    >
      {mono ? (
        <div className={cn("mt-3 rounded-xl border-2 p-2", r.down.length > 0 && "border-flow-failure/60")}>
          <p className="font-mono text-[10px] tracking-wider text-muted-foreground uppercase">One process · one deploy</p>
          <div className="mt-1.5 grid grid-cols-4 gap-1.5">
            {PARTS.map((p) => (
              <div key={p} className={partClass(p)}>
                {PART_LABELS[p]}
              </div>
            ))}
          </div>
          <p className="mt-1.5 rounded-md border border-dashed px-2 py-0.5 text-center font-mono text-[10px] text-muted-foreground">one shared database</p>
        </div>
      ) : (
        <div className="mt-3 grid grid-cols-4 gap-1.5">
          {PARTS.map((p) => (
            <div key={p} className="space-y-1">
              <div className={cn(partClass(p), "border-2")}>{PART_LABELS[p]}</div>
              <p className="rounded-md border border-dashed px-1 py-0.5 text-center font-mono text-[9px] text-muted-foreground">own DB</p>
            </div>
          ))}
        </div>
      )}

      <p className="mt-3 font-mono text-[10px] tracking-wider text-muted-foreground uppercase">The checkout, call by call</p>
      <ul className="mt-1 space-y-1.5">
        {r.calls.map((c) => (
          <CallRow key={c.part} c={c} />
        ))}
      </ul>

      <div className="mt-3 grid grid-cols-3 gap-2">
        {r.effects.map((e) => (
          <div key={e.label} className={cn("rounded-lg border px-2 py-1.5", TONE[e.tone])}>
            <p className="text-[10px] leading-3 text-muted-foreground">{e.label}</p>
            <p className="mt-0.5 text-xs leading-4 font-medium">{e.text}</p>
          </div>
        ))}
      </div>

      <p className="mt-3 min-h-[7.5rem] text-sm leading-5 text-pretty" aria-live="polite">
        {r.caption}
      </p>
    </SimFrame>
  );
}

function CallRow({ c }: { c: Call }) {
  const status = STATUS[c.status];
  const how = c.kind === "entry" ? "own work" : c.kind === "in-process" ? "function call" : "network call";
  return (
    <li>
      <div className="flex justify-between gap-2 text-xs">
        <span className="min-w-0 truncate">
          <span className="font-medium">{c.kind === "entry" ? "Order" : `Order → ${PART_LABELS[c.part]}`}</span>
          <span className="text-muted-foreground"> · {how}</span>
        </span>
        <span className={cn("shrink-0 font-mono tabular-nums", status.text)}>
          {c.status === "ok" || c.status === "slow" ? fmtMs(c.ms) : status.label}
          {c.status === "timed-out" && ` after ${fmtMs(PAYMENT_TIMEOUT_MS)}`}
        </span>
      </div>
      <div className="relative mt-0.5 h-2 rounded-sm bg-muted/40" aria-hidden>
        <span
          className={cn("absolute inset-y-0 left-0 rounded-sm transition-[width] motion-reduce:transition-none", status.bar)}
          style={{ width: `${Math.max(c.ms > 0 ? 0.8 : 0, (c.ms / MAX_MS) * 100)}%` }}
        />
      </div>
    </li>
  );
}

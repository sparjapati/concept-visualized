"use client";

import { Lock, LockOpen } from "lucide-react";
import { OptionPicker } from "@/components/viz/option-picker";
import { entityColour } from "@/components/viz/palette";
import { SimFrame } from "@/components/viz/sim-frame";
import { StepPlayer } from "@/components/viz/step-player";
import { useFramePlayer } from "@/components/viz/use-frame-player";
import {
  LAYERS,
  SCENARIOS,
  SCENARIO_SPECS,
  type BackendView,
  type Delivery,
  type DeliveryResult,
  type Frame,
  type Layer,
  type Packet,
  type Tone,
  type Visibility,
} from "@/lib/sim/l4-vs-l7";
import { cn } from "@/lib/utils";
import { l47Frames } from "./state";
import { useL47 } from "./store";

export const LAYER_LABELS: Record<Layer, string> = { l4: "L4", l7: "L7" };

/** Captions are a sentence or two; give each step time to be read. */
const STEP_MS = 2600;

const OUTCOME: Record<Tone, string> = {
  success: "border-flow-success/50 bg-flow-success/10",
  failure: "border-flow-failure/50 bg-flow-failure/10",
  side: "border-flow-side/50 bg-flow-side/10",
};

const DELIVERY: Record<DeliveryResult, { className: string; word: string }> = {
  sent: { className: "border-flow-primary/60 text-flow-primary", word: "sent" },
  ok: { className: "border-flow-success/60 bg-flow-success/10 text-flow-success", word: "OK" },
  error: { className: "border-flow-failure/60 bg-flow-failure/10 text-flow-failure", word: "failed" },
  replayed: { className: "border-border text-muted-foreground line-through", word: "failed, replayed" },
};

const RANK: Record<Visibility, number> = { nothing: 0, addresses: 1, sni: 2, request: 3 };

/** A scenario run through an L4 or an L7 balancer, a step at a time. */
export function L4VsL7Sim() {
  const store = useL47();
  const { state, dispatch, simRef } = store;
  const frames = l47Frames(state.variant);
  const player = useFramePlayer(store, frames.length - 1, STEP_MS);
  const frame = frames[player.step];
  const { layer, scenario } = state.variant;
  const packet = SCENARIO_SPECS[scenario].packet;

  return (
    <SimFrame
      ref={simRef}
      label="One client, one balancer"
      meta={`${LAYER_LABELS[layer]} · ${SCENARIO_SPECS[scenario].label}`}
      controls={
        <>
          <OptionPicker
            label="Balancer"
            options={LAYERS.map((l) => ({ value: l, label: l === "l4" ? "L4 (connections)" : "L7 (requests)" }))}
            value={layer}
            onChange={(l) => dispatch({ type: "setVariant", variant: { layer: l, scenario } })}
          />
          <OptionPicker
            label="Scenario"
            options={SCENARIOS.map((s) => ({ value: s, label: SCENARIO_SPECS[s].label }))}
            value={scenario}
            onChange={(s) => dispatch({ type: "setVariant", variant: { layer, scenario: s } })}
          />
          <StepPlayer player={player} />
        </>
      }
      footnote="Changing either picker restarts the run. Leaving the tab pauses it."
    >
      <PacketCard packet={packet} visibility={frame.visibility} />
      <BalancerBox layer={layer} frame={frame} />
      <ul className="mt-2 space-y-1">
        {frame.backends.map((b, i) => (
          <BackendRow key={b.name} backend={b} index={i} deliveries={frame.deliveries.filter((d) => d.backend === b.name)} />
        ))}
      </ul>
      <div className="mt-2.5 min-h-15 space-y-1.5 text-sm leading-5 text-pretty" aria-live="polite">
        <p>{frame.caption}</p>
        {frame.outcome && <p className={cn("rounded-lg border px-2.5 py-1.5", OUTCOME[frame.outcome.tone])}>{frame.outcome.text}</p>}
      </div>
    </SimFrame>
  );
}

function PacketCard({ packet, visibility }: { packet: Packet; visibility: Visibility }) {
  const rank = RANK[visibility];
  const payloadRead = rank >= RANK.request;
  return (
    <div className="mt-3 rounded-lg border p-2.5">
      <p className="flex flex-wrap justify-between gap-x-2 text-xs text-muted-foreground">
        <span>
          Client sends: <span className="font-medium text-foreground">{packet.protocol}</span>
        </span>
        <span aria-hidden>
          <span className="text-flow-primary">outlined</span> = read by the balancer
        </span>
      </p>
      <dl className="mt-1.5 space-y-1 font-mono text-[11px] leading-4">
        <Band name="IP + TCP" read={rank >= RANK.addresses}>
          {packet.addresses}
        </Band>
        {packet.sni && (
          <Band name="SNI" read={rank >= RANK.sni}>
            {packet.sni}
          </Band>
        )}
        <Band name="Request" read={payloadRead}>
          {payloadRead || !packet.encrypted ? (
            <span className={cn("flex items-start gap-1", !payloadRead && "opacity-60")}>
              {packet.encrypted && <LockOpen aria-label="decrypted" className="mt-px size-3 shrink-0" />}
              <span>
                {packet.payload.map((line) => (
                  <span key={line} className="block">
                    {line}
                  </span>
                ))}
              </span>
            </span>
          ) : (
            <span className="flex items-center gap-1">
              <Lock aria-hidden className="size-3 shrink-0" />
              encrypted bytes
            </span>
          )}
        </Band>
      </dl>
    </div>
  );
}

function Band({ name, read, children }: { name: string; read: boolean; children: React.ReactNode }) {
  return (
    <div
      className={cn(
        "grid grid-cols-[4rem_minmax(0,1fr)] gap-2 rounded border px-1.5 py-1 transition-colors motion-reduce:transition-none",
        read ? "border-flow-primary/60 bg-flow-primary/10" : "border-dashed text-muted-foreground",
      )}
    >
      <dt className="font-sans text-[11px]">
        {name}
        <span className="sr-only">{read ? " (read by the balancer)" : " (not read)"}</span>
      </dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </div>
  );
}

function BalancerBox({ layer, frame }: { layer: Layer; frame: Frame }) {
  const tls =
    frame.tlsEndsAt === "balancer"
      ? "TLS ends here"
      : frame.tlsEndsAt === "backend"
        ? "TLS passes through to the backend"
        : null;
  return (
    <div className="mt-2 rounded-lg border-2 border-flow-primary/40 px-2.5 py-1.5">
      <p className="flex flex-wrap items-baseline justify-between gap-x-2 text-sm">
        <span className="font-medium">{layer === "l4" ? "L4 balancer" : "L7 balancer"}</span>
        {tls && <span className="text-xs text-muted-foreground">{tls}</span>}
      </p>
      <p className="mt-0.5 truncate font-mono text-xs text-muted-foreground">{frame.decision ?? "—"}</p>
    </div>
  );
}

function BackendRow({ backend: b, index, deliveries }: { backend: BackendView; index: number; deliveries: Delivery[] }) {
  const out = Boolean(b.excluded) || b.health === "crashed";
  return (
    <li className={cn("rounded-lg border px-2.5 py-1 text-sm", out && "bg-muted/40")}>
      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
        <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: entityColour(index) }} />
        <span className={cn("font-medium", out && "text-muted-foreground")}>{b.name}</span>
        <Chip>{b.pool}</Chip>
        {b.health === "broken" && <Chip tone="side">port open, app failing</Chip>}
        {b.health === "crashed" && <Chip tone="failure">crashed</Chip>}
        {b.excluded && <Chip>{b.excluded}</Chip>}
        {b.check && (
          <Chip tone={b.check.passed ? "success" : "failure"}>
            <span className="sr-only">{b.check.probe}: </span>
            {b.check.result} {b.check.passed ? "✓" : "✗"}
          </Chip>
        )}
        {deliveries.length > 0 && (
          <span className="ml-auto flex flex-wrap justify-end gap-1">
            {deliveries.map((d) => (
              <span
                key={d.id}
                className={cn("rounded border px-1 font-mono text-[10px] leading-4", DELIVERY[d.result].className)}
                title={DELIVERY[d.result].word}
              >
                {d.label}
                <span className="sr-only">: {DELIVERY[d.result].word}</span>
              </span>
            ))}
          </span>
        )}
      </div>
    </li>
  );
}

function Chip({ tone, children }: { tone?: "side" | "failure" | "success"; children: React.ReactNode }) {
  return (
    <span
      className={cn(
        "rounded border px-1 font-mono text-[10px] leading-4 text-muted-foreground",
        tone === "side" && "border-flow-side/50 text-flow-side",
        tone === "failure" && "border-flow-failure/50 text-flow-failure",
        tone === "success" && "border-flow-success/50 text-flow-success",
      )}
    >
      {children}
    </span>
  );
}

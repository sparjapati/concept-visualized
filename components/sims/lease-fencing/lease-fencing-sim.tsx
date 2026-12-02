"use client";

import { Clock } from "lucide-react";
import { Legend } from "@/components/viz/legend";
import { OptionPicker } from "@/components/viz/option-picker";
import { entityColourOf } from "@/components/viz/palette";
import { SimFrame } from "@/components/viz/sim-frame";
import { StepPlayer } from "@/components/viz/step-player";
import { useFramePlayer } from "@/components/viz/use-frame-player";
import {
  LEASE_SECONDS,
  PAUSE_SECONDS,
  describeLeaseLine,
  leaseExpired,
  type LateSend,
  type LeaseTone,
  type PublisherState,
  type StalledHow,
} from "@/lib/sim/lease-fencing";
import { cn } from "@/lib/utils";
import { leaseFrames } from "./state";
import { useLease } from "./store";

const NAMES = ["A", "B"] as const;
/** The timeline bar runs from 0 to this many seconds of database time. */
const AXIS_SECONDS = 70;

const TEXT: Record<LeaseTone, string> = {
  primary: "text-flow-primary",
  success: "text-flow-success",
  failure: "text-flow-failure",
  side: "text-flow-side",
  muted: "text-muted-foreground",
};

const CARD: Record<LeaseTone, string> = {
  primary: "border-flow-primary/50 bg-flow-primary/10",
  success: "border-flow-success/50 bg-flow-success/10",
  failure: "border-flow-failure/50 bg-flow-failure/10",
  side: "border-flow-side/50 bg-flow-side/10",
  muted: "border-border bg-muted/40",
};

const PUBLISHER_LOOK: Record<PublisherState, { text: string; tone: LeaseTone }> = {
  idle: { text: "polling", tone: "muted" },
  claimed: { text: "holds the claim", tone: "primary" },
  paused: { text: `GC pause (${PAUSE_SECONDS} s)`, tone: "side" },
  crashed: { text: "crashed", tone: "failure" },
  woke: { text: "awake, thinks it owns 7", tone: "side" },
  done: { text: "published, done", tone: "success" },
  fenced: { text: "fenced off: 0 rows", tone: "success" },
  overwrote: { text: "stale write landed", tone: "failure" },
};

const STALLED: { value: StalledHow; label: string }[] = [
  { value: "pause", label: `Pauses ${PAUSE_SECONDS} s` },
  { value: "crash", label: "Crashes" },
];
const FENCING: { value: "on" | "off"; label: string }[] = [
  { value: "on", label: "On" },
  { value: "off", label: "Off" },
];
const LATE: { value: LateSend; label: string }[] = [
  { value: "acked", label: "Acked" },
  { value: "fails", label: "Fails" },
];

const pct = (seconds: number) => `${(Math.min(seconds, AXIS_SECONDS) / AXIS_SECONDS) * 100}%`;

/** Row 7 under a 30 s lease with a fencing token, while publisher A crashes or pauses past its lease. */
export function LeaseFencingSim() {
  const store = useLease();
  const { state, dispatch, simRef } = store;
  const config = state.variant;
  const frames = leaseFrames(config);
  const player = useFramePlayer(store, frames.length - 1, 1400);
  const f = frames[player.step];
  const expired = leaseExpired(f);
  const dupCount = Math.max(0, f.kafka.length - 1);
  const holder = f.row.claimedBy;
  const leaseStart = f.row.leaseUntil !== null ? f.row.leaseUntil - LEASE_SECONDS : null;

  return (
    <SimFrame
      ref={simRef}
      label="Lease and fencing token"
      meta={`row 7 · lease ${LEASE_SECONDS} s`}
      controls={
        <>
          <OptionPicker
            label="Right after claiming, publisher A…"
            options={STALLED}
            value={config.worker}
            onChange={(worker) => dispatch({ type: "setVariant", variant: { ...config, worker } })}
          />
          <div className="grid grid-cols-2 gap-4">
            <OptionPicker
              label="Fencing (token check)"
              options={FENCING}
              value={config.fencing ? "on" : "off"}
              disabled={config.worker === "crash"}
              onChange={(v) => dispatch({ type: "setVariant", variant: { ...config, fencing: v === "on" } })}
            />
            <OptionPicker
              label="A’s late publish"
              options={LATE}
              value={config.lateSend}
              disabled={config.worker === "crash"}
              onChange={(lateSend) => dispatch({ type: "setVariant", variant: { ...config, lateSend } })}
            />
          </div>
        </>
      }
    >
      <div className="mt-3">
        <StepPlayer player={player} />
      </div>

      <div className="mt-2 rounded-lg border px-2.5 py-2" aria-label="Database clock and lease">
        <p className="flex items-center justify-between gap-2 font-mono text-xs">
          <span className="flex items-center gap-1">
            <Clock aria-hidden className="size-3.5 text-muted-foreground" />
            DB now() = {f.now} s
          </span>
          <span className={expired ? "font-medium text-flow-failure" : "text-muted-foreground"}>
            {f.row.leaseUntil === null ? "no lease" : `lease_until ${f.row.leaseUntil} s${expired ? ": expired" : ""}`}
          </span>
        </p>
        <div aria-hidden className="relative mt-1.5 h-3 rounded-full bg-muted">
          {leaseStart !== null && (
            <div
              className="absolute inset-y-0 rounded-full opacity-70"
              style={{ left: pct(leaseStart), width: pct(LEASE_SECONDS), backgroundColor: entityColourOf(NAMES, holder) }}
            />
          )}
          <div className="absolute -inset-y-0.5 w-0.5 rounded bg-foreground" style={{ left: pct(f.now) }} />
        </div>
      </div>

      <dl className="mt-2 grid grid-cols-2 gap-x-3 rounded-lg border bg-muted/30 px-2.5 py-1.5 font-mono text-[0.7rem] leading-5 [&>div]:flex [&>div]:gap-1.5">
        <div>
          <dt className="text-muted-foreground">status</dt>
          <dd className={f.row.status === "PUBLISHED" ? "text-flow-success" : f.row.status === "PENDING" ? undefined : "text-flow-primary"}>
            {f.row.status}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">claimed_by</dt>
          <dd style={{ color: holder ? entityColourOf(NAMES, holder) : undefined }}>{holder ?? "—"}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">claim_token</dt>
          <dd>{f.row.claimToken}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">attempts</dt>
          <dd className={f.row.attempts ? "text-flow-failure" : undefined}>{f.row.attempts}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Kafka</dt>
          <dd className={dupCount ? "text-flow-failure" : f.kafka.length ? "text-flow-success" : undefined}>
            {f.kafka.length ? `${f.kafka.join(", ")}${dupCount ? " (dup)" : ""}` : "none"}
          </dd>
        </div>
      </dl>

      <ul className="mt-2 grid grid-cols-2 gap-1.5" aria-label="Publishers">
        {NAMES.map((name) => {
          const p = f.publishers[name];
          const look = PUBLISHER_LOOK[p.state];
          return (
            <li key={name} className={cn("min-w-0 rounded-lg border px-2 py-1.5 text-xs", CARD[look.tone])}>
              <p className="flex items-center justify-between gap-1.5 text-sm font-medium">
                <span className="flex items-center gap-1.5">
                  <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ backgroundColor: entityColourOf(NAMES, name) }} />
                  Publisher {name}
                </span>
                <span className="font-mono text-[0.65rem] font-normal text-muted-foreground">
                  {p.token === null ? "no token" : `token ${p.token}`}
                </span>
              </p>
              <p title={look.text} className={cn("mt-0.5 font-mono text-[0.7rem] leading-4 lg:truncate", TEXT[look.tone])}>
                {look.text}
              </p>
            </li>
          );
        })}
      </ul>

      <p
        title={f.line ? describeLeaseLine(f.line) : undefined}
        className={cn("mt-2 font-mono text-[0.7rem] leading-5 font-medium lg:truncate", f.line ? TEXT[f.line.tone] : "text-muted-foreground")}
      >
        {f.line ? describeLeaseLine(f.line) : "Press Next or Play: A claims row 7."}
      </p>

      <p className="mt-1 text-xs leading-5 text-muted-foreground text-pretty lg:h-[5rem] lg:overflow-hidden" aria-live="polite">
        {f.caption}
      </p>

      <Legend
        className="mt-1"
        items={[
          { label: "fenced, published once", colour: "var(--flow-success)", shape: "square" },
          { label: "duplicate, stale write", colour: "var(--flow-failure)", shape: "square" },
        ]}
      />
    </SimFrame>
  );
}

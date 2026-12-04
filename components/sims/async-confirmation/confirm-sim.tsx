"use client";

import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { CHANNELS, HORIZON, RESULT_AT, SITUATIONS, confirm, type Channel, type Mark, type Situation } from "@/lib/sim/async-confirmation";
import { cn } from "@/lib/utils";
import { useConfirm } from "./store";

export const CHANNEL_LABELS: Record<Channel, string> = {
  poll: "Polling",
  "long-poll": "Long polling",
  websocket: "WebSocket",
  push: "Push notification",
  combined: "All three + fetch",
};

export const SITUATION_LABELS: Record<Situation, string> = {
  foreground: "Stays on the screen",
  backgrounded: "Leaves the app",
  reconnect: "Drives through a tunnel",
};

const W = 360;
const H = 92;
const X0 = 6;
const X1 = W - 6;
const x = (t: number) => X0 + (t / HORIZON) * (X1 - X0);
const Y_STATE = 14;
const Y_CHANNEL = 50;

const TONE = {
  success: "border-flow-success/50 bg-flow-success/10",
  warning: "border-flow-side/50 bg-flow-side/10",
  failure: "border-flow-failure/50 bg-flow-failure/10",
};

const secs = (t: number) => `${+t.toFixed(2)} s`;

/** One order’s payment result, and when the user finds out, by channel and by what the user does meanwhile. */
export function ConfirmSim() {
  const { state, dispatch, simRef } = useConfirm();
  const r = confirm(state.channel, state.situation);

  return (
    <SimFrame
      ref={simRef}
      label="Waiting for the payment result"
      meta={r.learnedAt === null ? "never told" : `knows at ${secs(r.learnedAt)}`}
      controls={
        <>
          <OptionPicker
            label="The app learns by"
            options={CHANNELS.map((c) => ({ value: c, label: CHANNEL_LABELS[c] }))}
            value={state.channel}
            onChange={(channel) => dispatch({ type: "set", channel })}
          />
          <OptionPicker
            label="Meanwhile the user"
            options={SITUATIONS.map((s) => ({ value: s, label: SITUATION_LABELS[s] }))}
            value={state.situation}
            onChange={(situation) => dispatch({ type: "set", situation })}
          />
        </>
      }
      footnote={`POST /orders → 202 Accepted at 0.1 s; the payment result is decided at ${RESULT_AT} s. Tall marks: HTTP requests (red: failed offline). Band: an open connection or held request. Dot: a WebSocket message (hollow red: fired while disconnected). Diamond: a push notification.`}
    >
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-3 block w-full" role="img" aria-label={`Timeline. ${r.caption}`}>
        <line x1={X0} x2={X1} y1={Y_CHANNEL} y2={Y_CHANNEL} className="stroke-border" />
        {r.spans.map((s, i) =>
          s.kind === "open" ? (
            <rect key={i} x={x(s.from)} y={Y_CHANNEL - 3} width={x(s.to) - x(s.from)} height={6} rx={3} className="fill-flow-primary/15 stroke-flow-primary/40" strokeWidth={0.5} />
          ) : (
            <g key={i}>
              <rect
                x={x(s.from)}
                y={Y_STATE - 8}
                width={x(s.to) - x(s.from)}
                height={H - 20}
                className={s.kind === "background" ? "fill-muted-foreground/10" : "fill-flow-failure/10"}
              />
              <text x={x(s.from) + 3} y={Y_STATE} className="fill-muted-foreground font-mono text-[8px]">
                {s.kind === "background" ? "app in background" : "offline"}
              </text>
            </g>
          ),
        )}
        <line x1={x(RESULT_AT)} x2={x(RESULT_AT)} y1={Y_STATE + 6} y2={H - 14} className="stroke-flow-side" strokeDasharray="2 2" />
        <text x={x(RESULT_AT) + 2} y={H - 4} className="fill-flow-side font-mono text-[8px]">
          result decided
        </text>
        {r.marks.map((m, i) => (
          <MarkGlyph key={i} m={m} />
        ))}
        {r.learnedAt !== null && (
          <g>
            <line x1={x(r.learnedAt)} x2={x(r.learnedAt)} y1={Y_STATE + 6} y2={H - 14} className="stroke-flow-success" strokeWidth={1.5} />
            <text x={Math.min(x(r.learnedAt) + 2, X1 - 52)} y={Y_CHANNEL + 22} className="fill-flow-success font-mono text-[8px]">
              user knows
            </text>
          </g>
        )}
      </svg>
      <div className="flex justify-between font-mono text-[9px] text-muted-foreground">
        <span>0 s</span>
        <span>16 s</span>
        <span>{HORIZON} s</span>
      </div>

      <div className="mt-2 grid grid-cols-3 gap-2">
        <div className={cn("rounded-lg border px-2 py-1.5", TONE[r.tone])}>
          <p className="text-[10px] leading-3 text-muted-foreground">User knows at</p>
          <p className="mt-0.5 font-mono text-sm tabular-nums">{r.learnedAt === null ? "never" : secs(r.learnedAt)}</p>
        </div>
        <div className="rounded-lg border px-2 py-1.5">
          <p className="text-[10px] leading-3 text-muted-foreground">Requests</p>
          <p className="mt-0.5 font-mono text-sm tabular-nums">{r.requests}</p>
        </div>
        <div className="rounded-lg border px-2 py-1.5">
          <p className="text-[10px] leading-3 text-muted-foreground">Via</p>
          <p className="mt-0.5 text-xs leading-4">{r.via}</p>
        </div>
      </div>

      <p className="mt-3 min-h-[6rem] text-sm leading-5 text-pretty" aria-live="polite">
        {r.caption}
      </p>
    </SimFrame>
  );
}

function MarkGlyph({ m }: { m: Mark }) {
  const cx = x(m.at);
  switch (m.kind) {
    case "request":
      return <rect x={cx - 1.5} y={Y_CHANNEL - 8} width={3} height={16} className="fill-flow-primary" />;
    case "failed":
      return <rect x={cx - 1.5} y={Y_CHANNEL - 8} width={3} height={16} className="fill-flow-failure" />;
    case "message":
      return <circle cx={cx} cy={Y_CHANNEL} r={3.5} className="fill-flow-primary" />;
    case "missed":
      return <circle cx={cx} cy={Y_CHANNEL} r={3.5} className="fill-background stroke-flow-failure" strokeWidth={1.25} />;
    case "push":
      return <rect x={cx - 3.5} y={Y_CHANNEL - 3.5} width={7} height={7} transform={`rotate(45 ${cx} ${Y_CHANNEL})`} className="fill-flow-side" />;
  }
}

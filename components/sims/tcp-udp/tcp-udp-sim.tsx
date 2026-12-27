"use client";

import { useId, useRef } from "react";
import { Pause, Play, RotateCcw, Shuffle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { singleValue } from "@/components/ui/slider-value";
import { Legend } from "@/components/viz/legend";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { useReducedMotion } from "@/hooks/use-reduced-motion";
import { useSimClock } from "@/hooks/use-sim-clock";
import { useStopOnLeave } from "@/hooks/use-stop-on-leave";
import {
  RTT_OPTIONS,
  SEGMENTS,
  cwndAt,
  heldAt,
  isLost,
  simulateTcp,
  simulateUdp,
  type Scenario,
  type TcpRun,
  type UdpRun,
} from "@/lib/sim/tcp-udp";
import { cn } from "@/lib/utils";
import { useTcpUdp } from "./store";

const CHART_H = 76;
const ms = (t: number) => `${Math.round(t).toLocaleString("en")} ms`;
const columns = { gridTemplateColumns: `repeat(${SEGMENTS}, minmax(0, 1fr))` };

/** One column per packet: how long it took to reach the app, split into getting there and waiting in the buffer. */
function DeliveryChart({
  title,
  summary,
  bars,
  scale,
  cursor,
  live,
}: {
  title: string;
  summary: React.ReactNode;
  bars: { lowEnd: number | null; top: number | null; resent: boolean; deadline: number; late: boolean; missing: boolean; missingAt: number }[];
  scale: number;
  cursor: number | null;
  live: boolean;
}) {
  const pct = (t: number) => `${(Math.min(t, scale) / scale) * 100}%`;
  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-x-2 text-xs">
        <span className="font-mono font-medium">{title}</span>
        <span className="text-muted-foreground">{summary}</span>
      </div>
      <div className="relative mt-1 grid gap-px border-b" style={{ ...columns, height: CHART_H }} aria-hidden>
        {bars.map((b, i) => {
          const now = cursor ?? Infinity;
          const arrived = b.lowEnd !== null && b.lowEnd <= now;
          const lowTop = arrived ? b.lowEnd! : 0;
          const top = b.top === null ? null : Math.min(b.top, now);
          return (
            <div key={i} className="relative">
              {arrived && (
                <span
                  className={cn("absolute inset-x-0 bottom-0 rounded-t-[1px]", b.resent ? "bg-flow-failure/75" : "bg-flow-primary/70")}
                  style={{ height: pct(lowTop) }}
                />
              )}
              {arrived && top !== null && top > lowTop && (
                <span className="absolute inset-x-0 bg-flow-side/80" style={{ bottom: pct(lowTop), height: `calc(${pct(top)} - ${pct(lowTop)})` }} />
              )}
              {live && <span className="absolute -inset-x-px h-px bg-foreground/70" style={{ bottom: pct(b.deadline) }} />}
              {live && b.late && (b.top ?? 0) <= now && <span className="absolute inset-x-0 top-0 h-0.5 bg-flow-failure" />}
              {b.missing && b.missingAt <= now && (
                <span className="absolute inset-x-0 bottom-0 text-center font-mono text-[9px] leading-none font-bold text-flow-failure">×</span>
              )}
            </div>
          );
        })}
        {cursor !== null && <span className="pointer-events-none absolute inset-x-0 h-px bg-foreground" style={{ bottom: pct(cursor) }} />}
      </div>
    </div>
  );
}

function tcpBars(run: TcpRun) {
  return run.segments.map((s) => ({
    lowEnd: s.firstArrival,
    top: s.deliveredAt,
    resent: s.attempts > 1,
    deadline: s.deadline,
    late: s.late,
    missing: false,
    missingAt: 0,
  }));
}

function udpBars(run: UdpRun, oneWay: number) {
  return run.segments.map((s) => ({
    lowEnd: s.deliveredAt,
    top: s.deliveredAt,
    resent: false,
    deadline: s.deadline,
    late: s.late,
    missing: s.deliveredAt === null,
    missingAt: s.sentAt + oneWay,
  }));
}

/** The congestion window over TCP's run, as a step line, with the replay cursor. */
function CwndLine({ run, end, cursor }: { run: TcpRun; end: number; cursor: number | null }) {
  const W = 300;
  const H = 30;
  const max = Math.max(...run.cwnd.map((c) => c.cwnd), 1);
  const x = (t: number) => (Math.min(t, end) / end) * W;
  const y = (c: number) => H - (c / max) * (H - 2) - 1;
  let d = "";
  run.cwnd.forEach((c, i) => {
    d += i === 0 ? `M${x(c.t)},${y(c.cwnd)}` : `H${x(c.t)}V${y(c.cwnd)}`;
  });
  d += `H${x(run.completionMs)}`;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="h-7 w-full" aria-hidden>
      <path d={d} fill="none" stroke="var(--flow-primary)" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
      {cursor !== null && <line x1={x(cursor)} x2={x(cursor)} y1={0} y2={H} stroke="var(--foreground)" strokeWidth={1} vectorEffect="non-scaling-stroke" />}
    </svg>
  );
}

/**
 * The same numbered stream over the same lossy link, once over TCP and once over UDP: when each
 * packet reaches the app, TCP's handshake, retransmissions, held segments and congestion window.
 */
export function TcpUdpSim() {
  const { state, dispatch, simRef } = useTcpUdp();
  const reduced = useReducedMotion();
  const lossId = useId();
  const timeId = useId();

  const params = { rttMs: state.rttMs, lossPct: state.lossPct, seed: state.seed, drops: state.drops, scenario: state.scenario };
  // Both runs are a few hundred events; recomputing per frame is cheap.
  const tcp = simulateTcp(params);
  const udp = simulateUdp(params);
  const live = state.scenario === "live";
  const end = Math.max(tcp.completionMs, udp.completionMs) + 10;
  const scale = Math.max(end, ...(live ? tcp.segments.map((s) => s.deadline) : [0]));
  const cursor = state.cursor;
  const now = cursor ?? end;

  const lastFrame = useRef<number | null>(null);
  useSimClock(
    (frameMs) => {
      const prev = lastFrame.current;
      lastFrame.current = frameMs;
      if (prev !== null) dispatch({ type: "tick", dtMs: frameMs - prev, end });
    },
    { running: state.playing, target: simRef },
  );
  useStopOnLeave({
    running: state.playing,
    stop: () => dispatch({ type: "pause" }),
    resume: () => {
      lastFrame.current = null;
      dispatch({ type: "play", end });
    },
  });

  const held = heldAt(tcp, now);
  const event = [...tcp.events].reverse().find((e) => e.t <= now) ?? tcp.events[0];
  const keyEvent = [...tcp.events].reverse().find((e) => e.kind === "retransmit" || e.kind === "timeout");
  const caption = cursor === null ? (keyEvent ?? event) : event;
  const udpGot = udp.segments.filter((s) => s.deliveredAt !== null).length;

  const tcpSummary = (
    <>
      setup {ms(tcp.handshakeMs)} · done {ms(tcp.completionMs)} · {tcp.retransmissions} resent
      {live && (
        <>
          {" "}
          · <span className={cn(tcp.lateCount > 0 && "text-flow-failure")}>{tcp.lateCount} late</span>
        </>
      )}
    </>
  );
  const udpSummary = (
    <>
      setup 0 ms · {udpGot > 0 ? `last at ${ms(udp.completionMs)}` : "nothing arrived"} ·{" "}
      <span className={cn(udp.lost > 0 && "text-flow-failure")}>{udp.lost} missing</span>
    </>
  );

  return (
    <SimFrame
      ref={simRef}
      label="Same stream, same lossy link"
      meta={live ? "live video" : "file transfer"}
      controls={
        <>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="icon-sm"
              aria-label={state.playing ? "Pause replay" : "Replay over time"}
              onClick={() => {
                if (state.playing) dispatch({ type: "pause" });
                else if (reduced) dispatch({ type: "seek", cursor: null });
                else {
                  lastFrame.current = null;
                  dispatch({ type: "play", end });
                }
              }}
            >
              {state.playing ? <Pause aria-hidden /> : <Play aria-hidden />}
            </Button>
            <span id={timeId} className="sr-only">
              Replay time, milliseconds
            </span>
            <Slider
              aria-labelledby={timeId}
              className="min-w-16 flex-1"
              min={0}
              max={Math.ceil(end)}
              step={1}
              value={Math.round(now)}
              onValueChange={(v) => {
                const t = singleValue(v);
                dispatch({ type: "seek", cursor: t >= Math.ceil(end) ? null : t });
              }}
            />
            <span className="w-16 shrink-0 text-right font-mono text-xs tabular-nums" aria-hidden>
              {ms(now)}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <label htmlFor={lossId} className="text-xs font-medium">
              Random loss
            </label>
            <Slider
              id={lossId}
              aria-label="Random packet loss, percent"
              className="min-w-16 flex-1"
              min={0}
              max={25}
              step={1}
              value={state.lossPct}
              onValueChange={(v) => dispatch({ type: "set", lossPct: singleValue(v) })}
            />
            <span className="w-8 font-mono text-xs tabular-nums" aria-hidden>
              {state.lossPct}%
            </span>
            <span className="flex">
              <Button variant="ghost" size="icon-sm" aria-label="New random loss pattern" title="New random loss pattern" onClick={() => dispatch({ type: "reshuffle" })}>
                <Shuffle aria-hidden />
              </Button>
              <Button variant="ghost" size="icon-sm" aria-label="No loss: clear drops and random loss" title="No loss" onClick={() => dispatch({ type: "clearDrops" })}>
                <RotateCcw aria-hidden />
              </Button>
            </span>
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-3">
            <OptionPicker
              label="Round trip"
              options={RTT_OPTIONS.map((r) => ({ value: String(r), label: `${r} ms` }))}
              value={String(state.rttMs)}
              onChange={(v) => dispatch({ type: "set", rttMs: Number(v) })}
            />
            <OptionPicker
              label="The app"
              options={[
                { value: "file", label: "File" },
                { value: "live", label: "Live video" },
              ]}
              value={state.scenario}
              onChange={(v) => dispatch({ type: "set", scenario: v as Scenario })}
            />
          </div>
        </>
      }
      footnote={
        live
          ? "One frame every 40 ms (25 fps). The black tick is each frame’s play-out deadline: its one-way trip plus a 60 ms jitter buffer (illustrative); a red top marks a late frame. Packets take 4 ms each to send (illustrative); the link never reorders and ACKs are never lost."
          : "The whole file is ready at once. Packets take 4 ms each to send (illustrative); the link never reorders and ACKs are never lost. TCP: simplified Reno, initial window 10, RTO per RFC 6298 (1 s minimum)."
      }
    >
      <div className="mt-3">
        <p className="text-xs font-medium">Packets 1–{SEGMENTS}: click one to drop its first send</p>
        <div className="mt-1 grid grid-cols-12 gap-0.5">
          {Array.from({ length: SEGMENTS }, (_, i) => {
            const lost = isLost(state, i, 0);
            return (
              <button
                key={i}
                type="button"
                aria-pressed={lost}
                aria-label={`Packet ${i + 1}: ${lost ? "dropped" : "delivered"} on its first send`}
                onClick={() => dispatch({ type: "toggleDrop", seq: i })}
                className={cn(
                  "h-6 rounded-sm border font-mono text-[10px] tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  lost ? "border-flow-failure bg-flow-failure/15 text-flow-failure line-through" : "hover:bg-muted",
                )}
              >
                {i + 1}
              </button>
            );
          })}
        </div>
      </div>

      <div className="mt-3 space-y-2.5">
        <DeliveryChart title="TCP" summary={tcpSummary} bars={tcpBars(tcp)} scale={scale} cursor={cursor} live={live} />
        <DeliveryChart title="UDP" summary={udpSummary} bars={udpBars(udp, state.rttMs / 2)} scale={scale} cursor={cursor} live={live} />
        <p className="text-[10px] text-muted-foreground">Bar height: when that packet reached the app (top = {ms(scale)}).</p>
      </div>

      <div className="mt-2">
        <div className="flex flex-wrap justify-between gap-x-2 text-xs">
          <span>
            TCP congestion window: <span className="font-mono tabular-nums">{cwndAt(tcp, now)}</span> segments
          </span>
          <span className="text-muted-foreground">
            buffer holds <span className={cn("font-mono", held.length > 0 && "text-flow-side")}>{held.length}</span>
          </span>
        </div>
        <CwndLine run={tcp} end={end} cursor={cursor} />
      </div>

      <p className="mt-1 min-h-[2.5rem] text-xs text-pretty" aria-live="polite">
        <span className="font-mono text-muted-foreground">TCP {ms(caption.t)}:</span> {caption.text}
      </p>

      <Legend
        className="mt-1"
        items={[
          { label: "arrived first try", colour: "var(--flow-primary)", shape: "square" },
          { label: "needed a resend", colour: "var(--flow-failure)", shape: "square" },
          { label: "held for an earlier gap", colour: "var(--flow-side)", shape: "square" },
        ]}
      />
    </SimFrame>
  );
}

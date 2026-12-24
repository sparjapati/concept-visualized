"use client";

import { useRef } from "react";
import { Pause, Play, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Legend } from "@/components/viz/legend";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { useSimClock } from "@/hooks/use-sim-clock";
import { useStopOnLeave } from "@/hooks/use-stop-on-leave";
import {
  BYTES,
  CLIENT_COUNTS,
  LONG_POLL_TIMEOUTS_MS,
  ONE_WAY_MS,
  PATTERNS,
  POLL_INTERVALS_MS,
  PROXY_IDLE_TIMEOUT_MS,
  RUN_MS,
  SSE_HEARTBEAT_MS,
  TECHNIQUES,
  WS_PING_MS,
  statsAt,
  type Lane,
  type Pattern,
  type ResponseKind,
  type RtConfig,
  type RtStats,
  type Technique,
  type Trace,
} from "@/lib/sim/real-time-updates";
import { cn } from "@/lib/utils";
import { useUpdates } from "./store";

const TECHNIQUE_LABELS: Record<Technique, string> = {
  "short-poll": "Poll",
  "long-poll": "Long poll",
  sse: "SSE",
  websocket: "WebSocket",
  webhook: "Webhook",
};
const PATTERN_LABELS: Record<Pattern, string> = { steady: "Steady", bursty: "Bursty", rare: "Rare" };
const PATTERN_HINT: Record<Pattern, string> = {
  steady: "an event every 2 s",
  bursty: "6 events 40 ms apart, now and then",
  rare: "3 events in 2 minutes, one 65 s gap",
};

const KIND_FILL: Record<ResponseKind, string> = {
  data: "var(--flow-success)",
  empty: "var(--muted-foreground)",
  "proxy-timeout": "var(--flow-failure)",
};

const secs = (ms: number) => `${ms / 1000} s`;
const fmtMs = (ms: number | null) => (ms === null ? "–" : ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`);
const fmtBytes = (b: number) => (b < 1000 ? `${b} B` : b < 1000 * 1000 ? `${(b / 1000).toFixed(1)} kB` : `${(b / 1000 / 1000).toFixed(1)} MB`);
const fmtCount = (n: number) => n.toLocaleString("en-US");

/** A server publishing events, delivered to clients by the technique the reader picks. */
export function UpdatesSim() {
  const { state, dispatch, simRef } = useUpdates();
  const { config, trace, now, running } = state;
  const lastFrame = useRef<number | null>(null);
  const stats = statsAt(trace, now);

  useSimClock(
    (frameMs) => {
      const prev = lastFrame.current;
      lastFrame.current = frameMs;
      if (prev !== null) dispatch({ type: "tick", dtMs: frameMs - prev });
    },
    { running, target: simRef },
  );

  useStopOnLeave({
    running,
    stop: () => dispatch({ type: "setRunning", on: false }),
    resume: () => dispatch({ type: "setRunning", on: true }),
  });

  const set = (patch: Partial<RtConfig>) => dispatch({ type: "set", patch });
  const webhook = config.technique === "webhook";

  const controls = (
    <>
      <OptionPicker
        label="Technique"
        options={TECHNIQUES.map((t) => ({ value: t, label: TECHNIQUE_LABELS[t] }))}
        value={config.technique}
        onChange={(technique) => set({ technique })}
      />
      <OptionPicker
        label={`Server publishes: ${PATTERN_HINT[config.pattern]}`}
        options={PATTERNS.map((p) => ({ value: p, label: PATTERN_LABELS[p] }))}
        value={config.pattern}
        onChange={(pattern) => set({ pattern })}
      />
      <div className="flex flex-wrap items-start gap-x-6 gap-y-4">
        <Parameter config={config} set={set} />
        <OptionPicker
          label={webhook ? "Endpoints" : "Clients"}
          options={CLIENT_COUNTS.map((n) => ({ value: String(n), label: fmtCount(n) }))}
          value={String(config.clients)}
          onChange={(v) => set({ clients: Number(v) })}
        />
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2">
        <Button variant="outline" size="sm" onClick={() => dispatch({ type: "setRunning", on: !running })}>
          {running ? <Pause aria-hidden /> : <Play aria-hidden />}
          {running ? "Pause" : now >= RUN_MS ? "Replay" : "Play"}
        </Button>
        <Button variant="ghost" size="icon-sm" aria-label="Reset" onClick={() => dispatch({ type: "reset" })}>
          <RotateCcw aria-hidden />
        </Button>
      </div>
    </>
  );

  return (
    <SimFrame
      ref={simRef}
      label="Getting events to clients"
      meta={`t = ${(now / 1000).toFixed(0)} / ${RUN_MS / 1000} s`}
      controls={controls}
      footnote={`Illustrative: ${ONE_WAY_MS} ms each way; headers ${BYTES.requestHeaders} B per request, ${BYTES.responseHeaders} B per response, ${BYTES.webhookRequestHeaders} B per webhook POST; ${BYTES.payload} B events. SSE and WebSocket framing is counted exactly. The proxy cuts requests idle for ${secs(PROXY_IDLE_TIMEOUT_MS)}. Runs at 4×; leaving the tab pauses it.`}
    >
      <Timeline trace={trace} now={now} />
      <Caption config={config} stats={stats} />
      <dl className="mt-2 grid grid-cols-4 gap-1.5 text-center">
        <Stat label="requests" value={fmtCount(stats.requests)} />
        <Stat label="empty" value={fmtCount(stats.empty)} tone={stats.proxyTimeouts > 0 ? "failure" : stats.empty > 0 ? "side" : undefined} />
        <Stat label="delivered" value={fmtCount(stats.delivered)} tone={stats.delivered > 0 ? "success" : undefined} />
        <Stat label="held open" value={fmtCount(stats.heldOpen)} />
        <Stat label="avg delay" value={fmtMs(stats.avgLatencyMs)} />
        <Stat label="max delay" value={fmtMs(stats.maxLatencyMs)} />
        <Stat label="overhead" value={fmtBytes(stats.overheadBytes)} />
        <Stat label="payload" value={fmtBytes(stats.payloadBytes)} />
      </dl>
      <Legend
        className="mt-2"
        items={[
          { label: "event published", colour: "var(--flow-primary)", shape: "dot" },
          { label: "answer with data", colour: KIND_FILL.data, shape: "square" },
          { label: "empty answer", colour: KIND_FILL.empty, shape: "square" },
          { label: "504 from the proxy", colour: KIND_FILL["proxy-timeout"], shape: "square" },
          { label: "held open", colour: "color-mix(in oklab, var(--flow-primary) 30%, transparent)", shape: "square" },
        ]}
      />
    </SimFrame>
  );
}

/** The one setting that belongs to the chosen technique, or what it does on its own. */
function Parameter({ config, set }: { config: RtConfig; set: (patch: Partial<RtConfig>) => void }) {
  if (config.technique === "short-poll") {
    return (
      <OptionPicker
        label="Poll every"
        options={POLL_INTERVALS_MS.map((ms) => ({ value: String(ms), label: secs(ms) }))}
        value={String(config.pollIntervalMs)}
        onChange={(v) => set({ pollIntervalMs: Number(v) })}
      />
    );
  }
  if (config.technique === "long-poll") {
    return (
      <OptionPicker
        label="Server holds up to"
        options={LONG_POLL_TIMEOUTS_MS.map((ms) => ({ value: String(ms), label: secs(ms) }))}
        value={String(config.longPollTimeoutMs)}
        onChange={(v) => set({ longPollTimeoutMs: Number(v) })}
      />
    );
  }
  const text: Record<"sse" | "websocket" | "webhook", string> = {
    sse: `One GET, then a stream. Heartbeat: a comment line every ${secs(SSE_HEARTBEAT_MS)}.`,
    websocket: `One upgrade GET, then frames. Heartbeat: a ping every ${secs(WS_PING_MS)}.`,
    webhook: "One POST per event to each registered endpoint (a server, not a browser).",
  };
  return <p className="max-w-[13rem] text-xs leading-5 text-muted-foreground">{text[config.technique]}</p>;
}

/** What the numbers mean right now, in words; announced politely. */
function Caption({ config, stats: s }: { config: RtConfig; stats: RtStats }) {
  const n = config.clients;
  const per = n > 1 ? ` across ${fmtCount(n)} clients` : "";
  let text: React.ReactNode;
  switch (config.technique) {
    case "short-poll":
      text = (
        <>
          Every client asks every {secs(config.pollIntervalMs)} whether anything happened or not: {fmtCount(s.empty)} of{" "}
          {fmtCount(s.requests)} answers were empty{per}. An event waits for the next poll, so latency is up to the interval.
        </>
      );
      break;
    case "long-poll":
      text = (
        <>
          The server holds each request until an event or {secs(config.longPollTimeoutMs)} pass, then the client asks again.{" "}
          {s.proxyTimeouts > 0 ? (
            <>
              <strong className="text-flow-failure">{fmtCount(s.proxyTimeouts)} held request(s) hit the proxy’s 60 s idle timeout</strong>{" "}
              and came back as 504s.
            </>
          ) : (
            <>Events published between an answer and the next request wait for it, and arrive batched.</>
          )}
        </>
      );
      break;
    case "sse":
      text = (
        <>
          One request{per === "" ? "" : " per client"} opened a stream that stays open; each event is pushed the moment it’s
          published. The server holds {fmtCount(s.heldOpen)} open connection{s.heldOpen === 1 ? "" : "s"} to do it.
        </>
      );
      break;
    case "websocket":
      text = (
        <>
          Same latency as SSE for server-to-client news, with 2-byte frame headers instead of text lines, and the client could
          send on the same connection. The server holds {fmtCount(s.heldOpen)} open connection{s.heldOpen === 1 ? "" : "s"}.
        </>
      );
      break;
    case "webhook":
      text = (
        <>
          No one waits: the server sends an HTTP POST to each endpoint per event, {fmtCount(s.requests)} so far. Nothing is held
          open, but every event pays a full request’s headers, and the receiver must be a reachable server.
        </>
      );
      break;
  }
  return (
    <p className="mt-2 min-h-[5rem] rounded-lg bg-muted px-2.5 py-2 text-xs leading-5" aria-live="polite">
      {text}
    </p>
  );
}

const TW = 340;
const LEFT = 52;
const RIGHT = 6;
const TOP_ROW = 10;
const LANE_H = 20;
const LANE_TOP = 22;

/** The whole run so far: when the server published, and what the first few clients' requests did. */
function Timeline({ trace, now }: { trace: Trace; now: number }) {
  const x = (t: number) => LEFT + (Math.min(t, RUN_MS) / RUN_MS) * (TW - LEFT - RIGHT);
  const lanes = trace.lanes;
  const height = LANE_TOP + lanes.length * LANE_H + 12;
  const who = trace.config.technique === "webhook" ? "endpoint" : "client";
  const published = trace.events.filter((e) => e <= now);
  return (
    <svg
      viewBox={`0 0 ${TW} ${height}`}
      className="mt-3 block w-full rounded-md bg-muted/40"
      role="img"
      aria-label={`Timeline of the run so far: ${published.length} events published; the first ${lanes.length} ${who}s' requests and deliveries.`}
    >
      <text x={4} y={TOP_ROW + 3} className="fill-muted-foreground font-mono text-[8px]">
        server
      </text>
      {published.map((e, i) => (
        <circle key={i} cx={x(e)} cy={TOP_ROW} r={2.2} fill="var(--flow-primary)" />
      ))}
      {lanes.map((lane, i) => (
        <LaneRow key={i} lane={lane} y={LANE_TOP + i * LANE_H} now={now} label={`${who} ${i + 1}`} x={x} />
      ))}
      <line x1={x(now)} x2={x(now)} y1={2} y2={height - 10} className="stroke-foreground/40" strokeWidth={0.6} />
      <text x={LEFT} y={height - 2} className="fill-muted-foreground font-mono text-[7.5px]">
        0 s
      </text>
      <text x={TW - RIGHT} y={height - 2} textAnchor="end" className="fill-muted-foreground font-mono text-[7.5px]">
        {RUN_MS / 1000} s
      </text>
    </svg>
  );
}

function LaneRow({ lane, y, now, label, x }: { lane: Lane; y: number; now: number; label: string; x: (t: number) => number }) {
  const mid = y + LANE_H / 2 - 2;
  return (
    <g>
      <text x={4} y={mid + 3} className="fill-muted-foreground font-mono text-[7.5px]">
        {label}
      </text>
      <line x1={x(0)} x2={x(RUN_MS)} y1={mid} y2={mid} className="stroke-border" strokeWidth={0.5} />
      {lane.held
        .filter((h) => h.from <= now)
        .map((h, i) => (
          <rect
            key={`h${i}`}
            x={x(h.from)}
            y={mid - 4}
            width={Math.max(0.6, x(Math.min(h.to, now)) - x(h.from))}
            height={8}
            rx={1.5}
            fill="var(--flow-primary)"
            opacity={0.28}
          />
        ))}
      {lane.requests
        .filter((r) => r.sentAt <= now)
        .map((r, i) => {
          const answered = r.receivedAt <= now;
          return (
            <g key={`r${i}`}>
              <line x1={x(r.sentAt)} x2={x(r.sentAt)} y1={mid - 6} y2={mid + 6} className="stroke-muted-foreground" strokeWidth={0.5} />
              {answered && <rect x={x(r.receivedAt) - 1} y={mid - 6} width={2} height={12} fill={KIND_FILL[r.kind]} />}
            </g>
          );
        })}
      {lane.deliveries
        .filter((d) => d.receivedAt <= now)
        .map((d, i) => (
          <circle key={`d${i}`} cx={x(d.receivedAt)} cy={mid + 7.5} r={1.4} fill="var(--flow-success)" />
        ))}
    </g>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: "failure" | "side" | "success" }) {
  return (
    <div className="rounded-lg border px-1 py-1">
      <dt className="font-mono text-[10px] tracking-wider text-muted-foreground uppercase">{label}</dt>
      <dd
        className={cn(
          "font-mono text-sm tabular-nums",
          tone === "failure" && "text-flow-failure",
          tone === "side" && "text-flow-side",
          tone === "success" && "text-flow-success",
        )}
      >
        {value}
      </dd>
    </div>
  );
}

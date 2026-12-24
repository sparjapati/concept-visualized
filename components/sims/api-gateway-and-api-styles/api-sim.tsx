"use client";

import { useRef } from "react";
import { Pause, Play, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Legend } from "@/components/viz/legend";
import { OptionPicker } from "@/components/viz/option-picker";
import { entityColour } from "@/components/viz/palette";
import { SimFrame } from "@/components/viz/sim-frame";
import { useSimClock } from "@/hooks/use-sim-clock";
import { useStopOnLeave } from "@/hooks/use-stop-on-leave";
import {
  AXIS_MS,
  MAX_MOBILE_BYTES,
  NET,
  SERVICES,
    explain,
  overFetchShare,
  segmentProgress,
  type ApiConfig,
  type ApiResult,
  type Path,
  type RequestKind,
  type Row,
  type Segment,
  type SegmentKind,
  type ServiceId,
  type Style,
  type Tone,
} from "@/lib/sim/api-gateway-and-api-styles";
import { cn } from "@/lib/utils";
import { useApi } from "./store";

const PATH_LABELS: Record<Path, string> = { direct: "Direct", gateway: "Gateway", bff: "BFF" };
const STYLE_LABELS: Record<Style, string> = { rest: "REST", graphql: "GraphQL", grpc: "gRPC" };
const REQUEST_LABELS: Record<RequestKind, string> = { ok: "Valid", badToken: "Bad token", overLimit: "Over limit" };

const serviceColour = (s: ServiceId) => entityColour(SERVICES.indexOf(s));

const TONE_TEXT: Record<Tone, string> = {
  neutral: "text-foreground",
  success: "text-flow-success",
  failure: "text-flow-failure",
  side: "text-flow-side",
};

function segmentStyle(kind: SegmentKind, service: ServiceId | null): React.CSSProperties {
  switch (kind) {
    case "net":
      return { backgroundColor: "color-mix(in oklab, var(--flow-primary) 45%, transparent)" };
    case "hop":
      return { backgroundColor: "var(--flow-primary)" };
    case "edge":
    case "compose":
      return { backgroundColor: "var(--flow-side)" };
    case "auth":
      return { backgroundColor: "color-mix(in oklab, var(--flow-side) 60%, transparent)" };
    case "parse":
      return { backgroundColor: "var(--muted-foreground)" };
    case "service":
      return { backgroundColor: service ? serviceColour(service) : "var(--muted-foreground)" };
    case "wait":
      return { border: "1px dashed var(--border)" };
    case "reject":
      return { backgroundColor: "var(--flow-failure)" };
  }
}

const pct = (ms: number) => `${(ms / AXIS_MS) * 100}%`;

/** A phone loading one order screen from four services: the waterfall, the bytes and the edge checks. */
export function ApiSim() {
  const { state, dispatch, simRef } = useApi();
  const { config, result, t, running } = state;
  const lastFrame = useRef<number | null>(null);
  const done = t >= result.totalMs;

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

  const set = (patch: Partial<ApiConfig>) => dispatch({ type: "set", patch });

  const controls = (
    <div className="flex flex-wrap items-end gap-x-5 gap-y-2">
      <OptionPicker
        label="Path"
        options={(Object.keys(PATH_LABELS) as Path[]).map((p) => ({ value: p, label: PATH_LABELS[p] }))}
        value={config.path}
        onChange={(path) => set({ path })}
      />
      <OptionPicker
        label="API style"
        options={(Object.keys(STYLE_LABELS) as Style[]).map((s) => ({ value: s, label: STYLE_LABELS[s] }))}
        value={config.style}
        onChange={(style) => set({ style })}
      />
      <OptionPicker
        label="Request"
        options={(Object.keys(REQUEST_LABELS) as RequestKind[]).map((r) => ({ value: r, label: REQUEST_LABELS[r] }))}
        value={config.request}
        onChange={(request) => set({ request })}
      />
    </div>
  );

  const meta = (
    <span className="flex items-center gap-1">
      <span className="mr-1 tabular-nums">{Math.round(t)} ms</span>
      <Button variant="outline" size="sm" onClick={() => dispatch({ type: "setRunning", on: !running })}>
        {running ? <Pause aria-hidden /> : <Play aria-hidden />}
        {running ? "Pause" : done ? "Replay" : "Play"}
      </Button>
      <Button variant="ghost" size="icon-sm" aria-label="Reset" onClick={() => dispatch({ type: "reset" })}>
        <RotateCcw aria-hidden />
      </Button>
    </span>
  );

  return (
    <SimFrame
      ref={simRef}
      label="Order screen"
      meta={meta}
      controls={controls}
      footnote={
        <>
          <Legend
            items={[
              { label: "mobile network", colour: "color-mix(in oklab, var(--flow-primary) 45%, transparent)", shape: "square" },
              { label: "data-centre hop", colour: "var(--flow-primary)", shape: "square" },
              { label: "token / limit check", colour: "var(--flow-side)", shape: "square" },
              { label: "service work", colour: entityColour(0), shape: "square" },
              { label: "rejected", colour: "var(--flow-failure)", shape: "square" },
            ]}
          />
          <p className="mt-1.5">
            Illustrative: {NET.mobileRttMs} ms mobile RTT, 1 Mbit/s, {NET.hopRttMs} ms in the data centre, warm connections, protobuf ½ of JSON.
          </p>
        </>
      }
    >
      <Topology path={config.path} />
      <Waterfall result={result} t={t} />
      <Bytes result={result} done={done} />
      <Caption result={result} done={done} />
      <Stats result={result} done={done} />
    </SimFrame>
  );
}

/** The hops a request crosses for the chosen path. */
function Topology({ path }: { path: Path }) {
  const middle = path === "direct" ? null : path === "gateway" ? "Gateway" : "Gateway + BFF";
  return (
    <p className="mt-3 flex flex-wrap items-center gap-x-1.5 gap-y-1 font-mono text-[10px]" aria-label="Request path">
      <span className="rounded border px-1.5 leading-5">Phone</span>
      <span className="text-muted-foreground">→ {NET.mobileRttMs} ms →</span>
      {middle && (
        <>
          <span className="rounded border border-flow-side px-1.5 leading-5 text-flow-side">{middle}</span>
          <span className="text-muted-foreground">→ {NET.hopRttMs} ms →</span>
        </>
      )}
      <span className="rounded border px-1.5 leading-5">{SERVICES.length} services</span>
    </p>
  );
}

/** Every call on a shared time axis, drawn up to the playhead. */
function Waterfall({ result, t }: { result: ApiResult; t: number }) {
  const ticks = Array.from({ length: AXIS_MS / 100 + 1 }, (_, i) => i * 100);
  return (
    <div className="mt-3">
      <div className="flex items-end gap-1.5">
        <div className="w-[7.5rem] shrink-0 font-mono text-[10px] text-muted-foreground">
          {result.config.path === "bff" ? "phone → BFF → service" : "phone → service"}
        </div>
        <div className="relative h-3.5 min-w-0 flex-1 font-mono text-[9px] text-muted-foreground">
          {ticks.map((ms) => (
            <span
              key={ms}
              className="absolute bottom-0"
              style={{ left: pct(ms), transform: ms === 0 ? undefined : ms === AXIS_MS ? "translateX(-100%)" : "translateX(-50%)" }}
            >
              {ms}
            </span>
          ))}
        </div>
        <div className="w-7 shrink-0" />
      </div>
      <ol className="mt-1 space-y-1" aria-label="Calls">
        {result.rows.map((row) => (
          <WaterfallRow key={`${row.caller}-${row.key}`} row={row} t={t} />
        ))}
      </ol>
    </div>
  );
}

function WaterfallRow({ row, t }: { row: Row; t: number }) {
  const finished = t >= row.end;
  const status = row.status === 200 ? "200" : String(row.status);
  return (
    <li
      className="flex items-center gap-1.5"
      aria-label={`${row.label}: ${Math.round(row.start)} to ${Math.round(row.end)} ms, status ${status}`}
    >
      <div className={cn("flex w-[7.5rem] shrink-0 items-start gap-1 font-mono text-[10px] leading-3 break-all", row.caller === "bff" && "pl-2")}>
        <span
          aria-hidden
          className="mt-[1px] size-2 shrink-0 rounded-[2px]"
          style={{ backgroundColor: row.service ? serviceColour(row.service) : "var(--flow-side)" }}
        />
        <span className={cn(row.caller === "bff" && "text-muted-foreground")}>
          {row.caller === "bff" && "↳ "}
          {row.label}
        </span>
      </div>
      <div className="relative h-3.5 min-w-0 flex-1 overflow-hidden rounded-sm bg-muted/50">
        {row.segments.map((s, i) => (
          <SegmentBar key={i} s={s} t={t} service={row.service} />
        ))}
        {t > 0 && t < AXIS_MS && <span aria-hidden className="absolute inset-y-0 w-px bg-foreground/40" style={{ left: pct(t) }} />}
      </div>
      <div
        className={cn(
          "w-7 shrink-0 text-right font-mono text-[10px] tabular-nums",
          !finished && "invisible",
          row.status === 200 ? "text-flow-success" : "text-flow-failure",
        )}
      >
        {status}
      </div>
    </li>
  );
}

function SegmentBar({ s, t, service }: { s: Segment; t: number; service: ServiceId | null }) {
  const p = segmentProgress(s, t);
  if (p === 0) return null;
  return (
    <span
      aria-hidden
      className="absolute inset-y-0.5 rounded-[2px]"
      style={{ left: pct(s.start), width: pct((s.end - s.start) * p), ...segmentStyle(s.kind, service) }}
    />
  );
}

/** Bytes over the mobile network against the bytes the screen renders. */
function Bytes({ result, done }: { result: ApiResult; done: boolean }) {
  const share = overFetchShare(result);
  return (
    <div className="mt-3 space-y-1">
      <p className="flex flex-wrap gap-x-2 font-mono text-[10px] text-muted-foreground">
        <span>to phone {kb(result.mobileBytes)}</span>
        {result.usedBytes > 0 ? <span className="text-flow-success">{kb(result.usedBytes)} shown</span> : <span className="text-flow-failure">error body only</span>}
        {done && share > 0.05 && <span className={share > 0.5 ? "text-flow-side" : undefined}>{Math.round(share * 100)}% unused</span>}
        {result.internalBytes > 0 && <span className="ml-auto">inside {kb(result.internalBytes)}</span>}
      </p>
      <div className="relative h-2.5 overflow-hidden rounded-sm bg-muted/50" aria-hidden>
        <span
          className="absolute inset-y-0 left-0 rounded-sm motion-safe:transition-[width] motion-safe:duration-500"
          style={{
            width: done ? `${(result.mobileBytes / MAX_MOBILE_BYTES) * 100}%` : "0%",
            backgroundColor: result.usedBytes > 0 ? "color-mix(in oklab, var(--flow-side) 45%, transparent)" : "var(--flow-failure)",
          }}
        />
        {result.usedBytes > 0 && (
          <span
            className="absolute inset-y-0 left-0 rounded-sm bg-flow-success motion-safe:transition-[width] motion-safe:duration-500"
            style={{ width: done ? `${(result.usedBytes / MAX_MOBILE_BYTES) * 100}%` : "0%" }}
          />
        )}
      </div>
    </div>
  );
}

const kb = (bytes: number) => (bytes >= 1000 ? `${(bytes / 1000).toFixed(1)} KB` : `${bytes} B`);

function Caption({ result, done }: { result: ApiResult; done: boolean }) {
  const { tone, text } = explain(result);
  return (
    <p className="mt-2 min-h-[4.5rem] rounded-lg bg-muted px-2.5 py-1.5 text-xs leading-5" aria-live="polite">
      {done ? <span className={TONE_TEXT[tone]}>{text}</span> : <span className="text-muted-foreground">Loading the order screen…</span>}
    </p>
  );
}

function Stats({ result, done }: { result: ApiResult; done: boolean }) {
  const v = (n: number | string) => (done ? n : "–");
  return (
    <dl className="mt-2 grid grid-cols-4 gap-1.5 text-center">
      <Stat label="screen" value={v(`${Math.round(result.totalMs)}ms`)} tone={done && result.status !== 200 ? "failure" : undefined} />
      <Stat label="phone reqs" value={v(result.clientRequests)} tone={done && result.clientRequests > 1 ? "side" : undefined} />
      <Stat label="waves" value={v(result.clientWaves)} tone={done && result.clientWaves > 1 ? "side" : undefined} />
      <Stat label="status" value={v(result.status)} tone={done ? (result.status === 200 ? "success" : "failure") : undefined} />
      <Stat label="svc calls" value={v(result.backendCalls)} tone={done && result.status !== 200 && result.backendCalls > 0 ? "failure" : undefined} />
      <Stat label="jwt checks" value={v(result.tokenChecks)} />
      <Stat label="checked by" value={v(result.tokenCheckedBy === "gateway" ? "edge" : "each svc")} />
      <Stat label="limit" value={v(result.limitEnforced ? "on" : "none")} tone={done && !result.limitEnforced ? "failure" : undefined} />
    </dl>
  );
}

function Stat({ label, value, tone }: { label: string; value: number | string; tone?: "failure" | "side" | "success" }) {
  return (
    <div className="rounded-lg border px-1 py-0.5">
      <dt className="font-mono text-[9px] tracking-wider text-muted-foreground uppercase">{label}</dt>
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

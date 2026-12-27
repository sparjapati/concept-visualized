"use client";

import { useId, useRef } from "react";
import { Pause, Play, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { singleValue } from "@/components/ui/slider-value";
import { Legend } from "@/components/viz/legend";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { useSimClock } from "@/hooks/use-sim-clock";
import { useStopOnLeave } from "@/hooks/use-stop-on-leave";
import {
  CHECKPOINT_AT,
  CRASH_AT,
  DELAYS,
  END,
  LATENESSES,
  SIZES,
  batchWindows,
  simulate,
  type EventStatus,
  type WindowView,
} from "@/lib/sim/stream-processing";
import { cn } from "@/lib/utils";
import { initialStreamState, useStream } from "./store";

/** Replay speed: simulated seconds per real second (before the site-wide speed setting). */
const RATE = 4;

const W = 360;
const H = 226;
const L = 30;
const R = 8;
const T = 8;
const B = 24;
const PW = W - L - R;
const PH = H - T - B;
const x = (t: number) => L + (Math.max(0, Math.min(END, t)) / END) * PW;
const y = (t: number) => T + (Math.max(0, Math.min(END, t)) / END) * PH;

const STATUS_COLOUR: Record<EventStatus, string> = {
  onTime: "var(--flow-success)",
  late: "var(--flow-side)",
  misplaced: "var(--flow-side)",
  dropped: "var(--flow-failure)",
  side: "var(--flow-failure)",
};
const STATUS_LABEL: Record<EventStatus, string> = {
  onTime: "counted on time",
  late: "late, result updated",
  misplaced: "counted in the window it arrived in, not the one it happened in",
  dropped: "too late, dropped",
  side: "too late, sent to the side output",
};

/** Windowed counts over a stream of taps, with event time, watermarks and late data. */
export function StreamSim() {
  const { state: s, dispatch, simRef } = useStream();
  const lastFrame = useRef<number | null>(null);
  const timeId = useId();
  const snap = simulate(s, s.now);
  const eventTime = s.domain === "event";
  const session = s.windowType === "session";

  useSimClock(
    (frameMs) => {
      const prev = lastFrame.current;
      lastFrame.current = frameMs;
      if (prev === null) return;
      const next = Math.min(END, s.now + ((frameMs - prev) / 1000) * RATE);
      dispatch(next >= END ? { now: END, playing: false } : { now: next });
    },
    { running: s.playing, target: simRef },
  );

  useStopOnLeave({
    running: s.playing,
    stop: () => dispatch({ playing: false }),
    resume: () => {
      lastFrame.current = null;
      dispatch({ playing: true });
    },
  });

  const togglePlay = () => {
    lastFrame.current = null;
    if (s.playing) dispatch({ playing: false });
    else dispatch({ playing: true, now: s.now >= END ? 0 : s.now });
  };

  const wmPath = snap.wmHistory
    .map((h, i) => {
      const nextAt = snap.wmHistory[i + 1]?.at ?? s.now;
      return `${i === 0 ? "M" : "L"}${x(h.wm)},${y(h.at)} L${x(h.wm)},${y(nextAt)}`;
    })
    .join(" ");
  const replayed = new Set(snap.crash?.replayed ?? []);
  const counted = snap.events.filter((e) => e.status !== "dropped" && e.status !== "side").length;
  const lateUpdates = snap.windows.reduce((n, w) => n + w.firings.filter((f) => f.late).length, 0);
  const batchReady = s.now >= END;

  const controls = (
    <>
      <div className="flex items-center gap-2">
        <Button variant="outline" size="sm" onClick={togglePlay}>
          {s.playing ? <Pause aria-hidden /> : <Play aria-hidden />}
          {s.playing ? "Pause" : "Play"}
        </Button>
        <Button variant="ghost" size="icon-sm" aria-label="Reset settings" onClick={() => dispatch(initialStreamState())}>
          <RotateCcw aria-hidden />
        </Button>
        <span id={timeId} className="sr-only">
          Processing time, seconds
        </span>
        <Slider
          aria-labelledby={timeId}
          className="min-w-16 flex-1"
          min={0}
          max={END}
          step={1}
          value={Math.round(s.now)}
          onValueChange={(v) => dispatch({ now: singleValue(v), playing: false })}
        />
      </div>
      <div className="grid grid-cols-2 gap-x-3 gap-y-3">
        <OptionPicker
          label="Group by"
          value={s.domain}
          onChange={(domain) => dispatch({ domain })}
          options={[
            { value: "event", label: "Event time" },
            { value: "processing", label: "Arrival" },
          ]}
        />
        <OptionPicker
          label={session ? "Session gap (s)" : `Size (s)${s.windowType === "sliding" ? ", slide = ½" : ""}`}
          value={String(s.size)}
          onChange={(v) => dispatch({ size: Number(v) })}
          options={SIZES[s.windowType].map((n) => ({ value: String(n), label: String(n) }))}
        />
        <div className="col-span-2">
          <OptionPicker
            label="Window"
            value={s.windowType}
            onChange={(windowType) => dispatch({ windowType })}
            options={[
              { value: "tumbling", label: "Tumbling" },
              { value: "sliding", label: "Sliding" },
              { value: "session", label: "Session" },
            ]}
          />
        </div>
        <OptionPicker
          label="Watermark delay (s)"
          value={String(s.delay)}
          disabled={!eventTime}
          onChange={(v) => dispatch({ delay: Number(v) })}
          options={DELAYS.map((n) => ({ value: String(n), label: String(n) }))}
        />
        <OptionPicker
          label="Allowed lateness (s)"
          value={String(s.lateness)}
          disabled={!eventTime}
          onChange={(v) => dispatch({ lateness: Number(v) })}
          options={LATENESSES.map((n) => ({ value: String(n), label: String(n) }))}
        />
        <OptionPicker
          label="Later than that"
          value={s.lateAction}
          disabled={!eventTime}
          onChange={(lateAction) => dispatch({ lateAction })}
          options={[
            { value: "drop", label: "Drop" },
            { value: "side", label: "Side output" },
          ]}
        />
        <label className="flex items-end gap-2 pb-1 text-xs font-medium">
          <input type="checkbox" className="accent-flow-failure" checked={s.crash} onChange={(e) => dispatch({ crash: e.target.checked })} />
          Crash at {CRASH_AT}s (checkpoint every 10s)
        </label>
      </div>
    </>
  );

  return (
    <SimFrame
      ref={simRef}
      label="Windowed tap count"
      meta={
        <>
          t = {Math.round(s.now)}s{snap.watermark !== null && <> · watermark {snap.watermark}s</>}
        </>
      }
      controls={controls}
      footnote={
        <>
          Illustrative data: 22 taps from one app user. Each dot sits at the time the tap happened (across) and the time it reached
          the job (down). Watermark = largest event time seen − delay; a window fires once it passes the window’s end. Chips read
          [start,end) count @first result → late update · the batch job’s count, ready once it runs at {END}s.
        </>
      }
    >
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-3 w-full" role="img" aria-label={`Taps plotted by event time and arrival time at t = ${Math.round(s.now)}s`}>
        {snap.windows.map((w, i) =>
          eventTime ? (
            <rect key={`${w.start}-${w.end}`} x={x(w.start)} y={T} width={x(w.end) - x(w.start)} height={PH} fill="currentColor" opacity={i % 2 ? 0.1 : 0.05} />
          ) : (
            <rect key={`${w.start}-${w.end}`} x={L} y={y(w.start)} width={PW} height={y(w.end) - y(w.start)} fill="currentColor" opacity={i % 2 ? 0.1 : 0.05} />
          ),
        )}
        <line x1={x(0)} y1={y(0)} x2={x(END)} y2={y(END)} stroke="var(--muted-foreground)" strokeDasharray="2 3" strokeWidth={1} />
        {s.crash && s.now >= CRASH_AT && (
          <g fontSize={9}>
            <line x1={L} x2={W - R} y1={y(CHECKPOINT_AT)} y2={y(CHECKPOINT_AT)} stroke="var(--flow-primary)" strokeDasharray="4 3" />
            <line x1={L} x2={W - R} y1={y(CRASH_AT)} y2={y(CRASH_AT)} stroke="var(--flow-failure)" strokeDasharray="4 3" />
            <text x={W - R - 2} y={y(CHECKPOINT_AT) - 2} textAnchor="end" fill="var(--flow-primary)">checkpoint</text>
            <text x={W - R - 2} y={y(CRASH_AT) + 9} textAnchor="end" fill="var(--flow-failure)">crash</text>
          </g>
        )}
        {eventTime && wmPath && <path d={wmPath} fill="none" stroke="var(--flow-primary)" strokeWidth={2} />}
        <line x1={L} x2={W - R} y1={y(s.now)} y2={y(s.now)} stroke="currentColor" opacity={0.4} />
        {snap.events.map((e) => (
          <g key={e.id}>
            {replayed.has(e.id) && <circle cx={x(e.eventTime)} cy={y(e.arrival)} r={7} fill="none" stroke="var(--flow-failure)" strokeWidth={1.5} />}
            <circle
              cx={x(e.eventTime)}
              cy={y(e.arrival)}
              r={4}
              fill={e.status === "side" ? "var(--card)" : STATUS_COLOUR[e.status]}
              stroke={STATUS_COLOUR[e.status]}
              strokeWidth={e.status === "side" ? 2 : 0}
            >
              <title>{`Tap ${e.id}: happened at ${e.eventTime}s, arrived at ${e.arrival}s, ${STATUS_LABEL[e.status]}`}</title>
            </circle>
          </g>
        ))}
        <g fontSize={9} fill="var(--muted-foreground)">
          {[0, 20, 40, 60].map((t) => (
            <g key={t}>
              <text x={x(t)} y={H - B + 11} textAnchor="middle">{t}</text>
              <text x={L - 4} y={y(t) + 3} textAnchor="end">{t}</text>
            </g>
          ))}
          <text x={L + PW / 2} y={H - 2} textAnchor="middle">event time (s) →</text>
          <text x={9} y={T + PH / 2} textAnchor="middle" transform={`rotate(-90 9 ${T + PH / 2})`}>arrival (s) ↓</text>
        </g>
      </svg>
      <Legend
        className="mt-1"
        items={[
          { label: "on time", colour: STATUS_COLOUR.onTime },
          { label: eventTime ? "late, updated" : "wrong window", colour: STATUS_COLOUR.late },
          { label: "dropped", colour: STATUS_COLOUR.dropped },
          { label: "side output", colour: STATUS_COLOUR.side, shape: "ring" },
          ...(eventTime ? [{ label: "watermark", colour: "var(--flow-primary)", shape: "square" as const }] : []),
        ]}
      />
      <div aria-live="polite" className="mt-3 space-y-2 text-xs">
        <ul className="flex flex-wrap gap-1.5">
          {snap.windows.map((w) => (
            <WindowChip key={`${w.start}-${w.end}`} w={w} batchReady={batchReady} />
          ))}
          {snap.windows.length === 0 && <li className="text-muted-foreground">No taps have arrived yet.</li>}
        </ul>
        <p>
          {counted} counted · {lateUpdates} late update{lateUpdates === 1 ? "" : "s"} ·{" "}
          <span className={snap.dropped.length + snap.side.length ? "text-flow-failure" : ""}>
            {snap.dropped.length} dropped{snap.side.length ? ` · ${snap.side.length} in side output (tap ${snap.side.join(", ")})` : ""}
          </span>
        </p>
        {session && (
          <p className={cn(!batchReady && "text-muted-foreground")}>
            Batch sessions{batchReady ? "" : ` (ready at ${END}s)`}:{" "}
            {batchWindows("session", s.size)
              .map((b) => `[${b.start},${b.end}) ${b.count}`)
              .join(" · ")}
          </p>
        )}
        {snap.crash && (
          <p className="rounded-lg bg-flow-failure/10 p-2">
            Crashed at {CRASH_AT}s → restored state and source offset {snap.crash.offset} from the {snap.crash.checkpointAt}s checkpoint, re-read tap
            {snap.crash.replayed.length === 1 ? "" : "s"} {snap.crash.replayed.join(", ")}. Counts are the same as without the crash
            {snap.crash.reEmitted.length > 0
              ? `; the result for ${snap.crash.reEmitted.map((f) => `[${f.start},${f.end})`).join(", ")} is emitted a second time unless the sink is transactional.`
              : "; no results were emitted in between, so nothing is repeated."}
          </p>
        )}
      </div>
    </SimFrame>
  );
}

function WindowChip({ w, batchReady }: { w: WindowView; batchReady: boolean }) {
  const last = w.firings.at(-1);
  const differs = batchReady && w.batch !== null && last !== undefined && last.count !== w.batch;
  return (
    <li
      className={cn(
        "rounded-md border px-1.5 py-0.5 tabular-nums",
        last ? (differs ? "border-flow-side/60 bg-flow-side/10" : "border-flow-success/50 bg-flow-success/10") : "border-dashed",
      )}
    >
      <span className="font-mono">
        [{w.start},{w.end})
      </span>{" "}
      <strong>{last ? last.count : w.count}</strong>
      {last ? (
        <span className="text-muted-foreground">
          {" "}
          @{w.firings[0].at}
          {last.late && ` → ${last.at}`}
        </span>
      ) : (
        <span className="text-muted-foreground"> open</span>
      )}
      {w.merged > 0 && <span className="text-muted-foreground"> ⋈{w.merged}</span>}
      {w.batch !== null && <span className="text-muted-foreground"> · batch {batchReady ? w.batch : "…"}</span>}
    </li>
  );
}

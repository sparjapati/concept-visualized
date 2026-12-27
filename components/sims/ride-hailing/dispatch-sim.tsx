"use client";

import { useMemo, useRef } from "react";
import { Car, Pause, Play, RotateCcw, Users, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Legend } from "@/components/viz/legend";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { createSimStore } from "@/components/viz/sim-store";
import { useSimClock } from "@/hooks/use-sim-clock";
import { useStopOnLeave } from "@/hooks/use-stop-on-leave";
import {
  CRUISE_KMH, ETA_KMH, MAP_H, MAP_W, OFFER_TIMEOUT_S, RIDE_STATES, TIME_SCALE,
  initialRide, rideReducer, staleness,
  type ClaimMode, type DriverStatus, type Reply, type Ride, type RideState,
} from "@/lib/sim/ride-hailing";
import { cn } from "@/lib/utils";

const store = createSimStore("RideHailing", rideReducer, initialRide);
export const RideHailingProvider = store.Provider;
export const ShowRide = store.ShowMe;

/** SVG units per km. */
const S = 100;
const VW = MAP_W * S;
const VH = MAP_H * S;
const sx = (x: number) => x * S;
const sy = (y: number) => (MAP_H - y) * S;

const CELLS = [
  { value: "0.25", label: "250 m" },
  { value: "0.5", label: "500 m" },
  { value: "1", label: "1 km" },
] as const;
const INTERVALS = [
  { value: "1", label: "1 s" },
  { value: "4", label: "4 s" },
  { value: "10", label: "10 s" },
] as const;
const REPLIES = [
  { value: "accept", label: "Accept" },
  { value: "decline", label: "Decline" },
  { value: "ignore", label: "Ignore" },
] as const;
const CLAIMS = [
  { value: "atomic", label: "Atomic" },
  { value: "none", label: "None" },
] as const;

const STATUS_FILL: Record<DriverStatus, string> = {
  available: "fill-flow-success",
  offered: "fill-flow-side",
  arriving: "fill-flow-primary",
  onTrip: "fill-flow-primary",
};
const STATE_LABEL: Record<RideState, string> = {
  requested: "requested", offered: "offered", accepted: "accepted", arriving: "arriving",
  onTrip: "on trip", completed: "completed", cancelled: "cancelled",
};

function StateChips({ ride }: { ride: Ride }) {
  const states: RideState[] = ride.state === "cancelled" ? [...ride.visited] : RIDE_STATES;
  return (
    <ol className="flex min-w-0 flex-wrap items-center gap-x-0.5 gap-y-0.5 text-[0.6rem] leading-4" aria-label={`Ride ${ride.label} state machine`}>
      {states.map((st, i) => {
        const current = st === ride.state;
        const done = ride.visited.includes(st);
        return (
          <li key={st} className="flex items-center gap-0.5">
            {i > 0 && <span aria-hidden className="text-muted-foreground">→</span>}
            <span className={cn(
              "rounded px-0.5",
              current && st === "cancelled" && "bg-flow-failure/15 text-flow-failure",
              current && st === "completed" && "bg-flow-success/15 text-flow-success",
              current && st !== "cancelled" && st !== "completed" && "bg-flow-primary/15 font-medium text-flow-primary",
              !current && done && "text-foreground",
              !done && "text-muted-foreground/60",
            )} aria-current={current ? "step" : undefined}>
              {STATE_LABEL[st]}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function RideCard({ ride, now, onCancel }: { ride: Ride; now: number; onCancel: () => void }) {
  const sr = ride.search;
  const waited = (ride.matchedAt ?? now) - ride.requestedAt;
  const canCancel = ride.state !== "onTrip" && ride.state !== "completed" && ride.state !== "cancelled";
  const left = ride.offer ? Math.max(0, ride.offer.sentAt + OFFER_TIMEOUT_S - now) : 0;
  return (
    <div className="space-y-0.5 rounded-lg border px-2 py-1 text-xs">
      <div className="flex items-center gap-1.5">
        <span className="rounded bg-foreground px-1.5 font-mono text-[0.65rem] font-semibold text-background">{ride.label}</span>
        <StateChips ride={ride} />
        {canCancel && (
          <Button size="icon-xs" variant="ghost" className="ml-auto" onClick={onCancel} aria-label={`Cancel ride ${ride.label}`}>
            <X aria-hidden />
          </Button>
        )}
      </div>
      <p className="font-mono text-[0.65rem] leading-4 tabular-nums text-muted-foreground">
        {sr ? `${sr.cells.length} cells · ${sr.checked} checked · ` : ""}
        {sr && sr.candidates.length > 0 ? sr.candidates.map((c) => `D${c.id} ${c.etaMin.toFixed(1)}′`).join(" ") : "no candidates"}
        {` · ${ride.offers} offer${ride.offers === 1 ? "" : "s"}`}
        {ride.declines + ride.timeouts > 0 && ` · ${ride.declines + ride.timeouts} no`}
        {ride.claimFails > 0 && ` · ${ride.claimFails} claim failed`}
        {ride.conflicts > 0 && <span className="text-flow-failure"> · {ride.conflicts} double offer</span>}
        {ride.offer
          ? <> · <span className="text-flow-side">D{ride.offer.driverId}: {left.toFixed(0)} s left</span></>
          : <> · {ride.matchedAt !== null ? "matched" : "waiting"} {waited.toFixed(1)} s</>}
      </p>
    </div>
  );
}

/** A city of moving drivers, a grid index and a dispatcher: ring search, ETA ranking, offers and claims. */
export function DispatchSim() {
  const { state: s, dispatch, simRef } = store.useSim();
  const lastFrame = useRef<number | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  useSimClock((frameMs) => {
    const prev = lastFrame.current;
    lastFrame.current = frameMs;
    if (prev !== null) dispatch({ type: "tick", dtMs: frameMs - prev });
  }, { running: s.running, target: simRef });

  useStopOnLeave({
    running: s.running,
    stop: () => { lastFrame.current = null; dispatch({ type: "run", on: false }); },
    resume: () => dispatch({ type: "run", on: true }),
  });

  const c = s.config;
  const active = s.rides.some((r) => r.state !== "completed" && r.state !== "cancelled");
  const scanned = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of s.rides) for (const cell of r.search?.cells ?? []) {
      const key = `${cell.cx}:${cell.cy}`;
      map.set(key, Math.min(map.get(key) ?? 99, cell.ring));
    }
    return map;
  }, [s.rides]);
  const candidateIds = new Set(s.rides.flatMap((r) => (r.state === "offered" || r.state === "requested" ? r.queue.concat(r.offer ? [r.offer.driverId] : []) : [])));
  const stale = staleness(c.reportS);

  const lines = (n: number, size: number) => Array.from({ length: Math.ceil(n / size - 1e-9) - 1 }, (_, i) => (i + 1) * size);

  const placePin = (clientX: number, clientY: number) => {
    const box = svgRef.current?.getBoundingClientRect();
    if (!box) return;
    dispatch({ type: "pin", at: { x: ((clientX - box.left) / box.width) * MAP_W, y: MAP_H - ((clientY - box.top) / box.height) * MAP_H } });
  };
  const onKey = (e: React.KeyboardEvent) => {
    const d = { ArrowLeft: [-0.1, 0], ArrowRight: [0.1, 0], ArrowUp: [0, 0.1], ArrowDown: [0, -0.1] }[e.key];
    if (d) {
      e.preventDefault();
      dispatch({ type: "pin", at: { x: s.pin.x + d[0], y: s.pin.y + d[1] } });
    } else if (e.key === "Enter" && !active) {
      e.preventDefault();
      dispatch({ type: "request", rival: false });
    }
  };

  return (
    <SimFrame ref={simRef} label="Dispatch"
      meta={`${s.drivers.length} drivers · t = ${s.t.toFixed(0)} s`}
      controls={<>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={() => { lastFrame.current = null; dispatch({ type: "run", on: !s.running }); }}>
            {s.running ? <Pause aria-hidden /> : <Play aria-hidden />}{s.running ? "Pause" : "Play"}
          </Button>
          <Button size="sm" variant="outline" disabled={active} onClick={() => { lastFrame.current = null; dispatch({ type: "request", rival: false }); }}>
            <Car aria-hidden />Request
          </Button>
          <Button size="sm" variant="outline" disabled={active} onClick={() => { lastFrame.current = null; dispatch({ type: "request", rival: true }); }}>
            <Users aria-hidden />Two riders
          </Button>
          <Button size="icon-sm" variant="ghost" className="ml-auto" aria-label="Reset" title="Reset"
            onClick={() => { lastFrame.current = null; dispatch({ type: "reset" }); }}>
            <RotateCcw aria-hidden />
          </Button>
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-3">
          <OptionPicker label="Cell size" value={String(c.cellKm) as "0.25" | "0.5" | "1"} options={CELLS} disabled={active}
            onChange={(v) => dispatch({ type: "config", patch: { cellKm: Number(v) } })} />
          <OptionPicker label="Report every" value={String(c.reportS) as "1" | "4" | "10"} options={INTERVALS}
            onChange={(v) => dispatch({ type: "config", patch: { reportS: Number(v) } })} />
          <OptionPicker label="First driver will" value={c.firstReply} options={REPLIES} disabled={active}
            onChange={(firstReply: Reply) => dispatch({ type: "config", patch: { firstReply } })} />
          <OptionPicker label="Driver claim" value={c.claim} options={CLAIMS} disabled={active}
            onChange={(claim: ClaimMode) => dispatch({ type: "config", patch: { claim } })} />
        </div>
      </>}
      footnote={<>
        Click the map, or focus it and use the arrow keys and Enter. Square cells on a flat 4 × 2.5 km map; ETA = straight
        line at {ETA_KMH} km/h (real systems route on roads). Speeds, the {OFFER_TIMEOUT_S} s window and the fleet are
        illustrative; time runs {TIME_SCALE}× fast.
      </>}>
      <div className="mt-3 space-y-2">
        <svg ref={svgRef} viewBox={`0 0 ${VW} ${VH}`} tabIndex={0} role="img"
          aria-label={`City map: rider A at ${s.pin.x.toFixed(1)}, ${s.pin.y.toFixed(1)} km. Click or use arrow keys to move the rider; Enter requests a ride.`}
          onClick={(e) => placePin(e.clientX, e.clientY)} onKeyDown={onKey}
          className={cn("h-auto w-full rounded-lg border bg-muted/30 outline-none focus-visible:ring-3 focus-visible:ring-ring/50", !active && "cursor-crosshair")}>
          {[...scanned].map(([key, ring]) => {
            const [cx, cy] = key.split(":").map(Number);
            return (
              <rect key={key} x={sx(cx * c.cellKm)} y={sy((cy + 1) * c.cellKm)} width={c.cellKm * S} height={c.cellKm * S}
                className="fill-flow-primary" fillOpacity={ring === 0 ? 0.28 : Math.max(0.06, 0.2 - ring * 0.04)} />
            );
          })}
          {lines(MAP_W, c.cellKm).map((x) => <line key={`x${x}`} x1={sx(x)} x2={sx(x)} y1={0} y2={VH} className="stroke-border" />)}
          {lines(MAP_H, c.cellKm).map((y) => <line key={`y${y}`} x1={0} x2={VW} y1={sy(y)} y2={sy(y)} className="stroke-border" />)}

          {s.rides.map((r) => r.offer && (
            <line key={`o${r.id}`} x1={sx(r.rider.x)} y1={sy(r.rider.y)} x2={sx(s.drivers[r.offer.driverId].x)} y2={sy(s.drivers[r.offer.driverId].y)}
              className="stroke-flow-side" strokeWidth={2} />
          ))}
          {s.rides.map((r) => r.state === "offered" && r.queue.map((id) => (
            <line key={`q${r.id}-${id}`} x1={sx(r.rider.x)} y1={sy(r.rider.y)} x2={sx(s.drivers[id].rx)} y2={sy(s.drivers[id].ry)}
              className="stroke-muted-foreground/50" strokeDasharray="3 3" />
          )))}
          {s.rides.map((r) => r.driverId !== null && (r.state === "arriving" || r.state === "accepted" || r.state === "onTrip") && (
            <line key={`t${r.id}`} x1={sx(s.drivers[r.driverId].x)} y1={sy(s.drivers[r.driverId].y)}
              x2={sx(r.state === "onTrip" ? r.dest.x : r.rider.x)} y2={sy(r.state === "onTrip" ? r.dest.y : r.rider.y)}
              className="stroke-flow-primary/60" strokeDasharray="5 3" strokeWidth={1.5} />
          ))}

          {s.drivers.map((d) => (
            <circle key={`r${d.id}`} cx={sx(d.rx)} cy={sy(d.ry)} r={6} className="fill-none stroke-muted-foreground/70" strokeWidth={1} />
          ))}
          {s.drivers.map((d) => (
            <g key={d.id}>
              <circle cx={sx(d.x)} cy={sy(d.y)} r={4.5} className={cn(STATUS_FILL[d.status], "stroke-background")} strokeWidth={1} />
              {candidateIds.has(d.id) && (
                <text x={sx(Math.min(d.x, MAP_W - 0.3)) + 6} y={sy(Math.min(d.y, MAP_H - 0.15)) - 5} className="fill-foreground text-[10px] font-medium">D{d.id}</text>
              )}
            </g>
          ))}

          {s.rides.map((r) => (r.state === "onTrip" || r.state === "arriving") && (
            <g key={`d${r.id}`}>
              <rect x={sx(r.dest.x) - 5} y={sy(r.dest.y) - 5} width={10} height={10} className="fill-none stroke-foreground" strokeWidth={1.5} />
              <text x={sx(r.dest.x) + (r.dest.x > MAP_W - 0.7 ? -7 : 7)} y={sy(r.dest.y) + 4} textAnchor={r.dest.x > MAP_W - 0.7 ? "end" : "start"}
                className="fill-foreground text-[10px]">{r.label} drop-off</text>
            </g>
          ))}
          {(s.rides.length ? s.rides.filter((r) => r.state !== "onTrip" && r.state !== "completed").map((r) => ({ p: r.rider, label: r.label })) : [{ p: s.pin, label: "A" }])
            .concat(s.rides.length && !active ? [{ p: s.pin, label: "A" }] : [])
            .map(({ p, label }, i) => (
              <g key={`p${label}${i}`}>
                <circle cx={sx(p.x)} cy={sy(p.y)} r={8} className="fill-foreground" />
                <text x={sx(p.x)} y={sy(p.y) + 3.5} textAnchor="middle" className="fill-background text-[10px] font-bold">{label}</text>
              </g>
            ))}
        </svg>
        <Legend items={[
          { label: "available", colour: "var(--flow-success)" },
          { label: "offered", colour: "var(--flow-side)" },
          { label: "assigned", colour: "var(--flow-primary)" },
          { label: "last report", colour: "var(--muted-foreground)", shape: "ring" },
        ]} />

        <div className="space-y-1">
          {s.rides.length === 0
            ? <p className="text-xs text-muted-foreground">Place rider A and press Request. Indexed drivers may be up to {Math.round(stale.maxM)} m from where they last reported (every {c.reportS} s at {CRUISE_KMH} km/h).</p>
            : s.rides.map((r) => (
              <RideCard key={r.id} ride={r} now={s.t} onCancel={() => dispatch({ type: "cancel", rideId: r.id })} />
            ))}
        </div>
        <ul className="min-h-8 space-y-0 font-mono text-[0.65rem] leading-4 text-muted-foreground" aria-live="polite" aria-label="Dispatch log">
          {s.log.map((line, i) => <li key={`${i}-${line}`}>{line}</li>)}
        </ul>
      </div>
    </SimFrame>
  );
}

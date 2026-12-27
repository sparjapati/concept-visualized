"use client";

import { useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Legend } from "@/components/viz/legend";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { createSimStore } from "@/components/viz/sim-store";
import { useReducedMotion } from "@/hooks/use-reduced-motion";
import { useSimClock } from "@/hooks/use-sim-clock";
import { useStopOnLeave } from "@/hooks/use-stop-on-leave";
import { cn } from "@/lib/utils";
import {
  CELEB_STEPS,
  ORDINARY_FOLLOWERS,
  THRESHOLD_STEPS,
  WRITE_THROUGHPUT,
  bytes,
  compact,
  duration,
  fanOutReducer,
  followeeTiers,
  initialFanOut,
  postCost,
  readCost,
  visibleAfterSeconds,
  type FanOutState,
  type FollowerPick,
  type Poster,
  type Strategy,
} from "@/lib/sim/fan-out";

const store = createSimStore("FanOut", fanOutReducer, () => initialFanOut);
export const FanOutProvider = store.Provider;
export const ShowFanOut = store.ShowMe;

const PUSH = "var(--flow-primary)";
const PULL = "var(--flow-side)";
const LOG_MAX = Math.log10(CELEB_STEPS[CELEB_STEPS.length - 1]);

function StepSlider({ label, steps, value, onChange }: {
  label: string; steps: readonly number[]; value: number; onChange: (v: number) => void;
}) {
  const index = Math.max(0, steps.indexOf(value));
  return (
    <label className="block text-xs font-medium">
      {label} · <span className="font-mono">{compact(value)}</span>
      <input type="range" className="mt-1 block w-full accent-flow-primary" min={0} max={steps.length - 1} step={1}
        value={index} aria-valuetext={compact(value)} onChange={(e) => onChange(steps[Number(e.target.value)])} />
    </label>
  );
}

function Metric({ label, value, tone }: { label: string; value: string; tone?: "failure" | "success" }) {
  return (
    <div className="rounded-lg bg-muted px-2.5 py-1.5">
      <p className="text-[0.7rem] leading-4 text-muted-foreground">{label}</p>
      <p className={cn("font-mono text-sm", tone === "failure" && "text-flow-failure", tone === "success" && "text-flow-success")}>{value}</p>
    </div>
  );
}

export function FanOutSim() {
  const { state: s, dispatch, simRef } = store.useSim();
  const reduced = useReducedMotion();
  const lastFrame = useRef<number | null>(null);

  useSimClock((now) => {
    const prev = lastFrame.current;
    lastFrame.current = now;
    if (prev !== null) dispatch({ type: "advance", dtMs: now - prev });
  }, { running: s.playing, target: simRef });

  useEffect(() => {
    if (!s.playing) lastFrame.current = null;
    else if (reduced) dispatch({ type: "settle" });
  }, [s.playing, reduced, dispatch]);

  useStopOnLeave({
    running: s.playing,
    stop: () => dispatch({ type: "pause" }),
    resume: () => dispatch({ type: "resume" }),
    settle: () => dispatch({ type: "settle" }),
  });

  const configure = (patch: Partial<FanOutState>) => dispatch({ type: "configure", patch });
  const tiers = followeeTiers(s);
  const post = postCost(s);
  const read = readCost(s);
  const visibleAt = visibleAfterSeconds(s);
  const t = s.progress * post.drainSeconds;
  const visible = s.posted && (s.progress >= 1 || t >= visibleAt);
  const written = Math.round(s.progress * post.feedWrites);
  const posterTier = s.poster === "celebrity" ? "celebrity" : "friends";

  return (
    <SimFrame ref={simRef} label="Home timeline lab" meta={s.posted && post.pushed ? <>t = {duration(t)}</> : undefined}
      controls={<>
        <OptionPicker label="Fan-out strategy" value={s.strategy} onChange={(strategy: Strategy) => configure({ strategy })}
          options={[{ value: "write", label: "On write" }, { value: "read", label: "On read" }, { value: "hybrid", label: "Hybrid" }] as const} />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <OptionPicker label="Who posts" value={s.poster} onChange={(poster: Poster) => configure({ poster })}
            options={[{ value: "ordinary", label: "A friend" }, { value: "celebrity", label: "Celebrity" }] as const} />
          <OptionPicker label="Open follower’s timeline" value={s.follower} onChange={(follower: FollowerPick) => configure({ follower })}
            options={[{ value: "first", label: "First" }, { value: "middle", label: "Middle" }, { value: "last", label: "Last" }] as const} />
        </div>
        <StepSlider label="Celebrity followers" steps={CELEB_STEPS} value={s.celebFollowers} onChange={(celebFollowers) => configure({ celebFollowers })} />
        {s.strategy === "hybrid" && (
          <StepSlider label="Pull accounts with at least" steps={THRESHOLD_STEPS} value={s.threshold} onChange={(threshold) => configure({ threshold })} />
        )}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={s.skipInactive} onChange={(e) => configure({ skipInactive: e.target.checked })} />
            Skip inactive followers
          </label>
          <div className="ml-auto flex gap-2">
            <Button size="sm" onClick={() => dispatch({ type: "post" })}>{s.posted ? "Post again" : "Post"}</Button>
            {s.posted && post.pushed && s.progress < 1 && (
              <Button size="sm" variant="outline" onClick={() => dispatch({ type: s.playing ? "pause" : "resume" })}>
                {s.playing ? "Pause" : "Play"}
              </Button>
            )}
          </div>
        </div>
      </>}
      footnote={<>Illustrative: {compact(WRITE_THROUGHPUT)} feed writes/s, 50% of followers active, 20 entries per list per page. Entries ≈ 20 bytes × 3 replicas (Twitter, 2012).</>}>
      <div className="mt-3 space-y-3 text-sm">
        <div>
          <p className="mb-1 text-xs text-muted-foreground">The reader follows 200 accounts · ✎ marks the poster</p>
          <ul className="space-y-1">
            {tiers.map((tier) => (
              <li key={tier.id} className="grid grid-cols-[6.5rem_minmax(0,1fr)_2.5rem] items-center gap-2 text-xs">
                <span className={cn(tier.id === posterTier && "font-semibold")}>
                  {tier.label} ×{tier.count}{tier.id === posterTier && <><span aria-hidden> ✎</span><span className="sr-only"> (posting)</span></>}
                </span>
                <span className="h-2.5 rounded-full bg-muted" aria-hidden>
                  <span className="block h-full rounded-full transition-[width]"
                    style={{ width: `${(Math.log10(tier.followers) / LOG_MAX) * 100}%`, backgroundColor: tier.pulled ? PULL : PUSH }} />
                </span>
                <span className="text-right font-mono">{compact(tier.followers)}</span>
              </li>
            ))}
          </ul>
          <Legend className="mt-1.5" items={[
            { label: "pushed on write", colour: PUSH, shape: "square" },
            { label: "pulled on read", colour: PULL, shape: "square" },
          ]} />
        </div>

        <div aria-live="polite" className="rounded-xl border p-3">
          <p className="text-xs text-muted-foreground">
            {s.follower === "first" ? "First" : s.follower === "middle" ? "Middle" : "Last"} follower’s timeline
          </p>
          {!s.posted ? (
            <p className="mt-1 text-muted-foreground">Press Post to publish as {s.poster === "celebrity" ? `the celebrity (${compact(s.celebFollowers)} followers)` : `a friend (${ORDINARY_FOLLOWERS} followers)`}.</p>
          ) : visible ? (
            <p className="mt-1 text-flow-success">
              New post visible{post.pushed ? ` after ${duration(visibleAt)}, read from the precomputed feed` : ", merged in at read time"}.
            </p>
          ) : (
            <p className="mt-1 text-flow-side">Not in this feed yet: arrives at {duration(visibleAt)}.</p>
          )}
          {s.posted && post.pushed && (
            <div className="mt-2">
              <div className="relative h-2 rounded-full bg-muted" aria-hidden>
                <div className="h-full rounded-full bg-flow-primary" style={{ width: `${s.progress * 100}%` }} />
                <div className="absolute top-[-3px] h-3.5 w-0.5 bg-foreground"
                  style={{ left: `${Math.min(99.5, (visibleAt / post.drainSeconds) * 100)}%` }} />
              </div>
              <p className="mt-1 font-mono text-xs text-muted-foreground">{compact(written)} / {compact(post.feedWrites)} feeds written</p>
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          <Metric label="Feed writes per post" value={compact(post.feedWrites)} tone={post.feedWrites >= 1_000_000 ? "failure" : undefined} />
          <Metric label="Last follower sees it after" value={duration(post.drainSeconds)} tone={post.drainSeconds >= 10 ? "failure" : undefined} />
          <Metric label="Feed storage added" value={bytes(post.storageBytes)} />
          <Metric label="Lists read per timeline load" value={String(read.lists)} tone={read.lists >= 50 ? "failure" : undefined} />
          <Metric label="Merge comparisons per load" value={compact(read.comparisons)} />
          <Metric label="Read latency (illustrative)" value={`${read.latencyMs.toFixed(1)} ms`} tone={read.lists === 1 ? "success" : undefined} />
        </div>
      </div>
    </SimFrame>
  );
}

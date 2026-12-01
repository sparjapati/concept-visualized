"use client";

import { useId, useRef } from "react";
import { Pause, Play, Power, RotateCcw, SkipForward, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Legend } from "@/components/viz/legend";
import { SimFrame } from "@/components/viz/sim-frame";
import { useReducedMotion } from "@/hooks/use-reduced-motion";
import { useSimClock } from "@/hooks/use-sim-clock";
import { ESCALATE_AFTER, TRANSIENT_FAILURES, isTerminal, type SagaMode } from "@/lib/sim/saga";
import { PLAY_INTERVAL_MS, STEPS, compensationTarget, orderStatus, sagaStateLabel, type CompFaultChoice } from "./state";
import { useSaga } from "./store";
import { SagaLanes } from "./saga-lanes";

const FAIL_OPTIONS: { value: string; label: string }[] = [
  { value: "none", label: "None" },
  { value: "order", label: "Order" },
  { value: "inventory", label: "Stock" },
  { value: "payment", label: "Payment" },
  { value: "shipping", label: "Shipping" },
];

const FAULT_OPTIONS: { value: CompFaultChoice; label: string }[] = [
  { value: "none", label: "Works" },
  { value: "transient", label: `Fails ${TRANSIENT_FAILURES}×, then works` },
  { value: "persistent", label: "Keeps failing" },
];

/** One checkout saga, run step by step as orchestration or choreography. */
export function SagaSim() {
  const { state, dispatch, simRef } = useSaga();
  const { saga, mode } = state;
  const reducedMotion = useReducedMotion();
  const lastAdvance = useRef<number | null>(null);
  const failAtId = useId();
  const faultId = useId();
  const finished = isTerminal(saga);
  const target = compensationTarget(state.failAt);
  const targetStep = STEPS.find((s) => s.id === target);

  useSimClock(
    (now) => {
      if (reducedMotion) {
        dispatch({ type: "runToEnd" });
        return;
      }
      if (lastAdvance.current === null || now - lastAdvance.current >= PLAY_INTERVAL_MS) {
        lastAdvance.current = now;
        dispatch({ type: "next" });
      }
    },
    { running: state.playing, target: simRef },
  );

  const togglePlay = () => {
    if (state.playing) {
      dispatch({ type: "setPlaying", on: false });
      return;
    }
    lastAdvance.current = null;
    if (reducedMotion) dispatch({ type: "runToEnd" });
    else dispatch({ type: "setPlaying", on: true });
  };

  const controls = (
    <>
      <div className="space-y-1.5">
        <p className="text-xs font-medium" id={failAtId}>
          Fail at
        </p>
        <ToggleGroup
          aria-labelledby={failAtId}
          variant="outline"
          size="sm"
          className="flex-wrap"
          value={[state.failAt ?? "none"]}
          onValueChange={(value) => {
            const picked = value[0];
            if (picked) dispatch({ type: "setFailAt", failAt: picked === "none" ? null : picked });
          }}
        >
          {FAIL_OPTIONS.map((o) => (
            <ToggleGroupItem key={o.value} value={o.value}>
              {o.label}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>
      <div className="space-y-1.5">
        <p className="text-xs font-medium" id={faultId}>
          {targetStep ? (
            <>
              First compensation (<span className="text-flow-side">{targetStep.compensation}</span>)
            </>
          ) : (
            <span className="text-muted-foreground">First compensation (fail stock or payment to get one)</span>
          )}
        </p>
        <ToggleGroup
          aria-labelledby={faultId}
          variant="outline"
          size="sm"
          className="flex-wrap"
          disabled={!targetStep}
          value={[state.compFault]}
          onValueChange={(value) => {
            const picked = value[0] as CompFaultChoice | undefined;
            if (picked) dispatch({ type: "setCompFault", fault: picked });
          }}
        >
          {FAULT_OPTIONS.map((o) => (
            <ToggleGroupItem key={o.value} value={o.value}>
              {o.label}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <Button variant="ghost" size="icon-sm" aria-label="Reset" onClick={() => dispatch({ type: "reset" })}>
          <RotateCcw />
        </Button>
        <Button variant="outline" size="sm" onClick={togglePlay} aria-pressed={state.playing} disabled={finished || saga.crashed}>
          {state.playing ? <Pause aria-hidden /> : <Play aria-hidden />}
          {state.playing ? "Pause" : "Play"}
        </Button>
        <Button variant="outline" size="sm" onClick={() => dispatch({ type: "next" })} disabled={finished || saga.crashed}>
          <SkipForward aria-hidden />
          Next
        </Button>
        {mode === "orchestration" && (
          // One button that flips between crash and restart, so keyboard focus stays on it.
          <Button
            variant="outline"
            size="sm"
            className={
              saga.crashed
                ? "border-flow-success/50 text-flow-success hover:text-flow-success"
                : "border-flow-failure/40 text-flow-failure hover:text-flow-failure"
            }
            onClick={() => dispatch({ type: saga.crashed ? "recover" : "crash" })}
            disabled={finished}
          >
            {saga.crashed ? <Power aria-hidden /> : <Zap aria-hidden />}
            {saga.crashed ? "Restart orchestrator" : "Crash orchestrator"}
          </Button>
        )}
      </div>
    </>
  );

  return (
    <SimFrame
      ref={simRef}
      label="Checkout saga"
      meta="order 42"
      controls={controls}
      footnote={
        mode === "orchestration"
          ? `Each participant commits its own local transaction. Shipping is retriable: a failure there is a transient 503, retried until it works. A compensation that has failed ${ESCALATE_AFTER} times is escalated.`
          : "No coordinator: each service reacts to the events it hears. On a failure every service that did its part hears the same event and undoes its own work; the sim plays those reactions one at a time, but really they run independently, in no fixed order."
      }
    >
      <Tabs
        className="mt-3"
        value={mode}
        onValueChange={(value) => dispatch({ type: "setMode", mode: value as SagaMode })}
      >
        <TabsList className="w-full">
          <TabsTrigger value="orchestration">Orchestration</TabsTrigger>
          <TabsTrigger value="choreography">Choreography</TabsTrigger>
        </TabsList>
        {(["orchestration", "choreography"] as const).map((m) => (
          <TabsContent key={m} value={m}>
            <StatusLine />
            <SagaLanes state={state} />
          </TabsContent>
        ))}
      </Tabs>

      <Legend
        className="mt-3"
        items={[
          { label: "pending / in flight", colour: "var(--flow-primary)", shape: "square" },
          { label: "done", colour: "var(--flow-success)", shape: "square" },
          { label: "failed", colour: "var(--flow-failure)", shape: "square" },
          { label: "compensated", colour: "var(--flow-side)", shape: "square" },
        ]}
      />
    </SimFrame>
  );
}

/** Where the saga is: the orchestrator's persisted state (orchestration only) and the order's status. */
function StatusLine() {
  const { state } = useSaga();
  const { saga, mode } = state;
  const order = orderStatus(saga);
  return (
    <p className="mt-2 flex flex-wrap gap-x-3 gap-y-0.5 font-mono text-[0.7rem] text-muted-foreground">
      {mode === "orchestration" ? (
        <span>
          saga state: <span className={saga.crashed ? "text-flow-failure" : "text-foreground"}>{sagaStateLabel(saga)}</span>
          {saga.crashed && <span className="text-flow-failure"> (orchestrator down)</span>}
        </span>
      ) : (
        <span>no saga state stored anywhere</span>
      )}
      <span>
        order 42: <span className="text-foreground">{order}</span>
      </span>
    </p>
  );
}

"use client";

import { useId, useState } from "react";
import { Clock } from "lucide-react";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { FlowChain } from "@/components/viz/flow-chain";
import { SimFrame } from "@/components/viz/sim-frame";
import {
  TIMEOUT_REALITIES,
  TIMEOUT_RESPONSES,
  resolveTimeout,
  type TimeoutReality,
  type TimeoutResponse,
} from "@/lib/sim/saga";
import { cn } from "@/lib/utils";

const REALITIES: Record<TimeoutReality, string> = {
  "never-arrived": "The command never reached Payment Service. Nothing was charged.",
  "reply-lost": "Payment Service charged the card and committed, but the reply was lost or slow.",
  "still-processing": "Payment Service is still waiting on the card network and will charge in 3 more seconds.",
};

const RESPONSES: Record<TimeoutResponse, { label: string; detail: string }> = {
  "treat-as-failed": { label: "Treat it as failed", detail: "Cancel order 42 because the timeout fired." },
  "retry-same-key": {
    label: "Retry, same paymentId",
    detail:
      "Send ChargePayment again with the same paymentId p-42 as the idempotency key. If the charge already happened, Payment Service (and the gateway behind it) returns the original result instead of charging again.",
  },
  "query-status": {
    label: "Ask: GET /payments/p-42",
    detail:
      "Look the payment up by its key. If that can’t settle it, move the saga to PAYMENT_UNKNOWN and let a reconciliation job compare against the gateway’s settlement report later.",
  },
};

const WHY: Record<TimeoutResponse, Record<TimeoutReality, string>> = {
  "treat-as-failed": {
    "never-arrived": "Nothing was charged, so cancelling happens to be right, but only by luck.",
    "reply-lost": "A charged customer with a cancelled order: the worst outcome in e-commerce.",
    "still-processing": "The charge lands 3 s later: a charged customer with a cancelled order.",
  },
  "retry-same-key": {
    "never-arrived": "The retry is the first charge to arrive: charged once, and the saga carries on.",
    "reply-lost": "Payment Service recognises p-42 and returns the original result: still charged once.",
    "still-processing": "The duplicate carries the same key p-42, so it isn’t charged again: one charge.",
  },
  "query-status": {
    "never-arrived": "No payment p-42 found, so nothing has been charged yet: re-sending ChargePayment with the same p-42 is safe either way.",
    "reply-lost": "The lookup shows p-42 charged: carry on with the saga.",
    "still-processing": "The lookup can’t settle it yet: the saga waits in PAYMENT_UNKNOWN for reconciliation, instead of guessing.",
  },
};

/** The orchestrator's timeout looks the same in all three realities; what each response leads to. */
export function TimeoutAmbiguity() {
  const [response, setResponse] = useState<TimeoutResponse>("treat-as-failed");
  const labelId = useId();
  return (
    <SimFrame
      label="A timeout is not a failure"
      meta="ChargePayment · 5 s timeout"
      controls={
        <div className="space-y-2">
          <p id={labelId} className="text-xs font-medium">
            What the orchestrator does when the timeout fires
          </p>
          <ToggleGroup
            aria-labelledby={labelId}
            variant="outline"
            size="sm"
            className="flex-wrap"
            value={[response]}
            onValueChange={(value) => {
              const next = value[0] as TimeoutResponse | undefined;
              if (next) setResponse(next);
            }}
          >
            {TIMEOUT_RESPONSES.map((r) => (
              <ToggleGroupItem key={r} value={r}>
                {RESPONSES[r].label}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          <p className="text-sm leading-6 text-muted-foreground">{RESPONSES[response].detail}</p>
        </div>
      }
    >
      <p className="mt-3 text-sm">What the orchestrator sees, in every case:</p>
      <FlowChain
        className="mt-2"
        label="The orchestrator's view"
        steps={[
          { label: "ChargePayment", detail: "order 42, ₹999, p-42", tone: "primary" },
          { label: "… 5 s …", detail: "no reply", icon: Clock },
          { label: "Timeout", detail: "outcome unknown", tone: "side" },
        ]}
      />
      <ol className="mt-4 grid gap-3 md:grid-cols-3" aria-live="polite">
        {TIMEOUT_REALITIES.map((reality, i) => {
          const r = resolveTimeout(reality, response);
          // Cancelling on a guess is only right by luck, so it never gets the success colour.
          const lucky = response === "treat-as-failed";
          const tone = r.bad ? "failure" : lucky || r.order === "PAYMENT_UNKNOWN" ? "side" : "success";
          return (
            <li
              key={reality}
              className={cn(
                "space-y-2 rounded-xl border border-l-4 p-3 text-sm leading-6",
                tone === "failure" && "border-l-flow-failure",
                tone === "side" && "border-l-flow-side",
                tone === "success" && "border-l-flow-success",
              )}
            >
              <p className="font-mono text-xs tracking-wide text-muted-foreground uppercase">Reality {i + 1}</p>
              <p>{REALITIES[reality]}</p>
              <p className="font-mono text-xs">
                card charged {r.charges}× · order 42{" "}
                <span
                  className={cn(
                    tone === "failure" && "text-flow-failure",
                    tone === "side" && "text-flow-side",
                    tone === "success" && "text-flow-success",
                  )}
                >
                  {r.order}
                </span>
              </p>
              <p className="text-muted-foreground">{WHY[response][reality]}</p>
            </li>
          );
        })}
      </ol>
    </SimFrame>
  );
}

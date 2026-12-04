"use client";

import { useState } from "react";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { CRASH_POINTS, consumerCrash, type ConsumerOutcome, type ConsumerStep, type CrashPoint } from "@/lib/sim/dual-write";
import { cn } from "@/lib/utils";

const STEP_LABELS: Record<ConsumerStep, string> = {
  receive: "Receive from Kafka",
  begin: "BEGIN",
  inbox: "INSERT INTO inbox … ON CONFLICT DO NOTHING",
  work: "UPDATE stock SET reserved = reserved + 1",
  commit: "COMMIT",
  offset: "Commit the Kafka offset",
};

const CRASH_LABELS: Record<CrashPoint, string> = {
  receive: "After receive",
  inbox: "After the inbox insert",
  work: "After the work",
  commit: "After COMMIT",
  none: "No crash",
};

const VERDICT: Record<ConsumerOutcome["verdict"], { label: string; className: string }> = {
  once: { label: "Applied once", className: "border-flow-success/50 bg-flow-success/10" },
  lost: { label: "Lost: never applied", className: "border-flow-failure/50 bg-flow-failure/10" },
  twice: { label: "Applied twice", className: "border-flow-failure/50 bg-flow-failure/10" },
};

function explain(r: ConsumerOutcome, inbox: boolean): string {
  if (!r.redelivered) {
    return r.dbCommitted
      ? "Database and offset both committed: nothing more to do."
      : "The offset was committed before the database, so Kafka never redelivers, and the rolled-back work is gone for good. Commit offsets only after the DB commit.";
  }
  if (!r.dbCommitted) return "Nothing was committed, so Kafka redelivers and the message is processed from scratch.";
  return inbox
    ? "The work committed but the offset didn’t, so Kafka redelivers. The inbox insert finds the id, inserts zero rows, and the work is skipped. This is the case the inbox exists for."
    : "The work committed but the offset didn’t, so Kafka redelivers, and without an inbox the handler can’t tell: it reserves the stock again.";
}

/** A Kafka consumer crashing at any step, with the offset committed before or after the database, with or without an inbox. */
export function ConsumerCrash() {
  const [crashAfter, setCrashAfter] = useState<CrashPoint>("commit");
  const [offsetFirst, setOffsetFirst] = useState(false);
  const [inbox, setInbox] = useState(true);
  const r = consumerCrash({ crashAfter, offsetFirst, inbox });
  const crashIndex = r.sequence.map((s) => s.ran).lastIndexOf(true);

  return (
    <SimFrame
      label="Where the consumer crashes"
      meta={`${r.dbCommitted ? "DB committed" : "DB rolled back"} · offset ${r.offsetCommitted ? "committed" : "not committed"}`}
      controls={
        <>
          <OptionPicker
            label="Crash"
            options={CRASH_POINTS.map((p) => ({ value: p, label: CRASH_LABELS[p] }))}
            value={crashAfter}
            onChange={setCrashAfter}
          />
          <OptionPicker
            label="Offset committed"
            options={[
              { value: "after", label: "After the DB commit" },
              { value: "before", label: "Before it (auto-commit)" },
            ]}
            value={offsetFirst ? "before" : "after"}
            onChange={(v) => setOffsetFirst(v === "before")}
          />
          <OptionPicker
            label="Inbox"
            options={[
              { value: "on", label: "Inbox table" },
              { value: "off", label: "No inbox" },
            ]}
            value={inbox ? "on" : "off"}
            onChange={(v) => setInbox(v === "on")}
          />
        </>
      }
    >
      <ol className="mt-3 space-y-1 font-mono text-[11px] leading-4">
        {r.sequence.map((s, i) => (
          <li key={s.step} className={cn("flex items-center gap-2 rounded border px-2 py-1", s.ran ? "border-border" : "border-dashed text-muted-foreground line-through")}>
            <span className="w-4 shrink-0 text-right tabular-nums text-muted-foreground">{i + 1}</span>
            <span className="min-w-0 truncate">{STEP_LABELS[s.step]}</span>
            {i === crashIndex && crashAfter !== "none" && <span className="ml-auto shrink-0 text-flow-failure no-underline">crash</span>}
          </li>
        ))}
      </ol>

      <div className={cn("mt-3 rounded-lg border px-2.5 py-1.5 text-sm text-pretty", VERDICT[r.verdict].className)} aria-live="polite">
        <p className="font-medium">
          {VERDICT[r.verdict].label}
          {r.redelivered && <span className="font-normal text-muted-foreground"> · redelivered</span>}
        </p>
        <p className="mt-0.5">{explain(r, inbox)}</p>
      </div>
    </SimFrame>
  );
}

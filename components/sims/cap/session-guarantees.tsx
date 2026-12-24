"use client";

import { useState } from "react";
import { Switch } from "@/components/ui/switch";
import { FlowChain, type FlowStep } from "@/components/viz/flow-chain";
import { SimFrame } from "@/components/viz/sim-frame";

type Guarantee = { name: string; prevents: string; without: FlowStep[]; with: FlowStep[] };

const GUARANTEES: Guarantee[] = [
  {
    name: "Read-your-writes",
    prevents: "Saving your profile and being shown the old value",
    without: [
      { label: "Save name “Asha”", detail: "goes to the leader" },
      { label: "Reload", detail: "served by a lagging replica" },
      { label: "Shows the old name", tone: "failure" },
    ],
    with: [
      { label: "Save name “Asha”", detail: "goes to the leader" },
      { label: "Reload", detail: "read the leader for 5 s after a write" },
      { label: "Shows “Asha”", tone: "success" },
    ],
  },
  {
    name: "Monotonic reads",
    prevents: "A refresh where a comment you just saw disappears",
    without: [
      { label: "See the new comment", detail: "fresh replica" },
      { label: "Refresh", detail: "a staler replica answers" },
      { label: "The comment vanishes", tone: "failure" },
    ],
    with: [
      { label: "See the new comment", detail: "fresh replica" },
      { label: "Refresh", detail: "never older than what you saw" },
      { label: "The comment stays", tone: "success" },
    ],
  },
  {
    name: "Consistent prefix",
    prevents: "Seeing a reply before the message it answers",
    without: [
      { label: "“Lunch?” then “Sure!”", detail: "written in that order" },
      { label: "Replicated out of order" },
      { label: "“Sure!” shows first", tone: "failure" },
    ],
    with: [
      { label: "“Lunch?” then “Sure!”", detail: "written in that order" },
      { label: "Seen as a prefix of that order" },
      { label: "“Lunch?” shows first", tone: "success" },
    ],
  },
];

/** Three per-user guarantees (two of Terry et al.’s four, plus consistent prefix): the anomaly each one prevents, with and without it. */
export function SessionGuarantees() {
  const [on, setOn] = useState(false);
  return (
    <SimFrame
      label="Session guarantees"
      meta={
        <label className="flex items-center gap-2 font-sans text-xs text-foreground">
          With guarantees
          <Switch checked={on} onCheckedChange={setOn} />
        </label>
      }
    >
      <ul className="mt-3 space-y-3">
        {GUARANTEES.map((g) => (
          <li key={g.name} className="space-y-1.5">
            <p className="text-sm">
              <span className="font-medium">{g.name}</span>{" "}
              <span className="text-muted-foreground">prevents: {g.prevents.toLowerCase()}</span>
            </p>
            <FlowChain label={`${g.name}, ${on ? "with" : "without"} the guarantee`} steps={on ? g.with : g.without} />
          </li>
        ))}
      </ul>
    </SimFrame>
  );
}

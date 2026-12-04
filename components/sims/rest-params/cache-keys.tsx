"use client";

import { useState } from "react";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { KEY_POLICIES, keyGroups, type KeyPolicy } from "@/lib/sim/rest-params";
import { cn } from "@/lib/utils";

const POLICY_LABELS: Record<KeyPolicy, string> = { full: "Full URL", normalised: "Sorted, no utm_*", "ignore-query": "Ignore query" };

const CAPTIONS: Record<KeyPolicy, string> = {
  full: "Three spellings of the same list get three cache entries: a lower hit rate, but never a wrong answer.",
  normalised: "Sorting the parameters and dropping tracking ones merges the three spellings into one entry, while users 42 and 43 stay apart.",
  "ignore-query":
    "Everything collapses onto /users: user 43 is served user 42’s cached response. Safe only for URLs whose query never changes the content, and never when identity lives in the query.",
};

/** Five requests, and the cache entries a CDN makes of them under three key policies. */
export function CacheKeys() {
  const [policy, setPolicy] = useState<KeyPolicy>("full");
  const groups = keyGroups(policy);

  return (
    <SimFrame
      label="Cache keys"
      meta={`${groups.length} cache entr${groups.length === 1 ? "y" : "ies"}`}
      controls={<OptionPicker label="The CDN keys on" options={KEY_POLICIES.map((p) => ({ value: p, label: POLICY_LABELS[p] }))} value={policy} onChange={setPolicy} />}
    >
      <ul className="mt-3 space-y-1.5">
        {groups.map((g) => {
          const mixed = new Set(g.urls.map((u) => (u.includes("userId") ? u : "list"))).size > 1;
          return (
            <li key={g.key} className={cn("rounded-lg border px-2.5 py-1.5", mixed && "border-flow-failure/50 bg-flow-failure/10")}>
              <p className="font-mono text-[11px] font-medium break-all">{g.key}</p>
              <ul className="mt-0.5 space-y-0.5">
                {g.urls.map((u) => (
                  <li key={u} className="font-mono text-[10px] break-all text-muted-foreground">
                    ← {u}
                  </li>
                ))}
              </ul>
            </li>
          );
        })}
      </ul>
      <p className="mt-2 text-sm text-pretty" aria-live="polite">
        {CAPTIONS[policy]}
      </p>
    </SimFrame>
  );
}

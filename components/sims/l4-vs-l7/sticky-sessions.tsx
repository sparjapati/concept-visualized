"use client";

import { useState } from "react";
import { Bar } from "@/components/sims/load-balancing/bar";
import { OptionPicker } from "@/components/viz/option-picker";
import { entityColour } from "@/components/viz/palette";
import { SimFrame } from "@/components/viz/sim-frame";
import {
  OFFICE_USERS,
  STICKY_BACKENDS,
  STICKY_USERS,
  phoneAfterSwitch,
  stickyCounts,
  type StickyMode,
} from "@/lib/sim/l4-vs-l7";
import { cn } from "@/lib/utils";

/** Where users' sessions land with source-IP hashing (L4) or a balancer cookie (L7). */
export function StickySessions() {
  const [mode, setMode] = useState<StickyMode>("source-ip");
  const counts = stickyCounts(mode);
  const max = Math.max(...stickyCounts("source-ip"));
  const phone = phoneAfterSwitch(mode);
  const moved = phone.after !== phone.before;

  return (
    <SimFrame
      label="Sticky sessions"
      meta="users per backend"
      controls={
        <OptionPicker
          label="Affinity by"
          options={[
            { value: "source-ip", label: "Source-IP hash (L4)" },
            { value: "cookie", label: "Cookie (L7)" },
          ]}
          value={mode}
          onChange={setMode}
        />
      }
      footnote={`${OFFICE_USERS} users in one office share a single NAT address; ${STICKY_USERS.length - OFFICE_USERS - 1} work from home, each on their own; one is on a phone that moves from Wi-Fi to mobile data mid-session. Cookies are handed out in turn on each user’s first visit.`}
    >
      <div className="mt-3 space-y-2" aria-live="polite">
        {STICKY_BACKENDS.map((b, i) => (
          <Bar key={b} label={b} value={counts[i]} max={max} display={counts[i]} colour={entityColour(i)} />
        ))}
      </div>
      <p
        className={cn(
          "mt-3 rounded-lg border px-2.5 py-2 text-sm leading-5 text-pretty",
          moved ? "border-flow-failure/50 bg-flow-failure/10" : "border-flow-success/50 bg-flow-success/10",
        )}
      >
        {moved
          ? `The phone’s address changes, so it now hashes to ${phone.after} instead of ${phone.before}: its session is gone.`
          : `The phone’s address changes, but its cookie still says ${phone.before}: the session survives.`}
      </p>
    </SimFrame>
  );
}

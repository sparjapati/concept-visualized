"use client";

import { useState } from "react";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { ACCESS_TTLS_MIN, LOGOUT_AT_MIN, formatMinutes, revocation } from "@/lib/sim/auth";
import { cn } from "@/lib/utils";

/** A credential stolen at minute 0, the user logging out everywhere at minute 10: how long each design keeps working for the thief. */
export function RevocationWindow() {
  const [ttl, setTtl] = useState<number>(15);
  const r = revocation(ttl);
  const end = Math.max(r.jwtDiesAt, r.refreshDiesAt, LOGOUT_AT_MIN) * 1.08;
  const pct = (min: number) => `${(min / end) * 100}%`;

  const rows = [
    { label: "Server-side session", dies: r.sessionDiesAt },
    { label: `JWT only (${formatMinutes(ttl)})`, dies: r.jwtDiesAt },
    { label: `JWT ${formatMinutes(ttl)} + refresh`, dies: r.refreshDiesAt },
  ];

  return (
    <SimFrame
      label="After “log out everywhere”"
      meta={`logout at ${LOGOUT_AT_MIN} min`}
      controls={
        <OptionPicker
          label="Access token lifetime"
          options={ACCESS_TTLS_MIN.map((t) => ({ value: String(t), label: formatMinutes(t) }))}
          value={String(ttl)}
          onChange={(v) => setTtl(Number(v))}
        />
      }
      footnote="Stolen at minute 0. With a refresh token, the thief refreshes right before the logout revokes it, then rides that last access token."
    >
      <ul className="mt-3 space-y-2">
        {rows.map((row) => {
          const after = row.dies - LOGOUT_AT_MIN;
          return (
            <li key={row.label}>
              <div className="flex justify-between gap-2 text-xs">
                <span>{row.label}</span>
                <span className={cn("shrink-0 font-mono tabular-nums", after > 0 ? "text-flow-failure" : "text-flow-success")}>
                  {after > 0 ? `+${formatMinutes(after)} after logout` : after < 0 ? `expired at ${formatMinutes(row.dies)}` : "dies at logout"}
                </span>
              </div>
              <div className="relative mt-0.5 h-3 rounded-sm bg-muted/40" aria-hidden>
                <span className="absolute inset-y-0 left-0 rounded-sm bg-flow-primary/50" style={{ width: pct(Math.min(row.dies, LOGOUT_AT_MIN)) }} />
                {after > 0 && (
                  <span className="absolute inset-y-0 rounded-sm bg-flow-failure/60" style={{ left: pct(LOGOUT_AT_MIN), width: pct(after) }} />
                )}
                <span className="absolute -inset-y-0.5 w-0.5 bg-foreground/70" style={{ left: pct(LOGOUT_AT_MIN) }} />
              </div>
            </li>
          );
        })}
      </ul>
      <p className="mt-3 text-sm text-pretty" aria-live="polite">
        Deleting a session row ends it instantly. A self-contained token can’t be un-issued, so the only lever is its lifetime: at{" "}
        {formatMinutes(ttl)}, the thief keeps access for up to {formatMinutes(r.worstWindowAfterLogout)} after you log out.
      </p>
    </SimFrame>
  );
}

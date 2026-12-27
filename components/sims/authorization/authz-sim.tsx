"use client";

import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { createSimStore } from "@/components/viz/sim-store";
import {
  ACTIONS,
  CHANGES,
  DOCS,
  DOC_IDS,
  MODELS,
  MODEL_LABELS,
  USERS,
  USER_IDS,
  USER_ROLES,
  changeCost,
  decide,
  type ChangeId,
  type Combining,
  type Query,
} from "@/lib/sim/authorization";
import { cn } from "@/lib/utils";

export type AuthzState = Query & { change: ChangeId };
export const INITIAL_AUTHZ: AuthzState = {
  model: "acl",
  user: "alice",
  action: "read",
  doc: "q4-deal",
  afterHours: false,
  combining: "deny-overrides",
  change: "move",
};

const store = createSimStore(
  "Authz",
  (s: AuthzState, patch: Partial<AuthzState>): AuthzState => ({ ...s, ...patch }),
  () => INITIAL_AUTHZ,
);
/** Shares the model, request and change between the sim and the prose's "show me" buttons. */
export const AuthzProvider = store.Provider;
export const ShowAuthz = store.ShowMe;

const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

const REASON = { permit: "granted", "explicit-deny": "explicit deny", "default-deny": "default deny" } as const;

/** Pick a model and a user, click an action × document cell, and read the exact path behind the decision. */
export function AuthzSim() {
  const { state: s, dispatch, simRef } = store.useSim();
  const d = decide(s);
  const user = USERS[s.user];
  const doc = DOCS[s.doc];
  const attrs =
    s.model === "rbac"
      ? `roles: ${USER_ROLES[s.user].join(", ")}`
      : s.model === "abac"
        ? `dept=${user.dept} · type=${user.kind}`
        : `${user.dept} · ${user.kind}`;

  return (
    <SimFrame
      ref={simRef}
      label="Who may do what?"
      meta={MODEL_LABELS[s.model]}
      footnote="Illustrative users, documents and company scale; the evaluation rules are real. Every model denies when nothing grants."
    >
      <div className="mt-3 space-y-3">
        <OptionPicker
          label="Model"
          options={MODELS.map((m) => ({ value: m, label: MODEL_LABELS[m] }))}
          value={s.model}
          onChange={(model) => dispatch({ model })}
        />
        <div>
          <OptionPicker
            label="User"
            options={USER_IDS.map((u) => ({ value: u, label: cap(u) }))}
            value={s.user}
            onChange={(u) => dispatch({ user: u })}
          />
          <p className="mt-1 font-mono text-[11px] text-muted-foreground">{attrs}</p>
        </div>
        {s.model === "abac" && (
          <div className="flex flex-wrap items-end gap-x-4 gap-y-2">
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="accent-flow-primary"
                checked={s.afterHours}
                onChange={(e) => dispatch({ afterHours: e.target.checked })}
              />
              After office hours
            </label>
            <OptionPicker
              label="Combining"
              options={[
                { value: "deny-overrides", label: "Deny wins" },
                { value: "permit-overrides", label: "Permit wins" },
              ] satisfies { value: Combining; label: string }[]}
              value={s.combining}
              onChange={(combining) => dispatch({ combining })}
            />
          </div>
        )}

        <table className="w-full table-fixed border-separate border-spacing-1 text-xs">
          <caption className="sr-only">Decision for each action and document; select a cell to see why</caption>
          <thead>
            <tr>
              <th className="w-14" />
              {DOC_IDS.map((id) => (
                <th key={id} scope="col" className="font-mono font-normal break-words text-muted-foreground">
                  {id}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ACTIONS.map((action) => (
              <tr key={action}>
                <th scope="row" className="text-left font-normal text-muted-foreground">
                  {action}
                </th>
                {DOC_IDS.map((id) => {
                  const cell = decide({ ...s, action, doc: id });
                  const selected = s.action === action && s.doc === id;
                  return (
                    <td key={id} className="p-0">
                      <button
                        type="button"
                        aria-pressed={selected}
                        aria-label={`${action} ${id}: ${cell.allow ? "allow" : "deny"}`}
                        onClick={() => dispatch({ action, doc: id })}
                        className={cn(
                          "h-7 w-full rounded-md font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                          cell.allow ? "bg-flow-success/25 text-flow-success" : "bg-flow-failure/15 text-flow-failure",
                          selected && "ring-2 ring-foreground",
                        )}
                      >
                        {cell.allow ? "allow" : cell.reason === "explicit-deny" ? "forbid" : "deny"}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>

        <div
          aria-live="polite"
          className={cn(
            "rounded-lg border px-2.5 py-2",
            d.allow ? "border-flow-success/50 bg-flow-success/10" : "border-flow-failure/50 bg-flow-failure/10",
          )}
        >
          <p className="text-sm font-medium">
            {cap(s.user)} {s.action} {s.doc}: {d.allow ? "ALLOW" : "DENY"}{" "}
            <span className="font-normal text-muted-foreground">({REASON[d.reason]})</span>
          </p>
          <p className="font-mono text-[11px] text-muted-foreground">
            {doc.dept} · {doc.sensitivity} · owner {doc.owner}
          </p>
          <ol className="mt-1 min-h-[5rem] space-y-0.5 font-mono text-[11px] leading-4 break-words">
            {d.trace.map((line, i) => (
              <li key={i}>
                <span className="text-muted-foreground">{i + 1}.</span> {line}
              </li>
            ))}
          </ol>
        </div>

        <div className="space-y-2 border-t pt-3">
          <OptionPicker
            label="Change request: what must change?"
            dropdown
            options={CHANGES.map((c) => ({ value: c.id, label: c.label }))}
            value={s.change}
            onChange={(change) => dispatch({ change })}
          />
          <ul className="space-y-1 text-xs">
            {MODELS.map((m) => {
              const c = changeCost(s.change, m);
              return (
                <li
                  key={m}
                  className={cn("flex gap-2 rounded-md px-1.5 py-0.5", m === s.model && "bg-muted font-medium")}
                >
                  <span className="w-11 shrink-0">{MODEL_LABELS[m]}</span>
                  <span className={cn("w-12 shrink-0 text-right font-mono", c.count === null && "text-flow-failure")}>
                    {c.count === null ? "—" : c.count.toLocaleString("en-US")}
                  </span>
                  <span className="text-muted-foreground">{c.unit}</span>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </SimFrame>
  );
}

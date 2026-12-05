"use client";

import { useId } from "react";
import { Check, X } from "lucide-react";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { Switch } from "@/components/ui/switch";
import { CHANGES, CHANGE_LABEL, roundTrip, type EntryKind, type ReadResult, type RoundTrip } from "@/lib/sim/serialization";
import { cn } from "@/lib/utils";
import { useRoundTrip } from "./store";

const KIND_STYLE: Record<EntryKind, string> = {
  header: "text-muted-foreground",
  object: "font-medium text-flow-primary",
  classdesc: "text-flow-primary",
  string: "text-foreground",
  reference: "font-medium text-flow-side",
  null: "text-muted-foreground",
  primitive: "text-foreground",
  reset: "font-medium text-flow-failure",
};

function Check_({ ok, children }: { ok: boolean | null; children: React.ReactNode }) {
  if (ok === null) return null;
  return (
    <li className="flex items-start gap-2 text-xs leading-5">
      {ok ? <Check aria-hidden className="mt-0.5 size-3.5 shrink-0 text-flow-success" /> : <X aria-hidden className="mt-0.5 size-3.5 shrink-0 text-flow-failure" />}
      <span>{children}</span>
    </li>
  );
}

function Written({ rt }: { rt: RoundTrip }) {
  if (rt.stream) {
    return (
      <div
        tabIndex={0}
        role="region"
        aria-label="The bytes written, entry by entry"
        className="mt-2 max-h-56 overflow-y-auto rounded-lg border bg-muted/30 p-2 font-mono text-[11px] leading-[1.35rem] outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        {rt.stream.entries.map((e, i) => (
          <div key={i} className={cn("flex gap-2 whitespace-nowrap", KIND_STYLE[e.kind])} style={{ paddingLeft: `${e.depth * 0.9}rem` }}>
            <span className="w-9 shrink-0 text-right text-muted-foreground tabular-nums">{e.offset}</span>
            <span className="w-12 shrink-0 text-muted-foreground">{e.handle !== undefined ? `#${(e.handle - 0x7e0000).toString(16)}` : ""}</span>
            <span>{e.label}</span>
            <span className="ml-auto pl-3 text-muted-foreground tabular-nums">{e.size}b</span>
          </div>
        ))}
      </div>
    );
  }
  if (rt.json && !rt.json.ok) {
    return (
      <div role="alert" className="mt-2 rounded-lg border border-flow-failure/50 bg-flow-failure/10 p-2 text-xs leading-5">
        <p className="font-mono font-medium text-flow-failure">{rt.json.exception}</p>
        <p className="mt-0.5">{rt.json.message}</p>
        <p className="mt-1 text-muted-foreground">A tree has no way to say &ldquo;this node is that earlier one&rdquo;, so a cycle never ends.</p>
      </div>
    );
  }
  return (
    <pre tabIndex={0} aria-label="The JSON written" className="mt-2 max-h-56 overflow-auto rounded-lg border bg-muted/30 p-2 font-mono text-[11px] leading-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
      {rt.json?.ok ? rt.json.text : ""}
    </pre>
  );
}

function ReadBack({ rt, read }: { rt: RoundTrip; read: ReadResult | undefined }) {
  if (!read) return <p className="mt-2 text-xs text-muted-foreground">Nothing was written, so there is nothing to read.</p>;
  if (!read.ok) {
    return (
      <div role="alert" className="mt-2 rounded-lg border border-flow-failure/50 bg-flow-failure/10 p-2 text-xs leading-5">
        <p className="font-mono font-medium text-flow-failure">{read.exception}</p>
        <p className="mt-0.5 break-words">{read.message}</p>
      </div>
    );
  }
  const alice = read.objects[read.roots[0]];
  const pw = alice.values.password;
  const jdk = rt.config.format === "jdk";
  const lost = rt.before.sharedAddress && rt.after?.sharedAddress === false;
  return (
    <div className="mt-2 rounded-lg border border-flow-success/40 bg-flow-success/5 p-2">
      <ul className="space-y-1">
        <Check_ ok={true}>
          A <strong>new copy</strong>: {read.roots.join(" and ")} are not the objects that were written
          {jdk ? ", and no constructor ran" : ", built through the normal constructor"}.
        </Check_>
        <Check_ ok={rt.after?.sharedAddress === null || rt.after === undefined ? null : !lost}>
          {lost ? (
            <>
              alice and bob now hold <strong>two</strong> Address objects: the sharing is gone ({rt.after?.addressObjects} Address objects).
            </>
          ) : (
            <>alice and bob {rt.before.sharedAddress ? "still share one Address" : "kept their two separate Addresses"}.</>
          )}
        </Check_>
        <Check_ ok={rt.after?.cycle ?? null}>alice and bob still point at each other.</Check_>
        <Check_ ok={!(rt.config.passwordTransient && pw !== null && pw !== undefined)}>
          {pw === null ? (
            <>
              <code className="font-mono">password</code> came back <code className="font-mono">null</code>: it was transient, never written.
            </>
          ) : (
            <>
              <code className="font-mono">password</code> is <code className="font-mono">&ldquo;{String(pw)}&rdquo;</code>
              {!jdk && rt.config.passwordTransient ? ": Jackson ignores transient on a property that has a getter, so it leaked into the JSON." : "."}
            </>
          )}
        </Check_>
      </ul>
      {(read.defaulted.length > 0 || read.ignored.length > 0) && (
        <ul className="mt-2 space-y-0.5 border-t pt-2 font-mono text-[11px] leading-4 text-muted-foreground">
          {[...new Map(read.defaulted.map((d) => [`${d.cls}.${d.field}`, d])).values()].map((d) => (
            <li key={`d-${d.cls}.${d.field}`}>
              {d.cls}.{d.field} = default: {d.detail}
            </li>
          ))}
          {[...new Map(read.ignored.map((d) => [`${d.cls}.${d.field}`, d])).values()].map((d) => (
            <li key={`i-${d.cls}.${d.field}`}>
              {d.cls}.{d.field}: {d.detail}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Write a small object graph, change the class, read it back: what survives, what throws, in the JDK format and in JSON. */
export function RoundTripSim() {
  const { state, dispatch, simRef } = useRoundTrip();
  const id = useId();
  const rt = roundTrip(state);
  const set = (patch: Partial<typeof state>) => dispatch({ type: "set", patch });
  const jdk = state.format === "jdk";

  const toggle = (key: "sharedAddress" | "cycle" | "passwordTransient", label: string) => (
    <label className="flex items-center gap-2 text-xs">
      <Switch size="sm" checked={state[key]} onCheckedChange={(on) => set({ [key]: on })} id={`${id}-${key}`} />
      {label}
    </label>
  );

  return (
    <SimFrame
      ref={simRef}
      label="Write, change the class, read"
      meta={jdk ? (rt.stream ? `${rt.stream.bytes} bytes` : "") : "JSON"}
      controls={
        <>
          <OptionPicker
            label="Format"
            options={[
              { value: "jdk", label: "Java serialization" },
              { value: "json", label: "JSON (Jackson)" },
            ]}
            value={state.format}
            onChange={(format) => set({ format })}
          />
          <div className="grid gap-2 sm:grid-cols-2">
            {toggle("sharedAddress", "alice and bob share one Address")}
            {toggle("cycle", "alice and bob are each other's friend")}
            {jdk && toggle("passwordTransient", "password is transient")}
            {!jdk && (
              <label className="flex items-center gap-2 text-xs">
                <Switch size="sm" checked={state.jsonIdentity} onCheckedChange={(on) => set({ jsonIdentity: on })} id={`${id}-identity`} />
                @JsonIdentityInfo (ids for repeats)
              </label>
            )}
          </div>
          <OptionPicker label="Then the class changes before the read" options={CHANGES.map((c) => ({ value: c, label: CHANGE_LABEL[c] }))} value={state.change} onChange={(change) => set({ change })} />
          {jdk && (
            <OptionPicker
              label="serialVersionUID"
              options={[
                { value: "explicit", label: "Declared: 1L" },
                { value: "auto", label: "Not declared (JVM computes it)" },
              ]}
              value={state.uidMode}
              onChange={(uidMode) => set({ uidMode })}
            />
          )}
        </>
      }
      footnote={
        jdk
          ? "Each row: byte offset, handle (#0 is 0x7E0000), what was written, its size. Orange rows are 5-byte back-references to something already written."
          : "JSON names no classes: the reader supplies the type, builds through a constructor, and ignores what it does not know."
      }
    >
      <p className="mt-3 text-xs font-medium">{jdk ? "Bytes written (class before the change)" : "JSON written"}</p>
      <Written rt={rt} />
      <p className="mt-3 text-xs font-medium">
        Read back as <span className="font-mono">{CHANGE_LABEL[state.change]}</span>
      </p>
      <div aria-live="polite">
        <ReadBack rt={rt} read={rt.read} />
      </div>
    </SimFrame>
  );
}

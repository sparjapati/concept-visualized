"use client";

import { Check, CheckCheck, Clock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { OptionPicker } from "@/components/viz/option-picker";
import { entityColourOf } from "@/components/viz/palette";
import { SimFrame } from "@/components/viz/sim-frame";
import { createSimStore } from "@/components/viz/sim-store";
import { cn } from "@/lib/utils";
import {
  annotate, fanOut, initialChat, receipt, reduce, type ChatState, type Device, type Receipt,
} from "@/lib/sim/chat-app";

const store = createSimStore("Chat", reduce, () => initialChat);
export const ChatAppProvider = store.Provider;
export const ShowChat = store.ShowMe;

const PEOPLE = ["Bob", "Carol", "Dan"] as const;
/** Bounded so the sim keeps its height however long the reader keeps sending. */
const VISIBLE = 8;

const TONE = { ok: "text-flow-success", warn: "text-flow-side", bad: "text-flow-failure", info: "text-muted-foreground" } as const;

function Tick({ r }: { r: Receipt }) {
  if (r === "pending") return <Clock aria-label="pending" className="size-3.5 text-muted-foreground" />;
  if (r === "sent") return <Check aria-label="sent" className="size-3.5 text-muted-foreground" />;
  return <CheckCheck aria-label={r} className={cn("size-3.5", r === "read" ? "text-flow-primary" : "text-muted-foreground")} />;
}

const chip = "inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 font-mono text-xs";

function DeviceCard({ d, s, dispatch }: { d: Device; s: ChatState; dispatch: (a: Parameters<typeof reduce>[1]) => void }) {
  const shown = annotate(d.shown).slice(-VISIBLE);
  return (
    <div className={cn("space-y-1.5 rounded-lg border p-2", !d.online && "border-dashed")}>
      <div className="flex items-center justify-between gap-1">
        <span className="flex min-w-0 items-center gap-1.5 text-xs font-medium">
          <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ background: entityColourOf(PEOPLE, d.owner) }} />
          {d.label}
        </span>
        <Button size="xs" variant={d.online ? "outline" : "secondary"} aria-pressed={!d.online}
          onClick={() => dispatch({ type: "toggleDevice", id: d.id })}>
          {d.online ? "Online" : "Offline"}
        </Button>
      </div>
      <div className="flex min-h-6 flex-wrap gap-1">
        {shown.length === 0 && d.held.length === 0 && <span className="text-xs text-muted-foreground">no messages</span>}
        {shown.map((m, i) => (
          <span key={i} className={cn(chip,
            m.duplicate ? "border-flow-failure bg-flow-failure/10 text-flow-failure"
              : m.outOfOrder ? "border-flow-side bg-flow-side/10 text-flow-side" : "")}
            title={m.duplicate ? "duplicate" : m.outOfOrder ? "shown after a later message" : undefined}>
            {m.text}{s.sequencing && <span className="text-muted-foreground">#{m.seq}</span>}
          </span>
        ))}
        {d.held.map((m) => (
          <span key={`h${m.seq}`} className={cn(chip, "border-dashed text-muted-foreground")} title="held until the gap fills">
            {m.text}#{m.seq}
          </span>
        ))}
      </div>
      {!d.online && (
        <div className="space-y-1">
          <p className="text-xs text-muted-foreground">
            Server queue: {d.inbox.length ? d.inbox.map((m) => (s.sequencing ? `#${m.seq}` : m.text)).join(" ") : "empty"}
          </p>
          {d.inbox.length > 0 && (
            <Button size="xs" variant="outline" className="h-auto w-full justify-start py-1 text-left whitespace-normal"
              onClick={() => dispatch({ type: "reconnectRace", id: d.id })}>
              Reconnect while m{s.composed + 1} arrives
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

export function ChatSim() {
  const { state: s, dispatch, simRef } = store.useSim();
  const sent = Array.from({ length: s.composed }, (_, i) => `m${i + 1}`).slice(-VISIBLE);
  const f = fanOut(s);
  return (
    <SimFrame label="Message delivery" ref={simRef}
      meta={s.mode === "group" ? "group of 4" : "1:1 chat"}
      controls={<>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <OptionPicker label="Chat" value={s.mode} onChange={(mode) => dispatch({ type: "settings", patch: { mode } })}
            options={[{ value: "direct", label: "Alice → Bob" }, { value: "group", label: "Group of 4" }] as const} />
          <div className="space-y-1 text-sm">
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={s.clientIds}
                onChange={(e) => dispatch({ type: "settings", patch: { clientIds: e.target.checked } })} />
              Client message ids
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={s.sequencing}
                onChange={(e) => dispatch({ type: "settings", patch: { sequencing: e.target.checked } })} />
              Sequence numbers
            </label>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={() => dispatch({ type: "send" })}>Send</Button>
          <Button size="sm" variant={s.dropAck ? "secondary" : "outline"} aria-pressed={s.dropAck}
            onClick={() => dispatch({ type: "dropNextAck" })}>
            {s.dropAck ? "Next ack will be lost" : "Lose next ack"}
          </Button>
          <Button size="sm" variant="outline" aria-pressed={!s.senderOnline} onClick={() => dispatch({ type: "toggleSender" })}>
            {s.senderOnline ? "Disconnect Alice" : "Reconnect Alice"}
          </Button>
          <Button size="sm" variant="outline" onClick={() => dispatch({ type: "read" })}>Read</Button>
          <Button size="sm" variant="ghost" onClick={() => dispatch({ type: "reset" })}>Reset</Button>
        </div>
      </>}
      footnote={<>Ticks: <Clock aria-hidden className="inline size-3" /> in Alice’s outbox, <Check aria-hidden className="inline size-3" /> stored by the server, <CheckCheck aria-hidden className="inline size-3" /> on a device of every recipient, <span className="text-flow-primary">blue</span> read. Red = duplicate, orange = out of order, dashed = held for a gap. Changing a setting starts a fresh chat.</>}>
      <div className="mt-3 space-y-3 text-sm">
        <div className="rounded-lg border p-2">
          <div className="flex items-center justify-between gap-2 text-xs font-medium">
            <span>Alice{s.senderOnline ? "" : " (offline)"}</span>
            {s.outbox.length > 0 && <span className="text-flow-side">outbox: {s.outbox.map((d) => d.text).join(" ")}</span>}
          </div>
          <div className="mt-1 flex min-h-6 flex-wrap gap-1">
            {sent.length === 0 && <span className="text-xs text-muted-foreground">nothing sent yet</span>}
            {sent.map((t) => <span key={t} className={chip}>{t}<Tick r={receipt(s, t)} /></span>)}
          </div>
        </div>

        <div className="rounded-lg bg-muted p-2 text-xs">
          <p className="font-medium">Chat service · message store</p>
          <p className="mt-0.5 font-mono break-words">
            {s.store.length ? s.store.slice(-VISIBLE).map((m) => `#${m.seq} ${m.text}${s.clientIds ? ` (${m.clientId})` : ""}`).join(" · ") : "empty"}
          </p>
          <p className="mt-0.5 text-muted-foreground">
            Fan-out: 1 stored message → {f.devices} device inbox{f.devices > 1 ? "es" : ""} ({f.members} recipient{f.members > 1 ? "s" : ""}) ·
            {" "}{s.stats.fanOutWrites} writes · {s.stats.deduped} deduped · {s.stats.held} held
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2">
          {s.devices.map((d) => <DeviceCard key={d.id} d={d} s={s} dispatch={dispatch} />)}
        </div>

        <ul aria-live="polite" className="min-h-[5.5rem] space-y-0.5 text-xs">
          {s.log.map((l, i) => <li key={`${s.log.length}-${i}-${l.text}`} className={TONE[l.tone]}>{l.text}</li>)}
        </ul>
      </div>
    </SimFrame>
  );
}

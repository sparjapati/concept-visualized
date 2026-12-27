/**
 * Chat delivery model: one sender (Alice), a chat service with a message store, and recipient
 * devices each with their own offline inbox. Every action is applied synchronously and logged, so
 * the reader can see why a message ended up where it did.
 *
 * Mechanisms modelled:
 * - client message id: a retry after a lost ack reuses it, so the server can return the stored copy
 * - per-conversation sequence number assigned by the server, used by devices to order and detect gaps
 * - store-then-forward: a message is stored (sent ✓) before it is pushed or queued per device
 * - per-device offline inbox drained in sequence order on reconnect
 * - receipts: sent = stored, delivered = every recipient has it on some device, read = every recipient read it
 * - group fan-out: one stored message, one inbox write per recipient device
 */

export type DeviceId = "bob-phone" | "bob-laptop" | "carol" | "dan";
export type Person = "Bob" | "Carol" | "Dan";

export type StoredMsg = { seq: number; clientId: string | null; text: string };
export type ShownMsg = StoredMsg & { read: boolean };

export type Device = {
  id: DeviceId;
  owner: Person;
  label: string;
  online: boolean;
  /** Server-side queue of messages not yet acked by this device. */
  inbox: StoredMsg[];
  /** What the device's chat screen shows, in display order. */
  shown: ShownMsg[];
  /** Messages that arrived ahead of a gap, waiting for the missing sequence numbers. */
  held: StoredMsg[];
  /** Highest contiguous sequence number displayed. */
  lastSeq: number;
};

export type Draft = { clientId: string; text: string };

export type ChatSettings = { mode: "direct" | "group"; clientIds: boolean; sequencing: boolean };

export type ChatState = ChatSettings & {
  senderOnline: boolean;
  dropAck: boolean;
  composed: number;
  /** Alice's messages waiting to reach the server. */
  outbox: Draft[];
  store: StoredMsg[];
  devices: Device[];
  log: { text: string; tone: "ok" | "warn" | "bad" | "info" }[];
  stats: { deduped: number; held: number; fanOutWrites: number; queued: number };
};

export type PresetName =
  | "basic" | "offline" | "drain" | "dupNoId" | "dupWithId" | "raceNoSeq" | "raceSeq" | "senderOffline" | "group" | "read";

export type ChatAction =
  | { type: "send" }
  | { type: "toggleDevice"; id: DeviceId }
  | { type: "reconnectRace"; id: DeviceId }
  | { type: "redeliver"; id: DeviceId }
  | { type: "toggleSender" }
  | { type: "dropNextAck" }
  | { type: "read" }
  | { type: "settings"; patch: Partial<ChatSettings> }
  | { type: "reset" }
  | { type: "preset"; name: PresetName };

const DIRECT_DEVICES: Pick<Device, "id" | "owner" | "label">[] = [
  { id: "bob-phone", owner: "Bob", label: "Bob · phone" },
  { id: "bob-laptop", owner: "Bob", label: "Bob · laptop" },
];
const GROUP_DEVICES: Pick<Device, "id" | "owner" | "label">[] = [
  ...DIRECT_DEVICES,
  { id: "carol", owner: "Carol", label: "Carol · phone" },
  { id: "dan", owner: "Dan", label: "Dan · phone" },
];

const MAX_LOG = 4;

function fresh(settings: ChatSettings): ChatState {
  const devices = (settings.mode === "group" ? GROUP_DEVICES : DIRECT_DEVICES).map((d) => ({
    ...d, online: true, inbox: [], shown: [], held: [], lastSeq: 0,
  }));
  return {
    ...settings, senderOnline: true, dropAck: false, composed: 0, outbox: [], store: [], devices,
    log: [{ text: "Everyone is connected. Send a message.", tone: "info" }],
    stats: { deduped: 0, held: 0, fanOutWrites: 0, queued: 0 },
  };
}

export const initialChat: ChatState = fresh({ mode: "direct", clientIds: true, sequencing: true });

const log = (s: ChatState, text: string, tone: ChatState["log"][number]["tone"] = "info"): ChatState => ({
  ...s, log: [...s.log, { text, tone }].slice(-MAX_LOG),
});

const setDevice = (s: ChatState, id: DeviceId, f: (d: Device) => Device): ChatState => ({
  ...s, devices: s.devices.map((d) => (d.id === id ? f(d) : d)),
});

/** A device receives one pushed message and acks it (the server removes it from the inbox). */
function receive(s: ChatState, id: DeviceId, msg: StoredMsg): ChatState {
  const d = s.devices.find((x) => x.id === id)!;
  let next = setDevice(s, id, (x) => ({ ...x, inbox: x.inbox.filter((m) => m.seq !== msg.seq) }));
  if (!s.sequencing) {
    return setDevice(next, id, (x) => ({ ...x, shown: [...x.shown, { ...msg, read: false }] }));
  }
  if (msg.seq <= d.lastSeq || d.held.some((m) => m.seq === msg.seq)) {
    return log(next, `${d.label} already has #${msg.seq}: dropped the redelivery.`, "ok");
  }
  if (msg.seq > d.lastSeq + 1) {
    const missing = msg.seq - 1 === d.lastSeq + 1 ? `#${d.lastSeq + 1}` : `#${d.lastSeq + 1}–#${msg.seq - 1}`;
    next = setDevice(next, id, (x) => ({ ...x, held: [...x.held, msg].sort((a, b) => a.seq - b.seq) }));
    next = { ...next, stats: { ...next.stats, held: next.stats.held + 1 } };
    return log(next, `${d.label} got #${msg.seq} but last shown is #${d.lastSeq}: gap ${missing}, holding it.`, "warn");
  }
  // In order: show it, then release any held messages that are now contiguous.
  return setDevice(next, id, (x) => {
    const shown = [...x.shown, { ...msg, read: false }];
    let lastSeq = msg.seq;
    let held = x.held;
    while (held.length && held[0].seq === lastSeq + 1) {
      shown.push({ ...held[0], read: false });
      lastSeq = held[0].seq;
      held = held.slice(1);
    }
    return { ...x, shown, held, lastSeq };
  });
}

/** Push every queued message to a device that is online, oldest sequence number first. */
function drain(s: ChatState, id: DeviceId): ChatState {
  const d = s.devices.find((x) => x.id === id)!;
  if (!d.inbox.length) return s;
  const queue = [...d.inbox].sort((a, b) => a.seq - b.seq);
  const next = queue.reduce((acc, m) => receive(acc, id, m), s);
  return log(next, `${d.label} reconnected: drained ${queue.length} queued in sequence order.`, "ok");
}

/** The chat service handles one send frame. Returns the new state and whether it stored a new copy. */
function accept(s: ChatState, draft: Draft, attempt: "first" | "retry"): ChatState {
  const clientId = s.clientIds ? draft.clientId : null;
  if (clientId) {
    const existing = s.store.find((m) => m.clientId === clientId);
    if (existing) {
      const next = { ...s, stats: { ...s.stats, deduped: s.stats.deduped + 1 } };
      return log(next, `Retry of ${draft.text}: id ${clientId} is already stored as #${existing.seq}, so the server just re-acks.`, "ok");
    }
  }
  const msg: StoredMsg = { seq: s.store.length + 1, clientId, text: draft.text };
  let next: ChatState = { ...s, store: [...s.store, msg] };
  const targets = next.devices;
  next = { ...next, stats: { ...next.stats, fanOutWrites: next.stats.fanOutWrites + targets.length } };
  let queued = 0;
  for (const d of targets) {
    if (d.online) next = receive(next, d.id, msg);
    else {
      next = setDevice(next, d.id, (x) => ({ ...x, inbox: [...x.inbox, msg] }));
      queued++;
    }
  }
  next = { ...next, stats: { ...next.stats, queued: next.stats.queued + queued } };
  const where = queued ? `, queued for ${queued} offline device${queued > 1 ? "s" : ""}` : "";
  const tone = attempt === "retry" ? "bad" : "info";
  const what = attempt === "retry" ? `Retry of ${draft.text} has no client id: stored again as #${msg.seq}` : `Stored ${draft.text} as #${msg.seq}`;
  return log(next, `${what}${where}.`, tone);
}

/** Alice's client sends one draft; a lost ack makes it retry the same draft. */
function transmit(s: ChatState, draft: Draft): ChatState {
  let next = accept(s, draft, "first");
  if (next.dropAck) {
    next = log({ ...next, dropAck: false }, `Ack for ${draft.text} lost on the way back. Alice's client times out and resends.`, "warn");
    next = accept(next, draft, "retry");
  }
  return { ...next, outbox: next.outbox.filter((d) => d.clientId !== draft.clientId) };
}

function send(s: ChatState): ChatState {
  const n = s.composed + 1;
  const draft: Draft = { clientId: `c-${n}`, text: `m${n}` };
  const next: ChatState = { ...s, composed: n, outbox: [...s.outbox, draft] };
  if (!s.senderOnline) return log(next, `Alice is offline: ${draft.text} waits in her outbox (clock icon).`, "warn");
  return transmit(next, draft);
}

export function reduce(s: ChatState, a: ChatAction): ChatState {
  switch (a.type) {
    case "send":
      return send(s);
    case "toggleDevice": {
      const d = s.devices.find((x) => x.id === a.id)!;
      if (d.online) return log(setDevice(s, a.id, (x) => ({ ...x, online: false })), `${d.label} went offline.`, "warn");
      return drain(setDevice(s, a.id, (x) => ({ ...x, online: true })), a.id);
    }
    case "reconnectRace": {
      const d = s.devices.find((x) => x.id === a.id)!;
      if (d.online) return s;
      // The device's connection is up, and a brand-new message is pushed live before the old queue drains.
      let next = setDevice(s, a.id, (x) => ({ ...x, online: true }));
      const queue = d.inbox;
      next = setDevice(next, a.id, (x) => ({ ...x, inbox: [] }));
      next = log(next, `${d.label} reconnects while Alice sends: the live push overtakes the queue.`, "warn");
      next = send(next);
      next = setDevice(next, a.id, (x) => ({ ...x, inbox: [...queue, ...x.inbox] }));
      return drain(next, a.id);
    }
    case "redeliver": {
      const d = s.devices.find((x) => x.id === a.id)!;
      const last = d.shown.at(-1);
      if (!last) return s;
      const next = log(s, `${d.label}'s ack for #${last.seq} was lost: the server pushes it again.`, "warn");
      if (s.sequencing) return receive(next, a.id, last);
      return setDevice(next, a.id, (x) => ({ ...x, shown: [...x.shown, { ...last, read: false }] }));
    }
    case "toggleSender": {
      if (s.senderOnline) return log({ ...s, senderOnline: false }, "Alice lost her connection.", "warn");
      let next = log({ ...s, senderOnline: true }, `Alice reconnected: resending ${s.outbox.length} from her outbox in order.`, "ok");
      for (const draft of s.outbox) next = transmit(next, draft);
      return next;
    }
    case "dropNextAck":
      return { ...s, dropAck: !s.dropAck };
    case "read": {
      const next = { ...s, devices: s.devices.map((d) => (d.online ? { ...d, shown: d.shown.map((m) => ({ ...m, read: true })) } : d)) };
      return log(next, "Recipients opened the chat on their online devices: read receipts sent.", "ok");
    }
    case "settings":
      return fresh({ mode: s.mode, clientIds: s.clientIds, sequencing: s.sequencing, ...a.patch });
    case "reset":
      return fresh({ mode: s.mode, clientIds: s.clientIds, sequencing: s.sequencing });
    case "preset":
      return preset(a.name);
  }
}

const SEND: ChatAction = { type: "send" };
const PRESETS: Record<PresetName, ChatAction[]> = {
  basic: [SEND],
  offline: [{ type: "toggleDevice", id: "bob-laptop" }, SEND, SEND],
  drain: [{ type: "toggleDevice", id: "bob-laptop" }, SEND, SEND, SEND, { type: "toggleDevice", id: "bob-laptop" }],
  dupNoId: [{ type: "settings", patch: { clientIds: false } }, { type: "dropNextAck" }, SEND],
  dupWithId: [{ type: "dropNextAck" }, SEND],
  raceNoSeq: [{ type: "settings", patch: { sequencing: false } }, { type: "toggleDevice", id: "bob-laptop" }, SEND, SEND, SEND, { type: "reconnectRace", id: "bob-laptop" }],
  raceSeq: [{ type: "toggleDevice", id: "bob-laptop" }, SEND, SEND, SEND, { type: "reconnectRace", id: "bob-laptop" }],
  senderOffline: [SEND, { type: "toggleSender" }, SEND, SEND],
  group: [{ type: "settings", patch: { mode: "group" } }, { type: "toggleDevice", id: "dan" }, SEND],
  read: [SEND, SEND, { type: "read" }],
};

/** A demo state, always built from the default settings so "show me" buttons are reproducible. */
export function preset(name: PresetName): ChatState {
  return PRESETS[name].reduce(reduce, initialChat);
}

export type Receipt = "pending" | "sent" | "delivered" | "read";

/** The tick Alice sees for one of her messages, computed from what the server and devices hold. */
export function receipt(s: ChatState, text: string): Receipt {
  if (!s.store.some((m) => m.text === text)) return "pending";
  const people = [...new Set(s.devices.map((d) => d.owner))];
  const has = (p: Person, read: boolean) =>
    s.devices.some((d) => d.owner === p && d.shown.some((m) => m.text === text && (!read || m.read)));
  if (people.every((p) => has(p, true))) return "read";
  if (people.every((p) => has(p, false))) return "delivered";
  return "sent";
}

/** Recipients and device inbox writes for one message in the current chat. */
export function fanOut(s: ChatState) {
  return { members: new Set(s.devices.map((d) => d.owner)).size, devices: s.devices.length };
}

/** Flags what a reader of the device would notice: a repeated message or one shown after a later one. */
export function annotate(shown: ShownMsg[]) {
  const num = (m: ShownMsg) => Number(m.text.slice(1));
  return shown.map((m, i) => {
    const before = shown.slice(0, i);
    return {
      ...m,
      duplicate: before.some((b) => b.text === m.text),
      outOfOrder: before.some((b) => num(b) > num(m)),
    };
  });
}

export type EstimateInput = {
  dau: number;
  messagesPerUser: number;
  peakFactor: number;
  /** Share of daily users connected at the peak minute. */
  concurrentShare: number;
  connectionsPerGateway: number;
  bytesPerMessage: number;
  retentionDays: number;
  replicas: number;
};

export function estimate(i: EstimateInput) {
  const SECONDS_PER_DAY = 24 * 60 * 60;
  const messagesPerDay = i.dau * i.messagesPerUser;
  const avgPerSecond = messagesPerDay / SECONDS_PER_DAY;
  const concurrentConnections = i.dau * i.concurrentShare;
  const bytesPerDay = messagesPerDay * i.bytesPerMessage;
  return {
    messagesPerDay,
    avgPerSecond,
    peakPerSecond: avgPerSecond * i.peakFactor,
    concurrentConnections,
    gateways: Math.ceil(concurrentConnections / i.connectionsPerGateway),
    bytesPerDay,
    storedBytes: bytesPerDay * i.retentionDays * i.replicas,
  };
}

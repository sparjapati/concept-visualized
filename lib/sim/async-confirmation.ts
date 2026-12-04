/**
 * Async transaction confirmation: an order is submitted, answered 202 Accepted, and its payment
 * result lands 6.3 s later. Five ways for the app to find out (polling, long polling, a WebSocket,
 * a push notification, and the recommended combination), each in three situations: the app stays
 * open, the user leaves and comes back, or the network drops for a few seconds. Plus the
 * fetch-vs-subscribe race on reconnect. Pure.
 */

export const CHANNELS = ["poll", "long-poll", "websocket", "push", "combined"] as const;
export type Channel = (typeof CHANNELS)[number];

export const SITUATIONS = ["foreground", "backgrounded", "reconnect"] as const;
export type Situation = (typeof SITUATIONS)[number];

/** The 202 comes back at ACK_AT; the payment result is decided at RESULT_AT (seconds). */
export const ACK_AT = 0.1;
export const RESULT_AT = 6.3;
export const POLL_EVERY = 2;
export const RTT = 0.1;
/** Typical APNs/FCM delivery delay; best-effort, so it can be much longer. */
export const PUSH_LATENCY = 0.5;
/** The user switches away at BG_FROM and comes back at BG_UNTIL. */
export const BG_FROM = 3;
export const BG_UNTIL = 30;
/** The phone loses its connection between these times (a tunnel). */
export const OFFLINE_FROM = 5;
export const OFFLINE_UNTIL = 8;
export const HORIZON = 32;
/** After this long the app stops spinning and says "we'll notify you". */
export const UI_TIMEOUT = 15;

export type Mark = { at: number; kind: "request" | "failed" | "message" | "push" | "missed" };
export type Span = { from: number; to: number; kind: "background" | "offline" | "open" };

export type ConfirmResult = {
  /** When the user first learns the outcome, or null if they never do. */
  learnedAt: number | null;
  /** How they learned it. */
  via: string;
  /** HTTP requests made after the submit (polls, held requests, connects, fetches). */
  requests: number;
  marks: Mark[];
  spans: Span[];
  tone: "success" | "warning" | "failure";
  caption: string;
};

const r2 = (n: number) => Math.round(n * 100) / 100;

function situationSpans(s: Situation): Span[] {
  if (s === "backgrounded") return [{ from: BG_FROM, to: BG_UNTIL, kind: "background" }];
  if (s === "reconnect") return [{ from: OFFLINE_FROM, to: OFFLINE_UNTIL, kind: "offline" }];
  return [];
}

const inForeground = (s: Situation, t: number) => s !== "backgrounded" || t < BG_FROM || t >= BG_UNTIL;
const online = (s: Situation, t: number) => s !== "reconnect" || t < OFFLINE_FROM || t >= OFFLINE_UNTIL;
/** When an open connection breaks, and when the app can open a new one. */
const breakAt = (s: Situation) => (s === "backgrounded" ? BG_FROM : s === "reconnect" ? OFFLINE_FROM : null);
const backAt = (s: Situation) => (s === "backgrounded" ? BG_UNTIL : s === "reconnect" ? OFFLINE_UNTIL : null);

/** The earliest anyone could know: when the result is decided, or when the phone is back online if it was offline then. */
export const earliestPossible = (s: Situation) => (online(s, RESULT_AT) ? RESULT_AT : OFFLINE_UNTIL);

function toneFor(learnedAt: number | null, s: Situation): ConfirmResult["tone"] {
  if (learnedAt === null) return "failure";
  return learnedAt <= earliestPossible(s) + 1 ? "success" : "warning";
}

function poll(s: Situation): Omit<ConfirmResult, "tone" | "caption"> {
  const times: number[] = [];
  for (let t = POLL_EVERY; t <= HORIZON; t += POLL_EVERY) if (inForeground(s, t)) times.push(t);
  if (s === "backgrounded") times.push(BG_UNTIL);
  const marks: Mark[] = [];
  let learnedAt: number | null = null;
  for (const t of [...new Set(times)].sort((a, b) => a - b)) {
    if (!online(s, t)) {
      marks.push({ at: t, kind: "failed" });
      continue;
    }
    marks.push({ at: t, kind: "request" });
    if (t >= RESULT_AT) {
      learnedAt = r2(t + RTT);
      break;
    }
  }
  return { learnedAt, via: "a poll", requests: marks.length, marks, spans: situationSpans(s) };
}

function longPoll(s: Situation): Omit<ConfirmResult, "tone" | "caption"> {
  const spans = situationSpans(s);
  const brk = breakAt(s);
  const back = backAt(s);
  const marks: Mark[] = [{ at: ACK_AT, kind: "request" }];
  if (brk === null || brk > RESULT_AT) {
    spans.push({ from: ACK_AT, to: RESULT_AT, kind: "open" });
    return { learnedAt: r2(RESULT_AT + RTT / 2), via: "the held request", requests: 1, marks, spans };
  }
  spans.push({ from: ACK_AT, to: brk, kind: "open" });
  marks.push({ at: back!, kind: "request" });
  return { learnedAt: r2(back! + RTT), via: "a fresh request after reconnecting", requests: 2, marks, spans };
}

function websocket(s: Situation): Omit<ConfirmResult, "tone" | "caption"> {
  const spans = situationSpans(s);
  const brk = breakAt(s);
  const back = backAt(s);
  const marks: Mark[] = [{ at: ACK_AT, kind: "request" }];
  if (brk === null || brk > RESULT_AT) {
    spans.push({ from: ACK_AT, to: HORIZON, kind: "open" });
    marks.push({ at: RESULT_AT, kind: "message" });
    return { learnedAt: r2(RESULT_AT + RTT / 2), via: "a WebSocket message", requests: 1, marks, spans };
  }
  spans.push({ from: ACK_AT, to: brk, kind: "open" }, { from: back!, to: HORIZON, kind: "open" });
  marks.push({ at: RESULT_AT, kind: "missed" }, { at: back!, kind: "request" });
  return { learnedAt: null, via: "nothing", requests: 2, marks, spans };
}

function push(s: Situation): Omit<ConfirmResult, "tone" | "caption"> {
  const sent = RESULT_AT + PUSH_LATENCY;
  // Apple and Google hold a notification for an offline device and deliver it once it reconnects.
  const at = online(s, sent) ? sent : OFFLINE_UNTIL + PUSH_LATENCY;
  return { learnedAt: r2(at), via: "a push notification", requests: 0, marks: [{ at, kind: "push" }], spans: situationSpans(s) };
}

function combined(s: Situation): Omit<ConfirmResult, "tone" | "caption"> {
  const ws = websocket(s);
  if (ws.learnedAt !== null) return { ...ws, via: "the WebSocket" };
  const p = push(s);
  const back = backAt(s)!;
  const fetchedAt = r2(back + RTT);
  // On every reconnect or resume: subscribe, then fetch the order’s status.
  const marks: Mark[] = [...ws.marks, { at: back + 0.2, kind: "request" }];
  const pushFirst = p.learnedAt! < fetchedAt;
  if (pushFirst) marks.push(...p.marks);
  return {
    learnedAt: Math.min(p.learnedAt!, fetchedAt),
    via: pushFirst ? "the push notification" : "the fetch after reconnecting",
    requests: ws.requests + 1,
    marks,
    spans: ws.spans,
  };
}

const CAPTIONS: Record<Channel, Record<Situation, string>> = {
  poll: {
    foreground: `Every ${POLL_EVERY} s the app asks GET /orders/42. The result lands at ${RESULT_AT} s and waits for the next poll. Reliable, a little late, and most polls come back PENDING.`,
    backgrounded: "Polling stops when the app is suspended. The user hears nothing until they come back, when the first poll finds the answer.",
    reconnect: "Polls fail while the phone is offline, but the next one reads the current status, so nothing is missed: polling heals itself.",
  },
  "long-poll": {
    foreground: "The server holds the request open and answers the moment the status changes: one request, near-instant.",
    backgrounded: "The held request dies when the app is suspended. The fresh request on return gets the answer at once, since it reads the current status.",
    reconnect: "The held request breaks in the tunnel. The new one after reconnecting returns the result immediately: still self-healing.",
  },
  websocket: {
    foreground: "The notification service pushes the result down the open connection the instant it’s decided: the fastest channel.",
    backgrounded: "The OS closed the socket when the app was suspended. The result fired at 6.3 s into nobody. Reconnecting only brings future events, so the spinner waits forever.",
    reconnect: `The result fired at ${RESULT_AT} s, while the socket was down. The new connection only carries future events: missed, unless the app fetches the status after reconnecting.`,
  },
  push: {
    foreground: "Apple or Google delivers a notification half a second after the result. It works, but it’s best-effort: it can be late, collapsed, dropped, or switched off by the user.",
    backgrounded: "The one channel that reaches a user who left the app. The screen itself still needs a fetch when they return.",
    reconnect: "The phone was offline, so the notification is held and delivered after reconnecting. Usually; it’s best-effort, so it can’t be the only record.",
  },
  combined: {
    foreground: "The WebSocket delivers the result instantly while the screen is open.",
    backgrounded: "The WebSocket is gone, but the push notification reaches the user at once, and on return the app subscribes and then fetches the status, so the screen is right too.",
    reconnect: "After the tunnel the app subscribes, then fetches the status: the fetch finds the result the socket missed.",
  },
};

export function confirm(channel: Channel, situation: Situation): ConfirmResult {
  const base =
    channel === "poll"
      ? poll(situation)
      : channel === "long-poll"
        ? longPoll(situation)
        : channel === "websocket"
          ? websocket(situation)
          : channel === "push"
            ? push(situation)
            : combined(situation);
  return { ...base, tone: toneFor(base.learnedAt, situation), caption: CAPTIONS[channel][situation] };
}

/* ------------------------------------------------------------------------------------------------
 * The reconnect race: fetch then subscribe, or subscribe then fetch
 * --------------------------------------------------------------------------------------------- */

export const ORDERS = ["fetch-first", "subscribe-first"] as const;
export type RaceOrder = (typeof ORDERS)[number];

/** After reconnecting, the first step runs at FIRST_AT and the second at SECOND_AT (seconds). */
export const FIRST_AT = 0.3;
export const SECOND_AT = 0.6;

export type RaceResult = {
  steps: { at: number; step: "fetch" | "subscribe" }[];
  /** Which step catches the result: the fetch (it already happened) or the subscription (it happens later). */
  seenBy: ("fetch" | "subscribe")[];
  missed: boolean;
};

export function race(order: RaceOrder, resultAt: number): RaceResult {
  const fetchAt = order === "fetch-first" ? FIRST_AT : SECOND_AT;
  const subscribeAt = order === "fetch-first" ? SECOND_AT : FIRST_AT;
  const seenBy: RaceResult["seenBy"] = [];
  if (resultAt < fetchAt) seenBy.push("fetch");
  if (resultAt >= subscribeAt) seenBy.push("subscribe");
  return {
    steps: [
      { at: FIRST_AT, step: order === "fetch-first" ? "fetch" : "subscribe" },
      { at: SECOND_AT, step: order === "fetch-first" ? "subscribe" : "fetch" },
    ],
    seenBy,
    missed: seenBy.length === 0,
  };
}

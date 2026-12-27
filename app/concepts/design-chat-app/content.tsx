import type { AnalogyItem } from "@/components/concept/analogy";
import type { DataTableRow } from "@/components/concept/data-table";
import type { DecisionRow } from "@/components/concept/decision-table";
import type { Pitfall } from "@/components/concept/pitfall-list";
import { estimate, type EstimateInput } from "@/lib/sim/chat-app";

const rows = (table: React.ReactNode[][]): DataTableRow[] => table.map((cells, i) => ({ key: String(i), cells }));
const fmt = (n: number) => Math.round(n).toLocaleString("en-US");
const tb = (bytes: number) => fmt(bytes / 1e12) + " TB";

export const FUNCTIONAL = [
  "One-to-one chats and group chats (set a member cap, e.g. 1,024).",
  "A message reaches every device of every recipient: phone, laptop, tablet.",
  "Messages sent to an offline device are delivered when it reconnects.",
  "Sent, delivered and read receipts.",
  "Online / last-seen presence and typing indicators (best effort).",
  "Media (photos, video, documents) attached to messages.",
];

export const NON_FUNCTIONAL = [
  "Low latency: a message between two online users should arrive well under a second.",
  "Ordering: everyone in a conversation sees its messages in the same order.",
  "Durability: once the sender sees “sent”, the message is never lost.",
  "No duplicates on screen, even though the network will make clients retry.",
  "Highly available: losing a server drops some connections, which reconnect elsewhere.",
  "Privacy: end-to-end encryption, so the servers relay content they cannot read.",
];

export const ESTIMATE_INPUT: EstimateInput = {
  dau: 500e6,
  messagesPerUser: 40,
  peakFactor: 3,
  concurrentShare: 0.3,
  connectionsPerGateway: 500_000,
  bytesPerMessage: 200,
  retentionDays: 30,
  replicas: 3,
};

const e = estimate(ESTIMATE_INPUT);

export const ESTIMATES = rows([
  ["Messages per day", "500 M DAU × 40 messages", fmt(e.messagesPerDay)],
  ["Average send rate", "messages per day ÷ 86,400 s", `${fmt(e.avgPerSecond)} / s`],
  ["Peak send rate", "average × 3", `${fmt(e.peakPerSecond)} / s`],
  ["Open connections at peak", "30% of DAU connected at once", fmt(e.concurrentConnections)],
  ["Connection gateways", "÷ 500,000 connections per server", `${fmt(e.gateways)} (plus headroom to absorb a failed one)`],
  ["New message data per day", "× 200 bytes (ciphertext + metadata)", tb(e.bytesPerDay)],
  ["Stored, 30 days × 3 replicas", "server-side history for device sync", tb(e.storedBytes)],
]);

export const FRAMES = {
  send: `{
  "type": "send",
  "conversationId": "c_42",
  "clientMsgId": "7f3c9a1e-5b2d-4c8e-9f10-2a6b8d4e1c33",
  "body": "BASE64_CIPHERTEXT"
}`,
  ack: `{
  "type": "ack",
  "conversationId": "c_42",
  "clientMsgId": "7f3c9a1e-5b2d-4c8e-9f10-2a6b8d4e1c33",
  "seq": 1043
}`,
  deliver: `{
  "type": "message",
  "conversationId": "c_42",
  "seq": 1043,
  "senderId": "u_alice",
  "clientMsgId": "7f3c9a1e-5b2d-4c8e-9f10-2a6b8d4e1c33",
  "body": "BASE64_CIPHERTEXT"
}`,
  deviceAck: `{
  "type": "delivered",
  "conversationId": "c_42",
  "upToSeq": 1043
}`,
  sync: `{
  "type": "sync",
  "cursors": { "c_42": 1040, "c_77": 310 }
}`,
};

export const TABLES = rows([
  [<code key="t">messages</code>, <><code>(conversation_id, seq)</code>; unique <code>(conversation_id, sender_id, client_msg_id)</code></>, "sender_id, body (ciphertext), media reference, created_at", "Partition by conversation_id so one conversation’s log is on one shard and reads are a range scan"],
  [<code key="t">conversations</code>, <code key="k">conversation_id</code>, "type (direct / group), last_seq, member list or a members table", "last_seq is the per-conversation counter; locking it serialises writes to one chat"],
  [<code key="t">device_inbox</code>, <code key="k">(device_id, conversation_id, seq)</code>, "pointer to the message (or the ciphertext for that device)", "Deleted when the device acks; a device’s backlog is one range read"],
  [<code key="t">device_cursor</code>, <code key="k">(device_id, conversation_id)</code>, "last_delivered_seq, last_read_seq", "What the device has seen; drives receipts and the sync frame"],
  [<code key="t">sessions</code> , <code key="k">device_id</code>, "gateway_id, connected_at; expires with a TTL refreshed by heartbeats", "In-memory store (e.g. Redis): which gateway holds this device’s socket right now"],
]);

export const ANALOGY: AnalogyItem[] = [
  { analogy: "You drop a letter at the post office counter and get a stamped receipt", stands_for: "the server stores the message and acks: one tick" },
  { analogy: "The clerk writes a running number for that correspondence on the envelope", stands_for: "the per-conversation sequence number" },
  { analogy: "Each person in the household has their own pigeonhole at the sorting office", stands_for: "a per-device inbox" },
  { analogy: "If nobody is home, letters wait in the pigeonhole and are delivered together, lowest number first", stands_for: "the offline queue drained in sequence order" },
  { analogy: "You sign for the delivery and a card goes back to the sender", stands_for: "the device ack and the delivered receipt" },
  { analogy: "If you hand the same letter in twice with the same reference written on it, the clerk recognises it", stands_for: "deduplication by client message id" },
];

export const BOTTLENECKS = rows([
  ["Open connections per gateway", "Each socket costs memory and a heartbeat; a gateway restart drops all of them at once", "Many gateways behind an L4 load balancer; drain connections before deploys; clients reconnect with backoff and jitter"],
  ["Reconnect storm", "A failed gateway’s clients all reconnect and all send sync frames at the same moment", "Jittered reconnect delay; rate-limit sync; serve backlogs from the inbox store, not the message log"],
  ["Per-conversation sequence counter", "One lock per conversation, so a huge, busy group is limited by one shard’s write rate", "Cap group size; batch inserts; large broadcast channels use fan-out on read instead"],
  ["Group fan-out", "One message to a 1,024-member group is about a thousand inbox writes, more with several devices each", "Fan out asynchronously through a queue after the store commit; deliver live sockets first"],
  ["Presence", "Every status change notifies every contact who is watching", "Send presence only to users with the chat open; coalesce updates; treat it as best effort"],
  ["Message store growth", `About ${tb(e.bytesPerDay)} a day in this estimate`, "Partition by conversation; keep server copies only until delivered or for a bounded history; tier old data to cheaper storage"],
]);

export const DECIDE_OPTIONS = ["Fan-out on write (per-device inboxes)", "Fan-out on read (devices pull the conversation log)"];

export const DECISIONS: DecisionRow[] = [
  {
    question: "How many recipients does a typical message have?",
    answers: {
      "Fan-out on write (per-device inboxes)": "Few: 1:1 chats and small or medium groups.",
      "Fan-out on read (devices pull the conversation log)": "Very many: broadcast channels with tens of thousands of followers.",
    },
    examples: {
      "Fan-out on write (per-device inboxes)": "A family group of 8 people with 2 devices each: 14 inbox writes per message.",
      "Fan-out on read (devices pull the conversation log)": "A city transit channel with 200,000 followers posts a delay notice; each follower’s app reads the channel when opened.",
    },
  },
  {
    question: "Must every message reach every device, even after days offline?",
    answers: {
      "Fan-out on write (per-device inboxes)": "Yes. Each device’s backlog is a single range read on reconnect.",
      "Fan-out on read (devices pull the conversation log)": "Readers fetch from their cursor; missed items are just older log entries.",
    },
    examples: {
      "Fan-out on write (per-device inboxes)": "A tablet off for a week gets its 300 queued messages from its inbox when it comes back.",
      "Fan-out on read (devices pull the conversation log)": "A follower opens a news channel after a week and scrolls back through the log.",
    },
  },
  {
    question: "Is content encrypted per recipient device?",
    answers: {
      "Fan-out on write (per-device inboxes)": "Fits: each device needs its own copy or its own key material anyway.",
      "Fan-out on read (devices pull the conversation log)": "Harder: one shared log needs a group key that every reader holds.",
    },
    examples: {
      "Fan-out on write (per-device inboxes)": "An end-to-end encrypted 1:1 chat where the sender encrypts for each of the recipient’s devices.",
      "Fan-out on read (devices pull the conversation log)": "A public announcement channel whose posts are not secret.",
    },
  },
  {
    question: "Which cost do you prefer to pay?",
    answers: {
      "Fan-out on write (per-device inboxes)": "Write amplification on send; cheap, simple reads.",
      "Fan-out on read (devices pull the conversation log)": "One write per message; every open reads and merges logs.",
    },
    examples: {
      "Fan-out on write (per-device inboxes)": "A messenger where users read far more often than they post per group.",
      "Fan-out on read (devices pull the conversation log)": "A channel with one poster and an audience most of whom never open it.",
    },
  },
];

export const KOTLIN_ACCEPT = `data class Stored(val seq: Long, val created: Boolean)

class ChatService(
    private val db: ChatDatabase,
    private val outbox: Outbox, // fan-out happens after commit, from this table
) {
    /** Handles a "send" frame. Safe to call again with the same clientMsgId. */
    fun accept(conversationId: String, senderId: String, clientMsgId: String, body: ByteArray): Stored =
        db.transaction { tx ->
            // Lock the conversation row: serialises seq assignment for this chat only.
            val conversation = tx.lockConversation(conversationId)
            tx.findByClientId(conversationId, senderId, clientMsgId)
                ?.let { return@transaction Stored(it.seq, created = false) } // retry: re-ack, store nothing

            val seq = conversation.lastSeq + 1
            tx.insertMessage(conversationId, seq, senderId, clientMsgId, body)
            tx.updateLastSeq(conversationId, seq)
            outbox.record(tx, conversationId, seq) // same transaction: no message without its fan-out
            Stored(seq, created = true)
        }
}`;

export const PITFALLS: Pitfall[] = [
  { mistake: "Ordering by the sender’s clock", consequence: "Phone clocks drift and can be set by hand, so a reply can sort above the question. Order by a server-assigned sequence per conversation." },
  { mistake: "Retrying a send without a client message id", consequence: "A lost ack makes the client resend, the server stores a second copy and the recipient sees the message twice." },
  { mistake: "Showing “sent” before the message is durably stored", consequence: "A server crash after the tick loses a message the sender believes was delivered." },
  { mistake: "One inbox per user instead of per device", consequence: "The phone acks and the server deletes the copy, so the laptop that was offline never receives it." },
  { mistake: "Treating the live push and the offline drain as unrelated paths", consequence: "A new message overtakes the backlog on reconnect. Devices must detect gaps by sequence number and wait or fetch." },
  { mistake: "Global sequence numbers for all chats", consequence: "One counter becomes a bottleneck for the whole system. Order only matters within a conversation." },
  { mistake: "Fanning out a group message inside the send request", consequence: "A 1,024-member group makes the sender wait for a thousand writes. Commit once, ack, then fan out asynchronously." },
];

export const TAKEAWAYS: React.ReactNode[] = [
  "Store, then forward: the single tick means the message is durable on the server, before any delivery.",
  "Delivery is at least once; a client message id makes the server-side store idempotent, so the screen shows each message once.",
  "A server-assigned sequence number per conversation gives one order everyone agrees on, and lets a device spot a gap.",
  "Queue per device, not per user, and drain in sequence order on reconnect; cursors make acks cumulative.",
  "Gateways hold sockets and a session registry maps each device to its gateway; the chat service stays stateless.",
  "Group cost is fan-out on write; cap group size, fan out asynchronously, and switch to fan-out on read for broadcast channels.",
];

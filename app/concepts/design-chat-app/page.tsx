import { Analogy } from "@/components/concept/analogy";
import { BulletList } from "@/components/concept/bullet-list";
import { Callout } from "@/components/concept/callout";
import { CodeBlock } from "@/components/concept/code-block";
import { ConceptLink } from "@/components/concept/concept-link";
import { ConceptPage } from "@/components/concept/concept-page";
import { DataTable } from "@/components/concept/data-table";
import { DecisionTable } from "@/components/concept/decision-table";
import { PitfallList } from "@/components/concept/pitfall-list";
import { Section } from "@/components/concept/section";
import { SubHeading } from "@/components/concept/sub-heading";
import { Takeaways } from "@/components/concept/takeaways";
import { ChatAppProvider, ChatSim, ShowChat } from "@/components/sims/chat-app/chat-sim";
import { FlowChain } from "@/components/viz/flow-chain";
import { StickySim } from "@/components/viz/sticky-sim";
import { conceptMetadata } from "@/lib/metadata";
import {
  ANALOGY, BOTTLENECKS, DECIDE_OPTIONS, DECISIONS, ESTIMATES, FRAMES, FUNCTIONAL, KOTLIN_ACCEPT, NON_FUNCTIONAL, PITFALLS,
  TABLES, TAKEAWAYS,
} from "./content";

const slug = "design-chat-app";
export const metadata = conceptMetadata(slug);
const link = "underline underline-offset-4 hover:text-flow-primary";

export default function ChatAppPage() {
  return (
    <ConceptPage slug={slug}>
      <ChatAppProvider>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div className="lg:order-2"><StickySim><ChatSim /></StickySim></div>
          <div className="space-y-14 lg:order-1">
            <Section id="requirements" title="Requirements">
              <p>
                “Design WhatsApp” is really four problems: keep a connection open to every online device, deliver each
                message exactly once on screen and in the same order for everyone, hold messages for devices that are
                offline, and report back what happened (the ticks). Pin the scope down first.
              </p>
              <SubHeading>Functional</SubHeading>
              <BulletList items={FUNCTIONAL} />
              <SubHeading>Non-functional</SubHeading>
              <BulletList items={NON_FUNCTIONAL} />
              <p>Out of scope unless asked: voice and video calls, stories or status updates, payments, message search.</p>
            </Section>

            <Section id="estimates" title="Back-of-the-envelope estimates">
              <p>
                Illustrative inputs: 500 million daily users, 40 messages sent each per day, a peak three times the
                average, 30% of users connected at the peak and 200 bytes per message. The method is on the{" "}
                <ConceptLink slug="back-of-envelope-estimation" className={link}>back-of-the-envelope estimation</ConceptLink> page.
              </p>
              <DataTable columns={["Quantity", "How", "Result"]} rows={ESTIMATES} />
              <p>
                Two numbers shape the design. Hundreds of thousands of sends per second is a write-heavy workload, so the
                message store must be partitioned. And 150 million open sockets is a connection-holding problem, separate
                from message processing. 500,000 per gateway is a conservative figure: in January 2012 WhatsApp reported
                more than 2 million TCP connections on a single FreeBSD server running Erlang
                (<a className={link} href="https://blog.whatsapp.com/1-million-is-so-2011">WhatsApp blog, “1 million is so 2011”</a>).
                Media is not in these numbers; it goes to blob storage (see follow-ups).
              </p>
            </Section>

            <Section id="api" title="API: a persistent connection and a few frames">
              <p>
                Polling for new messages wastes requests and adds delay, so each device keeps one long-lived connection to a
                gateway, usually a <ConceptLink slug="websockets" className={link}>WebSocket</ConceptLink> (or a raw TCP or
                MQTT-style socket on mobile). The{" "}
                <ConceptLink slug="real-time-updates" className={link}>real-time updates</ConceptLink> page compares it with
                polling and server-sent events. Five frames carry the core flow (illustrative JSON; production apps use a
                compact binary encoding).
              </p>
              <CodeBlock language="json" caption="Client → server: send (clientMsgId is generated once, reused on every retry)" code={FRAMES.send} />
              <CodeBlock language="json" caption="Server → sender: ack once stored (shows one tick)" code={FRAMES.ack} />
              <CodeBlock language="json" caption="Server → each recipient device: the message" code={FRAMES.deliver} />
              <CodeBlock language="json" caption="Device → server: cumulative delivery ack (read receipts use the same shape with type “read”)" code={FRAMES.deviceAck} />
              <CodeBlock language="json" caption="Device → server on reconnect: “here is the last seq I have per conversation”" code={FRAMES.sync} />
              <p>
                History pages, media upload URLs, group management and login are ordinary request/response calls over HTTPS;
                only the hot path rides the socket.
              </p>
            </Section>

            <Section id="data-model" title="Data model">
              <DataTable columns={["Table", "Key", "Columns", "Why"]} rows={TABLES} />
              <p>
                Everything is keyed by conversation so it can be split across shards by <code>conversation_id</code> (see{" "}
                <ConceptLink slug="database-scaling" className={link}>database scaling</ConceptLink> and{" "}
                <ConceptLink slug="consistent-hashing" className={link}>consistent hashing</ConceptLink>). Order is only promised
                inside a conversation, which is what makes that split possible: there is no global counter.
              </p>
            </Section>

            <Section id="high-level" title="High-level design">
              <FlowChain label="Path of one message" steps={[
                { label: "Alice’s app", detail: "send frame" },
                { label: "Connection gateway", detail: "holds the socket", tone: "primary" },
                { label: "Chat service", detail: "dedupe, assign seq", tone: "primary" },
                { label: "Message store", detail: "durable: ack ✓", tone: "success" },
                { label: "Per-device inboxes", detail: "fan-out", tone: "side" },
                { label: "Bob’s gateway(s)", detail: "looked up in sessions" },
                { label: "Bob’s devices", detail: "ack ✓✓" },
              ]} />
              <p>
                <strong>Gateways</strong> only hold sockets, authenticate devices and forward frames. On connect a gateway
                writes <code>device → gateway</code> into the <strong>session registry</strong> with a TTL that heartbeats refresh,
                so a crashed gateway’s entries expire on their own; that is{" "}
                <ConceptLink slug="service-discovery" className={link}>service discovery</ConceptLink> at the level of single
                devices. The <strong>chat service</strong> is stateless: it dedupes, assigns the sequence number, stores, acks, and
                hands off fan-out. Fan-out writes each recipient device’s inbox and, for every device the registry says is
                online, pushes the message to its gateway. Offline devices get a push notification instead.
              </p>
              <Analogy items={ANALOGY} />
            </Section>

            <Section id="store-and-forward" title="Deep dive: store, then forward">
              <p>
                The single tick is a promise: the message is durable on the server. So the chat service writes the message
                before it acks or forwards anything. Send one message with everyone online: it is stored as #1 and pushed to
                both of Bob’s devices, and the tick turns double.
              </p>
              <ShowChat action={{ type: "preset", name: "basic" }}>Send with everyone online</ShowChat>
              <p>
                Take Bob’s laptop offline and send two more. The phone gets them live; the laptop’s copies wait in its own
                inbox. Alice already sees ✓✓, because delivered means “reached a device of every recipient”, not every device.
              </p>
              <ShowChat action={{ type: "preset", name: "offline" }}>Laptop offline, send two</ShowChat>
              <p>
                Inboxes are per device and work like a queue (each item is consumed and deleted by one reader), not a
                publish-subscribe topic; the{" "}
                <ConceptLink slug="message-queue-vs-pubsub" className={link}>message queue vs pub/sub</ConceptLink> page draws that line.
              </p>
            </Section>

            <Section id="idempotent-send" title="Deep dive: retries without duplicates">
              <p>
                Networks lose acks, not just messages. When Alice’s app does not hear back it must resend, because it cannot
                tell “never arrived” from “arrived, ack lost”. Untick <strong>Client message ids</strong>, press{" "}
                <strong>Lose next ack</strong> and send: the server stores the retry as a new message and Bob sees m1 twice.
              </p>
              <ShowChat action={{ type: "preset", name: "dupNoId" }}>Lose the ack without client ids</ShowChat>
              <p>
                With a client message id, generated once when the user hits send and reused on every retry, the server finds
                the id already stored and just re-acks with the original sequence number. Delivery is still at least once on
                the wire; the store is idempotent, so the effect is once. The{" "}
                <ConceptLink slug="idempotency" className={link}>idempotency</ConceptLink> page covers keys in general and{" "}
                <ConceptLink slug="kafka-delivery-guarantees" className={link}>Kafka delivery guarantees</ConceptLink> the same
                at-least-once-plus-dedupe idea for a log.
              </p>
              <ShowChat action={{ type: "preset", name: "dupWithId" }}>Lose the ack with client ids</ShowChat>
              <p>
                The same applies one hop later: if a device’s ack is lost, the server pushes the message again, and the device
                drops it because it already has that sequence number.
              </p>
            </Section>

            <Section id="ordering" title="Deep dive: one order for everyone">
              <p>
                Why not sort by the sender’s timestamp? Two senders’ clocks disagree (see{" "}
                <ConceptLink slug="clock-synchronization" className={link}>clock synchronisation</ConceptLink>), and even one
                sender’s messages can reach a device out of order. The common case is reconnect: the device’s socket comes up, a
                brand-new message is pushed live, and the backlog from its inbox is still being drained.
              </p>
              <p>
                Untick <strong>Sequence numbers</strong>, take the laptop offline, send three, then press{" "}
                <strong>Reconnect while m4 arrives</strong>. The device shows messages in arrival order: m4 first.
              </p>
              <ShowChat action={{ type: "preset", name: "raceNoSeq" }}>Reconnect race without sequence numbers</ShowChat>
              <p>
                With a server-assigned sequence number per conversation, the device knows its last shown is #0, so #4 means #1–#3
                are missing. It holds #4 (dashed), the drain delivers #1–#3, and #4 is released after them. A device that waits too
                long for a gap asks the server for the range explicitly.
              </p>
              <ShowChat action={{ type: "preset", name: "raceSeq" }}>Same race with sequence numbers</ShowChat>
              <Callout>
                The sequence number is assigned once, by the chat service, under a per-conversation lock or a conditional write.
                That is a serialisation point per chat, cheap for small chats and the reason very large groups are capped.
              </Callout>
            </Section>

            <Section id="offline" title="Deep dive: offline devices and reconnects">
              <p>
                Bring the laptop back and its inbox drains in sequence order. In a real protocol the device sends a{" "}
                <code>sync</code> frame with its last sequence number per conversation and the server streams everything after it;
                cumulative acks (<code>upToSeq</code>) let the server delete a whole range at once.
              </p>
              <ShowChat action={{ type: "preset", name: "drain" }}>Reconnect the laptop</ShowChat>
              <p>
                The sender can be offline too. Disconnect Alice and send: messages wait in her own outbox with a clock icon. On
                reconnect her app resends them in order, with the same client ids, so any that had in fact reached the server are
                deduplicated.
              </p>
              <ShowChat action={{ type: "preset", name: "senderOffline" }}>Alice sends while offline</ShowChat>
              <p>
                A phone with the app in the background has no socket. Mobile operating systems wake it through their push
                services (Apple Push Notification service, Firebase Cloud Messaging); the push only needs to say “you have
                messages”, and the app connects and syncs.
              </p>
            </Section>

            <Section id="receipts" title="Deep dive: receipts">
              <p>
                Receipts are computed, not guessed: ✓ when the store commits, ✓✓ when a device of every recipient has acked
                delivery, blue when every recipient has read it. They travel back as small frames like the one above and are
                stored as per-device cursors (<code>last_delivered_seq</code>, <code>last_read_seq</code>), so one frame
                acknowledges a whole run of messages.
              </p>
              <ShowChat action={{ type: "preset", name: "read" }}>Send two and read them</ShowChat>
              <p>
                In a group, “delivered” and “read” wait for every member, so the server aggregates cursors per member and sends
                the sender one update when the last one moves.
              </p>
            </Section>

            <Section id="groups" title="Deep dive: group fan-out">
              <p>
                Switch to <strong>Group of 4</strong>. One send is stored once and written to 4 device inboxes: Bob’s two, Carol’s
                and Dan’s. With Dan offline the message stays at one tick until his phone reconnects.
              </p>
              <ShowChat action={{ type: "preset", name: "group" }}>Group message with one member offline</ShowChat>
              <p>
                Fan-out cost grows with members × devices. WhatsApp groups allow up to 1,024 members
                (<a className={link} href="https://blog.whatsapp.com/communities-now-available">WhatsApp blog, November 2022</a>);
                with a phone plus four linked devices each, one message to a full group is up to 1,023 × 5 = 5,115 device
                deliveries. That is fan-out on write, the same trade the{" "}
                <ConceptLink slug="fan-out-read-vs-write" className={link}>fan-out on read vs write</ConceptLink> page explores
                for feeds. Do it asynchronously after the commit, and for broadcast-sized audiences let readers pull instead
                (see “How to decide” below).
              </p>
              <p>
                With end-to-end encryption the sender cannot hand the server plaintext to copy. WhatsApp’s whitepaper describes
                Signal’s Sender Keys for groups: each member distributes a sender key to the others over pairwise encrypted
                sessions once, then encrypts each message a single time and the server performs server-side fan-out of that one
                ciphertext to all participants (<a className={link} href="https://www.whatsapp.com/security/WhatsApp-Security-Whitepaper.pdf">WhatsApp encryption overview</a>).
              </p>
            </Section>

            <Section id="multi-device" title="Deep dive: multiple devices per user">
              <p>
                Each device in the sim has its own inbox and its own last sequence number. That is the core of multi-device:
                the user is not the unit of delivery, the device is. WhatsApp’s 2021 multi-device design lets up to four companion
                devices work without the phone online; each device has its own identity key, and the sending client encrypts a
                message separately for every device of the sender and the recipient (“client-fanout”)
                (<a className={link} href="https://engineering.fb.com/2021/07/14/security/whatsapp-multi-device/">Meta engineering, “How WhatsApp enables multi-device capability”</a>).
                A newly linked device gets recent history as an encrypted bundle from the primary phone rather than from the
                server.
              </p>
            </Section>
          </div>
        </div>
      </ChatAppProvider>

      <div className="max-w-3xl space-y-14">
        <Section id="bottlenecks" title="Bottlenecks and trade-offs">
          <DataTable columns={["Where", "Why it hurts", "Mitigation"]} rows={BOTTLENECKS} />
          <p>
            Two trade-offs to name explicitly. <strong>Server history vs store-until-delivered</strong>: keeping messages after
            delivery makes new devices and search easy but multiplies storage and what a breach exposes; deleting after the
            last device acks keeps the server small but moves history to the clients. <strong>Availability vs ordering</strong>:
            during a shard failover a conversation’s writes pause until a new leader owns its counter, because accepting writes
            on two sides would assign the same sequence number twice. Reconnect storms after a gateway failure are covered on
            the <ConceptLink slug="websockets" className={link}>WebSockets</ConceptLink> page.
          </p>
        </Section>
      </div>

      <Section id="how-to-decide" title="How to decide: fan-out on write or fan-out on read">
        <DecisionTable options={DECIDE_OPTIONS} rows={DECISIONS} />
      </Section>

      <div className="max-w-3xl space-y-14">
        <Section id="follow-ups" title="Follow-up questions interviewers ask">
          <SubHeading>How big can a group get?</SubHeading>
          <p>
            Cap it, because fan-out on write and the per-conversation counter both scale with group size. Past a few
            thousand members it is a broadcast channel: one writer or a few, readers pull from the log, receipts are
            counts rather than per-member ticks.
          </p>
          <SubHeading>How do photos and videos work?</SubHeading>
          <p>
            Not through the chat path. The app uploads the file (encrypted with a fresh key when the chat is end-to-end
            encrypted) to blob storage, then sends an ordinary message holding the blob reference, the key and a hash; the
            recipient downloads it, ideally from a <ConceptLink slug="cdn" className={link}>CDN</ConceptLink>. See{" "}
            <ConceptLink slug="blobs-and-large-objects" className={link}>blobs and large objects</ConceptLink> for direct
            uploads with presigned URLs.
          </p>
          <SubHeading>What changes with end-to-end encryption?</SubHeading>
          <p>
            The server stores and routes ciphertext and metadata only: it can still dedupe on the client id, assign sequence
            numbers and fan out, but it cannot read, index or moderate content. Keys are per device, which is why fan-out
            ends up per device.
          </p>
          <SubHeading>How does an offline phone learn it has messages?</SubHeading>
          <p>
            A push notification through the platform’s push service wakes the app, which opens its socket and sends a sync
            frame. The notification should carry no plaintext beyond what the product allows.
          </p>
          <SubHeading>How do several devices stay consistent?</SubHeading>
          <p>
            Per-device inboxes and cursors for messages; the sender’s other devices are recipients too, so their copy of
            the chat shows what was sent elsewhere. Read state syncs by sending a read cursor to the user’s own devices.
          </p>
          <SubHeading>How do online status and “typing…” work?</SubHeading>
          <p>
            Ephemeral events sent over the same sockets, never stored, only to users who have the chat open. Losing one is
            harmless, so they skip the store, the sequence and the inbox.
          </p>
        </Section>

        <Section id="in-code" title="What it looks like in code" collapsible>
          <p>Server-side handling of a send frame: dedupe by client id and assign the next sequence number in one transaction.</p>
          <CodeBlock language="kotlin" caption="ChatService.accept" code={KOTLIN_ACCEPT} />
          <p>
            The fan-out is recorded in the same transaction and performed after commit (the transactional outbox), so a crash
            between “stored” and “fanned out” cannot lose deliveries.
          </p>
        </Section>

        <Section id="mistakes" title="Common mistakes"><PitfallList items={PITFALLS} /></Section>
        <Section id="key-takeaways" title="Key takeaways"><Takeaways items={TAKEAWAYS} /></Section>
      </div>
    </ConceptPage>
  );
}

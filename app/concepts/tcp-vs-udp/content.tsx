/** Text and data for the TCP vs UDP page, kept apart from its layout in page.tsx. */
import type { AnalogyItem } from "@/components/concept/analogy";
import type { DataTableRow } from "@/components/concept/data-table";
import type { DecisionRow } from "@/components/concept/decision-table";
import type { Pitfall } from "@/components/concept/pitfall-list";

const row = (key: string, ...cells: React.ReactNode[]): DataTableRow => ({ key, cells });

export const POST_ANALOGY: AnalogyItem[] = [
  { analogy: "TCP is a courier: before sending anything it phones to check someone is in and will sign", stands_for: "the three-way handshake, one round trip before any data" },
  { analogy: "every parcel carries a number, and the recipient signs for “everything up to parcel 5”", stands_for: "sequence numbers and cumulative ACKs" },
  { analogy: "if parcel 6 goes missing, parcels 7, 8 and 9 sit at the front desk unopened until a replacement 6 arrives", stands_for: "the receive buffer and head-of-line blocking" },
  { analogy: "when parcels keep going missing, the courier sends fewer at a time", stands_for: "congestion control shrinking the window" },
  { analogy: "UDP is a stack of postcards dropped in a postbox: no phone call first", stands_for: "no handshake, no connection state" },
  { analogy: "each card is read on its own, the moment it lands; one that never arrives is simply never read, and nobody tells the sender", stands_for: "independent datagrams with no ACKs or retransmission" },
  { analogy: "the same card can be addressed to a whole mailing list", stands_for: "multicast and broadcast" },
];

export const HANDSHAKE = `client                                    server
  │ ── SYN  seq=x ───────────────────────▶ │  t = 0
  │ ◀──────────── SYN-ACK  seq=y ack=x+1 ──│  t = ½ RTT
  │ ── ACK  ack=y+1 + first data ────────▶ │  t = 1 RTT
  │             … data flows …             │`;

export const SIDE_BY_SIDE: DataTableRow[] = [
  row("header", "Header", <><strong key="s">20–60 bytes</strong> (20 fixed, up to 40 of options)</>, <><strong key="s">8 bytes</strong>: source port, destination port, length, checksum</>),
  row("conn", "Connection", "Yes: handshake, per-connection state on both ends, orderly close", "No: each datagram stands alone"),
  row("rel", "Reliability", "Every byte is ACKed; losses are retransmitted", "None: a lost datagram is gone"),
  row("order", "Ordering", "In-order byte stream (a gap holds back everything after it)", "Whatever order they arrive in"),
  row("bound", "Message boundaries", <><strong key="s">None</strong>: a stream of bytes; two writes can arrive as one read, or one as two</>, <><strong key="s">Kept</strong>: one send is one datagram, received whole or not at all</>),
  row("flow", "Flow control", "Receive window: the receiver says how much it can buffer", "None"),
  row("cc", "Congestion control", "Built in (slow start, back off on loss; CUBIC, BBR …)", "None; the app is expected to provide it (RFC 8085)"),
  row("cast", "One-to-many", "No: a connection has exactly two ends", "Broadcast (IPv4) and multicast"),
  row("uses", "Typical uses", "Web (HTTP/1.1, HTTP/2), APIs, databases, SSH, email, file transfer", "DNS, QUIC (HTTP/3), voice and video calls, games, DHCP, NTP"),
];

export const BUILT_ON_UDP: DataTableRow[] = [
  row("dns", <strong key="s">DNS</strong>, "One small question, one small answer. A handshake would double the cost of a lookup; if the reply is lost the resolver just asks again. Answers too big for UDP come back truncated (the TC bit) and the client retries over TCP, which every DNS server must also support (RFC 7766)."),
  row("quic", <strong key="s">QUIC, HTTP/3</strong>, "Rebuilds reliability, ordering per stream, congestion control and TLS 1.3 encryption in user space, on top of UDP, because UDP is the one other transport every network path already carries."),
  row("rtc", <strong key="s">Voice and video (RTP, WebRTC)</strong>, "A frame that arrives after its play-out time is useless, so waiting for a retransmission only adds delay. The codec conceals a missing frame instead, and congestion control is done by lowering the bitrate."),
  row("games", <strong key="s">Multiplayer games</strong>, "The next position update replaces a lost one. Games add their own acknowledgements only for the few messages that must arrive (a purchase, a kill)."),
  row("lan", <strong key="s">DHCP, mDNS, service discovery</strong>, "Broadcast or multicast to everyone on the local network before you even have an address, which a two-ended TCP connection can’t do."),
];

export const KOTLIN_SOCKETS = `import java.io.DataInputStream
import java.io.DataOutputStream
import java.net.*

// TCP: the constructor connects (three-way handshake), then it's a byte stream.
Socket("example.com", 9000).use { socket ->
    socket.tcpNoDelay = true                       // send small writes now (see Nagle below)
    val out = DataOutputStream(socket.getOutputStream())
    val msg = "hello".toByteArray()
    out.writeInt(msg.size)                         // frame it: TCP keeps no message boundaries
    out.write(msg)
    out.flush()

    val input = DataInputStream(socket.getInputStream())
    val reply = ByteArray(input.readInt()).also { input.readFully(it) }
}

// UDP: no connection. One send = one datagram, delivered whole or not at all.
DatagramSocket().use { socket ->
    socket.soTimeout = 2_000                       // ms: nothing else will notice a lost reply
    val msg = "hello".toByteArray()
    socket.send(DatagramPacket(msg, msg.size, InetSocketAddress("example.com", 9000)))

    val buf = ByteArray(1_200)                     // keep datagrams under the path MTU
    val reply = DatagramPacket(buf, buf.size)
    socket.receive(reply)                          // SocketTimeoutException: resend, or give up
}`;

const TCP = "TCP";
const UDP = "UDP";
export const DECIDE_OPTIONS = [TCP, UDP];

export const DECIDE_ROWS: DecisionRow[] = [
  {
    question: "Must every byte arrive, exactly once and in order?",
    answers: { [TCP]: "Yes: a missing or reordered byte corrupts the result", [UDP]: "No: losing some data is acceptable, or a newer message replaces it" },
    examples: {
      [TCP]: "Downloading a bank statement PDF, pushing a git commit, a payment API call",
      [UDP]: "A multiplayer game’s position updates: the next one, 50 ms later, supersedes a lost one",
    },
  },
  {
    question: "Is data worthless once it is late?",
    answers: { [TCP]: "No: late is fine, missing isn’t", [UDP]: "Yes: waiting a round trip for a resend is worse than a gap" },
    examples: {
      [TCP]: "An email attachment can take three seconds longer without anyone noticing",
      [UDP]: "A video call: a lost audio frame is concealed by the codec, not waited for",
    },
  },
  {
    question: "Is the exchange one tiny request and one tiny reply?",
    answers: { [TCP]: "Fine if the connection is reused; otherwise the handshake doubles the cost", [UDP]: "One datagram each way; retry on a timeout" },
    examples: {
      [TCP]: "A service keeps a pool of open connections to its database",
      [UDP]: "A DNS lookup: one query datagram, one answer datagram, ask again if nothing comes back",
    },
  },
  {
    question: "Does one sender need to reach many receivers at once on a local network?",
    answers: { [TCP]: "One connection per receiver", [UDP]: "Multicast or broadcast: one send, every listener gets it" },
    examples: {
      [TCP]: "Copying the same build to 50 servers means 50 connections (or a tree of them)",
      [UDP]: "A laptop broadcasting DHCP Discover to get an IP address; a printer announcing itself over mDNS",
    },
  },
  {
    question: "Must it get through restrictive firewalls and proxies?",
    answers: { [TCP]: "TCP port 443 gets through almost everywhere", [UDP]: "Often blocked or rate-limited; plan a TCP fallback" },
    examples: {
      [TCP]: "A corporate network that only allows HTTPS through a proxy",
      [UDP]: "WebRTC falls back to a TURN relay over TCP/TLS, and browsers fall back from HTTP/3 to HTTP/2, when UDP is blocked",
    },
  },
  {
    question: "Do you need reliability but can’t afford TCP’s head-of-line blocking or handshake?",
    answers: { [TCP]: "Accept them: on a clean network they cost little", [UDP]: "Use QUIC (which runs on UDP) rather than inventing your own protocol" },
    examples: {
      [TCP]: "Service-to-service HTTP/2 or gRPC inside one data centre, where loss is rare",
      [UDP]: "A mobile app on flaky cellular networks moving its API to HTTP/3",
    },
  },
];

export const PITFALLS: Pitfall[] = [
  {
    mistake: "“UDP is faster”",
    consequence:
      "The bits travel at exactly the same speed. UDP skips the handshake and never waits for a resend, which matters for short exchanges and for live media; for bulk data, throughput is set by the congestion controller and the link, and a UDP sender with no congestion control just fills queues and loses more. Once your app needs every byte, you are back to paying for acknowledgements and retransmissions.",
  },
  {
    mistake: "Reinventing TCP badly on top of UDP",
    consequence:
      "Home-grown reliability usually gets timeouts, reordering, duplicate detection and above all congestion control wrong: a sender that doesn’t back off on loss hurts every other flow on the path (RFC 8085 asks UDP applications to do congestion control). If you need a reliable stream over UDP, use QUIC.",
  },
  {
    mistake: "Treating TCP reads as messages",
    consequence:
      "TCP is a byte stream: two writes of 100 bytes can arrive as one 200-byte read, or as reads of 37 and 163. Code that assumes one read equals one message works on localhost and breaks under load. Frame messages yourself: a length prefix, a delimiter, or a protocol that does it (HTTP, gRPC, WebSocket frames).",
  },
  {
    mistake: "Letting NAT and firewall state expire on a quiet UDP flow",
    consequence:
      "A NAT forgets a UDP mapping after a period of silence: RFC 4787 requires at least 2 minutes (recommending 5), and RFC 8085 notes many middleboxes use less. After that, replies from the server are dropped. Long-lived UDP flows send keep-alives, but no more often than every 15 seconds (RFC 8085). Idle TCP connections survive far longer (RFC 5382 asks for at least 2 hours 4 minutes), but get cut too in practice, so use keep-alives or reconnect logic there as well.",
  },
  {
    mistake: "Sending large UDP datagrams",
    consequence:
      "A datagram bigger than the path MTU is split into IP fragments, and losing any one fragment loses the whole datagram (some networks drop fragments outright). Keep datagrams under the path MTU; without knowing it, RFC 8085 suggests 1,280 bytes for IPv6 and 576 for IPv4.",
  },
  {
    mistake: "Small writes stuck behind Nagle’s algorithm and delayed ACKs",
    consequence:
      "By default TCP holds a small write while earlier data is unacknowledged (Nagle, RFC 896), and the receiver may delay its ACK hoping to piggyback it. Together they can add tens to hundreds of milliseconds to a chatty request/response protocol. Set TCP_NODELAY (tcpNoDelay in the JVM) for latency-sensitive traffic, and batch writes.",
  },
  {
    mistake: "Answering spoofed UDP requests with big replies",
    consequence:
      "With no handshake, a UDP server can’t tell whether the source address is real, so attackers send small queries with a victim’s address and your server floods the victim with large answers (DNS, NTP and memcached amplification attacks). Rate-limit responses and never make a reply much larger than an unauthenticated request.",
  },
];

export const TAKEAWAYS = [
  <>
    <strong>TCP</strong> gives an ordered, reliable byte stream with flow and congestion control, at the cost of a handshake, per-connection
    state and head-of-line blocking. <strong>UDP</strong> gives ports and a checksum on top of IP, and nothing else.
  </>,
  <>The handshake costs one round trip before any data (plus TLS on top); reusing connections is how TCP apps avoid paying it every time.</>,
  <>
    TCP repairs a loss with a <strong>fast retransmit after three duplicate ACKs</strong>, or, when too few later segments arrive to
    produce them, a <strong>retransmission timeout</strong> of at least 1 s (RFC 6298) that doubles on each repeat.
  </>,
  <>Because delivery is in order, one lost segment holds back everything that arrived after it: head-of-line blocking.</>,
  <>Congestion control starts with a small window (10 segments), grows it each round trip and cuts it on loss, so loss costs TCP throughput as well as time.</>,
  <>UDP fits small request/response (DNS), data that is worthless when late (calls, games), one-to-many on a LAN, and new transports built in user space (QUIC).</>,
  <>
    TCP has no message boundaries, UDP has no reliability: whichever you pick, frame messages (TCP) or handle loss, size and congestion
    yourself (UDP).
  </>,
];

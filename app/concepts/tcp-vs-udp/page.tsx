import type { Metadata } from "next";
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
import { ShowMeTcpUdp, TcpUdpProvider, type TcpUdpPreset } from "@/components/sims/tcp-udp/store";
import { TcpUdpSim } from "@/components/sims/tcp-udp/tcp-udp-sim";
import { StickySim } from "@/components/viz/sticky-sim";
import { conceptMetadata } from "@/lib/metadata";
import {
  BUILT_ON_UDP,
  DECIDE_OPTIONS,
  DECIDE_ROWS,
  HANDSHAKE,
  KOTLIN_SOCKETS,
  PITFALLS,
  POST_ANALOGY,
  SIDE_BY_SIDE,
  TAKEAWAYS,
} from "./content";

const SLUG = "tcp-vs-udp";

export const metadata: Metadata = conceptMetadata(SLUG);

const link = "underline underline-offset-4 hover:text-flow-primary";

function Show({ preset, children }: { preset: TcpUdpPreset; children: React.ReactNode }) {
  return <ShowMeTcpUdp action={{ type: "preset", preset }}>{children}</ShowMeTcpUdp>;
}

function Row({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap gap-2">{children}</div>;
}

export default function TcpVsUdpPage() {
  return (
    <ConceptPage slug={SLUG}>
      <TcpUdpProvider>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div className="lg:order-2">
            <StickySim>
              <TcpUdpSim />
            </StickySim>
          </div>

          <div className="space-y-14 lg:order-1">
            <Section id="overview" title="Two ways to put data on the network">
              <p>
                IP moves packets between machines, best effort: a packet can be lost, duplicated or arrive out of order, and IP
                doesn’t say. The transport layer sits on top and adds <strong>ports</strong> (which program on the machine) plus
                whatever guarantees it chooses to. The two everyone uses choose opposite ends:
              </p>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>TCP</strong> (RFC 9293, which in 2022 replaced the original RFC 793) turns those packets into a{" "}
                    <strong>reliable, ordered byte stream</strong> between exactly two ends, and paces itself so it doesn’t
                    overwhelm the receiver or the network.
                  </>,
                  <>
                    <strong>UDP</strong> (RFC 768, three pages long) adds ports, a length and a checksum to each packet, and
                    nothing else: <strong>no connection, no acknowledgements, no ordering, no pacing</strong>.
                  </>,
                ]}
              />
              <Analogy items={POST_ANALOGY} />
              <p>
                The sim sends the same 24 numbered packets over the same link twice, once with each. The link loses exactly the
                same first transmissions for both, so every difference you see comes from the protocol. Each column is one packet;
                its height is when that packet reached the application. Click packets to drop them, raise the random loss, or
                press play to replay the run over time.
              </p>
            </Section>

            <Section id="connection-setup" title="Connection setup: a round trip before the first byte">
              <p>
                Before TCP sends any data, the two ends agree on starting sequence numbers with a{" "}
                <strong>three-way handshake</strong>:
              </p>
              <CodeBlock language="text" caption="TCP’s three-way handshake" code={HANDSHAKE} />
              <p>
                The client may put data on the third packet, so the cost is <strong>one round trip</strong> before data moves. TLS
                then adds its own handshake on top (one more round trip with TLS 1.3). Closing is a separate exchange of{" "}
                <code>FIN</code>s, one per direction, and the side that closes first keeps the connection’s state in{" "}
                <code>TIME_WAIT</code> for a while afterwards. UDP has none of this: the first datagram can carry data at t = 0.
              </p>
              <Row>
                <Show preset="clean">Show me: no loss, 100 ms RTT</Show>
                <Show preset="far">Same, 300 ms RTT</Show>
              </Row>
              <p>
                With no loss at all, TCP still finishes a round trip behind, because of the handshake, and a little more because
                it ramps up its window instead of sending everything at once. On a 300 ms intercontinental round trip the gap
                is far bigger. TCP Fast Open (RFC 7413, experimental) lets a returning client send data in the SYN using a cookie
                from an earlier connection, but it is rarely used on the open web; reusing connections (keep-alive, connection pools) is
                how TCP applications actually avoid the cost.
              </p>
            </Section>

            <Section id="reliability" title="Reliability: ACKs, fast retransmit and timeouts">
              <p>
                Every byte TCP sends has a <strong>sequence number</strong>. The receiver answers with a{" "}
                <strong>cumulative ACK</strong>: “I have everything up to byte <em>n</em>, send <em>n</em> next.” When a segment
                is lost, every later segment that arrives produces the same ACK again, a <strong>duplicate ACK</strong>. The
                sender repairs the loss one of two ways:
              </p>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>Fast retransmit</strong> (RFC 5681): after <strong>three duplicate ACKs</strong> the sender assumes the
                    segment is lost (not just reordered) and resends it at once. Cost: roughly one extra round trip.
                  </>,
                  <>
                    <strong>Retransmission timeout (RTO)</strong> (RFC 6298): if no ACK comes back in time, resend. The RTO is
                    computed from measured round trips (smoothed RTT plus four times its variation), starts at 1 second and is
                    rounded up to <strong>at least 1 second</strong>; each expiry doubles it. (Linux uses a 200 ms minimum
                    instead.)
                  </>,
                ]}
              />
              <Row>
                <Show preset="fast-retransmit">Show me: lose packet 6</Show>
                <Show preset="timeout">Lose the last packet</Show>
              </Row>
              <p>
                Losing packet 6 costs TCP about one round trip: packets 7, 8 and 9 arrive, three duplicate ACKs go back, and 6
                is resent. Losing the <em>last</em> packet is much worse: nothing arrives after it, so no duplicate ACKs, and the
                sender sits out the full 1-second timeout. UDP, in both cases, just never delivers that one packet and nobody is
                told.
              </p>
            </Section>

            <Section id="ordering" title="Ordering and head-of-line blocking">
              <p>
                TCP hands the application a stream of bytes <strong>in order</strong>. When packet 6 is missing, packets 7 to 20
                arrive fine but can’t be handed over yet: they wait in the receive buffer (orange in the sim) until the resent 6
                arrives, then all go up at once. That’s <strong>head-of-line blocking</strong>: one loss delays everything
                behind it, even data that has nothing to do with the lost bytes.
              </p>
              <p>
                UDP hands each datagram over the moment it arrives, so packet 7 reaches the app on time and packet 6 never does.
                The application decides whether that gap matters. On a real network packets can also be reordered; UDP passes
                them up in arrival order, and TCP sorts them back into sequence. (This sim’s link never reorders.)
              </p>
              <Callout tone="side">
                The same thing happens one layer up: HTTP/2 multiplexes many requests on one TCP connection, so a single lost
                packet stalls every request on it. That is the problem HTTP/3 was built to fix (below, and in{" "}
                <ConceptLink slug="http-versions" className={link}>
                  HTTP versions
                </ConceptLink>
                ).
              </Callout>
            </Section>

            <Section id="flow-and-congestion-control" title="Flow control and congestion control">
              <p>TCP limits how much unacknowledged data is in flight in two ways, and sends no more than the smaller of them:</p>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>Flow control</strong> protects the <em>receiver</em>: every ACK carries a receive window, the free
                    space in its buffer, and the sender never exceeds it. (Not modelled in the sim; its receiver never fills up.)
                  </>,
                  <>
                    <strong>Congestion control</strong> protects the <em>network</em>. The sender keeps a congestion window
                    (cwnd). It starts small, <strong>10 segments</strong> on modern stacks (RFC 6928; older ones used 2–4), and in{" "}
                    <strong>slow start</strong> grows by one segment per ACK, doubling every round trip. On three duplicate ACKs
                    it <strong>halves</strong> (Reno, RFC 5681); on a timeout it drops to <strong>one segment</strong> and starts
                    over. Once the window reaches the slow-start threshold (set to half the data in flight at the last loss), it grows
                    by only about one segment per round trip: congestion avoidance.
                  </>,
                ]}
              />
              <Show preset="heavy-loss">Show me: 15% random loss</Show>
              <p>
                With heavy loss the window line saw-tooths down, a lost resend forces a timeout that then doubles, and TCP
                finishes seconds after UDP, which still delivered most packets on time and simply dropped the rest. The sim runs a
                simplified Reno; Linux defaults to CUBIC (RFC 9438), and BBR is a common alternative, but all of them slow down
                when the network signals congestion. UDP has no such mechanism; RFC 8085 asks applications that use it to provide
                their own.
              </p>
            </Section>

            <Section id="udp" title="What UDP gives you instead">
              <p>
                An 8-byte header (source port, destination port, length, checksum) and three properties TCP can’t offer:
              </p>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>Message boundaries.</strong> One <code>send</code> is one datagram, received whole or not at all. (A
                    datagram can carry at most 65,507 bytes over IPv4, but anything above the path MTU gets fragmented; see the
                    mistakes below.)
                  </>,
                  <>
                    <strong>No connection state.</strong> A server holds nothing per client between datagrams, so one socket can
                    answer millions of clients. The flip side: it can’t tell a real client from a spoofed address.
                  </>,
                  <>
                    <strong>Broadcast and multicast.</strong> One datagram to every host on the local network, or to every member
                    of a group. A TCP connection always has exactly two ends.
                  </>,
                ]}
              />
              <Show preset="live">Show me: live video, lose packet 6</Show>
              <p>
                For live video the question isn’t <em>whether</em> a frame arrives but <em>whether it arrives before it has to be
                shown</em>. Over UDP one frame is missing and the decoder papers over it. Over TCP that frame arrives late after
                its resend, and the frames held behind it miss their deadlines too: one loss becomes a visible freeze.
              </p>
            </Section>

            <Section id="built-on-udp" title="What gets built on UDP, and why">
              <DataTable columns={["Protocol", "Why UDP"]} rows={BUILT_ON_UDP} />
              <p>
                Look-ups for names go over UDP first (see{" "}
                <ConceptLink slug="dns" className={link}>
                  DNS
                </ConceptLink>
                ), while browser push channels such as{" "}
                <ConceptLink slug="websockets" className={link}>
                  WebSockets
                </ConceptLink>{" "}
                and server-sent events run over TCP (compare the options in{" "}
                <ConceptLink slug="real-time-updates" className={link}>
                  real-time updates
                </ConceptLink>
                ).
              </p>
            </Section>

            <Section id="quic" title="TCP’s limits, and QUIC on top of UDP">
              <p>
                For the modern web, TCP’s design costs three things: the <strong>handshake</strong> (one round trip for TCP plus
                one for TLS 1.3, or two for TLS 1.2, before the first request), <strong>head-of-line blocking</strong> across
                every stream multiplexed on one connection, and a connection pinned to the client’s IP address and port, so
                moving from Wi-Fi to cellular kills it. Changing TCP itself is slow, because it lives in operating-system kernels
                and middleboxes on the path inspect and sometimes rewrite its headers.
              </p>
              <p>
                <strong>QUIC</strong> (RFC 9000, 2021) rebuilds a reliable transport in user space on top of UDP: TLS 1.3 is
                part of its handshake (one round trip, or zero when resuming), each stream is ordered independently so a loss
                stalls only its own stream, and a connection ID lets a connection survive a change of address. Its headers are
                encrypted, so middleboxes can’t ossify it. HTTP/3 (RFC 9114, 2022) is HTTP over QUIC.
              </p>
              <p>
                What it costs: more CPU per byte than kernel TCP with its hardware offloads, less visibility for network
                operators, and networks that block or throttle UDP, so browsers keep TCP as the fallback. See{" "}
                <ConceptLink slug="http-versions" className={link}>
                  HTTP versions
                </ConceptLink>{" "}
                for the waterfall that shows HTTP/2’s stall next to HTTP/3’s.
              </p>
            </Section>
          </div>
        </div>

        <div className="max-w-3xl space-y-14">
          <Section id="side-by-side" title="Side by side">
            <DataTable columns={["", "TCP", "UDP"]} rows={SIDE_BY_SIDE} />
          </Section>
        </div>

        <Section id="how-to-decide" title="When designing a system, which one applies?">
          <DecisionTable options={DECIDE_OPTIONS} rows={DECIDE_ROWS} />
          <div className="max-w-3xl">
            <Callout emphasis>
              Default to TCP (or a protocol on it, like HTTP). Pick UDP when late data is worthless, when exchanges are a single
              small datagram, or when you need multicast, and reach for QUIC rather than your own protocol when you want
              reliability without TCP’s blocking.
            </Callout>
          </div>
        </Section>

        <div className="max-w-3xl space-y-14">
          <Section id="in-code" title="In code" collapsible>
            <CodeBlock language="kotlin" caption="TCP vs UDP sockets on the JVM (illustrative)" code={KOTLIN_SOCKETS} />
            <SubHeading>What to notice</SubHeading>
            <BulletList
              items={[
                <>The TCP side frames each message with a length prefix, because the stream has no boundaries.</>,
                <>The UDP side needs its own timeout and retry decision: a lost datagram raises no error.</>,
                <>
                  Load balancers see this split too: an L4 balancer forwards TCP connections or UDP flows, an L7 one must
                  terminate TCP to read HTTP (see{" "}
                  <ConceptLink slug="load-balancing-l4-vs-l7" className={link}>
                    L4 vs L7 load balancing
                  </ConceptLink>{" "}
                  and{" "}
                  <ConceptLink slug="protocol-termination" className={link}>
                    protocol termination
                  </ConceptLink>
                  ).
                </>,
              ]}
            />
          </Section>

          <Section id="mistakes" title="Common mistakes">
            <PitfallList items={PITFALLS} />
          </Section>

          <Section id="key-takeaways" title="Key takeaways">
            <Takeaways items={TAKEAWAYS} />
          </Section>
        </div>
      </TcpUdpProvider>
    </ConceptPage>
  );
}

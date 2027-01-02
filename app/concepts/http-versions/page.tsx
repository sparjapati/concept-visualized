import type { Metadata } from "next";
import Link from "@/components/navigation-link";
import { Analogy } from "@/components/concept/analogy";
import { BulletList } from "@/components/concept/bullet-list";
import { Callout } from "@/components/concept/callout";
import { CodeBlock } from "@/components/concept/code-block";
import { ConceptPage } from "@/components/concept/concept-page";
import { DataTable } from "@/components/concept/data-table";
import { DecisionTable } from "@/components/concept/decision-table";
import { PitfallList } from "@/components/concept/pitfall-list";
import { Section } from "@/components/concept/section";
import { SubHeading } from "@/components/concept/sub-heading";
import { Takeaways } from "@/components/concept/takeaways";
import { PageLoadProvider, ShowMePageLoad } from "@/components/sims/http-versions/store";
import { WaterfallSim } from "@/components/sims/http-versions/waterfall-sim";
import { StickySim } from "@/components/viz/sticky-sim";
import type { Protocol } from "@/lib/sim/http-versions";
import { conceptMetadata } from "@/lib/metadata";
import {
  DECIDE_OPTIONS,
  DECIDE_ROWS,
  FRAMES,
  H10_FLOW,
  H11_FEATURES,
  HOL_BLOCK,
  PITFALLS,
  SIDE_BY_SIDE,
  TAKEAWAYS,
  TIMELINE,
  VAN_ANALOGY,
} from "./content";

const SLUG = "http-versions";

export const metadata: Metadata = conceptMetadata(SLUG);

const link = "underline underline-offset-4 hover:text-flow-primary";

function Show({ protocol, lossy = false, children }: { protocol: Protocol; lossy?: boolean; children: React.ReactNode }) {
  return <ShowMePageLoad action={{ type: "set", protocol, lossy }}>{children}</ShowMePageLoad>;
}

function Row({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap gap-2">{children}</div>;
}

export default function HttpVersionsPage() {
  return (
    <ConceptPage slug={SLUG}>
      <PageLoadProvider>
        <blockquote className="max-w-2xl border-l-2 pl-4 text-muted-foreground">
          <p className="text-pretty">“Be conservative in what you do, be liberal in what you accept from others.”</p>
          <p className="mt-1 text-sm">Jon Postel, RFC 761 (Postel’s Law)</p>
          <p className="mt-2 text-sm italic text-pretty">The principle that let HTTP evolve through four versions without breaking the web.</p>
        </blockquote>

        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div className="lg:order-2">
            <StickySim>
              <WaterfallSim />
            </StickySim>
          </div>

          <div className="space-y-14 lg:order-1">
            <Section id="overview" title="Each version fixes the last one’s bottleneck">
              <p>
                The request/response <em>semantics</em> barely change: <code>GET /users/1</code> means the same thing in every
                version. What changes is <strong>how bytes get onto the connection</strong>.
              </p>
              <DataTable columns={["", "Year", "The one-line idea"]} rows={TIMELINE} />
              <Analogy items={VAN_ANALOGY} />
              <p>
                The sim loads one page: <code>index.html</code>, then the files it references, over a 100 ms round trip. Each row
                is a connection (or, for HTTP/2 and 3, a stream); grey is a handshake, the coloured bars are requests, and a dashed
                line is a request waiting for a free connection. Pick a protocol, or use the buttons as you read.
              </p>
            </Section>

            <Section id="http-1-0" title="HTTP/1.0 (1996): one request, one connection">
              <CodeBlock language="text" caption="A connection per request" code={H10_FLOW} />
              <p>
                <strong>What it introduced</strong> over 0.9: request and response headers, status codes (200, 404, 500), methods
                beyond <code>GET</code> (<code>POST</code>, <code>HEAD</code>), <code>Content-Type</code> (so the web could carry
                images, not just HTML), and basic caching via <code>Expires</code> and <code>Pragma: no-cache</code>.
              </p>
              <p>
                <strong>What made it painful:</strong>
              </p>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>A handshake per request.</strong> On a 100 ms link that’s 100 ms wasted before every asset, and TCP
                    slow-start never gets to ramp up. (<code>Connection: keep-alive</code> existed only as a non-standard extension.)
                  </>,
                  <>
                    <strong>No <code>Host</code> header.</strong> The server couldn’t tell which site you wanted, so one IP address
                    meant one website: no virtual hosting.
                  </>,
                  <>
                    <strong><code>Content-Length</code> required.</strong> The server had to know the full size up front, so no
                    streaming of generated content.
                  </>,
                  <>
                    <strong>Weak caching</strong>, based on absolute timestamps (<code>Expires</code>), with no validators.
                  </>,
                ]}
              />
              <Show protocol="h1.0">Show me: HTTP/1.0</Show>
              <p>Seventeen files, seventeen connections, and every one pays a TCP and TLS handshake before its request.</p>
            </Section>

            <Section id="http-1-1" title="HTTP/1.1 (1997/1999): reuse the connection">
              <p>The version most of the internet still runs on internally. Its key additions:</p>
              <DataTable columns={["Feature", "Why it mattered"]} rows={H11_FEATURES} />
              <Show protocol="h1.1">Show me: HTTP/1.1</Show>
              <SubHeading>The bottleneck it left behind: head-of-line blocking</SubHeading>
              <p>
                An HTTP/1.1 connection handles <strong>one request/response at a time</strong>; the next can’t start until the
                current response is fully written:
              </p>
              <CodeBlock language="text" caption="One at a time" code={HOL_BLOCK} />
              <p>
                HTTP/1.1 did specify <strong>pipelining</strong> (send several requests without waiting), but responses still had to
                come back in request order, so one slow response stalled the rest, and buggy proxies mangled it. Every major
                browser disabled it: the classic “specified but never usable” feature.
              </p>
              <p>
                So browsers open <strong>about six parallel TCP connections per origin</strong>: six handshakes, six congestion
                windows, six times the server-side memory. In the sim, six connections take turns, and the files that don’t get
                one wait (dashed). Developers piled on more workarounds:
              </p>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>Domain sharding:</strong> serve assets from <code>img1.example.com</code>, <code>img2.example.com</code> to
                    get six connections <em>per shard</em>.
                  </>,
                  <><strong>Concatenation and sprite sheets:</strong> glue 50 JS files into one, 30 icons into one image, to cut the request count.</>,
                  <><strong>Inlining:</strong> base64 images straight into CSS.</>,
                ]}
              />
              <Show protocol="h1.1-sharded">Show me: 1.1 with domain sharding</Show>
              <p>
                Sharding buys twelve connections and a little speed, at the price of six more handshakes. All of these are
                anti-patterns under HTTP/2, which is why they quietly vanished from build tooling.
              </p>
            </Section>

            <Section id="http-2" title="HTTP/2 (2015): many requests at once, one connection">
              <p>
                It grew out of Google’s SPDY. The same semantics (methods, status codes and headers mean the same thing), and a
                completely different wire format:
              </p>
              <ol className="list-decimal space-y-2 pl-5">
                <li>
                  <strong>Binary framing instead of text.</strong> HTTP/1.x is newline-delimited text a human can read; HTTP/2 is
                  binary frames with a fixed header (length, type, flags, stream ID). Unambiguous and cheap to parse, but you now
                  need <code>curl --http2 -v</code> or Wireshark instead of <code>tcpdump</code>.
                </li>
                <li>
                  <strong>Streams and multiplexing.</strong> Each request/response pair is a <strong>stream</strong> with an ID;
                  frames from many streams interleave on one connection, and the receiver reassembles them per stream. HTTP-level
                  head-of-line blocking is gone, and so is the six-connection ceiling.
                </li>
                <li>
                  <strong>HPACK header compression.</strong> HTTP/1.1 resends the same 800 bytes of <code>Cookie</code>,{" "}
                  <code>User-Agent</code> and <code>Accept</code> on every request, uncompressed. HPACK uses a static table of
                  common headers, a dynamic table of ones already seen on the connection (so repeats become a 1-byte index), and
                  Huffman coding for the rest.
                </li>
                <li>
                  <strong>Stream prioritisation and flow control.</strong> The client can say “the CSS matters more than the
                  below-the-fold image”, and each stream has its own receive window.
                </li>
                <li>
                  <strong>Server push</strong> let the server send assets nobody had asked for yet. It was hard to do without
                  wasting bandwidth on already-cached files, and <strong>Chrome removed it in 2022</strong>;{" "}
                  <code>103 Early Hints</code> replaced the use case.
                </li>
              </ol>
              <CodeBlock language="text" caption="Frames from several streams, interleaved" code={FRAMES} />
              <Show protocol="h2">Show me: HTTP/2</Show>
              <p>One connection, one handshake, and every file goes out at once as its own stream.</p>
              <SubHeading>Practical details that trip people up</SubHeading>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    Browsers only do HTTP/2 <strong>over TLS</strong> (negotiated via ALPN as <code>h2</code>). Cleartext{" "}
                    <code>h2c</code> is in the spec, but no browser implements it.
                  </>,
                  <>
                    Header names must be <strong>lowercase</strong>; <code>Host</code> is replaced by the <code>:authority</code>{" "}
                    pseudo-header (alongside <code>:method</code>, <code>:path</code>, <code>:scheme</code>).
                  </>,
                  <>
                    <strong>Connection-specific headers are forbidden</strong>: <code>Connection</code>, <code>Keep-Alive</code>,{" "}
                    <code>Transfer-Encoding: chunked</code>. Framing handles chunking, so <code>Connection: keep-alive</code> is
                    meaningless (and a protocol error).
                  </>,
                  <>
                    The HTTP/1.1 <code>Upgrade</code> dance doesn’t exist, so WebSockets over HTTP/2 needed a separate extension
                    (RFC 8441’s extended <code>CONNECT</code>).
                  </>,
                  <>
                    <strong>gRPC requires HTTP/2</strong>, which is why it can’t run over 1.1 at all, and why an L4 balancer pins a
                    gRPC client to one backend (see{" "}
                    <Link href="/concepts/load-balancing-l4-vs-l7/" className={link}>
                      L4 vs L7 load balancing
                    </Link>
                    ).
                  </>,
                ]}
              />
            </Section>

            <Section id="http-3" title="What HTTP/2 didn’t fix: TCP head-of-line blocking">
              <p>
                Multiplexing removed blocking at the <em>HTTP</em> layer, but everything now shares <strong>one TCP
                connection</strong>, and TCP guarantees in-order delivery of its byte stream. So one lost packet stalls{" "}
                <strong>every stream</strong> on the connection until it’s retransmitted. On a lossy mobile network, HTTP/2 can be
                worse than HTTP/1.1’s six independent connections.
              </p>
              <Row>
                <Show protocol="h2" lossy>
                  Show me: HTTP/2 loses a packet
                </Show>
                <Show protocol="h1.1-sharded" lossy>
                  Same loss, 1.1 with sharding
                </Show>
                <Show protocol="h3" lossy>
                  Same loss, HTTP/3
                </Show>
              </Row>
              <p>
                That’s the whole motivation for <strong>HTTP/3</strong>: the same stream model over <strong>QUIC</strong> (on UDP),
                where streams are independent at the transport layer, so a loss on one stream doesn’t stall the others. QUIC also
                folds the TLS handshake into the transport (1 RTT, or 0-RTT on resumption) and survives network changes (Wi-Fi →
                cellular) via connection IDs. In the sim the loss stalls eight streams on HTTP/2, and only the one that lost it on
                HTTP/3.
              </p>
            </Section>
          </div>
        </div>

        <div className="max-w-3xl space-y-14">
          <Section id="side-by-side" title="Side by side">
            <DataTable columns={["", "HTTP/1.0", "HTTP/1.1", "HTTP/2"]} rows={SIDE_BY_SIDE} />
          </Section>
        </div>

        <Section id="how-to-decide" title="Which version applies where?">
          <DecisionTable options={DECIDE_OPTIONS} rows={DECIDE_ROWS} />
          <div className="max-w-3xl">
            <Callout emphasis>
              HTTP/1.0 isn’t a choice any more. It survives only as a fallback in ancient clients, some hard-coded scripts, and
              (annoyingly, until March 2026) as <strong>NGINX’s default when proxying upstream</strong>, which silently disabled
              backend keep-alive unless you set <code>proxy_http_version 1.1</code>. From NGINX 1.29.7 the default is 1.1 with
              keep-alive; on older versions you still need that line.
            </Callout>
          </div>
        </Section>

        <div className="max-w-3xl space-y-14">
          <Section id="mistakes" title="Common mistakes">
            <PitfallList items={PITFALLS} />
          </Section>

          <Section id="key-takeaways" title="Key takeaways">
            <Takeaways items={TAKEAWAYS} />
            <Callout tone="side">
              The caching headers HTTP/1.1 introduced are what{" "}
              <Link href="/concepts/caching-fundamentals/" className={link}>
                browser and CDN caches
              </Link>{" "}
              run on, and head-of-line blocking is one of the causes of a{" "}
              <Link href="/concepts/latency-percentiles/#causes" className={link}>
                long latency tail
              </Link>
              .
            </Callout>
          </Section>
        </div>
      </PageLoadProvider>
    </ConceptPage>
  );
}

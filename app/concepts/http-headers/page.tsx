import type { Metadata } from "next";
import Link from "next/link";
import { Analogy } from "@/components/concept/analogy";
import { BulletList } from "@/components/concept/bullet-list";
import { Callout } from "@/components/concept/callout";
import { CodeBlock } from "@/components/concept/code-block";
import { ConceptPage } from "@/components/concept/concept-page";
import { DataTable } from "@/components/concept/data-table";
import { DecisionTable } from "@/components/concept/decision-table";
import { Section } from "@/components/concept/section";
import { SubHeading } from "@/components/concept/sub-heading";
import { Takeaways } from "@/components/concept/takeaways";
import { CacheControlWidget } from "@/components/sims/http-headers/cache-control-widget";
import { HeadersSim } from "@/components/sims/http-headers/headers-sim";
import { HeadersProvider, ShowMeHeaders } from "@/components/sims/http-headers/store";
import { StickySim } from "@/components/viz/sticky-sim";
import { getConcept } from "@/lib/concepts";
import type { Scenario } from "@/lib/sim/http-headers";
import {
  AUTH,
  AUTH_ROWS,
  BEARER,
  BODY,
  CACHING_RESPONSE,
  CC_OPTIONS,
  CC_ROWS,
  CONDITIONAL,
  CONTENT_RESPONSE,
  COOKIE,
  COOKIE_ATTRS,
  CORS,
  ETAG,
  FETCH_METADATA,
  FORWARDED,
  FORWARDED_ROWS,
  FWD,
  HOP_BY_HOP,
  IF_MATCH_GET,
  IF_MATCH_PUT,
  LAST_MODIFIED,
  MISTAKES,
  NEGOTIATION_REQUEST,
  PARCEL_ANALOGY,
  RATE_LIMIT,
  ROUTING,
  SECURITY,
  SET_COOKIE,
  SPRING_CODE,
  SPRING_PROPS,
  TAKEAWAYS,
  TRACING,
  VALIDATOR_ROWS,
  XFF,
} from "./content";

const SLUG = "http-headers";
const concept = getConcept(SLUG);

export const metadata: Metadata = {
  title: concept.title,
  description: concept.tagline,
};

const link = "underline underline-offset-4 hover:text-flow-primary";

function Show({ scenario, children }: { scenario: Scenario; children: React.ReactNode }) {
  return <ShowMeHeaders action={{ type: "setVariant", variant: scenario, play: true }}>{children}</ShowMeHeaders>;
}

function Row({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap gap-2">{children}</div>;
}

export default function HttpHeadersPage() {
  return (
    <ConceptPage slug={SLUG}>
      <HeadersProvider>
        <blockquote className="max-w-2xl border-l-2 pl-4 text-muted-foreground">
          <p className="text-pretty">“The header is the part of the message that talks about the message.”</p>
          <p className="mt-2 text-sm italic text-pretty">
            Almost every cross-cutting concern in a web stack (caching, auth, compression, tracing, CORS, rate limiting, proxying) is a
            header, which is why header bugs look like bugs in five unrelated systems.
          </p>
        </blockquote>

        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div className="lg:order-2">
            <StickySim>
              <HeadersSim />
            </StickySim>
          </div>

          <div className="space-y-14 lg:order-1">
            <Section id="what-they-are" title="Labels on the parcel">
              <p>
                A header is <code>Name: value</code> metadata on a request or response. Names are <strong>case-insensitive</strong> (HTTP/2
                and 3 require them lowercase on the wire), values are text, and a name can repeat. See{" "}
                <Link href="/concepts/http-versions/" className={link}>
                  HTTP versions
                </Link>{" "}
                for how each version frames and compresses them.
              </p>
              <Analogy items={PARCEL_ANALOGY} />
              <p>The sim follows real exchanges hop by hop, showing which headers each hop sends, adds, strips or acts on.</p>
              <Row>
                <Show scenario="cache">Show me: a cacheable asset</Show>
                <Show scenario="hop">Show me: through a proxy</Show>
              </Row>
            </Section>

            <Section id="request" title="Request headers">
              <SubHeading>Routing and identity</SubHeading>
              <DataTable columns={["Header", "What it does"]} rows={ROUTING} />
              <SubHeading>Content negotiation</SubHeading>
              <p>The client states preferences; the server picks. <code>q=</code> values from 0 to 1 rank them:</p>
              <CodeBlock language="http" code={NEGOTIATION_REQUEST} />
              <p>
                <code>Accept</code> negotiates the media type, <code>Accept-Encoding</code> the compression, <code>Accept-Language</code> the
                language. Whatever the server varies on <strong>must</strong> be echoed in the response’s <code>Vary</code>, or caches serve
                the wrong variant to the wrong client.
              </p>
              <SubHeading>Describing the body</SubHeading>
              <DataTable columns={["Header", "Meaning"]} rows={BODY} />
              <Callout tone="failure">
                If a request carries both <code>Content-Length</code> and <code>Transfer-Encoding</code>, and a front proxy and the back-end
                disagree about which to honour, you get <strong>HTTP request smuggling</strong>: an attacker prepends bytes to the next
                user’s request. Proxies should reject requests carrying both.
              </Callout>
              <SubHeading>Authentication and state</SubHeading>
              <DataTable columns={["Header", "Notes"]} rows={AUTH} />
              <SubHeading>Caching and conditional requests</SubHeading>
              <DataTable columns={["Header", "Asks"]} rows={CONDITIONAL} />
              <Row>
                <Show scenario="revalidate">Show me: ETag and 304</Show>
              </Row>
              <p>
                <code>If-Match</code> is a lost-update guard that needs no locks. Read the resource and note its version; the response
                carries <code>ETag: &quot;v7&quot;</code>:
              </p>
              <CodeBlock language="http" code={IF_MATCH_GET} />
              <p>Then write back, conditionally:</p>
              <CodeBlock language="http" code={IF_MATCH_PUT} />
              <p>
                If someone else has written <code>&quot;v8&quot;</code> in the meantime, the server answers <code>412 Precondition Failed</code>{" "}
                instead of silently overwriting their change.
              </p>
              <SubHeading>Connection management: hop-by-hop</SubHeading>
              <DataTable columns={["Header", "Meaning"]} rows={HOP_BY_HOP} />
              <p>
                These describe <em>one connection</em>, so a proxy must consume them rather than forward them. HTTP/2 and 3 forbid them
                (except <code>TE: trailers</code>): connection management moved into the protocol. The upgrade pair is how a{" "}
                <Link href="/concepts/websockets/" className={link}>
                  WebSocket
                </Link>{" "}
                starts.
              </p>
              <SubHeading>Added by the proxy in front</SubHeading>
              <DataTable columns={["Header", "Carries"]} rows={FORWARDED} />
              <p>
                <strong>These are only as trustworthy as the hop that set them.</strong> A client can send any{" "}
                <code>X-Forwarded-For</code> it likes, so trust them only from known proxies (see{" "}
                <Link href="/concepts/forward-reverse-proxy-vpn/" className={link}>
                  forward and reverse proxies
                </Link>
                ). Without <code>X-Forwarded-Proto</code>, an app behind a TLS-terminating proxy thinks every request is plain HTTP and
                redirects in a loop (see{" "}
                <Link href="/concepts/protocol-termination/" className={link}>
                  protocol termination
                </Link>
                ). In Spring Boot that’s configuration:
              </p>
              <CodeBlock language="properties" code={SPRING_PROPS} />
              <SubHeading>Tracing and correlation</SubHeading>
              <DataTable columns={["Header", "Purpose"]} rows={TRACING} />
              <SubHeading>Fetch metadata</SubHeading>
              <CodeBlock language="http" caption="Request headers the browser adds (an excerpt)" code={FETCH_METADATA} />
              <p>
                Scripts <strong>can’t forge</strong> <code>Sec-</code> headers, which makes them a strong CSRF signal: reject
                state-changing requests with <code>Sec-Fetch-Site: cross-site</code>.
              </p>
            </Section>

            <Section id="response" title="Response headers">
              <SubHeading>Caching</SubHeading>
              <DataTable columns={["Header", "Meaning"]} rows={CACHING_RESPONSE} />
              <CacheControlWidget />
              <p>
                <code>Vary</code> and <code>private</code> are the most commonly forgotten, and both fail by serving the wrong thing from a
                cache. For per-user content, <code>Cache-Control: private</code> is a safer tool than <code>Vary: Cookie</code>. See{" "}
                <Link href="/concepts/caching-fundamentals/" className={link}>
                  caching
                </Link>{" "}
                for what these drive.
              </p>
              <Row>
                <Show scenario="vary">Show me: a missing Vary</Show>
                <Show scenario="leak">Show me: a personal page marked public</Show>
              </Row>
              <SubHeading>Content and redirects</SubHeading>
              <DataTable columns={["Header", "Meaning"]} rows={CONTENT_RESPONSE} />
              <SubHeading>Cookies</SubHeading>
              <CodeBlock language="http" caption="One response header, on its own" code={SET_COOKIE} />
              <DataTable columns={["Attribute", "Effect"]} rows={COOKIE_ATTRS} />
              <SubHeading>CORS</SubHeading>
              <DataTable columns={["Header", "Meaning"]} rows={CORS} />
              <p>
                CORS is a <strong>browser</strong> restriction, not server security: <code>curl</code> ignores it entirely.
              </p>
              <Row>
                <Show scenario="cors">Show me: a CORS preflight</Show>
              </Row>
              <SubHeading>Security headers</SubHeading>
              <DataTable columns={["Header", "Protects against"]} rows={SECURITY} />
              <SubHeading>Rate limiting</SubHeading>
              <CodeBlock language="http" caption="Headers on a 429 Too Many Requests, in the common de facto style" code={RATE_LIMIT} />
              <p>
                <code>X-RateLimit-*</code> is a de facto convention. The IETF draft has changed shape: early versions used separate{" "}
                <code>RateLimit-Limit</code>, <code>-Remaining</code> and <code>-Reset</code>; newer ones combine them into structured{" "}
                <code>RateLimit</code> and <code>RateLimit-Policy</code> headers. <code>Retry-After</code> has been standard all along.
              </p>
            </Section>

            <Section id="trip-ups" title="Things that trip people up">
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>The X- prefix is deprecated</strong> (RFC 6648): X-Forwarded-For became a de facto standard and got stuck with a
                    prefix meaning “experimental”. Pick a clear, unprefixed name.
                  </>,
                  <>
                    <strong>Hop-by-hop vs end-to-end:</strong> <code>Connection</code>, <code>Keep-Alive</code>,{" "}
                    <code>Transfer-Encoding</code>, <code>TE</code>, <code>Trailer</code>, <code>Upgrade</code>,{" "}
                    <code>Proxy-Authorization</code> and <code>Proxy-Authenticate</code> describe one connection and are stripped by proxies;
                    everything else travels intact.
                  </>,
                  <>
                    <strong>HTTP/2 and 3 changed the rules:</strong> lowercase names; <code>:method</code>, <code>:scheme</code>,{" "}
                    <code>:path</code> and <code>:authority</code> pseudo-headers; HPACK and QPACK compression; no hop-by-hop headers.
                  </>,
                  <>
                    <strong>Header size limits are real</strong> (commonly 8 KB in nginx and Tomcat): oversized cookies or a giant JWT produce
                    431 or 400, often only behind the gateway, since each proxy adds more headers.
                  </>,
                ]}
              />
              <SubHeading>Reading them in Spring</SubHeading>
              <p>
                Simplified: <code>If-None-Match</code> can list several tags, weak ones included, and Spring’s{" "}
                <code>WebRequest.checkNotModified(etag)</code> handles that parsing for you.
              </p>
              <CodeBlock language="kotlin" code={SPRING_CODE} />
            </Section>
          </div>
        </div>

        <Section id="how-to-decide" title="How to decide">
          <SubHeading>Which Cache-Control for this response?</SubHeading>
          <DecisionTable options={CC_OPTIONS} rows={CC_ROWS} />
          <SubHeading>ETag or Last-Modified for conditional requests?</SubHeading>
          <DecisionTable options={[ETAG, LAST_MODIFIED]} rows={VALIDATOR_ROWS} />
          <SubHeading>Cookie or Authorization for API auth?</SubHeading>
          <DecisionTable options={[COOKIE, BEARER]} rows={AUTH_ROWS} />
          <SubHeading>X-Forwarded-* or Forwarded?</SubHeading>
          <DecisionTable options={[XFF, FWD]} rows={FORWARDED_ROWS} />
        </Section>

        <div className="max-w-3xl space-y-14">
          <Section id="mistakes" title="Common mistakes">
            <DataTable columns={["Mistake", "Consequence"]} rows={MISTAKES} />
          </Section>

          <Section id="connections" title="Where this connects">
            <BulletList
              spacing="relaxed"
              items={[
                <>
                  <Link href="/concepts/caching-fundamentals/" className={link}>
                    Caching
                  </Link>
                  : what Cache-Control, ETag and Vary drive.
                </>,
                <>
                  <Link href="/concepts/forward-reverse-proxy-vpn/" className={link}>
                    Forward and reverse proxies
                  </Link>
                  : who adds the X-Forwarded-* headers, and why trusting them blindly is unsafe.
                </>,
                <>
                  <Link href="/concepts/protocol-termination/" className={link}>
                    Protocol termination
                  </Link>
                  : why the app needs X-Forwarded-Proto at all.
                </>,
                <>
                  <Link href="/concepts/idempotency/" className={link}>
                    Idempotency
                  </Link>{" "}
                  and{" "}
                  <Link href="/concepts/rate-limiters/" className={link}>
                    rate limiters
                  </Link>
                  : what Idempotency-Key, Retry-After and the rate-limit headers communicate.
                </>,
              ]}
            />
          </Section>

          <Section id="key-takeaways" title="Key takeaways">
            <Takeaways items={TAKEAWAYS} />
          </Section>
        </div>
      </HeadersProvider>
    </ConceptPage>
  );
}

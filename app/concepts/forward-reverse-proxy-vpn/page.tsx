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
import { PathSim } from "@/components/sims/proxies/path-sim";
import { PathProvider, ShowMePath } from "@/components/sims/proxies/store";
import { XffWidget } from "@/components/sims/proxies/xff-widget";
import { StickySim } from "@/components/viz/sticky-sim";
import { getConcept } from "@/lib/concepts";
import type { Path } from "@/lib/sim/proxies";
import {
  CONNECT_FLOW,
  EDGE_INTERACTIONS,
  EDGE_ORDER,
  ENV_CODE,
  FORWARD_USES,
  KOTLIN_CODE,
  LAYERS,
  MISTAKES,
  OFFICE_ANALOGY,
  ONE_LINE,
  REVERSE_USES,
  SIDE_BY_SIDE,
  TAKEAWAYS,
  VPN_OPTIONS,
  VPN_ROWS,
  VPN_TYPES,
  WHICH_OPTIONS,
  WHICH_ROWS,
} from "./content";

const SLUG = "forward-reverse-proxy-vpn";
const concept = getConcept(SLUG);

export const metadata: Metadata = {
  title: concept.title,
  description: concept.tagline,
};

const link = "underline underline-offset-4 hover:text-flow-primary";

function Show({ path, children }: { path: Path; children: React.ReactNode }) {
  return <ShowMePath action={{ type: "set", path }}>{children}</ShowMePath>;
}

function Row({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap gap-2">{children}</div>;
}

export default function ProxiesPage() {
  return (
    <ConceptPage slug={SLUG}>
      <PathProvider>
        <blockquote className="max-w-2xl border-l-2 pl-4 text-muted-foreground">
          <p className="text-pretty">“All problems in computer science can be solved by another level of indirection.”</p>
          <p className="mt-1 text-sm">David Wheeler</p>
          <p className="mt-2 text-sm italic text-pretty">
            These are three levels of indirection that look alike in a diagram and answer completely different questions.
          </p>
        </blockquote>

        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div className="lg:order-2">
            <StickySim>
              <PathSim />
            </StickySim>
          </div>

          <div className="space-y-14 lg:order-1">
            <Section id="whose-agent" title="Whose agent is it?">
              <p>
                All three sit in the middle of a conversation. What separates them is <strong>whose agent they are</strong>, and for the
                VPN, <strong>which layer it works at</strong>:
              </p>
              <CodeBlock language="text" code={ONE_LINE} />
              <p>
                A forward and a reverse proxy can be <strong>the same software on the same box</strong>: nginx does both. The difference
                isn’t the technology; it’s which side set it up and which side it represents.
              </p>
              <Analogy items={OFFICE_ANALOGY} />
              <p>The sim sends one HTTPS request from a laptop to a shop each way, and shows what the local network, the box in the middle, and the far end can see.</p>
              <Row>
                <Show path="direct">Show me: no middle box</Show>
                <Show path="forward">Show me: a forward proxy</Show>
              </Row>
            </Section>

            <Section id="forward-proxy" title="Forward proxy: the client’s agent">
              <p>A server that a client is configured to send its outbound requests through. Why organisations run one:</p>
              <DataTable columns={["Purpose", "How"]} rows={FORWARD_USES} />
              <p>
                It can be <strong>explicit</strong> (the client is told to use it: <code>HTTP_PROXY</code>, browser settings, a PAC file)
                or <strong>transparent</strong> (the network silently redirects ports 80 and 443 to it, and the client never knows).
              </p>
              <SubHeading>The HTTPS problem, and CONNECT</SubHeading>
              <p>A forward proxy can read and cache plain HTTP freely, but it can’t read what it can’t decrypt, so for HTTPS the client asks for a blind tunnel:</p>
              <CodeBlock language="http" code={CONNECT_FLOW} />
              <p>
                The proxy sees <strong>the hostname</strong> (from the <code>CONNECT</code> line, and usually the TLS SNI) and the byte
                volume, <strong>but not the content</strong>. That’s why corporate filtering can block a domain but not inspect a request
                body. Encrypted Client Hello can hide the SNI from the network, but not the <code>CONNECT</code> line sent to the proxy.
              </p>
              <p>
                Unless the organisation installs <strong>its own root CA</strong> on every machine. Then the proxy can terminate TLS,
                inspect, and re-encrypt with certificates it mints itself: a sanctioned man-in-the-middle. That’s how mitmproxy and Charles
                work for debugging, and why corporate laptops trust a certificate you’ve never heard of.
              </p>
              <Row>
                <Show path="forward-mitm">Show me: proxy + corporate CA</Show>
              </Row>
              <SubHeading>Where developers meet it</SubHeading>
              <CodeBlock language="bash" code={ENV_CODE} />
              <CodeBlock language="kotlin" code={KOTLIN_CODE} />
              <p>
                <strong>The classic incident:</strong> Maven, Gradle or npm hang or fail TLS validation inside a corporate network,
                because the build tool doesn’t read <code>HTTP_PROXY</code>, or because the interception CA was added to the OS truststore,
                while the JVM checks certificates against <strong>its own</strong> truststore by default.
              </p>
            </Section>

            <Section id="reverse-proxy" title="Reverse proxy: the server’s agent">
              <p>
                A server that clients talk to believing it’s the origin, which forwards to backends behind it: the workhorse of every
                production web stack. nginx, HAProxy, Envoy, Traefik, an AWS ALB, a Kubernetes Ingress, Cloudflare in front of your
                origin.
              </p>
              <DataTable columns={["Purpose", "Notes"]} rows={REVERSE_USES} />
              <p>
                <strong>Reverse proxy vs load balancer:</strong> a reverse proxy is a <em>position</em> (in front of servers, acting for
                them); load balancing is a <em>function</em> it usually performs. Nearly every L7 load balancer is a reverse proxy (see{" "}
                <Link href="/concepts/load-balancing-l4-vs-l7/" className={link}>
                  L4 vs L7
                </Link>
                ). They aren’t alternatives.
              </p>
              <Row>
                <Show path="reverse">Show me: the shop’s reverse proxy</Show>
              </Row>
              <SubHeading>The client IP becomes a security decision</SubHeading>
              <p>
                Behind a reverse proxy, the app’s “client IP” is the proxy’s. The real one arrives in <code>X-Forwarded-For</code>, and a
                client can put anything in that header. Trust only the entry your own proxy wrote:
              </p>
              <XffWidget />
            </Section>

            <Section id="vpn" title="VPN: the machine moves">
              <p>
                A <strong>Virtual Private Network</strong> creates an encrypted tunnel and a virtual network interface on your machine, so
                your traffic is routed as if you were physically on the remote network. The difference that matters is the layer:
              </p>
              <CodeBlock language="text" code={LAYERS} />
              <p>“A VPN is a proxy for everything” is roughly right in effect but wrong in mechanism: a proxy forwards requests; a VPN changes where your packets come from.</p>
              <Row>
                <Show path="vpn">Show me: a VPN</Show>
              </Row>
              <DataTable columns={["Type", "Purpose"]} rows={VPN_TYPES} />
              <p>Protocols: WireGuard (modern, small, fast, UDP), IPsec (the enterprise and site-to-site standard), OpenVPN (older, TLS-based, very portable).</p>
              <SubHeading>What a VPN does not do</SubHeading>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>It doesn’t make you anonymous.</strong> It moves your visible origin to the VPN provider: trust relocated from
                    your ISP to them, not removed.
                  </>,
                  <>
                    <strong>It doesn’t add encryption you already have.</strong> HTTPS already encrypts content; a VPN hides <em>which
                    sites</em> you visit from the local network.
                  </>,
                  <>
                    <strong>It doesn’t stop logged-in tracking.</strong> Cookies and accounts identify you whatever your IP.
                  </>,
                  <>
                    <strong>It isn’t access control.</strong> It grants network access, after which everything inside is reachable: the
                    flat-network problem Zero Trust exists to fix.
                  </>,
                ]}
              />
              <p>
                Many organisations now replace it with <strong>identity-aware proxies</strong> (Google BeyondCorp, Cloudflare Access,
                Tailscale, AWS Verified Access): each application sits behind a reverse proxy that checks identity and device posture on
                every request, with no perimeter to be inside of. That’s a reverse proxy doing the job a VPN used to do.
              </p>
            </Section>
          </div>
        </div>

        <div className="max-w-3xl space-y-14">
          <Section id="edge" title="Reverse proxy, load balancer and rate limiter">
            <p>
              They’re listed as if they were rival components, but they’re <strong>a position, a function and a policy</strong>, and in
              most stacks they’re the same process. The order of the jobs is what matters:
            </p>
            <CodeBlock language="text" code={EDGE_ORDER} />
            <p>
              <strong>Rate limit before load balancing:</strong> a rejected request should cost a TLS handshake and a <code>429</code>,
              not a backend connection, a thread and a database query (see{" "}
              <Link href="/concepts/rate-limiters/" className={link}>
                rate limiters
              </Link>{" "}
              and{" "}
              <Link href="/concepts/load-balancing/" className={link}>
                load balancing
              </Link>
              ).
            </p>
            <DataTable columns={["Interaction", "Consequence"]} rows={EDGE_INTERACTIONS} />
            <p>
              They split apart only at scale or across trust boundaries: an <strong>API gateway</strong> is a reverse proxy whose main job
              is policy (auth, quotas, per-consumer limits); a <strong>CDN</strong> terminates TLS and limits far from your origin; a{" "}
              <strong>service mesh</strong> puts balancing, retries and limits in a sidecar at every hop; and an L4 balancer often fronts
              a fleet of L7 proxies.
            </p>
          </Section>

          <Section id="side-by-side" title="Side by side">
            <DataTable columns={["", "Forward proxy", "Reverse proxy", "VPN"]} rows={SIDE_BY_SIDE} />
            <Callout emphasis>A forward proxy protects and controls the client; a reverse proxy protects and scales the server; a VPN relocates the client.</Callout>
          </Section>
        </div>

        <Section id="how-to-decide" title="How to decide">
          <SubHeading>Which one does this problem need?</SubHeading>
          <DecisionTable options={WHICH_OPTIONS} rows={WHICH_ROWS} />
          <SubHeading>Do we still need a VPN for this?</SubHeading>
          <DecisionTable options={VPN_OPTIONS} rows={VPN_ROWS} />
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
                  <Link href="/concepts/load-balancing-l4-vs-l7/" className={link}>
                    L4 vs L7 load balancing
                  </Link>
                  : the layer a proxy works at, and what it can see as a result.
                </>,
                <>
                  <Link href="/concepts/load-balancing/" className={link}>
                    Load balancing
                  </Link>
                  : how a reverse proxy picks the backend.
                </>,
                <>
                  <Link href="/concepts/rate-limiters/" className={link}>
                    Rate limiters
                  </Link>
                  : usually enforced at the reverse proxy, and only as good as its client-IP handling.
                </>,
                <>
                  <Link href="/concepts/http-versions/" className={link}>
                    HTTP versions
                  </Link>
                  : why the protocol spoken to the client and to the backend often differ.
                </>,
              ]}
            />
          </Section>

          <Section id="key-takeaways" title="Key takeaways">
            <Takeaways items={TAKEAWAYS} />
          </Section>
        </div>
      </PathProvider>
    </ConceptPage>
  );
}

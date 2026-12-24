import type { Metadata } from "next";
import Link from "next/link";
import { Analogy } from "@/components/concept/analogy";
import { BulletList } from "@/components/concept/bullet-list";
import { Callout } from "@/components/concept/callout";
import { CodeBlock } from "@/components/concept/code-block";
import { ConceptLink } from "@/components/concept/concept-link";
import { ConceptPage } from "@/components/concept/concept-page";
import { DataTable } from "@/components/concept/data-table";
import { DecisionTable } from "@/components/concept/decision-table";
import { PitfallList } from "@/components/concept/pitfall-list";
import { ProsCons } from "@/components/concept/pros-cons";
import { Section } from "@/components/concept/section";
import { SubHeading } from "@/components/concept/sub-heading";
import { Takeaways } from "@/components/concept/takeaways";
import { TermList } from "@/components/concept/term-list";
import { CdnSim } from "@/components/sims/cdn/cdn-sim";
import { CdnProvider, ShowMeCdn } from "@/components/sims/cdn/store";
import { FlowChain } from "@/components/viz/flow-chain";
import { StickySim } from "@/components/viz/sticky-sim";
import { getConcept } from "@/lib/concepts";
import type { CdnConfig } from "@/lib/sim/cdn";
import {
  CACHE_KEY_ROWS,
  CDN_CONS,
  CDN_PROS,
  DECIDE_OPTIONS,
  DECIDE_ROWS,
  DIRECTIVE_ROWS,
  EDGE_COMPUTE_ROWS,
  HEADERS_KOTLIN,
  HTML_HEAD,
  INTERVIEW_ROWS,
  MISS_PATH,
  ORIGIN_LIMITS,
  PITFALLS,
  PRIVATE_HEAD,
  PULL_PUSH_ROWS,
  PURGE_KOTLIN,
  PURGE_ROWS,
  REVALIDATE_HEAD,
  ROUTING_ROWS,
  STATIC_ASSET_HEAD,
  TAKEAWAYS,
  TARGETED_ROWS,
  TIER_ROWS,
  VENDOR_DEFAULT_ROWS,
  WAREHOUSE_ANALOGY,
  WHAT_TO_CACHE_ROWS,
} from "./content";

const SLUG = "cdn";
const concept = getConcept(SLUG);

export const metadata: Metadata = {
  title: concept.title,
  description: concept.tagline,
};

const link = "underline underline-offset-4 hover:text-flow-primary";
const ext = { target: "_blank", rel: "noreferrer", className: link } as const;

function Show({
  patch,
  warm,
  purge,
  children,
}: {
  patch: Partial<CdnConfig>;
  warm?: boolean;
  purge?: boolean;
  children: React.ReactNode;
}) {
  return <ShowMeCdn action={{ type: "demo", patch, warm, purge }}>{children}</ShowMeCdn>;
}

function Row({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap gap-2">{children}</div>;
}

export default function CdnPage() {
  return (
    <ConceptPage slug={SLUG}>
      <CdnProvider>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div className="lg:order-2">
            <StickySim>
              <CdnSim />
            </StickySim>
          </div>

          <div className="space-y-14 lg:order-1">
            <Section id="the-problem" title="The problem: one origin, users everywhere">
              <p>
                Start with one origin server (or one region of them) in North America, and users all over the world. Four things go
                wrong as the audience grows, and none of them is fixed by a faster server:
              </p>
              <TermList items={ORIGIN_LIMITS} />
              <Row>
                <Show patch={{ setup: "none" }}>Show me: no CDN</Show>
                <Show patch={{ setup: "none", spike: true }}>No CDN, 5× spike</Show>
              </Row>
              <p>
                In the sim, Asia’s users wait for a 220 ms round trip plus the origin’s time on every request, and a 5× spike pushes
                the origin past its capacity so <em>everyone</em> waits seconds. A content delivery network (CDN) moves copies of the
                responses close to the users.
              </p>
              <Analogy items={WAREHOUSE_ANALOGY} />
            </Section>

            <Section id="what-it-is" title="What a CDN does: caches at the edge">
              <p>
                A CDN is a network of points of presence (PoPs) around the world, each running{" "}
                <Link href="/concepts/forward-reverse-proxy-vpn/" className={link}>
                  reverse proxies
                </Link>{" "}
                with large caches. Your domain points at the CDN, so users connect to a nearby PoP; it answers from its cache when it
                can and forwards to your origin when it can’t. The caching rules are the ordinary HTTP ones from{" "}
                <a href="https://www.rfc-editor.org/rfc/rfc9111" {...ext}>
                  RFC 9111
                </a>
                ; the CDN is a <em>shared</em> cache, the kind{" "}
                <Link href="/concepts/caching-fundamentals/" className={link}>
                  caching fundamentals
                </Link>{" "}
                places between the browser and your servers.
              </p>
              <FlowChain steps={MISS_PATH} label="A request at an edge" />
              <Row>
                <Show patch={{ setup: "cdn", ttlS: 60 }}>Show me: edges, cold start</Show>
                <Show patch={{ setup: "cdn", ttlS: 60 }} warm>
                  Edges, warmed up
                </Show>
                <Show patch={{ setup: "cdn", ttlS: 5 * 60, spike: true }} warm>
                  Edges, 5× spike
                </Show>
              </Row>
              <p>
                Cold, every edge misses on everything and the origin still takes the load. Warm, latency falls to the 15 ms round trip
                to the local PoP for every hit, and the origin sees one request per object per PoP per TTL. The traffic is Zipf-shaped
                (a few objects get most requests), so even a minute’s TTL answers about three quarters of requests; what’s left is the
                long tail, objects nobody in that region asked for within the TTL. A spike actually <em>raises</em> the hit ratio:
                more requests per object per TTL, same number of misses.
              </p>
              <SubHeading>What it costs in return</SubHeading>
              <ProsCons
                prosLabel="What the CDN fixes"
                consLabel="What it costs"
                pros={<BulletList spacing="tight" items={CDN_PROS} />}
                cons={<BulletList spacing="tight" items={CDN_CONS} />}
              />
            </Section>

            <Section id="reaching-an-edge" title="How a user reaches the nearest edge">
              <p>
                Users type your hostname; something has to send them to a nearby PoP rather than a random one. There are two ways, and
                big CDNs are known for one or the other.
              </p>
              <DataTable columns={["", "DNS-based routing", "Anycast"]} rows={ROUTING_ROWS} />
              <p>
                <a href="https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/HowCloudFrontWorks.html" {...ext}>
                  CloudFront’s docs
                </a>{" "}
                describe the DNS approach: your hostname is a CNAME to the distribution, and CloudFront’s DNS answers with the PoP
                that “can best serve the request, typically the nearest … in terms of latency”. Akamai’s mapping system, described in
                its 2002 paper, works the same way. DNS answers are cached by resolvers, so a DNS-routed CDN gives them short TTLs to
                be able to steer traffic quickly.
              </p>
              <p>
                With anycast, Cloudflare announces the same IP prefixes from its data centres worldwide, and BGP sends each user’s packets to
                one that’s close in network terms. There is no lookup to get wrong, and a flood from botnets in many countries lands
                on many PoPs instead of one. BGP picks by path, not measured latency, so “close” is usually but not always the
                fastest.
              </p>
              <p>
                Either way, the TLS handshake now happens with the PoP, a short round trip away, and the PoP reuses warm connections
                to the origin. That alone speeds up uncacheable requests (see{" "}
                <Link href="/concepts/protocol-termination/" className={link}>
                  protocol termination
                </Link>
                ).
              </p>
            </Section>

            <Section id="tiers-and-collapsing" title="Tiers, shields and request collapsing">
              <p>
                With one cache per PoP, each PoP misses on its own: four regions asking for the same object is four origin requests,
                and a big CDN has hundreds of PoPs. Two mechanisms cut that down.
              </p>
              <p>
                <strong>Request collapsing</strong> works inside one cache: when a request misses and the fetch is in flight, later
                requests for the same cache key wait for that fetch instead of sending their own. CloudFront, Cloudflare and Fastly
                all do it by default. It’s the CDN’s built-in defence against a{" "}
                <Link href="/concepts/thundering-herd/" className={link}>
                  cache stampede
                </Link>
                . CloudFront’s docs add two limits: it only collapses requests with the same cache key, and it doesn’t when you turn
                caching off for that object.
              </p>
              <p>
                <strong>Tiered caching</strong> adds a cache between the PoPs and the origin, so all PoPs’ misses for an object meet
                in one place. An <strong>origin shield</strong> is the extreme case: a single tier beside the origin that every miss
                goes through, so the origin can see as few as one request per object.
              </p>
              <DataTable columns={["CDN", "Its tiers"]} rows={TIER_ROWS} />
              <Row>
                <Show patch={{ setup: "cdn", ttlS: 60 }} warm>
                  Show me: edges only
                </Show>
                <Show patch={{ setup: "shield", ttlS: 60 }} warm>
                  Edges + shield
                </Show>
              </Row>
              <p>
                With a 60 s TTL the shield roughly halves the origin’s requests. One detail the sim models: the shield’s response
                carries an <code>Age</code> header, so an edge copy fetched from a shield copy that’s 50 s old is fresh for only 10 more
                seconds, not another full TTL. Tiers don’t stack staleness.
              </p>
              <SubHeading>A purge is a cold start everywhere</SubHeading>
              <p>
                Purge everything and every cache is empty at once: each PoP’s next request for each object misses. The sims below start
                warm, purge, and play; watch the origin line in the chart.
              </p>
              <Row>
                <Show patch={{ setup: "cdn", ttlS: 5 * 60, spike: true, collapsing: false }} warm purge>
                  Purge in a spike, no collapsing
                </Show>
                <Show patch={{ setup: "cdn", ttlS: 5 * 60, spike: true }} warm purge>
                  With collapsing
                </Show>
                <Show patch={{ setup: "shield", ttlS: 5 * 60, spike: true }} warm purge>
                  With collapsing and a shield
                </Show>
              </Row>
              <p>
                Without collapsing, each hot object sends a fetch for every request that arrives while the first is still in flight,
                and the burst saturates the origin: responses take 2 s. Collapsing removes those duplicates, but each PoP still
                fetches every object once, so the origin is pushed close to its limit and responses slow to almost a second. With a
                shield the regions’ misses merge as well, and the origin stays well under capacity. That’s why the fix for “purges
                hurt” is usually a shield plus purging less, not a bigger origin.
              </p>
            </Section>

            <Section id="pull-vs-push" title="Pull vs push">
              <p>
                Everything so far is a <strong>pull</strong> CDN: content arrives at an edge the first time someone asks for it. In a{" "}
                <strong>push</strong> setup you put the content into storage the CDN serves from before anyone asks, and there is no
                origin server to fetch from. Today that usually means object storage as the origin (an S3 bucket behind CloudFront,
                for example), which is technically still a pull at the edge, but with nothing to overload behind it.
              </p>
              <DataTable columns={["", "Pull", "Push"]} rows={PULL_PUSH_ROWS} />
            </Section>

            <Section id="what-to-cache" title="What to put on a CDN, and what not to">
              <DataTable columns={["Content", "Cache at the edge?", "How"]} rows={WHAT_TO_CACHE_ROWS} />
              <p>
                Long-lived connections (<code>WebSocket</code>s, SSE) pass through as proxied traffic; see{" "}
                <Link href="/concepts/real-time-updates/" className={link}>
                  real-time updates
                </Link>{" "}
                for the idle timeouts that apply.
              </p>
            </Section>

            <Section id="cache-control" title="Telling the CDN what to cache: the headers">
              <p>
                The origin controls caching with response headers. The{" "}
                <Link href="/concepts/http-headers/" className={link}>
                  HTTP headers
                </Link>{" "}
                page covers them in general; these are the directives that matter for a CDN, all from RFC 9111 unless noted.
              </p>
              <DataTable columns={["Directive", "Meaning"]} rows={DIRECTIVE_ROWS} />
              <CodeBlock language="http" caption="A fingerprinted asset: cache it everywhere for a year" code={STATIC_ASSET_HEAD} />
              <SubHeading>Different rules for the CDN and the browser</SubHeading>
              <p>
                You often want the edge to keep a page for minutes (you can purge the edge) but the browser to check every time (you
                can’t purge a browser). <code>s-maxage</code> does part of that; two headers target CDNs alone:
              </p>
              <DataTable columns={["Header", "Origin", "Behaviour"]} rows={TARGETED_ROWS} />
              <CodeBlock language="http" caption="A product page: 5 minutes at the edge, revalidate in the browser, tagged for purging" code={HTML_HEAD} />
              <CodeBlock language="kotlin" caption="Setting those headers from Spring MVC" code={HEADERS_KOTLIN} />
              <SubHeading>Revalidation: stale isn’t the same as gone</SubHeading>
              <p>
                When a copy goes stale, the CDN doesn’t have to download it again. It sends a conditional request with the copy’s{" "}
                <code>ETag</code> in <code>If-None-Match</code> (CloudFront does this on expiry), and an unchanged resource comes back
                as a bodiless <code>304 Not Modified</code> that restarts the copy’s freshness.
              </p>
              <CodeBlock language="http" caption="Edge to origin: still the same, keep it" code={REVALIDATE_HEAD} />
              <p>
                <code>stale-while-revalidate</code> (
                <a href="https://www.rfc-editor.org/rfc/rfc5861" {...ext}>
                  RFC 5861
                </a>
                ) goes further: the first request after expiry gets the stale copy immediately while the refresh happens in the
                background, so no user waits on the origin for a popular object. Cloudflare’s docs now describe its support as fully
                asynchronous. <code>stale-if-error</code> keeps serving the last good copy while the origin returns 5xx errors.
              </p>
              <SubHeading>Each CDN’s defaults differ</SubHeading>
              <DataTable columns={["CDN", "When the origin sends no caching headers", "Notable behaviour"]} rows={VENDOR_DEFAULT_ROWS} />
              <CodeBlock language="http" caption="A per-user page: keep it out of every cache" code={PRIVATE_HEAD} />
            </Section>

            <Section id="cache-key" title="The cache key: hit ratio vs correctness">
              <p>
                The cache key decides which requests share a stored response. Too much in it and nothing is shared (hit ratio falls);
                too little and requests that should get different responses get the same one (a bug, or a data leak).
              </p>
              <DataTable columns={["Part", "What goes wrong"]} rows={CACHE_KEY_ROWS} />
              <Callout tone="failure">
                On 25 December 2015, during a DDoS attack, a caching configuration change made Steam’s CDN cache pages for logged-in
                users. For about 90 minutes, roughly 34,000 users saw store pages generated for someone else, with personal details
                on them (
                <a href="https://store.steampowered.com/news/19852" {...ext}>
                  Valve’s statement
                </a>
                ). The fix is in the origin’s headers (<code>private</code>, <code>no-store</code> on anything personal) and in cache
                rules that never override them.
              </Callout>
            </Section>

            <Section id="invalidation" title="Invalidation: TTL, purge or a new URL">
              <p>There are three ways to get new content to users, and they fit different content:</p>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>Let the TTL run out.</strong> Simple and free, but users see the old version for up to the TTL, so it only
                    suits content where that’s acceptable.
                  </>,
                  <>
                    <strong>Purge (invalidate)</strong> by URL, by tag or everything. It’s fast, but it’s an API call in every
                    write path, it has rate limits and sometimes costs, a big purge stampedes the origin (see the sim), and it{" "}
                    <em>can’t reach browser caches</em>.
                  </>,
                  <>
                    <strong>Change the URL.</strong> Put a hash of the content in the file name (<code>app.3f9c2b1e.js</code>), cache
                    it for a year with <code>immutable</code>, and keep the HTML that references it short-lived. A deploy publishes new
                    names; nothing needs purging, old pages still find the old files, and browsers pick up the change with the next
                    HTML.
                  </>,
                ]}
              />
              <p>
                That’s why versioned URLs win for static assets: they turn invalidation into “new object”, which every cache
                handles perfectly. Purge by tag is for content that must keep its URL, like a product page after a price change. Tag
                purges are now offered by all three big CDNs:
              </p>
              <DataTable columns={["CDN", "Purge by", "Limits and cost"]} rows={PURGE_ROWS} />
              <CodeBlock language="kotlin" caption="Purging by tag after a write (a sketch)" code={PURGE_KOTLIN} />
              <p>
                A TTL change behaves the same way in the sim as on a real CDN: copies already stored keep the expiry they were
                stored with, and only the next fetch uses the new TTL.
              </p>
            </Section>

            <Section id="dynamic-and-edge" title="API responses, personalised pages and edge compute">
              <p>
                A public API that answers the same thing to everyone (a product list, exchange rates, a leaderboard) can take{" "}
                <code>s-maxage</code> of a few seconds. At 2,000 identical requests per second, a 5 s TTL turns them into about one
                origin request per PoP every 5 seconds. Key it on the query parameters that change the answer, and never on auth
                headers unless the response is the same for every user.
              </p>
              <p>
                Personalised pages split in two: a cacheable shell (layout, product data, images) and a small per-user request (cart,
                name, recommendations) that goes to the origin with <code>private</code> or <code>no-store</code>. Some CDNs let you
                run code at the edge to do more:
              </p>
              <DataTable columns={["Product", "What runs", "Typical use"]} rows={EDGE_COMPUTE_ROWS} />
              <p>
                Edge code is good at small decisions next to the cache: rewriting headers, normalising the cache key, redirecting,
                checking a signed token, picking an A/B bucket. It is a poor home for logic that needs your database, which is still
                one region away. It’s another runtime to deploy, observe and debug, and it ties you to one vendor’s API.
              </p>
            </Section>

            <Section id="security" title="Security at the edge">
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>TLS terminates at the PoP.</strong> The CDN holds a certificate for your hostname and re-encrypts to the
                    origin. Use HTTPS on that hop too, and remember the CDN can see your traffic in the clear.
                  </>,
                  <>
                    <strong>DDoS absorption.</strong> Volumetric floods are spread over the CDN’s capacity, and cached responses are
                    served without touching you. Only misses and uncacheable requests reach the origin.
                  </>,
                  <>
                    <strong>WAF and rate limits</strong> run at the edge, before traffic crosses to your network (see{" "}
                    <Link href="/concepts/rate-limiters/" className={link}>
                      rate limiters
                    </Link>
                    ).
                  </>,
                  <>
                    <strong>Lock the origin down.</strong> All of the above is skipped by anyone who finds the origin’s address. Accept
                    traffic only from the CDN: CloudFront origin access control for S3, a secret header the CDN adds, or authenticated
                    origin pulls with client certificates.
                  </>,
                  <>
                    <strong>Signed URLs and signed cookies</strong> for private content: the origin (or your app) signs a URL or
                    cookie with an expiry and optional limits, and the edge checks the signature before serving the cached file.
                    CloudFront does this with key groups of public keys; S3 presigned URLs do the same for the bucket itself.
                  </>,
                ]}
              />
            </Section>
          </div>
        </div>

        <div className="max-w-3xl space-y-14">
          <Section id="in-interviews" title="Where it comes up in interviews">
            <DataTable columns={["Scenario", "Usual answer", "Why"]} rows={INTERVIEW_ROWS} />
            <p>
              Size it with a quick estimate (see{" "}
              <ConceptLink slug="back-of-envelope-estimation" className={link}>
                back-of-the-envelope estimation
              </ConceptLink>
              ): requests per second, the share that’s cacheable, and the hit ratio give the origin’s load; bytes per response times
              requests gives the CDN egress. When the CDN fronts APIs, it often sits in front of an{" "}
              <ConceptLink slug="api-gateway-and-api-styles" className={link}>
                API gateway
              </ConceptLink>{" "}
              and{" "}
              <Link href="/concepts/load-balancing/" className={link}>
                load balancers
              </Link>
              , and{" "}
              <Link href="/concepts/latency-percentiles/" className={link}>
                tail latency
              </Link>{" "}
              is set by the misses, not the hits.
            </p>
          </Section>
        </div>

        <Section id="how-to-decide" title="How to decide">
          <DecisionTable options={DECIDE_OPTIONS} rows={DECIDE_ROWS} />
          <div className="max-w-3xl">
            <Callout emphasis>
              Put a CDN in front of anything public that many people read. Fingerprint static assets and cache them for a year; give
              pages a short edge TTL with stale-while-revalidate, or a long one with tag purges; keep anything per-user out of the
              shared cache; add a shield when misses or purges hurt the origin.
            </Callout>
          </div>
        </Section>

        <div className="max-w-3xl space-y-14">
          <Section id="mistakes" title="Common mistakes">
            <PitfallList items={PITFALLS} />
          </Section>

          <Section id="key-takeaways" title="Key takeaways">
            <Takeaways items={TAKEAWAYS} />
          </Section>
        </div>
      </CdnProvider>
    </ConceptPage>
  );
}

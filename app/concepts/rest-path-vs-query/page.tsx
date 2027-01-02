import type { Metadata } from "next";
import Link from "@/components/navigation-link";
import { Analogy } from "@/components/concept/analogy";
import { BulletList } from "@/components/concept/bullet-list";
import { Callout } from "@/components/concept/callout";
import { CodeBlock } from "@/components/concept/code-block";
import { ConceptPage } from "@/components/concept/concept-page";
import { DecisionTable } from "@/components/concept/decision-table";
import { PitfallList } from "@/components/concept/pitfall-list";
import { Section } from "@/components/concept/section";
import { SubHeading } from "@/components/concept/sub-heading";
import { Takeaways } from "@/components/concept/takeaways";
import { CacheKeys } from "@/components/sims/rest-params/cache-keys";
import { ShowMeUrl, UrlProvider } from "@/components/sims/rest-params/store";
import { UrlSim } from "@/components/sims/rest-params/url-sim";
import { StickySim } from "@/components/viz/sticky-sim";
import type { Intent, Style } from "@/lib/sim/rest-params";
import { conceptMetadata } from "@/lib/metadata";
import { DECIDE_OPTIONS, DECIDE_ROWS, KOTLIN_CODE, PATH_REQUEST, PITFALLS, POSTAL_ANALOGY, QUERY_REQUEST, TAKEAWAYS } from "./content";

const SLUG = "rest-path-vs-query";

export const metadata: Metadata = conceptMetadata(SLUG);

const link = "underline underline-offset-4 hover:text-flow-primary";

function Show({ intent, style, children }: { intent: Intent; style: Style; children: React.ReactNode }) {
  return <ShowMeUrl action={{ type: "set", intent, style }}>{children}</ShowMeUrl>;
}

function Row({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap gap-2">{children}</div>;
}

export default function RestPathVsQueryPage() {
  return (
    <ConceptPage slug={SLUG}>
      <UrlProvider>
        <blockquote className="max-w-2xl border-l-2 pl-4 text-muted-foreground">
          <p className="text-pretty">“Cool URIs don’t change.”</p>
          <p className="mt-1 text-sm">Tim Berners-Lee, W3C (1998)</p>
          <p className="mt-2 text-sm italic text-pretty">Which is why it’s worth getting path vs query right the first time: every URL you ship is a promise.</p>
        </blockquote>

        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div className="lg:order-2">
            <StickySim>
              <UrlSim />
            </StickySim>
          </div>

          <div className="space-y-14 lg:order-1">
            <Section id="short-answer" title="The short answer">
              <p>
                <code>/users/{"{userId}"}</code>, a <strong>path parameter</strong>, is the convention for identifying{" "}
                <strong>one resource by its unique ID</strong>. <code>/users?role=admin</code>, a <strong>query parameter</strong>, is for{" "}
                <strong>filtering, searching, sorting or paging a collection</strong>, where the result could be zero, one or many items.
              </p>
              <p>
                Putting an ID in the query isn’t broken, it works, but it signals the wrong intent to everyone reading the URL: caches, API
                gateways and other engineers.
              </p>
              <Analogy items={POSTAL_ANALOGY} />
              <Row>
                <Show intent="one" style="path">
                  Show me: user 42 in the path
                </Show>
                <Show intent="one" style="query">
                  Show me: the same in the query
                </Show>
              </Row>
            </Section>

            <Section id="why" title="Why /users?userId=42 reads wrong">
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>It implies a filtered collection,</strong> which could return a list, although a unique ID returns 0 or 1.
                  </>,
                  <>
                    <strong>“Not found” means different things.</strong> <code>GET /users/42</code> for a user that doesn’t exist is{" "}
                    <strong>404 Not Found</strong>. <code>GET /users?city=Atlantis</code> matching nobody is <strong>200 OK with an empty list</strong>
                    : the collection exists, the filter matched nothing. An ID in the query blurs which to expect.
                  </>,
                  <>
                    <strong>It breaks the hierarchy.</strong> Ownership reads naturally in a path, <code>/users/42/orders/7</code>, and has
                    no clean query equivalent.
                  </>,
                  <>
                    <strong>Tooling keys on the path.</strong> OpenAPI templates, route matching, gateway rules, per-route metrics and{" "}
                    <Link href="/concepts/rate-limiters/" className={link}>
                      rate limits
                    </Link>{" "}
                    all group by the path template, so an ID in the query makes every lookup look like the same “list users” route.
                  </>,
                ]}
              />
              <Row>
                <Show intent="filter" style="query">
                  Show me: a filter in the query
                </Show>
                <Show intent="filter" style="path">
                  Show me: filters in the path
                </Show>
                <Show intent="nested" style="path">
                  Show me: a nested resource
                </Show>
              </Row>
            </Section>

            <Section id="caching" title="The query string is part of the cache key, usually">
              <p>
                HTTP caches key a response on the <strong>full URL, query string included</strong>, so <code>?page=1</code> and{" "}
                <code>?page=2</code> are cached apart, as they should be (see{" "}
                <Link href="/concepts/caching-fundamentals/" className={link}>
                  caching
                </Link>
                ). Two consequences:
              </p>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>Order and junk create duplicate entries.</strong> <code>?role=admin&amp;page=2</code> and{" "}
                    <code>?page=2&amp;role=admin</code> are different keys unless the CDN sorts the query string, and tracking parameters
                    like <code>utm_source</code> fragment the cache unless they’re stripped.
                  </>,
                  <>
                    <strong>Some CDNs can be set to ignore the query string.</strong> Then <code>/users?userId=42</code> and{" "}
                    <code>?userId=43</code> share one entry, and one user gets another’s response. Identity in the path is safe either way.
                  </>,
                ]}
              />
              <CacheKeys />
            </Section>

            <Section id="neither" title="What belongs in neither">
              <p>
                The path and the query string both end up in access logs, browser history, proxy logs and <code>Referer</code> headers.{" "}
                <strong>Secrets and personal data</strong> (tokens, passwords, email addresses, card numbers) go in headers like{" "}
                <code>Authorization</code>, or in the request body, never the URL.
              </p>
              <Row>
                <Show intent="email" style="query">
                  Show me: an email in the URL
                </Show>
              </Row>
            </Section>
          </div>
        </div>

        <Section id="how-to-decide" title="How to decide: path param or query param?">
          <DecisionTable options={DECIDE_OPTIONS} rows={DECIDE_ROWS} />
          <div className="max-w-3xl">
            <Callout emphasis>Path answers “which resource”. Query answers “how to filter, sort or shape the result set”.</Callout>
          </div>
        </Section>

        <div className="max-w-3xl space-y-14">
          <Section id="code" title="Code shape" collapsible>
            <SubHeading>The two requests</SubHeading>
            <CodeBlock language="http" code={PATH_REQUEST} />
            <CodeBlock language="http" code={QUERY_REQUEST} />
            <SubHeading>In Spring</SubHeading>
            <CodeBlock language="kotlin" code={KOTLIN_CODE} />
          </Section>

          <Section id="mistakes" title="Common mistakes">
            <PitfallList items={PITFALLS} />
          </Section>

          <Section id="connections" title="Where this connects">
            <BulletList
              spacing="relaxed"
              items={[
                <>
                  <Link href="/concepts/caching-fundamentals/" className={link}>
                    Caching
                  </Link>
                  : how caches key responses, and why the full URL matters.
                </>,
                <>
                  <Link href="/concepts/rate-limiters/" className={link}>
                    Rate limiters
                  </Link>
                  : per-route limits only work when routes are distinguishable.
                </>,
                <>
                  <Link href="/concepts/forward-reverse-proxy-vpn/" className={link}>
                    Reverse proxies
                  </Link>
                  : the gateways and CDNs that route and cache on the URL.
                </>,
              ]}
            />
          </Section>

          <Section id="key-takeaways" title="Key takeaways">
            <Takeaways items={TAKEAWAYS} />
          </Section>
        </div>
      </UrlProvider>
    </ConceptPage>
  );
}

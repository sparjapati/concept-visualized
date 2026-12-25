import type { Metadata } from "next";
import Link from "next/link";
import { Analogy } from "@/components/concept/analogy";
import { BulletList } from "@/components/concept/bullet-list";
import { Callout } from "@/components/concept/callout";
import { CodeBlock } from "@/components/concept/code-block";
import { ConceptPage } from "@/components/concept/concept-page";
import { DataTable } from "@/components/concept/data-table";
import { DecisionTable } from "@/components/concept/decision-table";
import { PitfallList } from "@/components/concept/pitfall-list";
import { ProsCons } from "@/components/concept/pros-cons";
import { Section } from "@/components/concept/section";
import { SubHeading } from "@/components/concept/sub-heading";
import { Takeaways } from "@/components/concept/takeaways";
import { TermList } from "@/components/concept/term-list";
import { LifecycleStepper } from "@/components/sims/pwa/lifecycle-stepper";
import { PwaSim } from "@/components/sims/pwa/pwa-sim";
import { MaskableSafeZone } from "@/components/sims/pwa/safe-zone";
import { PwaProvider, ShowMePwa } from "@/components/sims/pwa/store";
import { FlowChain } from "@/components/viz/flow-chain";
import { StickySim } from "@/components/viz/sticky-sim";
import { getConcept } from "@/lib/concepts";
import type { Network, Resource, StrategyId } from "@/lib/sim/pwa";
import type { Prep } from "@/components/sims/pwa/state";
import {
  APPCACHE_TERMS,
  APP_OPTIONS,
  APP_ROWS,
  ASSISTANT_ANALOGY,
  CHROME_CRITERIA,
  HEAD_HTML,
  LIFECYCLE_TERMS,
  LIMITS,
  MANIFEST_JSON,
  NATIVE_COSTS,
  PITFALLS,
  PLATFORM_INSTALL,
  PWA_CONS,
  PWA_PATH,
  PWA_PROS,
  REAL_PWAS,
  SKIP_WAITING,
  STRATEGY_OPTIONS,
  STRATEGY_ROWS,
  SW_FETCH,
  SW_HEADERS,
  SW_REGISTER,
  TAKEAWAYS,
  WEBSITE_LIMITS,
} from "./content";

const SLUG = "progressive-web-apps";
const concept = getConcept(SLUG);

export const metadata: Metadata = {
  title: concept.title,
  description: concept.tagline,
};

const link = "underline underline-offset-4 hover:text-flow-primary";
const ext = { target: "_blank", rel: "noreferrer", className: link } as const;

function Show({
  strategy,
  network,
  prep,
  resource,
  children,
}: {
  strategy: StrategyId;
  network: Network;
  prep: Prep;
  resource: Resource;
  children: React.ReactNode;
}) {
  return <ShowMePwa action={{ type: "demo", strategy, network, prep, resource }}>{children}</ShowMePwa>;
}

function Row({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap gap-2">{children}</div>;
}

export default function ProgressiveWebAppsPage() {
  return (
    <ConceptPage slug={SLUG}>
      <PwaProvider>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div className="lg:order-2">
            <StickySim>
              <PwaSim />
            </StickySim>
          </div>

          <div className="space-y-14 lg:order-1">
            <Section id="the-problem" title="The problem: websites vs native apps">
              <p>A plain website reaches everyone through a link, but three things set it apart from an app:</p>
              <TermList items={WEBSITE_LIMITS} />
              <Row>
                <Show strategy="network-only" network="offline" prep="empty" resource="page">
                  Show me: a website offline
                </Show>
              </Row>
              <p>
                With nothing between the page and the network (in the sim, <em>network only</em>), going offline means every request
                fails. Native apps fix all three, but charge for it:
              </p>
              <TermList items={NATIVE_COSTS} />
              <p>
                A <strong>progressive web app</strong> (PWA) is a website that adds the missing pieces with web standards, so it can be
                installed and work offline while staying one codebase behind one URL. “Progressive” means it still works as a normal site
                in a browser that supports none of it.
              </p>
              <FlowChain steps={PWA_PATH} label="What turns a website into a PWA" />
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    A{" "}
                    <a href="https://www.w3.org/TR/appmanifest/" {...ext}>
                      web app manifest
                    </a>{" "}
                    (a JSON file) gives it a name, icons and a display mode, which is what lets the browser offer to install it.
                  </>,
                  <>
                    A{" "}
                    <a href="https://www.w3.org/TR/service-workers/" {...ext}>
                      service worker
                    </a>{" "}
                    (a script the browser runs apart from the page) sits between the page and the network, so the app can answer from a
                    cache when the network can’t, and receive push messages with no page open.
                  </>,
                ]}
              />
              <SubHeading>What it costs in return</SubHeading>
              <ProsCons
                prosLabel="What a PWA fixes"
                consLabel="What it costs"
                pros={<BulletList spacing="tight" items={PWA_PROS} />}
                cons={<BulletList spacing="tight" items={PWA_CONS} />}
              />
              <Analogy items={ASSISTANT_ANALOGY} />
            </Section>

            <Section id="install" title="Installing: the manifest and the criteria">
              <p>
                The page links the manifest from its <code>&lt;head&gt;</code>. Chrome offers to install a site when it meets these
                criteria (from{" "}
                <a href="https://web.dev/articles/install-criteria" {...ext}>
                  web.dev’s install criteria
                </a>
                ); Edge’s are similar but not identical:
              </p>
              <DataTable columns={["Criterion", "Requirement"]} rows={CHROME_CRITERIA} />
              <Callout tone="side">
                A service worker with a fetch handler used to be on that list. Chrome dropped it for installing from the menu in Chrome 108
                on Android and 112 on desktop (
                <a href="https://developer.chrome.com/blog/update-install-criteria" {...ext}>
                  Chrome’s post
                </a>
                ). That post said the automatic install prompt still required one “for now”; web.dev’s current criteria no longer list
                it. Sites had been adding empty fetch handlers just to qualify, which slows every request, and Chrome now skips empty
                handlers. Offline support is your job, not a condition for installing.
              </Callout>
              <CodeBlock language="json" caption="manifest.webmanifest: a complete, installable manifest" code={MANIFEST_JSON} />
              <CodeBlock language="html" caption="In every page’s <head>" code={HEAD_HTML} />
              <SubHeading>Maskable icons</SubHeading>
              <p>
                Android launchers crop icons to their own shape: a circle, a rounded square, a teardrop. An icon with{" "}
                <code>&quot;purpose&quot;: &quot;maskable&quot;</code> is drawn for that: full-bleed background, with everything important
                inside a centred circle whose radius is 40% of the width (
                <a href="https://web.dev/articles/maskable-icon" {...ext}>
                  web.dev
                </a>
                ). Without one, Android resizes your plain icon onto a white background.
              </p>
              <MaskableSafeZone />
              <SubHeading>How each platform installs</SubHeading>
              <DataTable columns={["Platform", "How a user installs"]} rows={PLATFORM_INSTALL} />
              <p>
                In the EU, Apple announced in February 2024 that iOS 17.4 would turn home-screen web apps into plain Safari bookmarks
                (because of the Digital Markets Act’s browser-engine rules), then reversed the decision before the release: they still open
                as standalone apps built on WebKit.
              </p>
            </Section>

            <Section id="service-worker" title="The service worker lifecycle">
              <p>
                Before service workers, the only offline tool was <strong>AppCache</strong>, and its limits are why the replacement hands you
                code instead of rules:
              </p>
              <TermList items={APPCACHE_TERMS} />
              <p>
                A service worker runs on its own thread, with no access to the page’s DOM, and the browser stops it when idle and starts it
                again for each event. It goes through a fixed lifecycle, designed so that only one version ever controls your pages at a
                time:
              </p>
              <LifecycleStepper />
              <CodeBlock language="javascript" caption="Registering the worker from the page" code={SW_REGISTER} />
              <TermList items={LIFECYCLE_TERMS} />
              <p>
                The waiting step protects pages: a tab loaded with v1’s HTML may still request v1’s files, which v2 might already have
                deleted. If your pages can cope with that, you can skip it:
              </p>
              <CodeBlock language="javascript" caption="Opting out of waiting (use with care)" code={SKIP_WAITING} />
              <p>
                <code>skipWaiting()</code> activates the new worker straight away; <code>clients.claim()</code> makes it control pages that
                are already open. Many apps instead show a “new version available, reload” prompt when a worker is waiting, and call{" "}
                <code>skipWaiting()</code> only when the user agrees.
              </p>
            </Section>

            <Section id="strategies" title="Caching strategies: the fetch handler’s choice">
              <p>
                Every request from a controlled page fires the worker’s <code>fetch</code> event. The handler can answer from Cache Storage,
                go to the network, or combine the two; the{" "}
                <a href="https://developer.chrome.com/docs/workbox/caching-strategies-overview" {...ext}>
                  standard strategies
                </a>{" "}
                (named after Workbox, Google’s service-worker library) are five. Pick one in the sim, switch the network and fire requests:
                each answer shows where the response came from, how long it took and whether it was older than the server’s copy.
              </p>
              <Row>
                <Show strategy="cache-first" network="online" prep="cached-then-deploy" resource="asset">
                  Cache first after a deploy
                </Show>
                <Show strategy="cache-only" network="online" prep="empty" resource="asset">
                  Cache only, nothing cached
                </Show>
              </Row>
              <p>
                <strong>Cache first</strong> is the fastest strategy and works offline, but it never notices a change: after a deploy it keeps
                serving v1. That is only correct when the URL itself changes with the content, as fingerprinted build files do.{" "}
                <strong>Cache only</strong> is the same without the network fallback, for files precached at install.
              </p>
              <Row>
                <Show strategy="network-first" network="slow" prep="cached" resource="page">
                  Network first on lie-fi
                </Show>
                <Show strategy="network-first" network="offline" prep="cached-then-deploy" resource="page">
                  Network first offline
                </Show>
              </Row>
              <p>
                <strong>Network first</strong> always shows the latest copy when it can, and falls back to the last copy it stored when the
                fetch fails. Its weak spot is the slow network: a connection that is up but barely working (“lie-fi”) makes the reader wait
                the full round trip, so libraries let you add a timeout after which the cache answers.
              </p>
              <Row>
                <Show strategy="swr" network="slow" prep="cached-then-deploy" resource="api">
                  Stale-while-revalidate after a deploy
                </Show>
                <Show strategy="network-only" network="offline" prep="cached" resource="api">
                  Network only offline
                </Show>
              </Row>
              <p>
                <strong>Stale-while-revalidate</strong> answers from the cache at once and fetches in the background, so the reader never
                waits but sees a change one request late: fire the same request twice to see v1, then v2. (It’s the same idea as the HTTP{" "}
                <code>stale-while-revalidate</code> directive the{" "}
                <Link href="/concepts/cdn/" className={link}>
                  CDN
                </Link>{" "}
                page covers, run by your code in the browser.) <strong>Network only</strong> keeps the worker out of the way, for anything a
                stored copy would get wrong.
              </p>
              <CodeBlock language="javascript" caption="sw.js: precache, clean up old caches, route each request to a strategy" code={SW_FETCH} />
              <p>
                Cache Storage is separate from the browser’s HTTP cache (see{" "}
                <Link href="/concepts/caching-fundamentals/" className={link}>
                  caching fundamentals
                </Link>
                ): entries never expire on their own, and the browser ignores their <code>Cache-Control</code> headers. Whatever you put in
                stays until your code deletes it or the browser evicts the whole origin.
              </p>
            </Section>
          </div>
        </div>

        <Section id="which-strategy" title="Which strategy for which resource">
          <DecisionTable options={STRATEGY_OPTIONS} rows={STRATEGY_ROWS} />
          <div className="max-w-3xl">
            <Callout emphasis>
              Network first for pages, cache first for fingerprinted assets, stale-while-revalidate for data that may be a little old,
              network only for writes and anything personal, and a precached offline page for when everything else fails.
            </Callout>
          </div>
        </Section>

        <Section id="how-to-decide" title="How to decide: website, PWA or native app">
          <DecisionTable options={APP_OPTIONS} rows={APP_ROWS} />
          <div className="max-w-3xl space-y-4">
            <p>Real PWAs and what their makers reported:</p>
            <TermList items={REAL_PWAS} />
            <p className="text-sm text-muted-foreground">
              Sources:{" "}
              <a href="https://web.dev/case-studies/twitter" {...ext}>
                web.dev’s Twitter Lite case study
              </a>
              ,{" "}
              <a href="https://formidable.com/work/starbucks-progressive-web-app" {...ext}>
                Formidable’s Starbucks case study
              </a>
              . Figures are the companies’ own.
            </p>
          </div>
        </Section>

        <div className="max-w-3xl space-y-14">
          <Section id="limits" title="Limits">
            <TermList items={LIMITS} />
          </Section>

          <Section id="mistakes" title="Common mistakes">
            <PitfallList items={PITFALLS} />
            <CodeBlock language="http" caption="Response headers for sw.js (a fragment): always revalidate" code={SW_HEADERS} />
          </Section>

          <Section id="key-takeaways" title="Key takeaways">
            <Takeaways items={TAKEAWAYS} />
          </Section>
        </div>
      </PwaProvider>
    </ConceptPage>
  );
}

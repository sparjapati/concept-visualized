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
import { Takeaways } from "@/components/concept/takeaways";
import { PoolSim } from "@/components/sims/jpa-stack/pool-sim";
import { StackSim } from "@/components/sims/jpa-stack/stack-sim";
import { ShowMeStack, StackProvider } from "@/components/sims/jpa-stack/store";
import { StickySim } from "@/components/viz/sticky-sim";
import { PRESETS } from "@/lib/sim/jpa-stack";
import { conceptMetadata } from "@/lib/metadata";
import {
  CACHE_NOTE,
  CHAIN,
  CONTEXT_POINTS,
  DECIDE_OPTIONS,
  DECIDE_ROWS,
  KOTLIN_NOTE,
  LAYERS,
  LAZY_POINTS,
  PITFALLS,
  POOL_POINTS,
  RESTAURANT_ANALOGY,
  SAVE_CODE,
  SWAP_POINTS,
  TAKEAWAYS,
} from "./content";

const SLUG = "jpa-hibernate-stack";

export const metadata: Metadata = conceptMetadata(SLUG);

const link = "underline underline-offset-4 hover:text-flow-primary";

function Show({ preset, children }: { preset: keyof typeof PRESETS; children: React.ReactNode }) {
  return <ShowMeStack action={{ type: "setVariant", variant: { ...PRESETS[preset] }, play: true }}>{children}</ShowMeStack>;
}

function Row({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap gap-2">{children}</div>;
}

export default function JpaStackPage() {
  return (
    <ConceptPage slug={SLUG}>
      <StackProvider>
        <blockquote className="max-w-2xl border-l-2 pl-4 text-muted-foreground">
          <p className="text-pretty">
            “The purpose of abstraction is not to be vague, but to create a new semantic level in which one can be absolutely precise.”
          </p>
          <p className="mt-1 text-sm">Edsger W. Dijkstra</p>
          <p className="mt-2 text-sm italic text-pretty">Each layer below is one such semantic level, and each is precise about a different thing.</p>
        </blockquote>

        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div className="lg:order-2">
            <StickySim>
              <StackSim />
            </StickySim>
          </div>

          <div className="space-y-14 lg:order-1">
            <Section id="layers" title="Four names, six layers">
              <p>
                Spring Data JPA, JPA, Hibernate and MySQL get used interchangeably, but they aren’t four competing ways to talk to a
                database. They are <strong>layers stacked on top of each other</strong>, each wrapping the one below, with a connection pool
                and the JDBC driver in between. The sim on the right follows one call through all of them.
              </p>
              <DataTable columns={["Layer", "What it is", "Its one job"]} rows={LAYERS} />
              <Callout emphasis>JPA is a specification, not a library that does work.</Callout>
              <p>
                <code>@Entity</code>, <code>@Id</code>, <code>@Column</code> and <code>EntityManager</code> are all defined by the JPA
                spec. Hibernate is <em>an implementation</em> of it (EclipseLink and OpenJPA are others, rarely used). Spring Data JPA
                doesn’t replace Hibernate: it sits on top of JPA/Hibernate and removes repository boilerplate.
              </p>
              <Analogy items={RESTAURANT_ANALOGY} intro="A restaurant, with every element labelled by the layer it stands for:" />
            </Section>

            <Section id="save" title="What actually happens when you call save()">
              <CodeBlock language="kotlin" code={SAVE_CODE} />
              <p className="text-sm text-muted-foreground">{KOTLIN_NOTE}</p>
              <p>
                <code>findByEmail(...)</code> is turned into a query by Spring Data JPA itself, then handed to Hibernate, which never sees
                the method name. See{" "}
                <Link href="/concepts/derived-query-methods/" className={link}>
                  derived query methods
                </Link>{" "}
                for exactly how. The call chain for that one <code>save</code> line:
              </p>
              <Takeaways items={CHAIN} />
              <Row>
                <Show preset="identity">Show me: save with IDENTITY</Show>
                <Show preset="sequence">Show me: save with SEQUENCE</Show>
                <Show preset="merge">Show me: save on an existing id</Show>
              </Row>
            </Section>

            <Section id="context" title="The persistence context: the part most people miss">
              <p>
                The <code>EntityManager</code> is not a thin pass-through to SQL. Each one owns a <strong>persistence context</strong>: a
                map of every entity it has loaded or persisted, keyed by type and id.
              </p>
              <BulletList spacing="relaxed" items={CONTEXT_POINTS} />
              <Row>
                <Show preset="cacheHit">Show me: a cache hit, no SQL</Show>
                <Show preset="dirtyTx">Show me: UPDATE without save()</Show>
                <Show preset="dirtyLost">Show me: the same change, lost</Show>
              </Row>
              <p className="text-sm text-muted-foreground">
                {CACHE_NOTE} See{" "}
                <Link href="/concepts/caching-fundamentals/" className={link}>
                  caching fundamentals
                </Link>
                .
              </p>
            </Section>

            <Section id="pool" title="The connection pool">
              <BulletList spacing="relaxed" items={POOL_POINTS} />
              <PoolSim />
            </Section>

            <Section id="lazy" title="Where this model is needed most">
              <p>The mental model above is the foundation for three things that trip people up once code runs against real data:</p>
              <BulletList spacing="relaxed" items={LAZY_POINTS} />
              <Row>
                <Show preset="lazyBoom">Show me: LazyInitializationException</Show>
                <Show preset="nPlusOne">Show me: N+1</Show>
                <Show preset="joinFetch">Show me: join fetch</Show>
              </Row>
              <p>
                Everything here also explains why Spring Data queries are safe from SQL injection by default: Hibernate sends values as
                JDBC bound parameters, never concatenated into the SQL text.
              </p>
            </Section>

            <Section id="swap" title="Why each layer is independently swappable" collapsible>
              <BulletList spacing="relaxed" items={SWAP_POINTS} />
            </Section>
          </div>
        </div>

        <Section id="how-to-decide" title="How to decide: repository, EntityManager or JdbcTemplate?">
          <DecisionTable options={DECIDE_OPTIONS} rows={DECIDE_ROWS} />
          <p className="max-w-3xl">
            Most projects mix them: Spring Data JPA for the 90% that is CRUD, and <code>JdbcTemplate</code> or jOOQ for the reports and bulk
            jobs.
          </p>
        </Section>

        <div className="max-w-3xl space-y-14">
          <Section id="mistakes" title="Common mistakes">
            <PitfallList items={PITFALLS} />
          </Section>

          <Section id="connections" title="Where this connects">
            <BulletList
              spacing="relaxed"
              items={[
                <>
                  <Link href="/concepts/derived-query-methods/" className={link}>
                    Derived query methods
                  </Link>
                  : how Spring Data turns a method name into the query Hibernate compiles.
                </>,
                <>
                  <Link href="/concepts/spring-execution-contexts/" className={link}>
                    Spring execution contexts
                  </Link>
                  : which thread runs your code and whether it joins the caller’s transaction and session, for @Async, @Scheduled and events.
                </>,
                <>
                  <Link href="/concepts/caching-fundamentals/" className={link}>
                    Caching fundamentals
                  </Link>
                  : the first-level and second-level caches as instances of an application-level cache.
                </>,
              ]}
            />
          </Section>

          <Section id="key-takeaways" title="Key takeaways">
            <Takeaways items={TAKEAWAYS} />
          </Section>
        </div>
      </StackProvider>
    </ConceptPage>
  );
}

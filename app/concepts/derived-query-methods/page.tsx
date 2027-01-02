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
import { DeleteSim } from "@/components/sims/derived-queries/delete-sim";
import { ParserSim } from "@/components/sims/derived-queries/parser-sim";
import { QueryProvider, ShowMeQuery } from "@/components/sims/derived-queries/store";
import { StickySim } from "@/components/viz/sticky-sim";
import { conceptMetadata } from "@/lib/metadata";
import {
  DECIDE_OPTIONS,
  DECIDE_ROWS,
  DELETE_NOTE,
  FASTFOOD_ANALOGY,
  GRAMMAR,
  GRAMMAR_POINTS,
  KEYWORDS,
  MISCONCEPTION,
  PITFALLS,
  PREFIXES,
  REPOSITORY_CODE,
  RETURN_POINTS,
  STEPS,
  TAKEAWAYS,
} from "./content";

const SLUG = "derived-query-methods";

export const metadata: Metadata = conceptMetadata(SLUG);

const link = "underline underline-offset-4 hover:text-flow-primary";

function Show({ name, children }: { name: string; children: React.ReactNode }) {
  return <ShowMeQuery action={{ type: "set", name }}>{children}</ShowMeQuery>;
}

function Row({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap gap-2">{children}</div>;
}

export default function DerivedQueriesPage() {
  return (
    <ConceptPage slug={SLUG}>
      <QueryProvider>
        <blockquote className="max-w-2xl border-l-2 pl-4 text-muted-foreground">
          <p className="text-pretty">“Convention over configuration.”</p>
          <p className="mt-1 text-sm">The Rails doctrine, and Spring Boot’s too</p>
          <p className="mt-2 text-sm italic text-pretty">
            <code>findByEmailAndStatusOrderByCreatedAtDesc</code> is that principle taken all the way into the method name.
          </p>
        </blockquote>

        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div className="lg:order-2">
            <StickySim>
              <ParserSim />
            </StickySim>
          </div>

          <div className="space-y-14 lg:order-1">
            <Section id="misconception" title="Who parses the method name?">
              <p>
                A bare repository method like <code>findByEmail(...)</code> becomes a real SQL query with no method body written. The
                parser on the right does what Spring Data does at startup: type a name and watch it split, check each property against
                the entity, and emit the query.
              </p>
              <Callout tone="side">{MISCONCEPTION}</Callout>
              <p>
                Where it sits in the stack is covered in{" "}
                <Link href="/concepts/jpa-hibernate-stack/" className={link}>
                  JPA, Hibernate and Spring Data
                </Link>
                : Spring Data JPA parses, Hibernate compiles the query to SQL, JDBC sends it.
              </p>
              <Row>
                <Show name="findByEmailAndStatus">Show me: two properties</Show>
                <Show name="findByEmialAndStatus">Show me: a typo</Show>
              </Row>
            </Section>

            <Section id="grammar" title="The naming grammar">
              <CodeBlock language="text" code={GRAMMAR} />
              <DataTable columns={["Prefix", "What comes back"]} rows={PREFIXES} />
              <BulletList spacing="relaxed" items={GRAMMAR_POINTS} />
              <Row>
                <Show name="findUserByEmail">Show me: a free subject word</Show>
                <Show name="findTop3ByAgeGreaterThanOrderByNameDesc">Show me: Top3 and OrderBy</Show>
                <Show name="findByEmailOrNameAndActiveTrue">Show me: And binds tighter than Or</Show>
              </Row>
            </Section>

            <Section id="parsing" title="How the parsing works, step by step">
              <p>
                The example is <code>findByEmailAndStatusOrderByCreatedAtDesc</code> on a <code>User</code> entity; the coloured
                chips in the sim are these steps made visible.
              </p>
              <Takeaways items={STEPS} />
              <Row>
                <Show name="findByAddressCity">Show me: a nested property</Show>
                <Show name="findByAddressZip">Show me: a nested property that doesn’t exist</Show>
              </Row>
            </Section>

            <Section id="analogy" title="A fixed script at a counter">
              <Analogy items={FASTFOOD_ANALOGY} intro="Ordering at a fast-food counter that only accepts a template like “Large Cheeseburger, No Pickles, Extra Cheese”:" />
            </Section>

            <Section id="keywords" title="Common keyword reference" collapsible>
              <DataTable columns={["Keyword", "Example method", "Roughly generates"]} rows={KEYWORDS} />
              <Row>
                <Show name="findByAgeBetween">Show me: Between</Show>
                <Show name="findByNameContaining">Show me: Containing</Show>
                <Show name="findByNameLike">Show me: Like</Show>
                <Show name="findByEmailIgnoreCase">Show me: IgnoreCase</Show>
                <Show name="findByAgeIgnoreCase">Show me: IgnoreCase on a number</Show>
              </Row>
            </Section>

            <Section id="returns" title="Return type conventions">
              <BulletList spacing="relaxed" items={RETURN_POINTS} />
              <Callout tone="side">{DELETE_NOTE}</Callout>
              <DeleteSim />
              <Row>
                <Show name="deleteByStatus">Show me: deleteByStatus</Show>
                <Show name="existsByEmailIgnoreCase">Show me: existsBy</Show>
                <Show name="countByStatusIn">Show me: countBy</Show>
              </Row>
            </Section>
          </div>
        </div>

        <Section id="how-to-decide" title="When to stop using the naming convention">
          <p className="max-w-3xl">
            Once a predicate needs 3+ chained conditions, a join across unrelated entities, or an aggregation, the name becomes
            unreadable: <code>findByStatusAndCreatedAtBetweenAndUser_DepartmentNameIgnoreCaseOrderByCreatedAtDesc</code>. At that point
            switch to <code>@Query</code> with JPQL or native SQL, or the Criteria API. The naming convention is a shorthand for simple
            predicates, not a full query language.
          </p>
          <DecisionTable options={DECIDE_OPTIONS} rows={DECIDE_ROWS} />
          <CodeBlock language="kotlin" code={REPOSITORY_CODE} />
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
                  <Link href="/concepts/jpa-hibernate-stack/" className={link}>
                    JPA, Hibernate and Spring Data
                  </Link>
                  : the layers a derived query passes through, and what the persistence context does with the result.
                </>,
              ]}
            />
          </Section>

          <Section id="key-takeaways" title="Key takeaways">
            <Takeaways items={TAKEAWAYS} />
          </Section>
        </div>
      </QueryProvider>
    </ConceptPage>
  );
}

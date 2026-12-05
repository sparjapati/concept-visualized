import type { Metadata } from "next";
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
import { GapsSim } from "@/components/sims/sql-injection/gaps-sim";
import { LoginSim } from "@/components/sims/sql-injection/login-sim";
import { GapProvider, LoginProvider, ShowMeGap, ShowMeLogin, type GapState, type LoginState } from "@/components/sims/sql-injection/store";
import { StickySim } from "@/components/viz/sticky-sim";
import { getConcept } from "@/lib/concepts";
import {
  BATCH_CODE,
  BENEFITS,
  COMPILED_ONCE,
  DECISION_OPTIONS,
  DECISION_ROWS,
  DETAIL_BULLETS,
  DRIVER_CAVEAT,
  GOTCHAS,
  JDBC_CODE,
  PREPARED_INTRO,
  SAFE_CODE,
  SAFE_ROWS,
  SHORT_ANSWER_BULLETS,
  SLIP_ANALOGY,
  SPRING_NOTE,
  STATEMENT_CODE,
  TAKEAWAYS,
  UNSAFE_CODE,
  UNSAFE_INTRO,
  UNSAFE_ROWS,
  WIRE_CONCAT,
  WIRE_CONCAT_EXPLAIN,
  WIRE_EXPLAIN,
  WIRE_PREPARED,
  WIRE_TEXT,
  WORKED_BULLETS,
  WORKED_CONCAT,
} from "./content";

const SLUG = "sql-injection";
const concept = getConcept(SLUG);

export const metadata: Metadata = {
  title: concept.title,
  description: concept.tagline,
};

function ShowLogin({ patch, children }: { patch: Partial<LoginState>; children: React.ReactNode }) {
  return <ShowMeLogin action={{ type: "set", patch }}>{children}</ShowMeLogin>;
}

function ShowGap({ patch, children }: { patch: Partial<GapState>; children: React.ReactNode }) {
  return <ShowMeGap action={{ type: "set", patch }}>{children}</ShowMeGap>;
}

function Row({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap gap-2">{children}</div>;
}

export default function SqlInjectionPage() {
  return (
    <ConceptPage slug={SLUG}>
      <LoginProvider>
        <GapProvider>
          <blockquote className="max-w-2xl border-l-2 pl-4 text-muted-foreground">
            <p className="text-pretty">“Did you really name your son Robert&rsquo;); DROP TABLE Students;-- ?”</p>
            <p className="mt-2 text-sm text-pretty">xkcd #327, &ldquo;Exploits of a Mom&rdquo;</p>
            <p className="mt-2 text-sm italic text-pretty">Still the most-cited bug report in the history of input validation.</p>
          </blockquote>

          <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_420px] lg:gap-12">
            <div className="lg:order-2">
              <StickySim>
                <LoginSim />
              </StickySim>
            </div>

            <div className="space-y-14 lg:order-1">
              <Section id="short-answer" title="The short answer">
                <BulletList spacing="relaxed" items={SHORT_ANSWER_BULLETS} />
                <p>
                  Type a login into the sim. With string concatenation the input becomes part of the SQL text the database parses; with a
                  bound parameter it never reaches the parser.
                </p>
                <Row>
                  <ShowLogin patch={{ mode: "concat", name: "alice", password: "correct horse" }}>Show me: a normal login</ShowLogin>
                  <ShowLogin patch={{ mode: "concat", name: "John' AND 0=0 --", password: "anything" }}>Show me: the bypass</ShowLogin>
                  <ShowLogin patch={{ mode: "prepared", name: "John' AND 0=0 --", password: "anything" }}>Show me: the same input, bound</ShowLogin>
                </Row>
              </Section>

              <Section id="analogy" title="The pre-printed withdrawal slip">
                <Analogy items={SLIP_ANALOGY} />
              </Section>

              <Section id="prepared" title="What a prepared statement actually is">
                <p>{PREPARED_INTRO}</p>
                <CodeBlock language="kotlin" code={JDBC_CODE} />

                <SubHeading>What actually crosses the wire</SubHeading>
                <p>{WIRE_TEXT}</p>
                <CodeBlock language="text" caption="Server-side prepared statement" code={WIRE_PREPARED} />
                <p>{WIRE_EXPLAIN}</p>
                <Callout tone="side">{DRIVER_CAVEAT}</Callout>
                <p>Compare a plain <code>Statement</code>, where the value has to be baked into the SQL string by hand:</p>
                <CodeBlock language="kotlin" code={STATEMENT_CODE} />
                <p>On the wire that is a single message, with no separate parse step at all:</p>
                <CodeBlock language="text" code={WIRE_CONCAT} />
                <p>{WIRE_CONCAT_EXPLAIN}</p>
                <p>The sim&rsquo;s &ldquo;On the wire&rdquo; lines show both shapes for whatever you type.</p>
                <Row>
                  <ShowLogin patch={{ mode: "concat", name: "bob", password: "x" }}>Show me: one text query</ShowLogin>
                  <ShowLogin patch={{ mode: "prepared", name: "bob", password: "x" }}>Show me: PARSE, then EXECUTE</ShowLogin>
                </Row>

                <SubHeading>Worked example: the classic &apos; AND 0=0 -- login bypass</SubHeading>
                <p>
                  A real payload against a typical login query, <code>WHERE name = &apos;&lt;name&gt;&apos; AND password = &apos;&lt;password&gt;&apos;</code>,
                  with <code>name</code> set to <code>John&apos; AND 0=0 --</code>:
                </p>
                <CodeBlock language="sql" code={WORKED_CONCAT} />
                <BulletList spacing="relaxed" items={WORKED_BULLETS} />
                <p>Two details decide whether a payload works, and a real surname can break the query with no attacker at all:</p>
                <BulletList spacing="relaxed" items={DETAIL_BULLETS} />
                <Row>
                  <ShowLogin patch={{ mode: "concat", name: "x' OR '1'='1", password: "x" }}>Show me: OR 1=1 failing on precedence</ShowLogin>
                  <ShowLogin patch={{ mode: "concat", name: "admin", password: "' OR '1'='1" }}>Show me: the same idea in the password</ShowLogin>
                  <ShowLogin patch={{ mode: "concat", dialect: "mysql", name: "John' AND 0=0 --", password: "anything" }}>Show me: MySQL and --</ShowLogin>
                  <ShowLogin patch={{ mode: "concat", name: "x'; DROP TABLE users; --", password: "x" }}>Show me: a stacked statement</ShowLogin>
                  <ShowLogin patch={{ mode: "concat", name: "O'Brien", password: "pw-ob" }}>Show me: a real surname</ShowLogin>
                  <ShowLogin patch={{ mode: "derived", name: "O'Brien", password: "pw-ob" }}>Show me: that surname, bound</ShowLogin>
                </Row>

                <p>Two separate benefits fall out of this, and it&rsquo;s worth keeping them distinct:</p>
                <BulletList spacing="relaxed" items={BENEFITS} />
                <CodeBlock language="kotlin" code={BATCH_CODE} />
                <p>{SPRING_NOTE}</p>
                <p>{COMPILED_ONCE}</p>
              </Section>

              <Section id="safe" title="Safe patterns (parameterized automatically)">
                <DataTable columns={["Pattern", "Why it’s safe"]} rows={SAFE_ROWS} />
                <CodeBlock language="kotlin" code={SAFE_CODE} />
                <p>In the sim, all three bound modes put the same <code>?</code>-template in front of the database:</p>
                <Row>
                  <ShowLogin patch={{ mode: "jpql" }}>Show me: JPQL parameters</ShowLogin>
                  <ShowLogin patch={{ mode: "derived" }}>Show me: a derived query method</ShowLogin>
                </Row>
              </Section>

              <Section id="unsafe" title="Unsafe patterns (Spring Boot won’t stop these)">
                <p>{UNSAFE_INTRO}</p>
                <DataTable columns={["Pattern", "Why it’s still vulnerable", "Fix"]} rows={UNSAFE_ROWS} />
                <CodeBlock language="kotlin" code={UNSAFE_CODE} />
                <p>Try each case: the same input, the unfixed build next to the fixed one.</p>
                <GapsSim />
                <Row>
                  <ShowGap patch={{ kind: "string-built", input: "x' OR '1'='1" }}>Show me: string-built JPQL</ShowGap>
                  <ShowGap patch={{ kind: "order-by", input: "(CASE WHEN (SELECT COUNT(*) FROM users WHERE role = 'admin') = 1 THEN name ELSE role END)" }}>
                    Show me: an ORDER BY expression
                  </ShowGap>
                  <ShowGap patch={{ kind: "like", input: "%" }}>Show me: a % search</ShowGap>
                  <ShowGap patch={{ kind: "like", input: "SALE_10" }}>Show me: _ matching any character</ShowGap>
                </Row>
              </Section>

              <Section id="gotchas" title="Common gotchas">
                <BulletList spacing="relaxed" items={GOTCHAS} />
              </Section>
            </div>
          </div>

          <Section id="how-to-decide" title="How to decide: how do I put this part of the request into the query?">
            <p className="max-w-3xl">
              Which technique applies depends on <em>which part of the query</em> the request controls, not on which framework you use.
            </p>
            <DecisionTable options={DECISION_OPTIONS} rows={DECISION_ROWS} />
          </Section>

          <div className="max-w-3xl space-y-14">
            <Section id="key-takeaways" title="Key takeaways">
              <Takeaways items={TAKEAWAYS} />
            </Section>
          </div>
        </GapProvider>
      </LoginProvider>
    </ConceptPage>
  );
}

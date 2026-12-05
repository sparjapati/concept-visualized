import type { Metadata } from "next";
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
import { BlastSim } from "@/components/sims/solid/blast-sim";
import { ExpressionSim } from "@/components/sims/solid/expression-sim";
import { BlastProvider, ShowMeBlast } from "@/components/sims/solid/store";
import { StickySim } from "@/components/viz/sticky-sim";
import { getConcept } from "@/lib/concepts";
import type { Principle, Side } from "@/lib/sim/solid";
import {
  DIP_ANALOGY,
  DIP_ARROWS,
  DIP_BAD,
  DIP_GOOD,
  DI_VS_DIP,
  EXTRACT_OPTIONS,
  EXTRACT_ROWS,
  FIVE,
  FUNCTION_PORT,
  ISP_ANALOGY,
  ISP_BAD,
  ISP_GOOD,
  JDK_CODE,
  LSP_ANALOGY,
  LSP_BAD,
  LSP_GOOD,
  LSP_RULES,
  MISLEADS,
  MISTAKES,
  OCP_ANALOGY,
  OCP_BAD,
  OCP_GOOD,
  OCP_TOOL_OPTIONS,
  OCP_TOOL_ROWS,
  SEALED_CODE,
  SRP_ANALOGY,
  SRP_BAD,
  SRP_GOOD,
  SRP_OPTIONS,
  SRP_ROWS,
  TAKEAWAYS,
} from "./content";

const SLUG = "solid-principles";
const concept = getConcept(SLUG);

export const metadata: Metadata = {
  title: concept.title,
  description: concept.tagline,
};

function Show({ principle, side, changes, children }: { principle: Principle; side: Side; changes: string[]; children: React.ReactNode }) {
  return <ShowMeBlast action={{ type: "set", principle, side, changes }}>{children}</ShowMeBlast>;
}

function Row({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap gap-2">{children}</div>;
}

export default function SolidPrinciplesPage() {
  return (
    <ConceptPage slug={SLUG}>
      <BlastProvider>
        <blockquote className="max-w-2xl border-l-2 pl-4 text-muted-foreground">
          <p className="text-pretty">“The only way to go fast is to go well.” (Robert C. Martin)</p>
          <p className="mt-2 text-sm italic text-pretty">
            All five principles are answers to one question: when the requirements change, how many places do I have to edit?
          </p>
        </blockquote>

        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div className="lg:order-2">
            <StickySim>
              <BlastSim />
            </StickySim>
          </div>

          <div className="space-y-14 lg:order-1">
            <Section id="one-idea" title="The one idea behind all five">
              <p>
                SOLID is not five unrelated rules. It’s five tactics for <strong>isolating change</strong>, so that a modification touches one place instead of ten:
              </p>
              <DataTable columns={["", "Principle", "The change it protects you from"]} rows={FIVE} />
              <p>
                The sim applies a change request to a small codebase drawn as modules and dependencies, once as a “before” design and once as an “after” design, and
                computes the <strong>blast radius</strong> over the graph: what must be edited, what recompiles, what must be retested, and where two teams collide.
              </p>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>Edited:</strong> the module owns the concern being changed. A changed interface also forces every implementer to follow.
                  </>,
                  <>
                    <strong>Recompiled:</strong> a body edit stays in its module; a changed contract recompiles its direct clients.
                  </>,
                  <>
                    <strong>Retested:</strong> everything that depends on a changed contract, through a chain, because behaviour flows along it.
                  </>,
                ]}
              />
              <Callout tone="side">
                If your code never changed, SOLID would be worthless. That’s the honest test for applying any of them: <em>is this thing actually likely to change?</em> If
                not, the abstraction is speculative cost.
              </Callout>
            </Section>

            <Section id="srp" title="S: Single Responsibility">
              <Callout emphasis>A class should have one reason to change.</Callout>
              <p>
                The popular phrasing “a class should do only one thing” is the <strong>wrong</strong> version, and it produces codebases full of single-method classes named{" "}
                <code>OrderTotalCalculatorFactoryHelper</code>. Martin’s own refinement is more usable: <em>gather together the things that change for the same reason;
                separate those that change for different reasons</em>, or: a module should be answerable to <strong>one actor</strong>. “Actor” means <em>who asks for the
                change</em>. That’s the test.
              </p>
              <CodeBlock language="kotlin" caption="Three actors, one class" code={SRP_BAD} />
              <p>
                Nothing here is <em>badly written</em>. The problem is organisational: a finance rule change, a rebrand and a copy tweak all land in the same file, so three
                teams collide in it, and a design change forces a redeploy of order placement.
              </p>
              <CodeBlock language="kotlin" caption="One actor each" code={SRP_GOOD} />
              <Row>
                <Show principle="srp" side="before" changes={["tax", "layout"]}>
                  Show me: two teams, one class
                </Show>
                <Show principle="srp" side="after" changes={["tax", "layout"]}>
                  Show me: after the split
                </Show>
              </Row>
              <p>
                Notice what the split does <strong>not</strong> do: it doesn’t shrink the number of edits (two requests still mean two edits). It removes the collision, and
                stops the tax change from putting the invoice and email code at risk.
              </p>
              <Analogy items={SRP_ANALOGY} />
              <SubHeading>Common mistake</SubHeading>
              <p>
                Splitting by <em>noun</em> instead of by <em>reason</em>. <code>Order</code>, <code>OrderValidator</code>, <code>OrderIdGenerator</code>,{" "}
                <code>OrderStateHolder</code> isn’t SRP: it’s an anemic model with the same actors still spread across all four. If two classes always change together, SRP
                says they should probably be one.
              </p>
            </Section>

            <Section id="ocp" title="O: Open/Closed">
              <Callout emphasis>Open for extension, closed for modification: add behaviour by adding code, not by editing code that already works.</Callout>
              <CodeBlock language="kotlin" caption="Edit the switch for every new provider" code={OCP_BAD} />
              <CodeBlock language="kotlin" caption="A new provider is a new class" code={OCP_GOOD} />
              <p>
                With Spring, injecting <code>List&lt;PaymentProcessor&gt;</code> means adding a <code>@Component</code> is the <em>entire</em> change.
              </p>
              <Row>
                <Show principle="ocp" side="before" changes={["wallet"]}>
                  Show me: a new payment type, switch version
                </Show>
                <Show principle="ocp" side="after" changes={["wallet", "bnpl"]}>
                  Show me: two new types, extension version
                </Show>
              </Row>
              <Analogy items={OCP_ANALOGY} />

              <SubHeading>The Kotlin twist worth knowing</SubHeading>
              <p>
                OCP is usually taught as “polymorphism good, <code>when</code> bad”. That’s too simple, and Kotlin makes the real trade-off explicit. It’s the{" "}
                <strong>expression problem</strong>: you can have easy new <em>variants</em> or easy new <em>operations</em>, not both.
              </p>
              <ExpressionSim />
              <p>
                A <strong>sealed</strong> hierarchy is deliberately <em>closed</em>, and the compiler lists every site to update when it grows. “Add an interface so I never edit
                a <code>when</code>” is wrong when your variant set genuinely doesn’t grow: a <code>when</code> over three payment <em>states</em> is not a design flaw.
              </p>
              <CodeBlock language="kotlin" caption="Closed on purpose" code={SEALED_CODE} />
              <SubHeading>Common mistake</SubHeading>
              <p>
                <strong>Speculative abstraction.</strong> An interface with exactly one implementation, added because a second one might appear, is pure cost: an extra
                indirection, a harder-to-read call graph, and a wrong guess about the axis of variation. OCP applies to the axes you have <em>evidence</em> vary. Wait for the
                second implementation; that’s when you learn what the interface should actually be.
              </p>
            </Section>

            <Section id="lsp" title="L: Liskov Substitution">
              <Callout emphasis>
                If <code>S</code> is a subtype of <code>T</code>, code written against <code>T</code> must keep working when handed an <code>S</code>, without knowing the
                difference.
              </Callout>
              <p>
                This is about <strong>behavioural contracts</strong>, not method signatures. The compiler checks signatures; LSP is about what the compiler can’t see. A
                subtype must respect four rules:
              </p>
              <DataTable columns={["Rule", "In plain words"]} rows={LSP_RULES} />
              <p>Forget squares and rectangles. Here’s the version people actually ship:</p>
              <CodeBlock language="kotlin" caption="A hidden precondition" code={LSP_BAD} />
              <p>
                The signature is identical, so it compiles and the tests (which run inside a request) pass. Then a nightly batch job, written against{" "}
                <code>OrderRepository</code>, correct against the base contract and unchanged for two years, starts throwing <code>IllegalStateException</code>, because
                there’s no logged-in user in a scheduler thread. <strong>The subtype demanded something its parent never required.</strong>
              </p>
              <Row>
                <Show principle="lsp" side="before" changes={["audited"]}>
                  Show me: the subtype that breaks the batch job
                </Show>
                <Show principle="lsp" side="after" changes={["audited", "readonly"]}>
                  Show me: the contract made explicit
                </Show>
              </Row>
              <p>The fix is to make the requirement part of the contract instead of a hidden precondition:</p>
              <CodeBlock language="kotlin" caption="Explicit in the type" code={LSP_GOOD} />
              <Analogy items={LSP_ANALOGY} />

              <SubHeading>The JDK violates this famously</SubHeading>
              <CodeBlock language="kotlin" code={JDK_CODE} />
              <p>
                <code>Arrays.asList</code> returns something typed <code>List</code> that isn’t fully a <code>List</code>; same for <code>Collections.unmodifiableList</code>.{" "}
                <strong>Kotlin’s <code>List</code> / <code>MutableList</code> split addresses exactly this</strong>: the <em>type</em> tells you whether mutation is part of the
                contract, so calling <code>add</code> on a <code>List</code> is a compile error instead of a runtime surprise. (<code>List</code> is a read-only <em>view</em>, not a
                guarantee of immutability: another reference may still be a <code>MutableList</code> over the same data.) It’s a language-level LSP fix, and a good illustration
                that the principle is about contracts rather than syntax.
              </p>
              <SubHeading>Common mistake</SubHeading>
              <p>
                Using inheritance for <strong>code reuse</strong> rather than for substitutability. If <code>PremiumCustomer</code> extends <code>Customer</code> only to share
                fields, you’ve committed to “a <code>PremiumCustomer</code> is usable anywhere a <code>Customer</code> is”, a promise you’ll eventually break. Prefer
                composition; inherit only when you mean the substitution guarantee.
              </p>
            </Section>

            <Section id="isp" title="I: Interface Segregation">
              <Callout emphasis>No client should be forced to depend on methods it does not use.</Callout>
              <CodeBlock language="kotlin" caption="A fat interface" code={ISP_BAD} />
              <p>
                <strong>Notice what just happened: the ISP violation <em>caused</em> an LSP violation.</strong> A fat interface forces implementations to throw on methods they
                can’t support, which breaks substitutability for anyone holding a <code>PaymentGateway</code>. That’s the practical reason ISP matters: the two failures arrive
                together.
              </p>
              <CodeBlock language="kotlin" caption="Role interfaces" code={ISP_GOOD} />
              <p>
                Now <code>CheckoutService</code> takes a <code>Charging</code>, so it <em>cannot</em> accidentally call <code>payout</code>, and a test double for it is a
                one-method lambda instead of a six-method stub.
              </p>
              <Row>
                <Show principle="isp" side="before" changes={["payout"]}>
                  Show me: a new payout method on the fat gateway
                </Show>
                <Show principle="isp" side="after" changes={["payout"]}>
                  Show me: the same change after splitting
                </Show>
              </Row>
              <Analogy items={ISP_ANALOGY} />
              <SubHeading>Common mistake</SubHeading>
              <p>
                Splitting an interface <strong>per implementation</strong> rather than per <strong>client need</strong>. The goal isn’t “small interfaces”, it’s interfaces
                shaped by what a caller uses. If every caller uses all six methods, the six-method interface is correct.
              </p>
            </Section>

            <Section id="dip" title="D: Dependency Inversion">
              <Callout emphasis>
                High-level modules should not depend on low-level modules; both should depend on abstractions. And abstractions should not depend on details.
              </Callout>
              <CodeBlock language="kotlin" caption="Policy depends on a vendor SDK" code={DIP_BAD} />
              <p>
                Three consequences: swapping vendor edits business code; a unit test needs the real SDK or heavy mocking; and the vendor’s concepts (“template ID”) leak into
                your domain language.
              </p>
              <CodeBlock language="kotlin" caption="The domain owns the port" code={DIP_GOOD} />
              <Row>
                <Show principle="dip" side="before" changes={["db"]}>
                  Show me: swapping the database, before
                </Show>
                <Show principle="dip" side="after" changes={["db", "mail"]}>
                  Show me: two vendor swaps, after
                </Show>
              </Row>

              <SubHeading>The part that’s actually the “inversion”</SubHeading>
              <p>
                Most explanations stop at “depend on an interface”, which misses the point. <strong>The interface must be owned by the consumer, not the provider.</strong>
              </p>
              <CodeBlock language="text" code={DIP_ARROWS} />
              <p>
                If the interface ships with the vendor adapter, the dependency arrow still points from policy to detail: you’ve just added indirection. When the{" "}
                <em>domain</em> owns it, the arrow from infrastructure points <strong>inward</strong>, which is what “inversion” names. This is exactly the ports-and-adapters
                (hexagonal architecture) rule.
              </p>
              <Analogy items={DIP_ANALOGY} />

              <SubHeading>DIP is not dependency injection</SubHeading>
              <DataTable columns={["", "What it is"]} rows={DI_VS_DIP} />
              <p>
                You can inject a concrete <code>SendGridClient</code> through a constructor: that’s DI with no DIP. You can hand-wire an inverted design with a constructor
                call: that’s DIP with no DI framework. They’re commonly used together and routinely confused.
              </p>
            </Section>

            <Section id="misleads" title="When SOLID misleads">
              <p>
                Applied without judgement, these principles produce the over-engineered enterprise codebases they were meant to prevent. Honest caveats:
              </p>
              <DataTable columns={["Trap", "Reality"]} rows={MISLEADS} />
              <p>These principles come from 1990s-2000s C++/Java, where many of the mechanics were expensive. Kotlin removes some of the need entirely:</p>
              <BulletList
                spacing="relaxed"
                items={[
                  <>Top-level and extension functions mean you don’t need a class to hold behaviour (much of the “helper class” pattern disappears).</>,
                  <>
                    <code>data class</code> gives you value semantics without ceremony.
                  </>,
                  <>
                    <code>sealed</code> hierarchies make “closed on purpose” a first-class, compiler-enforced choice.
                  </>,
                  <>
                    Function types (<code>(Order) -&gt; Unit</code>) are often the right one-method interface: no <code>interface</code> declaration needed.
                  </>,
                ]}
              />
              <CodeBlock language="kotlin" code={FUNCTION_PORT} />
            </Section>

            <Section id="decide" title="How to decide">
              <SubHeading>Should I extract an interface here?</SubHeading>
              <DecisionTable options={EXTRACT_OPTIONS} rows={EXTRACT_ROWS} />
              <SubHeading className="pt-4">Which OCP tool: interface or sealed?</SubHeading>
              <DecisionTable options={OCP_TOOL_OPTIONS} rows={OCP_TOOL_ROWS} />
              <SubHeading className="pt-4">Is this SRP split worth it?</SubHeading>
              <DecisionTable options={SRP_OPTIONS} rows={SRP_ROWS} />
            </Section>

            <Section id="mistakes" title="Common mistakes">
              <PitfallList items={MISTAKES} />
            </Section>

            <Section id="takeaways" title="Takeaways">
              <Takeaways items={TAKEAWAYS} />
            </Section>
          </div>
        </div>
      </BlastProvider>
    </ConceptPage>
  );
}

import type { Metadata } from "next";
import { Analogy } from "@/components/concept/analogy";
import { BulletList } from "@/components/concept/bullet-list";
import { Callout } from "@/components/concept/callout";
import { CodeBlock } from "@/components/concept/code-block";
import { ConceptLink } from "@/components/concept/concept-link";
import { ConceptPage } from "@/components/concept/concept-page";
import { DataTable } from "@/components/concept/data-table";
import { DecisionTable } from "@/components/concept/decision-table";
import { PitfallList } from "@/components/concept/pitfall-list";
import { Section } from "@/components/concept/section";
import { SubHeading } from "@/components/concept/sub-heading";
import { Takeaways } from "@/components/concept/takeaways";
import { AuthzProvider, AuthzSim, ShowAuthz } from "@/components/sims/authorization/authz-sim";
import { FlowChain } from "@/components/viz/flow-chain";
import { StickySim } from "@/components/viz/sticky-sim";
import { conceptMetadata } from "@/lib/metadata";
import {
  BUILDING_ANALOGY,
  CEDAR_POLICY,
  DECIDE_OPTIONS,
  DECISIONS,
  PITFALLS,
  PLACEMENT,
  POSIX_ACL,
  ROLE_EXPLOSION,
  SPRING_CODE,
  TAKEAWAYS,
  XACML_PARTS,
  ZANZIBAR_TUPLES,
} from "./content";

const SLUG = "authorization-rbac-abac-acl";

export const metadata: Metadata = conceptMetadata(SLUG);

const link = "underline underline-offset-4 hover:text-flow-primary";

function Row({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap gap-2">{children}</div>;
}

export default function AuthorizationPage() {
  return (
    <ConceptPage slug={SLUG}>
      <AuthzProvider>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div className="lg:order-2">
            <StickySim>
              <AuthzSim />
            </StickySim>
          </div>

          <div className="space-y-14 lg:order-1">
            <Section id="decision" title="Authorization is one decision, made on every request">
              <p>
                <ConceptLink slug="authentication" className={link}>
                  Authentication
                </ConceptLink>{" "}
                answers “who are you?”. <strong>Authorization</strong> answers “may this subject perform this action on this resource,
                right now?”. Every model on this page is a different way of storing the data that answers that question, and a different
                way of evaluating it.
              </p>
              <p>
                The sim is a small document app with four people and three documents. Pick a model and a user, then click a cell in the
                action × document grid. The card shows the decision and the exact entry, role, rule or relationship path that produced it.
              </p>
              <Callout emphasis>Deny by default: if nothing grants the request, the answer is no.</Callout>
              <p>
                AWS IAM works this way: every request starts implicitly denied, an explicit allow is needed to grant it, and an explicit
                deny in any applicable policy overrides every allow (
                <a className={link} href="https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_evaluation-logic.html">
                  policy evaluation logic
                </a>
                ). Cedar uses the same order: any satisfied <code>forbid</code> means Deny, otherwise any satisfied <code>permit</code> means
                Allow, otherwise Deny (
                <a className={link} href="https://docs.cedarpolicy.com/auth/authorization.html">
                  Cedar authorization
                </a>
                ).
              </p>
              <Row>
                <ShowAuthz action={{ model: "acl", user: "dan", action: "edit", doc: "q4-deal" }}>Show me: a default deny</ShowAuthz>
              </Row>
            </Section>

            <Section id="acl" title="Access control lists: the list lives on the resource">
              <p>
                An <strong>access control list</strong> is attached to each resource and names principals and what each may do. Unix
                permission bits are a tiny fixed ACL (owner, group, other); POSIX-draft ACLs on Linux add named users and groups; Windows
                NTFS objects carry a DACL of access-control entries (ACEs), with deny entries placed before allow entries in canonical
                order so a deny is seen first.
              </p>
              <CodeBlock language="shell" caption="A named-user entry on Linux" code={POSIX_ACL} />
              <p>
                Checking one request is fast: read one list. The trouble starts with the questions that run the other way. “What can Alice
                access?” means scanning every list in the system. “Alice moves to Legal” means finding and editing every list she appears
                on. Pick a change request at the bottom of the sim to see the counts at an illustrative 1,500 documents.
              </p>
              <Row>
                <ShowAuthz action={{ model: "acl", change: "move" }}>Show me: moving Alice with ACLs</ShowAuthz>
                <ShowAuthz action={{ model: "acl", change: "audit" }}>Show me: auditing Alice with ACLs</ShowAuthz>
              </Row>
              <p>
                Groups in ACLs (<code>group:sales</code>) are the first fix, and they are already a step toward roles. Amazon S3 shows
                the trend: new buckets have ACLs disabled by default, and AWS recommends bucket and IAM policies instead (
                <a className={link} href="https://docs.aws.amazon.com/AmazonS3/latest/userguide/about-object-ownership.html">
                  S3 Object Ownership
                </a>
                ).
              </p>
            </Section>

            <Section id="rbac" title="RBAC: permissions attach to roles, people attach to roles">
              <p>
                <strong>Role-based access control</strong> puts an indirection in the middle: users are assigned roles, roles are assigned
                permissions (an operation on a set of objects). The NIST model, standardised as ANSI INCITS 359-2004 (revised in 2012),
                defines it in layers (
                <a className={link} href="https://csrc.nist.gov/projects/role-based-access-control">
                  NIST RBAC
                </a>
                ):
              </p>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>Core RBAC:</strong> users, roles, permissions and sessions (the roles a user has activated right now).
                  </>,
                  <>
                    <strong>Hierarchical RBAC:</strong> a senior role inherits a junior role’s permissions. In the sim, Carol is a
                    sales-manager, which inherits sales-rep.
                  </>,
                  <>
                    <strong>Constrained RBAC:</strong> separation of duties. Static SoD forbids assigning conflicting roles to one user;
                    dynamic SoD forbids activating them in the same session.
                  </>,
                ]}
              />
              <Row>
                <ShowAuthz action={{ model: "rbac", user: "carol", action: "edit", doc: "q4-deal" }}>Show me: an inherited permission</ShowAuthz>
                <ShowAuthz action={{ model: "rbac", change: "move" }}>Show me: moving Alice with roles</ShowAuthz>
              </Row>
              <p>
                Moving Alice is now two assignments, and an audit reads her roles. But look at what RBAC can’t say: Alice owns q4-deal
                and still can’t delete it, because a role grants <code>delete:sales</code> to everyone or no one. Per-object facts like
                ownership don’t fit.
              </p>
              <Row>
                <ShowAuthz action={{ model: "rbac", user: "alice", action: "delete", doc: "q4-deal" }}>Show me: the owner who can’t delete</ShowAuthz>
              </Row>
              <SubHeading>The limitation: role explosion and no context</SubHeading>
              <p>
                When access depends on several independent facts, roles multiply. One role per combination grows as a product; attributes
                grow as a sum (illustrative numbers):
              </p>
              <DataTable columns={["Dimension", "Roles, one per combination", "ABAC attribute values"]} rows={ROLE_EXPLOSION} />
              <p>
                And roles have no notion of time, location or device: “no confidential documents after hours” can’t be written in core
                RBAC at all.
              </p>
              <Row>
                <ShowAuthz action={{ model: "rbac", change: "hours" }}>Show me: a context rule in RBAC</ShowAuthz>
              </Row>
            </Section>

            <Section id="abac" title="ABAC: rules over attributes">
              <p>
                <strong>Attribute-based access control</strong>, as NIST SP 800-162 defines it, grants or denies a request based on
                attributes of the subject, attributes of the object, environment conditions, and policies written in terms of those (
                <a className={link} href="https://csrc.nist.gov/pubs/sp/800/162/upd2/final">
                  NIST SP 800-162
                </a>
                ). In the sim, switch to ABAC: rule R1 lets anyone read documents of their own department, R4 lets owners do anything,
                and R6 forbids confidential documents after hours.
              </p>
              <CodeBlock language="cedar" caption="The same idea as Cedar policies" code={CEDAR_POLICY} />
              <SubHeading>When several rules match: combining algorithms</SubHeading>
              <p>
                Bob owns contract-x (R4 permits) and it’s confidential after hours (R6 forbids). XACML 3.0 names the ways to combine
                such results, among them <strong>deny-overrides</strong>, <strong>permit-overrides</strong>, first-applicable,
                deny-unless-permit and permit-unless-deny (
                <a className={link} href="https://docs.oasis-open.org/xacml/3.0/xacml-3.0-core-spec-os-en.html">
                  XACML 3.0 core
                </a>
                ). Flip the sim’s combining toggle to see the same matched rules give opposite answers.
              </p>
              <Row>
                <ShowAuthz action={{ model: "abac", user: "bob", action: "read", doc: "contract-x", afterHours: true, combining: "deny-overrides" }}>
                  Show me: deny wins
                </ShowAuthz>
                <ShowAuthz action={{ model: "abac", user: "bob", action: "read", doc: "contract-x", afterHours: true, combining: "permit-overrides" }}>
                  Show me: permit wins
                </ShowAuthz>
              </Row>
              <SubHeading>The limitation: hard to audit and reason about</SubHeading>
              <p>
                Moving Alice is one attribute change and the hours rule is one line, but “what can Alice access?” now means evaluating
                every rule against every resource. Rules interact, attributes go stale, and a typo in a condition fails silently. Engines
                answer this with tooling: Cedar is designed for automated analysis, and AWS offers IAM Access Analyzer.
              </p>
              <Row>
                <ShowAuthz action={{ model: "abac", change: "audit" }}>Show me: auditing Alice with ABAC</ShowAuthz>
              </Row>
            </Section>

            <Section id="rebac" title="ReBAC: permissions follow relationships">
              <p>
                Sharing apps don’t fit either model well: access depends on <em>who shared what with whom</em> and on what folder a file
                sits in. Google’s <strong>Zanzibar</strong> (USENIX ATC 2019) stores relation tuples of the form{" "}
                <code>object#relation@user</code>, where the user can itself be a set such as <code>group:sales#member</code>. Rewrite
                rules derive one relation from another (every owner is an editor, every editor a viewer) and follow a parent pointer, so
                a document inherits its folder’s viewers (
                <a className={link} href="https://www.usenix.org/conference/atc19/presentation/pang">
                  Zanzibar paper
                </a>
                ).
              </p>
              <CodeBlock language="text" caption="Tuples and rewrites from the sim" code={ZANZIBAR_TUPLES} />
              <p>
                A check is a graph search from the document to the user. Google reports it handling trillions of ACLs and millions of
                authorization requests per second, at a 95th-percentile latency under 10 ms. Its consistency token (the “zookie”) makes
                sure a check is evaluated at a snapshot at least as new as the content, so removing someone before adding a secret can’t
                be reordered (the “new enemy” problem). SpiceDB and OpenFGA are open-source systems modelled on it.
              </p>
              <Row>
                <ShowAuthz action={{ model: "rebac", user: "dan", action: "read", doc: "q4-deal" }}>Show me: access through a folder</ShowAuthz>
              </Row>
              <p>
                The cost: the core model has no context conditions (some engines add them as an extension), every check depends on a
                graph that must be kept consistent, and listing everything a user can reach needs a reverse index.
              </p>
            </Section>

            <Section id="analogy" title="A real-life analogy">
              <Analogy items={BUILDING_ANALOGY} />
            </Section>

            <Section id="where-checks-live" title="Where the check lives">
              <p>XACML splits authorization into four roles, and the names stuck even where XACML itself didn’t:</p>
              <DataTable columns={["", "Name", "Job"]} rows={XACML_PARTS} />
              <FlowChain
                label="Where a request is authorized"
                steps={[
                  { label: "Client", detail: "may hide buttons; enforces nothing" },
                  { label: "API gateway", detail: "coarse: valid token, scope", tone: "primary" },
                  { label: "Service (PEP)", detail: "asks about this object", tone: "primary" },
                  { label: "PDP", detail: "Permit / Deny", tone: "success" },
                ]}
              />
              <p>
                A{" "}
                <ConceptLink slug="api-gateway-and-api-styles" className={link}>
                  gateway
                </ConceptLink>{" "}
                can reject a missing token or a missing scope, but only the service knows which invoice the request is about, so the
                object-level check belongs there. The credential itself arrives in the{" "}
                <ConceptLink slug="http-headers" className={link}>
                  <code>Authorization</code> header
                </ConceptLink>
                , which despite its name carries authentication.
              </p>
              <DataTable columns={["Where the PDP runs", "Gains", "Costs"]} rows={PLACEMENT} />
              <p>
                Caching decisions or putting roles in a JWT trades freshness for speed: a revoked role keeps working until the cache entry
                or token expires. Size that window deliberately, and re-check live for sensitive actions. For the most sensitive ones,
                make recent{" "}
                <ConceptLink slug="mfa" className={link}>
                  MFA
                </ConceptLink>{" "}
                an attribute the policy checks (AWS exposes it as <code>aws:MultiFactorAuthPresent</code>).
              </p>
            </Section>

            <Section id="least-privilege" title="Least privilege and separation of duties">
              <p>
                <strong>Least privilege</strong>: grant only the access a job needs, for as long as it needs it. Every model supports it,
                but the defaults drift: people change teams and keep old roles, so schedule access reviews and remove unused grants.
              </p>
              <p>
                <strong>Separation of duties</strong>: no single person should complete a sensitive task alone. The person who creates a
                payment can’t approve it. NIST’s constrained RBAC expresses this as mutually exclusive roles; in ABAC it’s a rule such as
                “approver ≠ creator”.
              </p>
            </Section>
          </div>
        </div>
      </AuthzProvider>

      <Section id="how-to-decide" title="How to decide which model fits">
        <p className="max-w-3xl">
          Ask these questions about the system’s requirements. Real systems usually mix answers: AWS uses roles plus tag conditions plus
          resource policies; a document app often uses roles for admins and relationships for sharing.
        </p>
        <DecisionTable options={DECIDE_OPTIONS} rows={DECISIONS} />
      </Section>

      <div className="max-w-3xl space-y-14">
        <Section id="code" title="In code: Spring Security" collapsible>
          <p>
            A role check stops people without the job function; an object check decides about this particular document. Most endpoints
            need both.
          </p>
          <CodeBlock language="kotlin" code={SPRING_CODE} />
          <p>
            Broken access control was the top risk in the{" "}
            <a className={link} href="https://owasp.org/Top10/A01_2021-Broken_Access_Control/">
              OWASP Top 10 (2021)
            </a>
            . Injection is the other way past these checks: a{" "}
            <ConceptLink slug="sql-injection" className={link}>
              SQL injection
            </ConceptLink>{" "}
            runs the attacker’s query with the application’s database rights, so keep the database account itself least-privileged.
          </p>
        </Section>
        <Section id="mistakes" title="Common mistakes">
          <PitfallList items={PITFALLS} />
        </Section>
        <Section id="key-takeaways" title="Key takeaways">
          <Takeaways items={TAKEAWAYS} />
        </Section>
      </div>
    </ConceptPage>
  );
}

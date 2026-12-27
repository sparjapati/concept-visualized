import type { AnalogyItem } from "@/components/concept/analogy";
import type { DataTableRow } from "@/components/concept/data-table";
import type { DecisionRow } from "@/components/concept/decision-table";
import type { Pitfall } from "@/components/concept/pitfall-list";

export const BUILDING_ANALOGY: AnalogyItem[] = [
  { analogy: "the guard checks your badge photo at the front door", stands_for: "authentication: proving who you are" },
  { analogy: "a clipboard taped to each room’s door listing who may enter", stands_for: "an ACL, stored on the resource" },
  { analogy: "badges printed “Sales” or “Legal” that open every room of that kind", stands_for: "RBAC roles and their permissions" },
  {
    analogy: "a smart lock that also asks “is it 9 to 6, and is this a confidential room?”",
    stands_for: "ABAC rules over subject, resource and environment attributes",
  },
  { analogy: "“anyone Alice invited, or anyone who may enter the floor this room is on”", stands_for: "ReBAC relationships and inheritance from a parent" },
  { analogy: "the lock on the door, not the sign beside it, is what stops you", stands_for: "enforcement at the server (PEP), not hidden buttons in the UI" },
];

export const ROLE_EXPLOSION: DataTableRow[] = [
  { key: "dept", cells: ["Department", "5", "5 values"] },
  { key: "region", cells: ["× Region", "× 3 = 15", "+ 3 values"] },
  { key: "type", cells: ["× Employee or contractor", "× 2 = 30", "+ 2 values"] },
  { key: "level", cells: ["× Seniority (junior, senior, lead)", "× 3 = 90", "+ 3 values"] },
];

export const XACML_PARTS: DataTableRow[] = [
  { key: "pep", cells: ["PEP", "Policy enforcement point", "Intercepts the request and enforces the answer: your controller, gateway filter or sidecar."] },
  { key: "pdp", cells: ["PDP", "Policy decision point", "Evaluates policies against the request and returns Permit, Deny, NotApplicable or Indeterminate."] },
  { key: "pip", cells: ["PIP", "Policy information point", "Supplies attributes the request didn’t carry: the user’s department, the document’s owner."] },
  { key: "pap", cells: ["PAP", "Policy administration point", "Where policies are written, reviewed and versioned."] },
];

export const PLACEMENT: DataTableRow[] = [
  {
    key: "lib",
    cells: [
      "In-process library (Spring Security, Cedar SDK, OPA as a Go library)",
      "No network hop; works when other services are down",
      "Every service ships its own copy of the policy; updates need a redeploy or a policy push",
    ],
  },
  {
    key: "sidecar",
    cells: [
      "Local agent (OPA sidecar or daemon)",
      "Local latency, policy pushed centrally as bundles",
      "Data the policy needs (relationships, attributes) must also be synced to every agent",
    ],
  },
  {
    key: "central",
    cells: [
      "Central service (Zanzibar-style, SpiceDB, OpenFGA, Amazon Verified Permissions)",
      "One source of truth; can answer “who can see this?” across services",
      "A network call per check; must be highly available and cached carefully",
    ],
  },
  {
    key: "token",
    cells: [
      "Claims in the token (roles or scopes in a JWT)",
      "Zero lookups: the service reads the claim",
      "Stale until the token expires; tokens bloat as permissions grow",
    ],
  },
];

export const DECIDE_OPTIONS = ["ACL", "RBAC", "ABAC", "ReBAC"];
export const DECISIONS: DecisionRow[] = [
  {
    question: "Who grants access?",
    answers: {
      ACL: "The owner of each resource, one resource at a time.",
      RBAC: "An admin assigns people to job functions.",
      ABAC: "Central policy authors write rules; data owners tag resources.",
      ReBAC: "Users, by sharing things with each other.",
    },
    examples: {
      ACL: "A Linux admin runs setfacl so one contractor can read one log directory.",
      RBAC: "HR onboarding puts a new nurse in the “Nurse” role in the hospital system.",
      ABAC: "A security team writes “PII tagged data stays in-region” once for every bucket.",
      ReBAC: "Clicking “Share” on a Google Doc and adding a colleague.",
    },
  },
  {
    question: "Does the answer depend on context (time, location, device, MFA)?",
    answers: {
      ACL: "No: the list is the whole answer.",
      RBAC: "No, or only via extensions bolted on.",
      ABAC: "Yes: environment attributes are first-class.",
      ReBAC: "Mostly no; some engines add conditions on tuples.",
    },
    examples: {
      ACL: "A shared drive folder is readable from home and office alike.",
      RBAC: "A cashier role works at any till at any hour.",
      ABAC: "An AWS policy that denies deleting backups unless aws:MultiFactorAuthPresent is true.",
      ReBAC: "Being an editor of a doc doesn’t change after 6 pm.",
    },
  },
  {
    question: "Is access shaped by a hierarchy or graph of objects?",
    answers: {
      ACL: "Only by copying or inheriting lists down a tree.",
      RBAC: "No: permissions name collections, not individual objects.",
      ABAC: "Possible through attributes, awkward for deep nesting.",
      ReBAC: "Yes: folders, orgs, teams and groups are edges to follow.",
    },
    examples: {
      ACL: "NTFS subfolders inheriting the parent folder’s ACEs.",
      RBAC: "“Support agents read all tickets”, regardless of which customer.",
      ABAC: "“resource.project = subject.project” for a flat list of projects.",
      ReBAC: "GitHub: org owner → team → repository → issue.",
    },
  },
  {
    question: "Must auditors answer “what can this person access?”",
    answers: {
      ACL: "Painful: scan every resource’s list.",
      RBAC: "Easy: read the person’s roles.",
      ABAC: "Hard: evaluate every rule against every resource.",
      ReBAC: "Needs a reverse index over the tuple graph.",
    },
    examples: {
      ACL: "A file-server audit that crawls millions of folders overnight.",
      RBAC: "A quarterly bank access review lists each employee’s roles for a manager to sign off.",
      ABAC: "A policy-analysis tool (such as Cedar’s or IAM Access Analyzer) is needed to reason about rules.",
      ReBAC: "A “who has access” panel on a shared drive folder, served from an index.",
    },
  },
  {
    question: "How many people and resources, and how often do people move?",
    answers: {
      ACL: "Few resources, stable people.",
      RBAC: "Many people, a stable set of job functions.",
      ABAC: "Many combinations of attributes that would explode into roles.",
      ReBAC: "Millions of user-created objects shared ad hoc.",
    },
    examples: {
      ACL: "A home NAS shared by a family of four.",
      RBAC: "An ERP system with 20 job roles and 5,000 staff.",
      ABAC: "A global bank where access depends on desk, region, clearance and trading hours.",
      ReBAC: "A design tool where every file has its own collaborators.",
    },
  },
];

export const PITFALLS: Pitfall[] = [
  {
    mistake: "Checking only in the UI",
    consequence: "Hiding the Delete button stops nobody with curl. Every API endpoint must enforce the decision on the server.",
  },
  {
    mistake: "Insecure direct object references (IDOR)",
    consequence:
      "GET /invoices/1043 checks the user is logged in but not that invoice 1043 is theirs. Changing the number reads someone else’s data. Check the object, not just the endpoint.",
  },
  {
    mistake: "Missing default deny",
    consequence: "A new endpoint or a rule that matches nothing ends up allowed. Treat NotApplicable and errors as Deny.",
  },
  {
    mistake: "Trusting stale role claims in a JWT",
    consequence: "A role removed at 10:00 still works until the token expires. Keep tokens short, or look up sensitive permissions live.",
  },
  {
    mistake: "Role explosion",
    consequence: "Encoding every department × region × level as a role produces more roles than people. Move the varying parts to attributes.",
  },
  {
    mistake: "Permit-overrides by accident",
    consequence: "If any matching allow wins, a broad grant silently cancels a targeted deny. Default to deny-overrides, as AWS IAM and Cedar do.",
  },
  {
    mistake: "Filtering lists after fetching them",
    consequence: "Loading every row and dropping the forbidden ones leaks counts and timing and breaks pagination. Push the filter into the query.",
  },
  {
    mistake: "Permissions that only grow",
    consequence: "People change jobs and keep old roles. Run periodic access reviews and remove what isn’t used.",
  },
];

export const TAKEAWAYS = [
  "Authentication says who is asking; authorization decides what they may do, on every request, on the server.",
  "Deny by default, and let an explicit deny beat any allow.",
  "ACLs answer “who can use this resource?”; RBAC answers “what can this person do?”; ABAC adds context; ReBAC follows sharing and hierarchy.",
  "Each successor fixes the previous one’s pain (lists per resource, role explosion, opaque rules) and pays with a new one.",
  "Separate enforcement (PEP) from decision (PDP), and know how stale your cached decisions and token claims can be.",
  "Most real systems mix models: roles for job functions, attributes for context, relationships for sharing.",
];

export const POSIX_ACL = `# Give one extra user read access to one file (Linux, POSIX.1e-style ACL)
$ setfacl -m u:dan:r q4-deal.pdf
$ getfacl q4-deal.pdf
# file: q4-deal.pdf
# owner: alice
# group: sales
user::rw-
user:dan:r--
group::r--
mask::r--
other::---`;

export const CEDAR_POLICY = `// Cedar: forbid always beats permit; nothing matching means Deny
permit (principal, action == Action::"read", resource)
when { principal.dept == resource.dept };

forbid (principal, action, resource)
when { resource.sensitivity == "confidential" && !context.officeHours };`;

export const ZANZIBAR_TUPLES = `doc:q4-deal#owner@user:alice
doc:q4-deal#parent@folder:sales
folder:sales#viewer@group:sales#member
group:sales#member@user:dan

# rewrite rules (namespace config, simplified)
editor = this ∪ owner ∪ parent→editor
viewer = this ∪ editor ∪ parent→viewer`;

export const SPRING_CODE = `@Configuration
@EnableMethodSecurity // turns on @PreAuthorize (Spring Security 5.6+)
class SecurityConfig

@Service
class DocumentService(private val docs: DocumentRepository) {

    // RBAC: a role check, evaluated before the method runs
    @PreAuthorize("hasRole('LEGAL')")
    fun archive(id: Long) { /* ... */ }

    // Object-level check: the role alone isn't enough, ownership decides
    @PreAuthorize("@docAccess.canEdit(#id, authentication)")
    fun rename(id: Long, title: String) { /* ... */ }
}

@Component("docAccess")
class DocAccess(private val docs: DocumentRepository) {
    fun canEdit(id: Long, auth: Authentication): Boolean {
        val doc = docs.findByIdOrNull(id) ?: return false // default deny
        val isManager = auth.authorities.any { it.authority == "ROLE_SALES_MANAGER" }
        return doc.ownerId == auth.name || (isManager && doc.dept == "sales")
    }
}`;

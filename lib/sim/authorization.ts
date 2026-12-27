/**
 * One small document app, four authorization models. The data is illustrative; the evaluation
 * rules are the real ones: an ACL is a per-resource list of principal → permissions, RBAC goes
 * user → roles (with inheritance) → permissions, ABAC evaluates attribute rules and combines
 * permit/forbid results (XACML deny-overrides or permit-overrides), and ReBAC walks
 * Zanzibar-style relation tuples and rewrite rules. Every model denies by default.
 */

export const MODELS = ["acl", "rbac", "abac", "rebac"] as const;
export type Model = (typeof MODELS)[number];
export const ACTIONS = ["read", "edit", "delete", "share"] as const;
export type Action = (typeof ACTIONS)[number];
export type UserId = "alice" | "bob" | "carol" | "dan";
export type DocId = "q4-deal" | "contract-x" | "price-list";
export type Dept = "sales" | "legal";
export type Combining = "deny-overrides" | "permit-overrides";

export const MODEL_LABELS: Record<Model, string> = { acl: "ACL", rbac: "RBAC", abac: "ABAC", rebac: "ReBAC" };

export type User = { id: UserId; dept: Dept; kind: "employee" | "contractor" };
export const USERS: Record<UserId, User> = {
  alice: { id: "alice", dept: "sales", kind: "employee" },
  bob: { id: "bob", dept: "legal", kind: "employee" },
  carol: { id: "carol", dept: "sales", kind: "employee" },
  dan: { id: "dan", dept: "sales", kind: "contractor" },
};
export const USER_IDS = Object.keys(USERS) as UserId[];

export type Doc = {
  id: DocId;
  owner: UserId;
  dept: Dept;
  sensitivity: "public" | "internal" | "confidential";
  /** The collection an RBAC permission names (permissions are operation × object set). */
  collection: "sales" | "legal" | "public";
};
export const DOCS: Record<DocId, Doc> = {
  "q4-deal": { id: "q4-deal", owner: "alice", dept: "sales", sensitivity: "internal", collection: "sales" },
  "contract-x": { id: "contract-x", owner: "bob", dept: "legal", sensitivity: "confidential", collection: "legal" },
  "price-list": { id: "price-list", owner: "carol", dept: "sales", sensitivity: "public", collection: "public" },
};
export const DOC_IDS = Object.keys(DOCS) as DocId[];

export type Query = {
  model: Model;
  user: UserId;
  action: Action;
  doc: DocId;
  /** ABAC environment attribute: the request arrives outside office hours. */
  afterHours: boolean;
  combining: Combining;
};

export type Decision = {
  allow: boolean;
  /** permit: something granted it; explicit-deny: a forbid rule won; default-deny: nothing granted it. */
  reason: "permit" | "explicit-deny" | "default-deny";
  /** Human-readable steps that produced the decision, in order. */
  trace: string[];
  /** ABAC only: ids of every rule whose target and condition matched. */
  matched: string[];
};

// ---------- ACL: each document carries its own list ----------

export const ACL: Record<DocId, { user: UserId; perms: Action[] }[]> = {
  "q4-deal": [
    { user: "alice", perms: ["read", "edit", "delete", "share"] },
    { user: "carol", perms: ["read", "edit", "delete", "share"] },
    { user: "bob", perms: ["read"] },
    { user: "dan", perms: ["read"] },
  ],
  "contract-x": [{ user: "bob", perms: ["read", "edit", "delete", "share"] }],
  "price-list": [
    { user: "carol", perms: ["read", "edit", "delete", "share"] },
    { user: "alice", perms: ["read"] },
    { user: "bob", perms: ["read"] },
    { user: "dan", perms: ["read"] },
  ],
};

function decideAcl({ user, action, doc }: Query): Decision {
  const entry = ACL[doc].find((e) => e.user === user);
  if (entry?.perms.includes(action))
    return { allow: true, reason: "permit", matched: [], trace: [`${doc}'s ACL: ${user} → ${entry.perms.join(", ")}`, `includes ${action}`] };
  return {
    allow: false,
    reason: "default-deny",
    matched: [],
    trace: [entry ? `${doc}'s ACL: ${user} → ${entry.perms.join(", ")}` : `${doc}'s ACL has no entry for ${user}`, `no entry grants ${action}`],
  };
}

// ---------- RBAC: users → roles (hierarchy) → permissions ----------

export type RoleId = "sales-rep" | "sales-manager" | "legal-counsel" | "contractor";
export const ROLES: Record<RoleId, { inherits?: RoleId; perms: string[] }> = {
  "sales-rep": { perms: ["read:sales", "edit:sales", "read:public"] },
  "sales-manager": { inherits: "sales-rep", perms: ["delete:sales", "share:sales", "edit:public"] },
  "legal-counsel": { perms: ["read:legal", "edit:legal", "delete:legal", "share:legal", "read:sales", "read:public"] },
  contractor: { perms: ["read:sales", "read:public"] },
};
export const USER_ROLES: Record<UserId, RoleId[]> = {
  alice: ["sales-rep"],
  bob: ["legal-counsel"],
  carol: ["sales-manager"],
  dan: ["contractor"],
};

/** A role followed by every role it inherits, senior first. */
function chain(role: RoleId): RoleId[] {
  const out: RoleId[] = [];
  for (let r: RoleId | undefined = role; r && !out.includes(r); r = ROLES[r].inherits) out.push(r);
  return out;
}

/** A user's assigned roles plus every role they inherit, senior first. */
export function effectiveRoles(user: UserId): RoleId[] {
  return [...new Set(USER_ROLES[user].flatMap(chain))];
}

function decideRbac({ user, action, doc }: Query): Decision {
  const perm = `${action}:${DOCS[doc].collection}`;
  const roles = effectiveRoles(user);
  const head = `${user} → ${USER_ROLES[user].join(", ")}`;
  for (const role of roles) {
    if (ROLES[role].perms.includes(perm)) {
      const trace = [head];
      const assigned = USER_ROLES[user].find((a) => chain(a).includes(role));
      if (assigned && assigned !== role) trace.push(`${assigned} inherits ${role}`);
      trace.push(`${role} grants ${perm}`);
      return { allow: true, reason: "permit", matched: [], trace };
    }
  }
  return { allow: false, reason: "default-deny", matched: [], trace: [head, `needs ${perm}: no role grants it`] };
}

// ---------- ABAC: rules over subject, resource, action and environment ----------

export type Rule = {
  id: string;
  effect: "permit" | "forbid";
  actions: readonly Action[];
  text: string;
  when: (u: User, d: Doc, afterHours: boolean) => boolean;
};
export const ABAC_RULES: Rule[] = [
  { id: "R1", effect: "permit", actions: ["read"], text: "subject.dept = resource.dept", when: (u, d) => u.dept === d.dept },
  { id: "R2", effect: "permit", actions: ["read"], text: "resource.sensitivity = public", when: (_, d) => d.sensitivity === "public" },
  {
    id: "R3",
    effect: "permit",
    actions: ["edit"],
    text: "same dept and subject.type = employee",
    when: (u, d) => u.dept === d.dept && u.kind === "employee",
  },
  { id: "R4", effect: "permit", actions: ACTIONS, text: "subject.id = resource.owner", when: (u, d) => u.id === d.owner },
  { id: "R5", effect: "permit", actions: ["read"], text: "subject.dept = legal, resource.dept = sales", when: (u, d) => u.dept === "legal" && d.dept === "sales" },
  {
    id: "R6",
    effect: "forbid",
    actions: ACTIONS,
    text: "resource confidential and env.time after hours",
    when: (_, d, after) => d.sensitivity === "confidential" && after,
  },
  { id: "R7", effect: "forbid", actions: ["share", "delete"], text: "subject.type = contractor", when: (u) => u.kind === "contractor" },
];

function decideAbac({ user, action, doc, afterHours, combining }: Query): Decision {
  const u = USERS[user];
  const d = DOCS[doc];
  const hits = ABAC_RULES.filter((r) => r.actions.includes(action) && r.when(u, d, afterHours));
  const matched = hits.map((r) => r.id);
  const permits = hits.filter((r) => r.effect === "permit");
  const forbids = hits.filter((r) => r.effect === "forbid");
  const trace = hits.map((r) => `${r.id} ${r.effect}: ${r.text}`);
  if (hits.length === 0) return { allow: false, reason: "default-deny", matched, trace: ["no rule applies (NotApplicable)"] };
  const forbidWins = combining === "deny-overrides" ? forbids.length > 0 : permits.length === 0;
  if (forbidWins) return { allow: false, reason: "explicit-deny", matched, trace: [...trace, `${combining}: ${forbids[0].id} forbid wins`] };
  return { allow: true, reason: "permit", matched, trace: [...trace, `${combining}: ${permits[0].id} permit wins`] };
}

// ---------- ReBAC: Zanzibar-style relation tuples ----------

/** `object#relation@subject`, where subject is a user or a userset (`group:x#member`). */
export const TUPLES: string[] = [
  "group:sales#member@user:alice",
  "group:sales#member@user:carol",
  "group:sales#member@user:dan",
  "group:legal#member@user:bob",
  "folder:sales#viewer@group:sales#member",
  "folder:legal#editor@group:legal#member",
  "doc:q4-deal#parent@folder:sales",
  "doc:q4-deal#owner@user:alice",
  "doc:q4-deal#editor@user:carol",
  "doc:q4-deal#viewer@group:legal#member",
  "doc:contract-x#parent@folder:legal",
  "doc:contract-x#owner@user:bob",
  "doc:price-list#parent@folder:sales",
  "doc:price-list#owner@user:carol",
  "doc:price-list#viewer@group:legal#member",
];

/**
 * Userset rewrites, as in a Zanzibar namespace config: `computed` relations on the same object
 * imply this one (owner ⇒ editor ⇒ viewer); `fromParent` follows the object's parent tuple and
 * checks the same relation there.
 */
export const REWRITES: Record<string, Record<string, { computed?: string[]; fromParent?: boolean }>> = {
  doc: { owner: {}, editor: { computed: ["owner"], fromParent: true }, viewer: { computed: ["editor"], fromParent: true } },
  folder: { editor: {}, viewer: { computed: ["editor"] } },
  group: { member: {} },
};

export const ACTION_RELATION: Record<Action, string> = { read: "viewer", edit: "editor", delete: "owner", share: "owner" };

function parse(tuple: string) {
  const [lhs, subject] = tuple.split("@");
  const [object, relation] = lhs.split("#");
  return { object, relation, subject };
}

/** The tuple path proving `user` has `relation` on `object`, or null. */
export function rebacCheck(object: string, relation: string, user: string, depth = 0): string[] | null {
  if (depth > 8) return null;
  for (const t of TUPLES) {
    const p = parse(t);
    if (p.object !== object || p.relation !== relation) continue;
    if (p.subject === user) return [t];
    if (p.subject.includes("#")) {
      const [setObject, setRelation] = p.subject.split("#");
      const sub = rebacCheck(setObject, setRelation, user, depth + 1);
      if (sub) return [t, ...sub];
    }
  }
  const rule = REWRITES[object.split(":")[0]]?.[relation];
  for (const implied of rule?.computed ?? []) {
    const sub = rebacCheck(object, implied, user, depth + 1);
    if (sub) return [`${implied} ⇒ ${relation}`, ...sub];
  }
  if (rule?.fromParent) {
    for (const t of TUPLES) {
      const p = parse(t);
      if (p.object !== object || p.relation !== "parent") continue;
      const sub = rebacCheck(p.subject, relation, user, depth + 1);
      if (sub) return [t, ...sub];
    }
  }
  return null;
}

function decideRebac({ user, action, doc }: Query): Decision {
  const relation = ACTION_RELATION[action];
  const head = `${action} needs doc:${doc}#${relation}`;
  const path = rebacCheck(`doc:${doc}`, relation, `user:${user}`);
  if (path) return { allow: true, reason: "permit", matched: [], trace: [head, ...path] };
  return { allow: false, reason: "default-deny", matched: [], trace: [head, `no tuple path reaches user:${user}`] };
}

export function decide(q: Query): Decision {
  switch (q.model) {
    case "acl":
      return decideAcl(q);
    case "rbac":
      return decideRbac(q);
    case "abac":
      return decideAbac(q);
    case "rebac":
      return decideRebac(q);
  }
}

// ---------- Change requests at an illustrative company scale ----------

/** Illustrative scale: how many documents each collection holds. */
export const SCALE = { salesDocs: 1000, legalDocs: 400, publicDocs: 100 } as const;
const TOTAL_DOCS = SCALE.salesDocs + SCALE.legalDocs + SCALE.publicDocs;

export const CHANGES = [
  { id: "move", label: "Alice moves Sales → Legal" },
  { id: "contractor", label: "New contractor reads 1,000 sales docs" },
  { id: "hours", label: "No confidential docs after hours" },
  { id: "audit", label: "Audit: what can Alice access?" },
] as const;
export type ChangeId = (typeof CHANGES)[number]["id"];

export type Cost = { count: number | null; unit: string };

/** How many entries, assignments, rules or lookups each model needs for a change. null = the model can't express it. */
export function changeCost(change: ChangeId, model: Model): Cost {
  const table: Record<ChangeId, Record<Model, Cost>> = {
    move: {
      acl: { count: SCALE.salesDocs + SCALE.legalDocs, unit: "entries: off sales docs, onto legal" },
      rbac: { count: 2, unit: "role assignments (revoke + assign)" },
      abac: { count: 1, unit: "attribute (dept), 0 rules" },
      rebac: { count: 2, unit: "tuples (leave one group, join one)" },
    },
    contractor: {
      acl: { count: SCALE.salesDocs, unit: "ACL entries, one per doc" },
      rbac: { count: 1, unit: "role assignment" },
      abac: { count: 1, unit: "subject record, 0 rules" },
      rebac: { count: 1, unit: "tuple (group member)" },
    },
    hours: {
      acl: { count: null, unit: "an ACL has no context" },
      rbac: { count: null, unit: "core RBAC has no context" },
      abac: { count: 1, unit: "forbid rule on env.time" },
      rebac: { count: null, unit: "not in Zanzibar's core model" },
    },
    audit: {
      acl: { count: TOTAL_DOCS, unit: "ACLs to scan, one per doc" },
      rbac: { count: 1 + effectiveRoles("alice").length, unit: "lookups: her roles, their perms" },
      abac: { count: TOTAL_DOCS * ABAC_RULES.length, unit: "rule evaluations (rules × docs)" },
      rebac: { count: TOTAL_DOCS, unit: "checks, without a reverse index" },
    },
  };
  return table[change][model];
}

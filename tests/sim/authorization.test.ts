import { describe, expect, it } from "vitest";
import {
  ABAC_RULES,
  ACTIONS,
  CHANGES,
  DOCS,
  MODELS,
  SCALE,
  USERS,
  changeCost,
  decide,
  effectiveRoles,
  rebacCheck,
  type Query,
} from "@/lib/sim/authorization";

const base: Query = { model: "acl", user: "alice", action: "read", doc: "q4-deal", afterHours: false, combining: "deny-overrides" };
const q = (patch: Partial<Query>) => decide({ ...base, ...patch });

describe("ACL", () => {
  it("allows when the document's list names the user with that permission", () => {
    const d = q({ model: "acl", user: "dan", action: "read" });
    expect(d.allow).toBe(true);
    expect(d.reason).toBe("permit");
    expect(d.trace.join(" ")).toContain("dan");
  });
  it("denies by default when no entry grants the permission", () => {
    const d = q({ model: "acl", user: "dan", action: "edit" });
    expect(d).toMatchObject({ allow: false, reason: "default-deny" });
    expect(q({ model: "acl", user: "alice", doc: "contract-x" }).allow).toBe(false);
  });
});

describe("RBAC", () => {
  it("follows the role hierarchy: a manager inherits the rep's permissions", () => {
    expect(effectiveRoles("carol")).toEqual(["sales-manager", "sales-rep"]);
    const d = q({ model: "rbac", user: "carol", action: "edit" });
    expect(d.allow).toBe(true);
    expect(d.trace.join(" ")).toContain("inherits sales-rep");
  });
  it("has no notion of owner: Alice cannot delete her own document", () => {
    expect(DOCS["q4-deal"].owner).toBe("alice");
    expect(q({ model: "rbac", user: "alice", action: "delete" })).toMatchObject({ allow: false, reason: "default-deny" });
    expect(q({ model: "acl", user: "alice", action: "delete" }).allow).toBe(true);
  });
  it("grants cross-department reads only through a role permission", () => {
    expect(q({ model: "rbac", user: "bob", action: "read" }).allow).toBe(true);
    expect(q({ model: "rbac", user: "bob", action: "edit" }).allow).toBe(false);
  });
});

describe("ABAC", () => {
  const abac = (patch: Partial<Query>) => q({ model: "abac", ...patch });
  it("permits from attribute rules and lists the rules that matched", () => {
    const d = abac({ user: "alice", action: "edit" });
    expect(d.allow).toBe(true);
    expect(d.matched.length).toBeGreaterThanOrEqual(1);
  });
  it("explicit forbid wins under deny-overrides, and loses under permit-overrides", () => {
    const deny = abac({ user: "bob", doc: "contract-x", afterHours: true });
    expect(deny).toMatchObject({ allow: false, reason: "explicit-deny" });
    const permit = abac({ user: "bob", doc: "contract-x", afterHours: true, combining: "permit-overrides" });
    expect(permit).toMatchObject({ allow: true, reason: "permit" });
    expect(permit.matched).toEqual(deny.matched);
  });
  it("only applies the time rule to confidential documents", () => {
    expect(abac({ user: "bob", doc: "contract-x" }).allow).toBe(true);
    expect(abac({ user: "alice", afterHours: true }).allow).toBe(true);
  });
  it("forbids contractors from sharing, and denies by default when nothing matches", () => {
    expect(abac({ user: "dan", action: "share" }).reason).toBe("explicit-deny");
    expect(abac({ user: "carol", action: "delete" })).toMatchObject({ allow: false, reason: "default-deny", matched: [] });
  });
  it("matches every rule id against a known rule", () => {
    const ids = new Set(ABAC_RULES.map((r) => r.id));
    for (const user of Object.keys(USERS) as (keyof typeof USERS)[])
      for (const action of ACTIONS)
        for (const doc of Object.keys(DOCS) as (keyof typeof DOCS)[])
          for (const m of abac({ user, action, doc, afterHours: true }).matched) expect(ids.has(m)).toBe(true);
  });
});

describe("ReBAC", () => {
  it("finds a path through a group and the parent folder", () => {
    const path = rebacCheck("doc:q4-deal", "viewer", "user:dan");
    expect(path).not.toBeNull();
    expect(path!.join(" ")).toContain("folder:sales");
    expect(path!.join(" ")).toContain("group:sales#member");
  });
  it("derives editor from owner through the rewrite rule", () => {
    const path = rebacCheck("doc:q4-deal", "editor", "user:alice");
    expect(path!.join(" ")).toContain("owner");
  });
  it("returns null when no tuple path exists", () => {
    expect(rebacCheck("doc:contract-x", "viewer", "user:dan")).toBeNull();
    expect(q({ model: "rebac", user: "dan", action: "edit" })).toMatchObject({ allow: false, reason: "default-deny" });
  });
  it("maps actions to relations: share needs owner", () => {
    expect(q({ model: "rebac", user: "carol", action: "edit" }).allow).toBe(true);
    expect(q({ model: "rebac", user: "carol", action: "share" }).allow).toBe(false);
  });
});

describe("change requests", () => {
  it("moving Alice touches every per-user ACL entry but two role assignments", () => {
    expect(changeCost("move", "acl").count).toBe(SCALE.salesDocs + SCALE.legalDocs);
    expect(changeCost("move", "rbac").count).toBe(2);
    expect(changeCost("move", "abac").count).toBe(1);
    expect(changeCost("move", "rebac").count).toBe(2);
  });
  it("a new contractor costs one entry per document only with ACLs", () => {
    expect(changeCost("contractor", "acl").count).toBe(SCALE.salesDocs);
    for (const m of ["rbac", "abac", "rebac"] as const) expect(changeCost("contractor", m).count).toBe(1);
  });
  it("only ABAC can express an office-hours rule", () => {
    expect(changeCost("hours", "abac").count).toBe(1);
    for (const m of ["acl", "rbac", "rebac"] as const) expect(changeCost("hours", m).count).toBeNull();
  });
  it("auditing one user is cheap with roles and a full scan with lists or rules", () => {
    const docs = SCALE.salesDocs + SCALE.legalDocs + SCALE.publicDocs;
    expect(changeCost("audit", "acl").count).toBe(docs);
    expect(changeCost("audit", "rbac").count).toBe(1 + effectiveRoles("alice").length);
    expect(changeCost("audit", "abac").count).toBe(docs * ABAC_RULES.length);
  });
  it("has a cost for every change and model", () => {
    for (const c of CHANGES) for (const m of MODELS) expect(changeCost(c.id, m).unit.length).toBeGreaterThan(0);
  });
});

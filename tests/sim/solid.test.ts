import { describe, expect, it } from "vitest";
import {
  PRINCIPLES,
  SCENARIOS,
  blastRadius,
  compareSides,
  contractGaps,
  describeRadius,
  expressionCost,
  reasonsToChange,
  substitutionViolations,
  type Design,
} from "@/lib/sim/solid";

const names = (d: Design, ids: string[]) => ids.map((id) => d.modules.find((m) => m.id === id)!.name);

describe("scenario integrity", () => {
  it("has edges that point at real modules, in both designs", () => {
    for (const p of PRINCIPLES) {
      for (const design of [SCENARIOS[p].before, SCENARIOS[p].after]) {
        const ids = new Set(design.modules.map((m) => m.id));
        expect(ids.size, p).toBe(design.modules.length);
        for (const e of design.edges) {
          expect(ids.has(e.from) && ids.has(e.to), `${p} ${e.from}->${e.to}`).toBe(true);
        }
      }
    }
  });

  it("never leaves a caller without something its interface already demands", () => {
    for (const p of PRINCIPLES) {
      expect(contractGaps(SCENARIOS[p].before), p).toEqual([]);
      expect(contractGaps(SCENARIOS[p].after), p).toEqual([]);
    }
  });

  it("only selects changes that exist", () => {
    for (const p of PRINCIPLES) {
      for (const id of SCENARIOS[p].defaultChanges) expect(SCENARIOS[p].changes.some((c) => c.id === id)).toBe(true);
    }
  });
});

describe("SRP: two actors in one class", () => {
  const s = SCENARIOS.srp;
  it("makes Finance and Design collide in one class, and puts the other responsibilities at risk", () => {
    const r = blastRadius(s.before, s.changes, ["tax", "layout"]);
    expect(r.edited).toEqual(["svc"]);
    expect(r.collisions).toEqual(["svc"]);
    expect(r.collateral).toBe(2); // email-copy and persistence were not asked about
    expect(r.concernsRetested).toBe(4);
  });

  it("gives each actor its own module, with no collisions", () => {
    const r = blastRadius(s.after, s.changes, ["tax", "layout"]);
    expect(names(s.after, r.edited)).toEqual(["OrderService", "InvoiceRenderer"]);
    expect(r.collisions).toEqual([]);
    expect(r.collateral).toBe(1); // only persistence, beside the tax rules
  });

  it("counts reasons to change per module", () => {
    expect(reasonsToChange(s.before, s.changes).svc).toBe(3);
    expect(Object.values(reasonsToChange(s.after, s.changes)).every((n) => n <= 1)).toBe(true);
  });

  it("keeps a single request to a single module after the split, with nothing at risk but its sibling", () => {
    const r = blastRadius(s.after, s.changes, ["layout"]);
    expect(r.edited).toEqual(["render"]);
    expect(r.collateral).toBe(0);
    expect(blastRadius(s.before, s.changes, ["layout"]).collateral).toBe(3);
  });
});

describe("OCP: edit a switch in N places vs add one class", () => {
  const s = SCENARIOS.ocp;
  it("edits every site that switches on the type, plus the enum itself", () => {
    const r = blastRadius(s.before, s.changes, ["wallet"]);
    expect(names(s.before, r.edited)).toEqual(["FeeCalculator", "CheckoutService", "ReceiptPrinter", "PaymentType enum"]);
    expect(r.added).toEqual([]);
    expect(r.touched).toBe(4);
  });

  it("only adds a class after, and touches nothing that exists", () => {
    const r = blastRadius(s.after, s.changes, ["wallet"]);
    expect(r.edited).toEqual([]);
    expect(r.added).toEqual(["wallet"]);
    expect(r.recompiled).toEqual(["wallet"]);
    expect(r.touched).toBe(0);
  });

  it("makes two new payment types collide before and not after", () => {
    expect(blastRadius(s.before, s.changes, ["wallet", "bnpl"]).collisions.length).toBe(4);
    const after = blastRadius(s.after, s.changes, ["wallet", "bnpl"]);
    expect(after.collisions).toEqual([]);
    expect(after.added).toEqual(["wallet", "bnpl"]);
  });

  it("does not count a ghost module as existing code", () => {
    expect(blastRadius(s.after, s.changes, []).added).toEqual([]);
    expect(blastRadius(s.after, s.changes, []).total).toBe(5);
  });
});

describe("LSP: a subtype that breaks a caller's assumption", () => {
  const s = SCENARIOS.lsp;
  const repo = s.before.modules.find((m) => m.id === "repo")!;
  const audited = s.before.modules.find((m) => m.id === "audited")!;

  it("finds the strengthened precondition", () => {
    expect(substitutionViolations(audited, repo)).toEqual([{ kind: "requires", what: "currentUser", member: "save" }]);
  });

  it("breaks only the caller that has no logged-in user, and makes every caller of the base type re-verify", () => {
    const r = blastRadius(s.before, s.changes, ["audited"]);
    expect(Object.keys(r.broken)).toEqual(["nightly"]);
    expect(r.broken.nightly[0]).toContain("NightlyBatch");
    expect(r.edited).toEqual(["nightly"]);
    expect(names(s.before, r.retested)).toEqual(expect.arrayContaining(["CheckoutController", "NightlyBatch", "ReportExport"]));
  });

  it("does not break a caller that never calls the member the subtype violates", () => {
    const r = blastRadius(s.before, s.changes, ["readonly"]);
    expect(Object.keys(r.broken).sort()).toEqual(["checkout", "nightly"]);
    expect(r.broken.report).toBeUndefined();
  });

  it("flags two teams editing the same broken caller", () => {
    expect(blastRadius(s.before, s.changes, ["audited", "readonly"]).collisions).toEqual(["nightly"]);
  });

  it("breaks nothing once the requirement is part of the contract and the read-only store implements the read role", () => {
    const r = blastRadius(s.after, s.changes, ["audited", "readonly"]);
    expect(r.broken).toEqual({});
    expect(r.edited).toEqual([]);
    expect(r.touched).toBe(0);
  });

  it("catches a weakened postcondition and an unexpected exception from a caller that does catch it", () => {
    const base = structuredClone(s.before);
    const sub = base.modules.find((m) => m.id === "audited")!;
    sub.sub = { requires: [], weakens: [{ what: "storedOrder", member: "save" }], throws: [{ what: "IOException", member: "save" }] };
    base.modules.find((m) => m.id === "checkout")!.catches = ["IOException"];
    const r = blastRadius(base, s.changes, ["audited"]);
    expect(r.broken.checkout).toHaveLength(1); // relies on storedOrder, catches IOException
    expect(r.broken.nightly).toHaveLength(2); // relies on storedOrder, does not catch IOException
    expect(r.broken.report).toBeUndefined();
  });

  it("does not re-verify anyone when a subtype honours the contract", () => {
    const base = structuredClone(s.before);
    base.modules.find((m) => m.id === "audited")!.sub = { requires: [], weakens: [], throws: [] };
    const r = blastRadius(base, s.changes, ["audited"]);
    expect(r.retested).toEqual(["audited"]);
  });
});

describe("ISP: recompiled for a method it never uses", () => {
  const s = SCENARIOS.isp;
  it("recompiles clients of the fat interface that never call the new method, and forces every implementer", () => {
    const r = blastRadius(s.before, s.changes, ["payout"]);
    expect(names(s.before, r.edited)).toEqual(["PayoutJob", "PaymentGateway", "StripeGateway", "VendorPayouts"]);
    expect(r.forced).toEqual(["stripe", "vendor"]);
    expect(names(s.before, r.ripple)).toEqual(["CheckoutService", "RefundService"]);
    expect(r.neverUse).toEqual(["checkout", "refund"]);
    expect(r.recompiled).toHaveLength(6);
  });

  it("keeps the change to the payout role after the split", () => {
    const r = blastRadius(s.after, s.changes, ["payout"]);
    expect(names(s.after, r.edited)).toEqual(["PayoutJob", "Payouts", "VendorPayouts"]);
    expect(r.ripple).toEqual([]);
    expect(r.recompiled).toHaveLength(3);
    expect(r.recompiled).not.toContain("stripe");
  });

  it("is never worse after the split, for either change", () => {
    for (const id of ["payout", "charge"]) {
      const { before, after } = compareSides(s, [id]);
      expect(after.recompiled.length, id).toBeLessThan(before.recompiled.length);
    }
  });

  it("does not call a client 'never uses' when it uses one of the changed members", () => {
    const r = blastRadius(s.before, s.changes, ["payout", "charge"]);
    expect(r.ripple).toEqual(["refund"]);
    expect(r.neverUse).toEqual(["refund"]);
  });
});

describe("DIP: swap the database", () => {
  const s = SCENARIOS.dip;
  it("rewrites the service and recompiles every client of it before", () => {
    const r = blastRadius(s.before, s.changes, ["db"]);
    expect(r.edited).toEqual(["svc"]);
    expect(names(s.before, r.ripple)).toEqual(["OrderController", "RefundService", "NightlyReport"]);
    expect(r.touched).toBe(4);
  });

  it("touches only the adapter after", () => {
    const r = blastRadius(s.after, s.changes, ["db"]);
    expect(r.edited).toEqual(["jdbcRepo"]);
    expect(r.recompiled).toEqual(["jdbcRepo"]);
    expect(r.retested).toEqual(["jdbcRepo"]);
    expect(r.ripple).toEqual([]);
  });

  it("collides two vendor swaps in the service before, and not after", () => {
    expect(blastRadius(s.before, s.changes, ["db", "mail"]).collisions).toEqual(["svc"]);
    expect(blastRadius(s.after, s.changes, ["db", "mail"]).collisions).toEqual([]);
  });

  it("never counts an external vendor client as edited or retested", () => {
    const r = blastRadius(s.after, s.changes, ["db", "mail"]);
    expect(r.retested).not.toContain("jdbc");
    expect(r.edited).not.toContain("sg");
  });
});

describe("the point of the page", () => {
  it("shrinks the blast radius, or the collisions, after every principle's default change", () => {
    for (const p of PRINCIPLES) {
      const s = SCENARIOS[p];
      const { before, after } = compareSides(s, s.defaultChanges);
      const better =
        after.touched < before.touched ||
        after.collisions.length < before.collisions.length ||
        after.collateral < before.collateral;
      expect(better, p).toBe(true);
    }
  });

  it("describes a radius in words", () => {
    const s = SCENARIOS.isp;
    const lines = describeRadius(s.before, blastRadius(s.before, s.changes, ["payout"]));
    expect(lines.join(" ")).toContain("never call the changed method");
    expect(lines[0]).toContain("PayoutJob");
  });
});

describe("expressionCost: the expression problem", () => {
  it("adds one class for a new variant, and edits every class for a new operation, with an interface", () => {
    expect(expressionCost("interface", 3, 4, "variant")).toEqual({ edited: [], added: ["Variant4"] });
    expect(expressionCost("interface", 3, 4, "operation").edited).toHaveLength(4); // the interface and 3 classes
  });

  it("adds one function for a new operation, and edits every when for a new variant, with a sealed type", () => {
    expect(expressionCost("sealed", 3, 4, "operation")).toEqual({ edited: [], added: ["operation5()"] });
    expect(expressionCost("sealed", 3, 4, "variant").edited).toHaveLength(5); // the sealed type and 4 whens
  });
});

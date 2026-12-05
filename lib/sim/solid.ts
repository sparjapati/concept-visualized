/**
 * SOLID as one idea: isolating change. A small codebase is modelled as modules with dependency
 * edges, and a change request is applied to a "before" and an "after" design. The blast radius is
 * computed over the graph, not looked up:
 *
 * - A module is **edited** when it owns the concern the change touches (as a `body` edit, or a
 *   `contract` edit that changes what its callers see).
 * - A changed **interface contract** forces every implementer to follow (a forced edit), and
 *   forces its direct clients to **recompile** (compile avoidance stops at the changed module's
 *   own ABI, so a client's own clients are not rebuilt).
 * - Its **transitive** clients are **retested**: their behaviour depends on the changed contract
 *   through a chain, and the integration tests that exercise the chain must run.
 * - A body edit stays inside its module: only that module is rebuilt and retested.
 * - A **new** module (a ghost that exists only while its change is selected) is added, and edits
 *   nothing existing.
 * - A new **subtype** is checked against the contract of what it implements (Liskov): a
 *   strengthened precondition, a weakened postcondition or a new exception breaks each caller
 *   that cannot absorb it, and when the contract is violated every caller of the base type must
 *   be re-verified.
 */

export const PRINCIPLES = ["srp", "ocp", "lsp", "isp", "dip"] as const;
export type Principle = (typeof PRINCIPLES)[number];
export type Side = "before" | "after";
export const SIDES: readonly Side[] = ["before", "after"];

export type EditKind = "body" | "contract";

/** A substitution detail: what a subtype adds or drops, and on which member of the base type. */
export type Item = { what: string; member: string };

export type ModuleKind = "class" | "interface" | "external";

export type Module = {
  id: string;
  name: string;
  kind: ModuleKind;
  /** Grid position: column 0-2, row 0-4. Only used for drawing. */
  at: readonly [number, number];
  /** Concerns this module is responsible for, and whether changing one alters its public contract. */
  owns?: Record<string, EditKind>;
  /** A ghost: the module does not exist until the change with this id is selected. */
  addedBy?: string;
  /** For an interface: the contract every implementation must honour. */
  contract?: { requires: string[]; ensures: string[]; throws: string[] };
  /** For a subtype: how it differs from the contract of the base type it implements. */
  sub?: { requires: Item[]; weakens: Item[]; throws: Item[] };
  /** For a client: what it supplies, what it relies on, and what it catches. */
  provides?: string[];
  relies?: string[];
  catches?: string[];
  /** The interface's members, for display. */
  members?: string[];
};

export type Edge = {
  from: string;
  to: string;
  kind: "uses" | "implements";
  /** Members of `to` that `from` actually calls. Undefined means "not tracked". */
  members?: string[];
};

export type Design = { modules: Module[]; edges: Edge[] };

export type Change = {
  id: string;
  label: string;
  /** Who asked for it. Two actors editing one module is a collision. */
  actor: string;
  concern: string;
  /** The member of a contract that changes, if the change is to an interface. */
  member?: string;
};

export type Scenario = {
  principle: Principle;
  title: string;
  question: string;
  changes: Change[];
  defaultChanges: string[];
  before: Design;
  after: Design;
  /** What the "after" design does, in one sentence. */
  afterNote: string;
};

export type Violation = Item & { kind: "requires" | "weakens" | "throws" };

export type Radius = {
  edited: string[];
  /** Edited only because an interface they implement changed. */
  forced: string[];
  added: string[];
  recompiled: string[];
  retested: string[];
  /** Recompiled although nobody edited them. */
  ripple: string[];
  /** Ripple clients that never call the member that changed. */
  neverUse: string[];
  /** Callers a new subtype breaks, with the reasons. */
  broken: Record<string, string[]>;
  /** Modules edited for requests from two or more different actors. */
  collisions: string[];
  /** Responsibilities of edited modules that the change did not ask about, and so are put at risk. */
  collateral: number;
  /** Responsibilities inside retested modules. */
  concernsRetested: number;
  /** Existing modules touched (edited, recompiled or retested), out of `total`. */
  touched: number;
  total: number;
};

const mod = (m: Module): Module => m;

// ---------- the graph computation ----------

/** What a subtype breaks about the contract of `base`. */
export function substitutionViolations(subtype: Module, base: Module): Violation[] {
  const sub = subtype.sub;
  if (!sub) return [];
  const c = base.contract ?? { requires: [], ensures: [], throws: [] };
  return [
    ...sub.requires.filter((i) => !c.requires.includes(i.what)).map((i) => ({ ...i, kind: "requires" as const })),
    ...sub.weakens.filter((i) => c.ensures.includes(i.what)).map((i) => ({ ...i, kind: "weakens" as const })),
    ...sub.throws.filter((i) => !c.throws.includes(i.what)).map((i) => ({ ...i, kind: "throws" as const })),
  ];
}

/** Callers that do not supply what the interface they call already demands (a design-integrity check). */
export function contractGaps(design: Design): string[] {
  const byId = new Map(design.modules.map((m) => [m.id, m]));
  const gaps: string[] = [];
  for (const e of design.edges) {
    if (e.kind !== "uses") continue;
    const base = byId.get(e.to);
    const caller = byId.get(e.from);
    if (!base?.contract || !caller) continue;
    for (const need of base.contract.requires) {
      if (!caller.provides?.includes(need)) gaps.push(`${caller.name} lacks ${need} for ${base.name}`);
    }
  }
  return gaps;
}

/** How many distinct actors have a request that lands in each module of this design. */
export function reasonsToChange(design: Design, catalog: Change[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const m of design.modules) {
    if (m.addedBy || m.kind === "external") continue;
    const actors = new Set(catalog.filter((c) => m.owns?.[c.concern]).map((c) => c.actor));
    out[m.id] = actors.size;
  }
  return out;
}

export function blastRadius(design: Design, catalog: Change[], selectedIds: readonly string[]): Radius {
  const selected = catalog.filter((c) => selectedIds.includes(c.id));
  const byId = new Map(design.modules.map((m) => [m.id, m]));
  const active = design.modules.filter((m) => !m.addedBy || selectedIds.includes(m.addedBy));
  const activeIds = new Set(active.map((m) => m.id));
  const edges = design.edges.filter((e) => activeIds.has(e.from) && activeIds.has(e.to));
  const actorOf = new Map(catalog.map((c) => [c.id, c.actor]));

  const editedBy = new Map<string, Set<string>>();
  const mark = (id: string, changeId: string) => {
    if (!editedBy.has(id)) editedBy.set(id, new Set());
    editedBy.get(id)!.add(changeId);
  };

  // 1. Modules that own the concern.
  const contractChanged = new Map<string, Change[]>();
  for (const c of selected) {
    for (const m of active) {
      if (m.addedBy || m.kind === "external") continue;
      const kind = m.owns?.[c.concern];
      if (!kind) continue;
      mark(m.id, c.id);
      if (kind === "contract") contractChanged.set(m.id, [...(contractChanged.get(m.id) ?? []), c]);
    }
  }

  // 2. Implementers of a changed interface must follow.
  const forced: string[] = [];
  for (const [id, cs] of contractChanged) {
    if (byId.get(id)?.kind !== "interface") continue;
    for (const e of edges) {
      if (e.kind !== "implements" || e.to !== id) continue;
      const impl = byId.get(e.from)!;
      if (impl.addedBy) continue;
      for (const c of cs) {
        if (editedBy.get(impl.id)?.has(c.id)) continue;
        mark(impl.id, c.id);
        if (!forced.includes(impl.id)) forced.push(impl.id);
      }
    }
  }

  // 3. New subtypes are checked against what they implement.
  const broken = new Map<string, string[]>();
  const reverify = new Set<string>();
  for (const g of active) {
    if (!g.addedBy || !g.sub) continue;
    for (const impl of edges.filter((e) => e.from === g.id && e.kind === "implements")) {
      const base = byId.get(impl.to)!;
      const violations = substitutionViolations(g, base);
      if (violations.length === 0) continue;
      const clients = edges.filter((e) => e.to === base.id && e.kind === "uses");
      for (const ce of clients) reverify.add(ce.from);
      for (const ce of clients) {
        const caller = byId.get(ce.from)!;
        for (const v of violations) {
          if (ce.members && !ce.members.includes(v.member)) continue;
          let reason: string | null = null;
          if (v.kind === "requires" && !caller.provides?.includes(v.what)) {
            reason = `${g.name} needs ${v.what} for ${v.member}(), which ${caller.name} never has`;
          } else if (v.kind === "weakens" && caller.relies?.includes(v.what)) {
            reason = `${g.name} no longer guarantees ${v.what}, which ${caller.name} relies on`;
          } else if (v.kind === "throws" && !caller.catches?.includes(v.what)) {
            reason = `${g.name} throws ${v.what} from ${v.member}(), which ${caller.name} never expects`;
          }
          if (reason) {
            broken.set(caller.id, [...(broken.get(caller.id) ?? []), reason]);
            mark(caller.id, g.addedBy);
          }
        }
      }
    }
  }

  const order = design.modules.map((m) => m.id);
  const sorted = (ids: Iterable<string>) => [...new Set(ids)].sort((a, b) => order.indexOf(a) - order.indexOf(b));
  const isExisting = (id: string) => {
    const m = byId.get(id)!;
    return !m.addedBy && m.kind !== "external";
  };

  const edited = sorted(editedBy.keys());
  const added = sorted(active.filter((m) => m.addedBy).map((m) => m.id));

  // 4. Direct clients of a changed contract recompile; their transitive clients are retested.
  const direct = new Set<string>();
  const transitive = new Set<string>();
  for (const id of contractChanged.keys()) {
    for (const e of edges) if (e.kind === "uses" && e.to === id) direct.add(e.from);
    const queue = [id];
    while (queue.length) {
      const next = queue.pop()!;
      for (const e of edges) {
        if (e.to === next && !transitive.has(e.from)) {
          transitive.add(e.from);
          queue.push(e.from);
        }
      }
    }
  }
  const recompiled = sorted([...edited, ...added, ...direct]);
  const retested = sorted([...recompiled, ...transitive, ...reverify].filter((id) => byId.get(id)!.kind !== "external"));
  const ripple = recompiled.filter((id) => !edited.includes(id) && !added.includes(id));

  const neverUse = ripple.filter((id) => {
    for (const [target, cs] of contractChanged) {
      const e = edges.find((x) => x.from === id && x.to === target && x.kind === "uses");
      if (!e?.members) continue;
      const members = cs.map((c) => c.member).filter((m): m is string => !!m);
      if (members.length > 0 && !members.some((m) => e.members!.includes(m))) return true;
    }
    return false;
  });

  const collisions = sorted(
    [...editedBy].filter(([, ids]) => new Set([...ids].map((c) => actorOf.get(c))).size >= 2).map(([id]) => id),
  );

  const requested = new Set(selected.map((c) => c.concern));
  const collateral = edited.reduce(
    (n, id) => n + Object.keys(byId.get(id)!.owns ?? {}).filter((k) => !requested.has(k)).length,
    0,
  );
  const concernsRetested = retested.reduce((n, id) => n + Math.max(1, Object.keys(byId.get(id)!.owns ?? {}).length), 0);

  const touchedIds = new Set([...edited, ...recompiled, ...retested].filter(isExisting));
  const total = design.modules.filter((m) => !m.addedBy && m.kind !== "external").length;

  return {
    edited,
    forced: sorted(forced),
    added,
    recompiled,
    retested,
    ripple,
    neverUse,
    broken: Object.fromEntries(sorted(broken.keys()).map((id) => [id, broken.get(id)!])),
    collisions,
    collateral,
    concernsRetested,
    touched: touchedIds.size,
    total,
  };
}

/** The same request against both designs. */
export function compareSides(scenario: Scenario, selectedIds: readonly string[]): Record<Side, Radius> {
  return {
    before: blastRadius(scenario.before, scenario.changes, selectedIds),
    after: blastRadius(scenario.after, scenario.changes, selectedIds),
  };
}

/** Plain-English lines for a radius, for display and for screen readers. */
export function describeRadius(design: Design, r: Radius): string[] {
  const name = (id: string) => design.modules.find((m) => m.id === id)?.name ?? id;
  const list = (ids: string[]) => ids.map(name).join(", ");
  const lines: string[] = [];
  const owned = r.edited.filter((id) => !r.forced.includes(id) && !(id in r.broken));
  lines.push(owned.length ? `Edited: ${list(owned)}.` : "No existing module is edited for the request itself.");
  if (r.forced.length) lines.push(`Forced to follow an interface change: ${list(r.forced)}.`);
  if (r.added.length) lines.push(`New code, nothing existing touched: ${list(r.added)}.`);
  if (r.ripple.length) {
    const never = r.neverUse.length ? ` ${list(r.neverUse)} never call the changed method.` : "";
    lines.push(`Recompiled without being edited: ${list(r.ripple)}.${never}`);
  }
  for (const reasons of Object.values(r.broken)) lines.push(...reasons.map((x) => `Breaks: ${x}.`));
  if (r.collisions.length) lines.push(`Two teams edit the same module: ${list(r.collisions)}.`);
  return lines;
}

// ---------- the scenarios ----------

const SRP: Scenario = {
  principle: "srp",
  title: "Two actors, one class",
  question: "Finance changes a tax rule and Design changes the invoice layout in the same sprint. What collides?",
  afterNote: "One module per actor: each request lands in exactly one place.",
  changes: [
    { id: "tax", label: "Finance: new tax slab", actor: "Finance", concern: "tax-rules" },
    { id: "layout", label: "Design: rebrand the invoice", actor: "Design", concern: "invoice-layout" },
    { id: "copy", label: "Marketing: new email wording", actor: "Marketing", concern: "email-copy" },
  ],
  defaultChanges: ["tax", "layout"],
  before: {
    modules: [
      mod({ id: "ctrl", name: "OrderController", kind: "class", at: [0, 0] }),
      mod({ id: "recon", name: "NightlyReconcile", kind: "class", at: [2, 0] }),
      mod({
        id: "svc",
        name: "OrderService",
        kind: "class",
        at: [1, 1],
        owns: { "tax-rules": "body", "invoice-layout": "body", "email-copy": "body", persistence: "body" },
      }),
    ],
    edges: [
      { from: "ctrl", to: "svc", kind: "uses" },
      { from: "recon", to: "svc", kind: "uses" },
    ],
  },
  after: {
    modules: [
      mod({ id: "recon", name: "NightlyReconcile", kind: "class", at: [0, 0] }),
      mod({ id: "ctrl", name: "OrderController", kind: "class", at: [1, 0] }),
      mod({ id: "svc", name: "OrderService", kind: "class", at: [0, 1], owns: { "tax-rules": "body", persistence: "body" } }),
      mod({ id: "render", name: "InvoiceRenderer", kind: "class", at: [1, 1], owns: { "invoice-layout": "body" } }),
      mod({ id: "mail", name: "InvoiceMailer", kind: "class", at: [2, 1], owns: { "email-copy": "body" } }),
    ],
    edges: [
      { from: "recon", to: "svc", kind: "uses" },
      { from: "ctrl", to: "svc", kind: "uses" },
      { from: "ctrl", to: "render", kind: "uses" },
      { from: "ctrl", to: "mail", kind: "uses" },
    ],
  },
};

const OCP: Scenario = {
  principle: "ocp",
  title: "A new payment method",
  question: "Add a wallet (and then buy-now-pay-later) as a payment type. How many working files get edited?",
  afterNote: "A new payment type is a new class that implements PaymentProcessor; nothing existing changes.",
  changes: [
    { id: "wallet", label: "Add wallet payments", actor: "Payments", concern: "variant:payment" },
    { id: "bnpl", label: "Add buy-now-pay-later", actor: "Lending", concern: "variant:payment" },
  ],
  defaultChanges: ["wallet"],
  before: {
    modules: [
      mod({ id: "fee", name: "FeeCalculator", kind: "class", at: [0, 0], owns: { "variant:payment": "body", "fee-math": "body" } }),
      mod({ id: "checkout", name: "CheckoutService", kind: "class", at: [1, 0], owns: { "variant:payment": "body", validation: "body" } }),
      mod({ id: "receipt", name: "ReceiptPrinter", kind: "class", at: [2, 0], owns: { "variant:payment": "body", "receipt-text": "body" } }),
      mod({ id: "type", name: "PaymentType enum", kind: "class", at: [1, 2], owns: { "variant:payment": "contract" } }),
    ],
    edges: [
      { from: "fee", to: "type", kind: "uses" },
      { from: "checkout", to: "type", kind: "uses" },
      { from: "receipt", to: "type", kind: "uses" },
    ],
  },
  after: {
    modules: [
      mod({ id: "fee", name: "FeeCalculator", kind: "class", at: [0, 0], owns: { "fee-math": "body" } }),
      mod({ id: "checkout", name: "CheckoutService", kind: "class", at: [1, 0], owns: { validation: "body" } }),
      mod({ id: "receipt", name: "ReceiptPrinter", kind: "class", at: [2, 0], owns: { "receipt-text": "body" } }),
      mod({ id: "proc", name: "PaymentProcessor", kind: "interface", at: [1, 1] }),
      mod({ id: "card", name: "CardProcessor", kind: "class", at: [0, 2], owns: { "card-rules": "body" } }),
      mod({ id: "wallet", name: "WalletProcessor", kind: "class", at: [1, 2], addedBy: "wallet" }),
      mod({ id: "bnpl", name: "BnplProcessor", kind: "class", at: [2, 2], addedBy: "bnpl" }),
    ],
    edges: [
      { from: "fee", to: "proc", kind: "uses" },
      { from: "checkout", to: "proc", kind: "uses" },
      { from: "receipt", to: "proc", kind: "uses" },
      { from: "card", to: "proc", kind: "implements" },
      { from: "wallet", to: "proc", kind: "implements" },
      { from: "bnpl", to: "proc", kind: "implements" },
    ],
  },
};

const LSP: Scenario = {
  principle: "lsp",
  title: "A new repository implementation",
  question: "Plug a new OrderRepository into callers that were written, and tested, against the old one.",
  afterNote: "The hidden precondition moves into the contract, and the read-only store implements only the read role.",
  changes: [
    { id: "audited", label: "Plug in AuditedRepository", actor: "Compliance", concern: "subtype:audited" },
    { id: "readonly", label: "Plug in ReadOnlyRepository", actor: "Platform", concern: "subtype:readonly" },
  ],
  defaultChanges: ["audited"],
  before: {
    modules: [
      mod({ id: "checkout", name: "CheckoutController", kind: "class", at: [0, 0], provides: ["currentUser"], relies: ["storedOrder"], catches: [] }),
      mod({ id: "nightly", name: "NightlyBatch", kind: "class", at: [1, 0], provides: [], relies: ["storedOrder"], catches: [] }),
      mod({ id: "report", name: "ReportExport", kind: "class", at: [2, 0], provides: [], relies: [], catches: [] }),
      mod({
        id: "repo",
        name: "OrderRepository",
        kind: "interface",
        at: [1, 1],
        contract: { requires: [], ensures: ["storedOrder"], throws: [] },
        members: ["save", "findById"],
      }),
      mod({ id: "jdbc", name: "JdbcRepository", kind: "class", at: [0, 2] }),
      mod({
        id: "audited",
        name: "AuditedRepository",
        kind: "class",
        at: [1, 2],
        addedBy: "audited",
        sub: { requires: [{ what: "currentUser", member: "save" }], weakens: [], throws: [] },
      }),
      mod({
        id: "readonly",
        name: "ReadOnlyRepository",
        kind: "class",
        at: [2, 2],
        addedBy: "readonly",
        sub: { requires: [], weakens: [], throws: [{ what: "UnsupportedOperationException", member: "save" }] },
      }),
    ],
    edges: [
      { from: "checkout", to: "repo", kind: "uses", members: ["save"] },
      { from: "nightly", to: "repo", kind: "uses", members: ["save"] },
      { from: "report", to: "repo", kind: "uses", members: ["findById"] },
      { from: "jdbc", to: "repo", kind: "implements" },
      { from: "audited", to: "repo", kind: "implements" },
      { from: "readonly", to: "repo", kind: "implements" },
    ],
  },
  after: {
    modules: [
      mod({ id: "checkout", name: "CheckoutController", kind: "class", at: [0, 0], provides: ["currentUser", "auditor"], relies: ["storedOrder"], catches: [] }),
      mod({ id: "nightly", name: "NightlyBatch", kind: "class", at: [1, 0], provides: ["auditor"], relies: ["storedOrder"], catches: [] }),
      mod({ id: "report", name: "ReportExport", kind: "class", at: [2, 0], provides: [], relies: [], catches: [] }),
      mod({
        id: "writer",
        name: "OrderWriter",
        kind: "interface",
        at: [0, 1],
        contract: { requires: ["auditor"], ensures: ["storedOrder"], throws: [] },
        members: ["save(order, auditor)"],
      }),
      mod({ id: "reader", name: "OrderReader", kind: "interface", at: [2, 1], contract: { requires: [], ensures: [], throws: [] }, members: ["findById"] }),
      mod({ id: "jdbc", name: "JdbcRepository", kind: "class", at: [1, 2] }),
      mod({
        id: "audited",
        name: "AuditedRepository",
        kind: "class",
        at: [0, 2],
        addedBy: "audited",
        sub: { requires: [{ what: "auditor", member: "save" }], weakens: [], throws: [] },
      }),
      mod({ id: "readonly", name: "ReadOnlyRepository", kind: "class", at: [2, 2], addedBy: "readonly", sub: { requires: [], weakens: [], throws: [] } }),
    ],
    edges: [
      { from: "checkout", to: "writer", kind: "uses", members: ["save"] },
      { from: "nightly", to: "writer", kind: "uses", members: ["save"] },
      { from: "report", to: "reader", kind: "uses", members: ["findById"] },
      { from: "jdbc", to: "writer", kind: "implements" },
      { from: "jdbc", to: "reader", kind: "implements" },
      { from: "audited", to: "writer", kind: "implements" },
      { from: "readonly", to: "reader", kind: "implements" },
    ],
  },
};

const ISP: Scenario = {
  principle: "isp",
  title: "A new method on the gateway",
  question: "Payouts add a method to the payment gateway interface. Who has to rebuild, and who never even calls it?",
  afterNote: "One small interface per role: a change to payouts reaches only payout code.",
  changes: [
    { id: "payout", label: "Payouts: schedule a payout", actor: "Payouts", concern: "gw-payout", member: "payout" },
    { id: "charge", label: "Checkout: add a 3-D Secure flag", actor: "Checkout", concern: "gw-charge", member: "charge" },
  ],
  defaultChanges: ["payout"],
  before: {
    modules: [
      mod({ id: "checkout", name: "CheckoutService", kind: "class", at: [0, 0], owns: { "gw-charge": "body" } }),
      mod({ id: "refund", name: "RefundService", kind: "class", at: [1, 0] }),
      mod({ id: "payjob", name: "PayoutJob", kind: "class", at: [2, 0], owns: { "gw-payout": "body" } }),
      mod({
        id: "gw",
        name: "PaymentGateway",
        kind: "interface",
        at: [1, 1],
        owns: { "gw-payout": "contract", "gw-charge": "contract" },
        members: ["charge", "refund", "payout", "tokenize"],
      }),
      mod({ id: "stripe", name: "StripeGateway", kind: "class", at: [0, 2] }),
      mod({ id: "vendor", name: "VendorPayouts", kind: "class", at: [2, 2] }),
    ],
    edges: [
      { from: "checkout", to: "gw", kind: "uses", members: ["charge"] },
      { from: "refund", to: "gw", kind: "uses", members: ["refund"] },
      { from: "payjob", to: "gw", kind: "uses", members: ["payout"] },
      { from: "stripe", to: "gw", kind: "implements" },
      { from: "vendor", to: "gw", kind: "implements" },
    ],
  },
  after: {
    modules: [
      mod({ id: "checkout", name: "CheckoutService", kind: "class", at: [0, 0], owns: { "gw-charge": "body" } }),
      mod({ id: "refund", name: "RefundService", kind: "class", at: [1, 0] }),
      mod({ id: "payjob", name: "PayoutJob", kind: "class", at: [2, 0], owns: { "gw-payout": "body" } }),
      mod({ id: "charging", name: "Charging", kind: "interface", at: [0, 1], owns: { "gw-charge": "contract" }, members: ["charge"] }),
      mod({ id: "refunding", name: "Refunding", kind: "interface", at: [1, 1], members: ["refund"] }),
      mod({ id: "payouts", name: "Payouts", kind: "interface", at: [2, 1], owns: { "gw-payout": "contract" }, members: ["payout"] }),
      mod({ id: "stripe", name: "StripeGateway", kind: "class", at: [0, 2] }),
      mod({ id: "vendor", name: "VendorPayouts", kind: "class", at: [2, 2] }),
    ],
    edges: [
      { from: "checkout", to: "charging", kind: "uses", members: ["charge"] },
      { from: "refund", to: "refunding", kind: "uses", members: ["refund"] },
      { from: "payjob", to: "payouts", kind: "uses", members: ["payout"] },
      { from: "stripe", to: "charging", kind: "implements" },
      { from: "stripe", to: "refunding", kind: "implements" },
      { from: "vendor", to: "payouts", kind: "implements" },
    ],
  },
};

const DIP: Scenario = {
  principle: "dip",
  title: "Swap a vendor",
  question: "Move off Postgres, or off SendGrid. How much business code has to change?",
  afterNote: "The domain owns the OrderRepository and OrderNotifier ports; each vendor lives in an adapter that points inward.",
  changes: [
    { id: "db", label: "Platform: swap Postgres for DynamoDB", actor: "Platform", concern: "db-swap" },
    { id: "mail", label: "Growth: swap SendGrid for SES", actor: "Growth", concern: "email-vendor" },
  ],
  defaultChanges: ["db"],
  before: {
    modules: [
      mod({ id: "ctrl", name: "OrderController", kind: "class", at: [0, 0] }),
      mod({ id: "refund", name: "RefundService", kind: "class", at: [1, 0] }),
      mod({ id: "report", name: "NightlyReport", kind: "class", at: [2, 0] }),
      mod({
        id: "svc",
        name: "OrderService",
        kind: "class",
        at: [1, 1],
        owns: { "db-swap": "contract", "email-vendor": "body", "order-rules": "body" },
      }),
      mod({ id: "jdbc", name: "JdbcClient", kind: "external", at: [0, 2] }),
      mod({ id: "sg", name: "SendGridClient", kind: "external", at: [2, 2] }),
    ],
    edges: [
      { from: "ctrl", to: "svc", kind: "uses" },
      { from: "refund", to: "svc", kind: "uses" },
      { from: "report", to: "svc", kind: "uses" },
      { from: "svc", to: "jdbc", kind: "uses" },
      { from: "svc", to: "sg", kind: "uses" },
    ],
  },
  after: {
    modules: [
      mod({ id: "ctrl", name: "OrderController", kind: "class", at: [0, 0] }),
      mod({ id: "refund", name: "RefundService", kind: "class", at: [1, 0] }),
      mod({ id: "report", name: "NightlyReport", kind: "class", at: [2, 0] }),
      mod({ id: "svc", name: "OrderService", kind: "class", at: [1, 1], owns: { "order-rules": "body" } }),
      mod({ id: "repo", name: "OrderRepository", kind: "interface", at: [0, 2], members: ["save", "findById"] }),
      mod({ id: "notifier", name: "OrderNotifier", kind: "interface", at: [2, 2], members: ["orderConfirmed"] }),
      mod({ id: "jdbcRepo", name: "JdbcOrderRepo", kind: "class", at: [0, 3], owns: { "db-swap": "body" } }),
      mod({ id: "sgNotifier", name: "SendGridNotifier", kind: "class", at: [2, 3], owns: { "email-vendor": "body" } }),
      mod({ id: "jdbc", name: "JdbcClient", kind: "external", at: [0, 4] }),
      mod({ id: "sg", name: "SendGridClient", kind: "external", at: [2, 4] }),
    ],
    edges: [
      { from: "ctrl", to: "svc", kind: "uses" },
      { from: "refund", to: "svc", kind: "uses" },
      { from: "report", to: "svc", kind: "uses" },
      { from: "svc", to: "repo", kind: "uses" },
      { from: "svc", to: "notifier", kind: "uses" },
      { from: "jdbcRepo", to: "repo", kind: "implements" },
      { from: "sgNotifier", to: "notifier", kind: "implements" },
      { from: "jdbcRepo", to: "jdbc", kind: "uses" },
      { from: "sgNotifier", to: "sg", kind: "uses" },
    ],
  },
};

export const SCENARIOS: Record<Principle, Scenario> = { srp: SRP, ocp: OCP, lsp: LSP, isp: ISP, dip: DIP };

export function getScenario(p: Principle): Scenario {
  return SCENARIOS[p];
}

// ---------- the expression problem (interface vs sealed + when) ----------

export type VariantStyle = "interface" | "sealed";
export type Growth = "variant" | "operation";

export type ExpressionCost = {
  /** Existing files that have to be edited. */
  edited: string[];
  /** New files or functions that are added. */
  added: string[];
};

/**
 * A domain with `variants` kinds of thing and `operations` things you do to each.
 * With an interface, every variant is a class holding all operations. With a sealed hierarchy,
 * every operation is one exhaustive `when`. Growing along the axis the style makes easy costs
 * one new file; growing along the other edits every file on the other axis.
 */
export function expressionCost(style: VariantStyle, variants: number, operations: number, growth: Growth): ExpressionCost {
  const classes = Array.from({ length: variants }, (_, i) => `Variant${i + 1}`);
  const funs = Array.from({ length: operations }, (_, i) => `operation${i + 1}()`);
  if (style === "interface") {
    return growth === "variant"
      ? { edited: [], added: [`Variant${variants + 1}`] }
      : { edited: ["interface", ...classes], added: [] };
  }
  return growth === "operation"
    ? { edited: [], added: [`operation${operations + 1}()`] }
    : { edited: ["sealed type (new case)", ...funs], added: [] };
}

import { describe, expect, it } from "vitest";
import {
  BOUGHT,
  BUYER,
  DOC_LIMIT_BYTES,
  MODELS,
  OPS,
  ORDER_COUNTS,
  PRODUCTS,
  embedCost,
  initialTables,
  maxEmbeddedOrders,
  revenueByCity,
  runOp,
  toDocs,
} from "@/lib/sim/sql-vs-nosql";

describe("runOp", () => {
  it("gets the same answer from both models for every operation", () => {
    for (const op of OPS) expect(runOp("sql", op).answer, op).toBe(runOp("doc", op).answer);
  });

  it("reads one document for the profile, and three tables for SQL", () => {
    expect(runOp("doc", "profile")).toMatchObject({ units: 1, touched: ["users:1"], fit: "fits" });
    const sql = runOp("sql", "profile");
    expect(new Set(sql.touched.map((t) => t.split(":")[0]))).toEqual(new Set(["users", "orders", "products"]));
    expect(sql.answer).toBe("Asha: Book ₹300, Pen ₹20");
  });

  it("adds the field to every row in SQL, and to one document otherwise", () => {
    const sql = runOp("sql", "add-field").tables;
    expect(sql.hasTier).toBe(true);
    expect(sql.users.map((u) => u.tier)).toEqual(["gold", null]);
    const doc = toDocs(runOp("doc", "add-field").tables).users;
    expect(doc.map((u) => "tier" in u)).toEqual([true, false]);
  });

  it("changes stock and the order together in both models", () => {
    for (const model of MODELS) {
      const t = runOp(model, "place-order").tables;
      expect(t.products.find((p) => p.id === BOUGHT)!.stock).toBe(PRODUCTS.find((p) => p.id === BOUGHT)!.stock - 1);
      expect(toDocs(t).users.find((u) => u._id === BUYER)!.orders.at(-1)!.item).toBe("Book");
    }
    expect(runOp("doc", "place-order").fit).toBe("works");
  });

  it("totals revenue per city from the data", () => {
    expect(revenueByCity(initialTables())).toEqual({ Mumbai: 320, Pune: 20 });
    expect(runOp("doc", "report").units).toBe(initialTables().users.length);
  });

  it("never mutates the shared starting data", () => {
    for (const model of MODELS) for (const op of OPS) runOp(model, op);
    expect(initialTables().products.find((p) => p.id === BOUGHT)!.stock).toBe(12);
    expect(initialTables().orders).toHaveLength(3);
  });
});

describe("embedCost", () => {
  it("passes the 16 MB cap a little past 80,000 embedded orders", () => {
    expect(maxEmbeddedOrders).toBeGreaterThan(80_000);
    expect(maxEmbeddedOrders).toBeLessThan(85_000);
    expect(embedCost(maxEmbeddedOrders).overLimit).toBe(false);
    expect(embedCost(maxEmbeddedOrders + 1).overLimit).toBe(true);
    expect(embedCost(100_000).embeddedDocBytes).toBeGreaterThan(DOC_LIMIT_BYTES);
  });

  it("keeps the referenced read flat while the embedded read grows", () => {
    const reads = ORDER_COUNTS.map((n) => embedCost(n));
    expect(new Set(reads.slice(2).map((r) => r.readReferenced)).size).toBe(1);
    for (let i = 1; i < reads.length; i++) expect(reads[i].readEmbedded).toBeGreaterThan(reads[i - 1].readEmbedded);
  });
});

/**
 * SQL vs NoSQL: one small shop's data held two ways, as normalized tables and as documents with
 * embedded orders, and four everyday operations run against each shape (what each touches, and the
 * answer it gets, computed from the same data). Plus the sizing behind "embed or reference?".
 * Pure: the page reads the shapes and numbers these functions return.
 */

export const MODELS = ["sql", "doc"] as const;
export type Model = (typeof MODELS)[number];

export const OPS = ["profile", "add-field", "place-order", "report"] as const;
export type Op = (typeof OPS)[number];

export type User = { id: number; name: string; city: string; pincode: string; tier?: string | null };
export type Product = { id: number; name: string; price: number; stock: number };
export type Order = { id: number; userId: number; productId: number };

export type Tables = { users: User[]; orders: Order[]; products: Product[]; hasTier: boolean };

export const USERS: User[] = [
  { id: 1, name: "Asha", city: "Mumbai", pincode: "400001" },
  { id: 2, name: "Ravi", city: "Pune", pincode: "411001" },
];
export const PRODUCTS: Product[] = [
  { id: 10, name: "Book", price: 300, stock: 12 },
  { id: 11, name: "Pen", price: 20, stock: 200 },
];
export const ORDERS: Order[] = [
  { id: 100, userId: 1, productId: 10 },
  { id: 101, userId: 1, productId: 11 },
  { id: 102, userId: 2, productId: 11 },
];

/** The profile op shows this user; the order op is placed by the other one. */
export const PROFILE_USER = 1;
export const BUYER = 2;
export const BOUGHT = 10;

/** A user document: the address nested, the orders embedded with a copy of the item and price. */
export type UserDoc = {
  _id: number;
  name: string;
  tier?: string;
  address: { city: string; pincode: string };
  orders: { item: string; price: number }[];
};
export type ProductDoc = { _id: number; name: string; price: number; stock: number };

/** The same data as the document model holds it. */
export function toDocs(t: Tables): { users: UserDoc[]; products: ProductDoc[] } {
  const product = (id: number) => t.products.find((p) => p.id === id)!;
  return {
    users: t.users.map((u) => ({
      _id: u.id,
      name: u.name,
      ...(u.tier ? { tier: u.tier } : {}),
      address: { city: u.city, pincode: u.pincode },
      orders: t.orders.filter((o) => o.userId === u.id).map((o) => ({ item: product(o.productId).name, price: product(o.productId).price })),
    })),
    products: t.products.map((p) => ({ _id: p.id, name: p.name, price: p.price, stock: p.stock })),
  };
}

export const initialTables = (): Tables => ({
  users: USERS.map((u) => ({ ...u })),
  orders: ORDERS.map((o) => ({ ...o })),
  products: PRODUCTS.map((p) => ({ ...p })),
  hasTier: false,
});

/** fits: the shape suits the operation. works: it does the job, at a cost the caption names. */
export type Fit = "fits" | "works";

export type OpResult = {
  /** The statement or call that does it. */
  query: string;
  /** The data after the operation ran. */
  tables: Tables;
  /** What the operation read or wrote: "users:1", "orders:103", "products:10", "col:tier". */
  touched: string[];
  /** Rows (SQL) or documents (doc) read or written. */
  units: number;
  /** A short tally, e.g. "3 tables, 2 JOINs". */
  tally: string;
  /** The answer, identical across both models. */
  answer: string;
  fit: Fit;
  caption: string;
};

const userName = (t: Tables, id: number) => t.users.find((u) => u.id === id)!.name;

/** Revenue per city, from the same data either way. */
export function revenueByCity(t: Tables): Record<string, number> {
  const out: Record<string, number> = {};
  for (const o of t.orders) {
    const city = t.users.find((u) => u.id === o.userId)!.city;
    out[city] = (out[city] ?? 0) + t.products.find((p) => p.id === o.productId)!.price;
  }
  return out;
}

export function runOp(model: Model, op: Op): OpResult {
  const t = initialTables();
  switch (op) {
    case "profile": {
      const orders = t.orders.filter((o) => o.userId === PROFILE_USER);
      const products = [...new Set(orders.map((o) => o.productId))];
      const items = toDocs(t).users.find((u) => u._id === PROFILE_USER)!.orders;
      const answer = `${userName(t, PROFILE_USER)}: ${items.map((i) => `${i.item} ₹${i.price}`).join(", ")}`;
      if (model === "sql") {
        return {
          query: `SELECT u.name, u.city, p.name, p.price
FROM users u
JOIN orders o   ON o.user_id = u.id
JOIN products p ON p.id = o.product_id
WHERE u.id = ${PROFILE_USER};`,
          tables: t,
          touched: [`users:${PROFILE_USER}`, ...orders.map((o) => `orders:${o.id}`), ...products.map((p) => `products:${p}`)],
          units: 1 + orders.length + products.length,
          tally: "3 tables, 2 JOINs",
          answer,
          fit: "works",
          caption: "The profile is spread over three tables, matched up by their ids at query time. Fine with indexes, but it’s reassembled on every read.",
        };
      }
      return {
        query: `db.users.findOne({ _id: ${PROFILE_USER} })`,
        tables: t,
        touched: [`users:${PROFILE_USER}`],
        units: 1,
        tally: "1 document, no join",
        answer,
        fit: "fits",
        caption: "Everything the profile page shows is already inside one document: one read, nothing to assemble.",
      };
    }
    case "add-field": {
      const asha = t.users.find((u) => u.id === PROFILE_USER)!;
      asha.tier = "gold";
      if (model === "sql") {
        for (const u of t.users) if (u.tier === undefined) u.tier = null;
        t.hasTier = true;
        return {
          query: `ALTER TABLE users ADD COLUMN tier VARCHAR(10);
UPDATE users SET tier = 'gold' WHERE id = ${PROFILE_USER};`,
          tables: t,
          touched: ["col:tier", `users:${PROFILE_USER}`],
          units: t.users.length,
          tally: "a schema change, then 1 row",
          answer: `${asha.name} is gold; every other user has tier NULL`,
          fit: "works",
          caption: "Every row now has a tier column, NULL for Ravi. MySQL 8 adds the column instantly, but it’s still a migration to ship, and every row follows the new shape.",
        };
      }
      return {
        query: `db.users.updateOne({ _id: ${PROFILE_USER} }, { $set: { tier: "gold" } })`,
        tables: t,
        touched: [`users:${PROFILE_USER}`],
        units: 1,
        tally: "1 document",
        answer: `${asha.name} is gold; other documents unchanged`,
        fit: "fits",
        caption: "Only Asha’s document gains the field; Ravi’s has no tier at all. No migration, but the code reading users must now cope with both shapes.",
      };
    }
    case "place-order": {
      const product = t.products.find((p) => p.id === BOUGHT)!;
      product.stock -= 1;
      const id = Math.max(...t.orders.map((o) => o.id)) + 1;
      t.orders.push({ id, userId: BUYER, productId: BOUGHT });
      const answer = `${userName(t, BUYER)} bought a ${product.name}; stock ${product.stock + 1} → ${product.stock}`;
      if (model === "sql") {
        return {
          query: `BEGIN;
UPDATE products SET stock = stock - 1
  WHERE id = ${BOUGHT} AND stock > 0;
INSERT INTO orders (id, user_id, product_id)
  VALUES (${id}, ${BUYER}, ${BOUGHT});
COMMIT;`,
          tables: t,
          touched: [`products:${BOUGHT}`, `orders:${id}`],
          units: 2,
          tally: "2 tables, 1 transaction",
          answer,
          fit: "fits",
          caption: "Stock and the order change together or not at all: a multi-table ACID transaction is the everyday tool here.",
        };
      }
      return {
        query: `session.withTransaction(async () => {
  await db.products.updateOne(
    { _id: ${BOUGHT}, stock: { $gt: 0 } }, { $inc: { stock: -1 } })
  await db.users.updateOne({ _id: ${BUYER} },
    { $push: { orders: { item: "${product.name}", price: ${product.price} } } })
})`,
          tables: t,
          touched: [`products:${BOUGHT}`, `users:${BUYER}`],
          units: 2,
          tally: "2 documents, 1 transaction",
          answer,
          fit: "works",
          caption: "Two documents in two collections, so it needs a multi-document transaction: supported since MongoDB 4.0, but costlier than the single-document writes the model is built around.",
        };
    }
    case "report": {
      const rev = revenueByCity(t);
      const answer = Object.entries(rev)
        .map(([city, total]) => `${city} ₹${total}`)
        .join(", ");
      if (model === "sql") {
        return {
          query: `SELECT u.city, SUM(p.price) AS revenue
FROM orders o
JOIN users u    ON u.id = o.user_id
JOIN products p ON p.id = o.product_id
GROUP BY u.city;`,
          tables: t,
          touched: [...t.orders.map((o) => `orders:${o.id}`), ...t.users.map((u) => `users:${u.id}`), ...t.products.map((p) => `products:${p.id}`)],
          units: t.orders.length + t.users.length + t.products.length,
          tally: "1 query: JOIN + GROUP BY",
          answer,
          fit: "fits",
          caption: "A question nobody planned for is still one query: joins and GROUP BY slice the data any way you like.",
        };
      }
      return {
        query: `db.users.aggregate([
  { $unwind: "$orders" },
  { $group: { _id: "$address.city",
              revenue: { $sum: "$orders.price" } } }
])`,
          tables: t,
          touched: t.users.map((u) => `users:${u.id}`),
          units: t.users.length,
          tally: "every user document, unwound",
          answer,
          fit: "works",
          caption: "It works, but the data is shaped for one-user-at-a-time reads: the pipeline opens every user document and unpacks every order to answer it.",
        };
    }
  }
}

/* ------------------------------------------------------------------------------------------------
 * Embed or reference?
 * --------------------------------------------------------------------------------------------- */

export const DOC_LIMIT_BYTES = 16 * 1024 * 1024;
/** Rough BSON sizes: the user’s own fields, and one embedded or referenced order. */
export const USER_BYTES = 1024;
export const ORDER_BYTES = 200;
/** The profile page shows this many recent orders. */
export const PAGE_ORDERS = 5;
export const ORDER_COUNTS = [1, 10, 100, 1_000, 10_000, 50_000, 100_000] as const;

export type EmbedResult = {
  /** The user document with every order embedded. */
  embeddedDocBytes: number;
  overLimit: boolean;
  /** Bytes read to render the profile page with each design. */
  readEmbedded: number;
  readReferenced: number;
};

/** How many orders fit in one document before it hits the 16 MB cap. */
export const maxEmbeddedOrders = Math.floor((DOC_LIMIT_BYTES - USER_BYTES) / ORDER_BYTES);

export function embedCost(orders: number): EmbedResult {
  const embeddedDocBytes = USER_BYTES + orders * ORDER_BYTES;
  return {
    embeddedDocBytes,
    overLimit: embeddedDocBytes > DOC_LIMIT_BYTES,
    // The whole document is loaded even when the page shows five orders.
    readEmbedded: embeddedDocBytes,
    // The user document plus the latest few orders, found through an index on (userId, createdAt).
    readReferenced: USER_BYTES + Math.min(orders, PAGE_ORDERS) * ORDER_BYTES,
  };
}

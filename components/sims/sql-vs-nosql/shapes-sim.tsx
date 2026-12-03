"use client";

import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { MODELS, OPS, runOp, toDocs, type Fit, type Model, type Op, type ProductDoc, type Tables, type UserDoc } from "@/lib/sim/sql-vs-nosql";
import { cn } from "@/lib/utils";
import { useShapes } from "./store";

export const MODEL_LABELS: Record<Model, string> = { sql: "Tables (MySQL)", doc: "Documents (MongoDB)" };
export const OP_LABELS: Record<Op, string> = {
  profile: "Profile page",
  "add-field": "Add a field",
  "place-order": "Place an order",
  report: "Revenue report",
};

const FIT: Record<Fit, { label: string; className: string }> = {
  fits: { label: "fits the shape", className: "border-flow-success/60 text-flow-success" },
  works: { label: "works, at a cost", className: "border-flow-side/60 text-flow-side" },
};

const hit = "border-flow-primary/70 bg-flow-primary/10";

/** One shop’s users, orders and products, held as tables or as documents, and an operation run against them. */
export function ShapesSim() {
  const { state, dispatch, simRef } = useShapes();
  const r = runOp(state.model, state.op);
  const touched = new Set(r.touched);

  return (
    <SimFrame
      ref={simRef}
      label="The same data, two shapes"
      meta={`${r.tally} · ${r.units} ${state.model === "sql" ? (r.units === 1 ? "row" : "rows") : r.units === 1 ? "doc" : "docs"}`}
      controls={
        <>
          <OptionPicker
            label="Held as"
            options={MODELS.map((m) => ({ value: m, label: MODEL_LABELS[m] }))}
            value={state.model}
            onChange={(model) => dispatch({ type: "set", model })}
          />
          <OptionPicker
            label="Operation"
            options={OPS.map((o) => ({ value: o, label: OP_LABELS[o] }))}
            value={state.op}
            onChange={(op) => dispatch({ type: "set", op })}
          />
        </>
      }
      footnote="Outlined: what the operation reads or writes. Same data and same answer either way; only the shape differs."
    >
      <pre className="mt-3 overflow-x-auto rounded-lg border bg-muted/40 p-2 font-mono text-[11px] leading-4">{r.query}</pre>

      <div className="mt-2">{state.model === "sql" ? <TablesView tables={r.tables} touched={touched} /> : <DocsView tables={r.tables} touched={touched} />}</div>

      <div className="mt-3 min-h-[6.5rem] space-y-1.5 text-sm leading-5 text-pretty" aria-live="polite">
        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 rounded-lg border px-2.5 py-1.5 font-mono text-xs">
          <span>{r.answer}</span>
          <span className={cn("rounded-full border px-2 py-0.5 text-[10px]", FIT[r.fit].className)}>{FIT[r.fit].label}</span>
        </div>
        <p>{r.caption}</p>
      </div>
    </SimFrame>
  );
}

function MiniTable({
  name,
  columns,
  rows,
  touched,
  newColumn,
}: {
  name: string;
  columns: string[];
  rows: { key: string; cells: (string | number | null)[] }[];
  touched: Set<string>;
  newColumn?: string;
}) {
  return (
    <div className="min-w-0 rounded-lg border p-1.5">
      <p className="font-mono text-[11px] font-medium">{name}</p>
      <table className="mt-1 w-full font-mono text-[10px] leading-4">
        <thead>
          <tr className="text-left text-muted-foreground">
            {columns.map((c) => (
              <th key={c} className={cn("px-1 font-normal", c === newColumn && touched.has(`col:${c}`) && "rounded-sm bg-flow-primary/15 text-foreground")}>
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key} className={cn("transition-colors motion-reduce:transition-none", touched.has(row.key) && "bg-flow-primary/15 outline outline-1 -outline-offset-1 outline-flow-primary/70")}>
              {row.cells.map((cell, i) => (
                <td key={i} className={cn("px-1", cell === null && "text-muted-foreground")}>
                  {cell === null ? "NULL" : cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function TablesView({ tables, touched }: { tables: Tables; touched: Set<string> }) {
  const userCols = ["id", "name", "city", "pincode", ...(tables.hasTier ? ["tier"] : [])];
  return (
    <div className="space-y-2">
      <MiniTable
        name="users"
        columns={userCols}
        newColumn="tier"
        touched={touched}
        rows={tables.users.map((u) => ({ key: `users:${u.id}`, cells: [u.id, u.name, u.city, u.pincode, ...(tables.hasTier ? [u.tier ?? null] : [])] }))}
      />
      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)] gap-2">
        <MiniTable
          name="orders"
          columns={["id", "user_id", "product_id"]}
          touched={touched}
          rows={tables.orders.map((o) => ({ key: `orders:${o.id}`, cells: [o.id, o.userId, o.productId] }))}
        />
        <MiniTable
          name="products"
          columns={["id", "name", "price", "stock"]}
          touched={touched}
          rows={tables.products.map((p) => ({ key: `products:${p.id}`, cells: [p.id, p.name, p.price, p.stock] }))}
        />
      </div>
    </div>
  );
}

const str = (v: string) => <span className="text-flow-success">&quot;{v}&quot;</span>;

function UserDocView({ doc }: { doc: UserDoc }) {
  return (
    <>
      {"{ _id: "}
      {doc._id}, name: {str(doc.name)}
      {doc.tier && (
        <>
          , tier: {str(doc.tier)}
        </>
      )}
      ,
      <br />
      {"  address: { city: "}
      {str(doc.address.city)}, pincode: {str(doc.address.pincode)}
      {" },"}
      <br />
      {"  orders: ["}
      {doc.orders.map((o, i) => (
        <span key={i}>
          {i > 0 && <br />}
          {i > 0 ? "            { item: " : " { item: "}
          {str(o.item)}, price: {o.price}
          {" }"}
          {i < doc.orders.length - 1 ? "," : ""}
        </span>
      ))}
      {" ] }"}
    </>
  );
}

function ProductDocView({ doc }: { doc: ProductDoc }) {
  return (
    <>
      {"{ _id: "}
      {doc._id}, name: {str(doc.name)}, price: {doc.price}, stock: {doc.stock}
      {" }"}
    </>
  );
}

function DocsView({ tables, touched }: { tables: Tables; touched: Set<string> }) {
  const docs = toDocs(tables);
  const block = (key: string) =>
    cn("whitespace-pre-wrap break-words rounded border px-1.5 py-1 transition-colors motion-reduce:transition-none", touched.has(key) ? hit : "border-border");
  return (
    <div className="space-y-1.5 font-mono text-[10px] leading-4">
      <div>
        <p className="text-[11px] font-medium">users</p>
        <ul className="mt-0.5 space-y-1">
          {docs.users.map((d) => (
            <li key={d._id} className={block(`users:${d._id}`)}>
              <UserDocView doc={d} />
            </li>
          ))}
        </ul>
      </div>
      <div>
        <p className="text-[11px] font-medium">products</p>
        <ul className="mt-0.5 space-y-1">
          {docs.products.map((d) => (
            <li key={d._id} className={block(`products:${d._id}`)}>
              <ProductDocView doc={d} />
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

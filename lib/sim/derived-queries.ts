/**
 * A faithful miniature of Spring Data's `PartTree` parser: turns a repository method name into
 * its subject, predicate and sort, checks each property against an entity model, and renders the
 * equivalent JPQL and the SQL Hibernate would send. Pure and deterministic: no React.
 */

export type PropType = "String" | "Int" | "Boolean" | "Instant";

export type EntityProp =
  | { name: string; column: string; type: PropType; embedded?: undefined }
  | { name: string; column?: undefined; type?: undefined; embedded: Entity };

export type Entity = { name: string; table: string; props: EntityProp[] };

const ADDRESS: Entity = {
  name: "Address",
  table: "users",
  props: [
    { name: "city", column: "city", type: "String" },
    { name: "pinCode", column: "pin_code", type: "String" },
  ],
};

/** The sample entity every method name is parsed against. */
export const USER: Entity = {
  name: "User",
  table: "users",
  props: [
    { name: "id", column: "id", type: "Int" },
    { name: "email", column: "email", type: "String" },
    { name: "name", column: "name", type: "String" },
    { name: "status", column: "status", type: "String" },
    { name: "age", column: "age", type: "Int" },
    { name: "active", column: "active", type: "Boolean" },
    { name: "createdAt", column: "created_at", type: "Instant" },
    { name: "deletedAt", column: "deleted_at", type: "Instant" },
    { name: "address", embedded: ADDRESS },
  ],
};

export type TokenRole =
  | "prefix"
  | "subject"
  | "modifier"
  | "by"
  | "property"
  | "operator"
  | "ignore-case"
  | "connector"
  | "order-by"
  | "direction"
  /** The one token that broke the parse. */
  | "unknown"
  /** Everything after the failure, never reached. */
  | "unparsed";

export type Token = { text: string; role: TokenRole; start: number };

export type Kind = "find" | "count" | "exists" | "delete";

export type OperatorId =
  | "eq"
  | "ne"
  | "lt"
  | "lte"
  | "gt"
  | "gte"
  | "before"
  | "after"
  | "between"
  | "null"
  | "notnull"
  | "like"
  | "notlike"
  | "starting"
  | "ending"
  | "containing"
  | "notcontaining"
  | "in"
  | "notin"
  | "true"
  | "false";

type Keyword = { id: OperatorId; words: string[] };

/** Spring's operator keywords in the order it tests them: the first whose word ends the part wins. */
const KEYWORDS: Keyword[] = [
  { id: "between", words: ["IsBetween", "Between"] },
  { id: "notnull", words: ["IsNotNull", "NotNull"] },
  { id: "null", words: ["IsNull", "Null"] },
  { id: "lte", words: ["IsLessThanEqual", "LessThanEqual"] },
  { id: "lt", words: ["IsLessThan", "LessThan"] },
  { id: "gte", words: ["IsGreaterThanEqual", "GreaterThanEqual"] },
  { id: "gt", words: ["IsGreaterThan", "GreaterThan"] },
  { id: "before", words: ["IsBefore", "Before"] },
  { id: "after", words: ["IsAfter", "After"] },
  { id: "notlike", words: ["IsNotLike", "NotLike"] },
  { id: "like", words: ["IsLike", "Like"] },
  { id: "starting", words: ["IsStartingWith", "StartingWith", "StartsWith"] },
  { id: "ending", words: ["IsEndingWith", "EndingWith", "EndsWith"] },
  { id: "notcontaining", words: ["IsNotContaining", "NotContaining", "NotContains"] },
  { id: "containing", words: ["IsContaining", "Containing", "Contains"] },
  { id: "notin", words: ["IsNotIn", "NotIn"] },
  { id: "in", words: ["IsIn", "In"] },
  { id: "true", words: ["IsTrue", "True"] },
  { id: "false", words: ["IsFalse", "False"] },
  { id: "ne", words: ["IsNot", "Not"] },
  { id: "eq", words: ["Is", "Equals"] },
];

/** How many method arguments each operator consumes. */
export function arity(op: OperatorId): number {
  if (op === "between") return 2;
  if (op === "null" || op === "notnull" || op === "true" || op === "false") return 0;
  return 1;
}

const OPERATOR_JPQL: Record<OperatorId, string> = {
  eq: "=",
  ne: "<>",
  lt: "<",
  lte: "<=",
  gt: ">",
  gte: ">=",
  before: "<",
  after: ">",
  between: "between",
  null: "is null",
  notnull: "is not null",
  like: "like",
  notlike: "not like",
  starting: "like",
  ending: "like",
  containing: "like",
  notcontaining: "not like",
  in: "in",
  notin: "not in",
  true: "= true",
  false: "= false",
};

const STRING_ONLY: OperatorId[] = ["like", "notlike", "starting", "ending", "containing", "notcontaining"];

export type PartInfo = {
  /** Dotted property path, e.g. `address.city`. */
  path: string;
  type: PropType;
  column: string;
  op: OperatorId;
  /** The keyword as written in the method name, e.g. `GreaterThanEqual`; empty for a plain equality. */
  keyword: string;
  ignoreCase: boolean;
  /** Zero-based positions of the method arguments it consumes. */
  params: number[];
};

export type OrderInfo = { path: string; column: string; direction: "asc" | "desc" };

export type Statement = { kind: "select" | "delete"; sql: string; note?: string };

export type Parsed = {
  ok: true;
  name: string;
  tokens: Token[];
  kind: Kind;
  distinct: boolean;
  /** `null` when there is no `First`/`Top`. */
  limit: number | null;
  /** The predicate: groups joined by `Or`, parts inside a group joined by `And`. */
  groups: PartInfo[][];
  orderBy: OrderInfo[];
  params: { name: string; type: string }[];
  signature: string;
  jpql: string;
  /** The SQL Hibernate would send: one select, or a select plus a delete for a derived delete. */
  statements: Statement[];
  notes: string[];
};

export type ParseFailure = {
  ok: false;
  name: string;
  tokens: Token[];
  /** The exception Spring Data raises while creating the repository bean. */
  exception: string;
  message: string;
  hint?: string;
};

export type ParseResult = Parsed | ParseFailure;

const PREFIX = /^(find|read|get|query|search|stream|count|exists|delete|remove)([A-Z].*?)??By/;
const LIMITING = /(First|Top)(\d*)/;
const KIND_OF: Record<string, Kind> = {
  find: "find",
  read: "find",
  get: "find",
  query: "find",
  search: "find",
  stream: "find",
  count: "count",
  exists: "exists",
  delete: "delete",
  remove: "delete",
};

const uncap = (s: string) => (s ? s[0].toLowerCase() + s.slice(1) : s);

/** Levenshtein distance, for the "Did you mean" hint. */
export function editDistance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return row[b.length];
}

function didYouMean(wanted: string, entity: Entity): string | undefined {
  const limit = wanted.length > 4 ? 2 : 1;
  let best: { name: string; d: number } | undefined;
  for (const p of entity.props) {
    const d = editDistance(wanted.toLowerCase(), p.name.toLowerCase());
    if (d > 0 && d <= limit && (!best || d < best.d)) best = { name: p.name, d };
  }
  return best?.name;
}

type Resolved = { path: string[]; column: string; type: PropType };
type Unresolved = { error: string; hint?: string };

/**
 * Resolves `EmailAddress` or `AddressCity` against an entity the way `PropertyPath` does: the
 * whole text as one property first, then progressively shorter heads split at capital letters
 * (`Address` + `City`) walked into embedded types. An underscore forces a split point.
 */
function resolve(text: string, entity: Entity, traversed: string[] = [], root: Entity = entity): Resolved | Unresolved {
  if (text.includes("_")) {
    let current = entity;
    const path: string[] = [];
    let last: EntityProp | undefined;
    for (const piece of text.split("_")) {
      const prop = current.props.find((p) => p.name === uncap(piece));
      if (!prop) return notFound(uncap(piece), current, [...traversed, ...path], root);
      path.push(prop.name);
      last = prop;
      if (prop.embedded) current = prop.embedded;
    }
    if (!last || last.embedded) return { error: `Property path '${uncap(text)}' ends on the embedded type '${current.name}', not a value` };
    return { path: [...traversed, ...path], column: last.column, type: last.type };
  }

  const whole = entity.props.find((p) => p.name === uncap(text));
  if (whole && !whole.embedded) return { path: [...traversed, whole.name], column: whole.column, type: whole.type };

  for (let i = text.length - 1; i > 0; i--) {
    if (!/[A-Z]/.test(text[i])) continue;
    const head = entity.props.find((p) => p.name === uncap(text.slice(0, i)));
    if (!head?.embedded) continue;
    return resolve(text.slice(i), head.embedded, [...traversed, head.name], root);
  }
  return notFound(uncap(text), entity, traversed, root);
}

function notFound(name: string, entity: Entity, traversed: string[], root: Entity): Unresolved {
  const suggestion = didYouMean(name, entity);
  const trail = traversed.length ? `; Traversed path: ${root.name}.${traversed.join(".")}` : "";
  return {
    error: `No property '${name}' found for type '${entity.name}'${trail}`,
    hint: suggestion ? `Did you mean '${suggestion}'?` : undefined,
  };
}

type Piece = { text: string; start: number };

/** Splits at `keyword` where a capital letter follows, keeping offsets into the original name. */
function splitOn(text: string, start: number, keyword: string): { pieces: Piece[]; separators: Piece[] } {
  const re = new RegExp(`${keyword}(?=[A-Z])`, "g");
  const pieces: Piece[] = [];
  const separators: Piece[] = [];
  let from = 0;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    pieces.push({ text: text.slice(from, m.index), start: start + from });
    separators.push({ text: keyword, start: start + m.index });
    from = m.index + keyword.length;
  }
  pieces.push({ text: text.slice(from), start: start + from });
  return { pieces, separators };
}

type Fail = { at: Token | null; exception: string; message: string; hint?: string };

const kotlinType = (t: PropType): string => (t === "Instant" ? "Instant" : t);

const leaf = (path: string) => path.split(".").pop() ?? path;

/** Parses one `And`-separated part such as `AgeGreaterThanEqual` or `EmailIgnoreCase`. */
function parsePart(piece: Piece, entity: Entity, allIgnoreCase: boolean, tokens: Token[], paramCount: number): PartInfo | Fail {
  let text = piece.text;
  let ignoreCase = allIgnoreCase;
  let ignoreToken: Token | null = null;
  const ic = /Ignor(?:e|ing)Case$/.exec(text);
  if (ic && ic.index > 0) {
    ignoreToken = { text: ic[0], role: "ignore-case", start: piece.start + ic.index };
    text = text.slice(0, ic.index);
    ignoreCase = true;
  }

  let keyword = "";
  let op: OperatorId = "eq";
  outer: for (const k of KEYWORDS) {
    for (const w of k.words) {
      if (text.endsWith(w) && text.length > w.length) {
        keyword = w;
        op = k.id;
        break outer;
      }
    }
  }
  const propText = keyword ? text.slice(0, text.length - keyword.length) : text;
  const propToken: Token = { text: propText, role: "property", start: piece.start };
  const opToken: Token | null = keyword ? { text: keyword, role: "operator", start: piece.start + propText.length } : null;

  const resolved = resolve(propText, entity);
  if (!("path" in resolved)) {
    tokens.push({ ...propToken, role: "unknown" });
    if (opToken) tokens.push(opToken);
    if (ignoreToken) tokens.push(ignoreToken);
    return { at: tokens[tokens.length - 1], exception: "PropertyReferenceException", message: resolved.error, hint: resolved.hint };
  }

  tokens.push(propToken);
  if (opToken) tokens.push(opToken);
  if (ignoreToken) tokens.push(ignoreToken);

  if (STRING_ONLY.includes(op) && resolved.type !== "String") {
    if (opToken) opToken.role = "unknown";
    return {
      at: opToken,
      exception: "IllegalArgumentException",
      message: `${keyword} needs a String property, but '${resolved.path.join(".")}' is ${resolved.type}`,
    };
  }
  if (op === "true" || op === "false") {
    if (resolved.type !== "Boolean") {
      if (opToken) opToken.role = "unknown";
      return {
        at: opToken,
        exception: "IllegalArgumentException",
        message: `${keyword} needs a Boolean property, but '${resolved.path.join(".")}' is ${resolved.type}`,
      };
    }
  }
  if (ignoreToken && !allIgnoreCase && resolved.type !== "String") {
    ignoreToken.role = "unknown";
    return {
      at: ignoreToken,
      exception: "IllegalArgumentException",
      message: `Unable to ignore case of ${resolved.type} types, the property '${resolved.path.join(".")}' must reference a String`,
    };
  }

  const n = arity(op);
  return {
    path: resolved.path.join("."),
    type: resolved.type,
    column: resolved.column,
    op,
    keyword,
    ignoreCase: ignoreCase && resolved.type === "String",
    params: Array.from({ length: n }, (_, i) => paramCount + i),
  };
}

/** Fills in the gaps between recognised tokens so the whole name is covered, in order. */
function tidy(tokens: Token[], name: string): Token[] {
  const sorted = [...tokens].sort((a, b) => a.start - b.start);
  const out: Token[] = [];
  let at = 0;
  for (const t of sorted) {
    if (t.start > at) out.push({ text: name.slice(at, t.start), role: "unknown", start: at });
    out.push(t);
    at = t.start + t.text.length;
  }
  if (at < name.length) out.push({ text: name.slice(at), role: "unknown", start: at });
  return out.filter((t) => t.text.length > 0);
}

function fail(name: string, tokens: Token[], f: Fail): ParseFailure {
  // Everything after the failing token cannot be trusted, so it is shown as unrecognised.
  const upto = f.at ? f.at.start + f.at.text.length : name.length;
  const kept = tokens.filter((t) => t.start + t.text.length <= upto);
  const rest = name.slice(upto);
  const all = rest ? [...kept, { text: rest, role: "unparsed" as TokenRole, start: upto }] : kept;
  return { ok: false, name, tokens: tidy(all, name), exception: f.exception, message: f.message, hint: f.hint };
}

/** Parses a repository method name against `entity`, or explains the startup failure. */
export function parseMethodName(name: string, entity: Entity = USER): ParseResult {
  const tokens: Token[] = [];
  const m = PREFIX.exec(name);
  if (!m) {
    const prop = resolve(name, entity);
    const message = "path" in prop ? `No prefix found in '${name}'` : prop.error;
    return {
      ok: false,
      name,
      tokens: name ? [{ text: name, role: "unknown", start: 0 }] : [],
      exception: "PropertyReferenceException",
      message,
      hint: "Start with find, read, get, query, search, stream, count, exists, delete or remove, then By.",
    };
  }

  const verb = m[1];
  const kind = KIND_OF[verb];
  tokens.push({ text: verb, role: "prefix", start: 0 });

  const subjectText = m[2] ?? "";
  let distinct = false;
  let limit: number | null = null;
  if (subjectText) {
    const subjectStart = verb.length;
    const re = /Distinct|First\d*|Top\d*/g;
    let from = 0;
    for (let w = re.exec(subjectText); w; w = re.exec(subjectText)) {
      if (w.index > from) tokens.push({ text: subjectText.slice(from, w.index), role: "subject", start: subjectStart + from });
      tokens.push({ text: w[0], role: "modifier", start: subjectStart + w.index });
      if (w[0] === "Distinct") distinct = true;
      else {
        const lim = LIMITING.exec(w[0]);
        limit = lim && lim[2] ? Number(lim[2]) : 1;
      }
      from = w.index + w[0].length;
    }
    if (from < subjectText.length) tokens.push({ text: subjectText.slice(from), role: "subject", start: subjectStart + from });
  }
  const byStart = m[0].length - 2;
  tokens.push({ text: "By", role: "by", start: byStart });

  let predicate = name.slice(m[0].length);
  const predicateStart = m[0].length;

  // OrderBy: everything from the first OrderBy followed by a capital is the sort spec.
  const ob = /OrderBy(?=[A-Z])/.exec(predicate);
  let orderText = "";
  let orderStart = 0;
  if (ob) {
    orderText = predicate.slice(ob.index + 7);
    orderStart = predicateStart + ob.index + 7;
    tokens.push({ text: "OrderBy", role: "order-by", start: predicateStart + ob.index });
    predicate = predicate.slice(0, ob.index);
  }

  let allIgnoreCase = false;
  const all = /AllIgnor(?:e|ing)Case$/.exec(predicate);
  if (all) {
    allIgnoreCase = true;
    tokens.push({ text: all[0], role: "ignore-case", start: predicateStart + all.index });
    predicate = predicate.slice(0, all.index);
  }

  const groups: PartInfo[][] = [];
  let paramCount = 0;
  if (predicate) {
    const { pieces: orPieces, separators: ors } = splitOn(predicate, predicateStart, "Or");
    const connectors: Token[] = ors.map((s) => ({ text: s.text, role: "connector", start: s.start }));
    for (const orPiece of orPieces) {
      const { pieces: andPieces, separators: ands } = splitOn(orPiece.text, orPiece.start, "And");
      connectors.push(...ands.map((s) => ({ text: s.text, role: "connector" as TokenRole, start: s.start })));
      const group: PartInfo[] = [];
      for (const piece of andPieces) {
        const part = parsePart(piece, entity, allIgnoreCase, tokens, paramCount);
        if ("at" in part) {
          tokens.push(...connectors);
          return fail(name, tokens, part);
        }
        paramCount += part.params.length;
        group.push(part);
      }
      groups.push(group);
    }
    tokens.push(...connectors);
  }

  const orderBy: OrderInfo[] = [];
  if (orderText) {
    const re = /(?<=Asc|Desc)(?=[A-Z])/;
    let at = orderStart;
    for (const piece of orderText.split(re)) {
      const dirMatch = /(Asc|Desc)$/.exec(piece);
      const propText = dirMatch ? piece.slice(0, dirMatch.index) : piece;
      const resolved = resolve(propText, entity);
      if (!("path" in resolved)) {
        tokens.push({ text: propText, role: "unknown", start: at });
        return fail(name, tokens, { at: tokens[tokens.length - 1], exception: "PropertyReferenceException", message: resolved.error, hint: resolved.hint });
      }
      tokens.push({ text: propText, role: "property", start: at });
      if (dirMatch) tokens.push({ text: dirMatch[0], role: "direction", start: at + dirMatch.index });
      orderBy.push({ path: resolved.path.join("."), column: resolved.column, direction: dirMatch?.[1] === "Desc" ? "desc" : "asc" });
      at += piece.length;
    }
  }

  const params: Parsed["params"] = [];
  for (const group of groups) {
    for (const p of group) {
      const base = leaf(p.path);
      const t = kotlinType(p.type);
      if (p.op === "between") {
        params.push({ name: `${base}From`, type: t }, { name: `${base}To`, type: t });
      } else if (p.op === "in" || p.op === "notin") {
        params.push({ name: `${base}List`, type: `Collection<${t}>` });
      } else if (arity(p.op) === 1) {
        params.push({ name: base, type: t });
      }
    }
  }

  const notes: string[] = [];
  const unique = limit === 1 && kind === "find";
  const returnType = kind === "count" ? "Long" : kind === "exists" ? "Boolean" : kind === "delete" ? "Long" : unique ? "User?" : "List<User>";
  if (kind === "find") notes.push("The return type is yours to declare: the name only decides the query, and Spring Data adapts the result to List, User?, Optional or Page.");
  if (kind === "delete") notes.push("A derived delete loads the matching entities first and removes them one by one inside a transaction.");
  if (kind === "exists") notes.push("exists runs the query with a limit of 1 and never loads an entity.");
  if ((kind === "count" || kind === "exists" || kind === "delete") && limit !== null) notes.push(`First/Top ${limit} is ignored for ${kind}.`);
  if (groups.length > 1 && groups.some((g) => g.length > 1)) notes.push("And binds tighter than Or, so the SQL groups each And-run before OR-ing them.");

  const signature = `fun ${name}(${params.map((p) => `${p.name}: ${p.type}`).join(", ")}): ${returnType}`;
  const parsed: Parsed = {
    ok: true,
    name,
    tokens: tidy(tokens, name),
    kind,
    distinct,
    limit: kind === "find" ? limit : null,
    groups,
    orderBy,
    params,
    signature,
    jpql: "",
    statements: [],
    notes,
  };
  parsed.jpql = renderJpql(parsed);
  parsed.statements = renderStatements(parsed, entity);
  return parsed;
}

function clauseJpql(p: PartInfo): string {
  const field = `u.${p.path}`;
  const lhs = p.ignoreCase ? `upper(${field})` : field;
  const bind = (i: number) => (p.ignoreCase ? `upper(?${i + 1})` : `?${i + 1}`);
  switch (p.op) {
    case "null":
    case "notnull":
    case "true":
    case "false":
      return `${field} ${OPERATOR_JPQL[p.op]}`;
    case "between":
      return `${field} between ?${p.params[0] + 1} and ?${p.params[1] + 1}`;
    case "in":
    case "notin":
      return `${field} ${OPERATOR_JPQL[p.op]} ?${p.params[0] + 1}`;
    default:
      return `${lhs} ${OPERATOR_JPQL[p.op]} ${bind(p.params[0])}`;
  }
}

function whereJpql(parsed: Parsed): string {
  if (!parsed.groups.length) return "";
  return " where " + parsed.groups.map((g) => g.map(clauseJpql).join(" and ")).join(" or ");
}

function orderJpql(parsed: Parsed): string {
  return parsed.orderBy.length ? " order by " + parsed.orderBy.map((o) => `u.${o.path} ${o.direction}`).join(", ") : "";
}

/** The JPQL equivalent of the method name. */
export function renderJpql(parsed: Parsed): string {
  const where = whereJpql(parsed);
  switch (parsed.kind) {
    case "count":
      return `select count(u) from User u${where}`;
    case "exists":
      return `select u.id from User u${where}`;
    default:
      return `select ${parsed.distinct ? "distinct " : ""}u from User u${where}${orderJpql(parsed)}`;
  }
}

const ALIAS = "u1_0";

function flattenColumns(entity: Entity): string[] {
  const cols: string[] = [];
  for (const p of entity.props) {
    if (p.embedded) cols.push(...flattenColumns(p.embedded));
    else cols.push(p.column);
  }
  return cols;
}

function clauseSql(p: PartInfo): string {
  const col = `${ALIAS}.${p.column}`;
  const lhs = p.ignoreCase ? `upper(${col})` : col;
  const bind = p.ignoreCase ? "upper(?)" : "?";
  switch (p.op) {
    case "null":
      return `${col} is null`;
    case "notnull":
      return `${col} is not null`;
    case "true":
      return `${col}=true`;
    case "false":
      return `${col}=false`;
    case "between":
      return `${col} between ? and ?`;
    case "in":
      return `${col} in (?, ...)`;
    case "notin":
      return `${col} not in (?, ...)`;
    case "like":
      return `${lhs} like ${bind}`;
    case "notlike":
      return `${lhs} not like ${bind}`;
    case "starting":
    case "ending":
    case "containing":
      return `${lhs} like ${bind} escape '\\'`;
    case "notcontaining":
      return `${lhs} not like ${bind} escape '\\'`;
    default:
      return `${lhs}${OPERATOR_JPQL[p.op] === "<>" ? "!=" : OPERATOR_JPQL[p.op]}${bind}`;
  }
}

/** The SQL Hibernate 6 sends for the method, plus the extra statements a derived delete issues. */
export function renderStatements(parsed: Parsed, entity: Entity = USER): Statement[] {
  const where = parsed.groups.length
    ? " where " + parsed.groups.map((g) => g.map(clauseSql).join(" and ")).join(" or ")
    : "";
  const order = parsed.orderBy.length
    ? " order by " + parsed.orderBy.map((o) => `${ALIAS}.${o.column} ${o.direction}`).join(", ")
    : "";
  const limit = parsed.limit !== null ? " limit ?" : "";
  const cols = flattenColumns(entity).map((c) => `${ALIAS}.${c}`).join(",");
  const from = ` from ${entity.table} ${ALIAS}`;
  switch (parsed.kind) {
    case "count":
      return [{ kind: "select", sql: `select count(${ALIAS}.id)${from}${where}` }];
    case "exists":
      return [{ kind: "select", sql: `select ${ALIAS}.id${from}${where} limit ?`, note: "limit 1" }];
    case "delete":
      return [
        { kind: "select", sql: `select ${cols}${from}${where}`, note: "loads every match first" },
        { kind: "delete", sql: `delete from ${entity.table} where id=?`, note: "once per entity found" },
      ];
    default:
      return [
        {
          kind: "select",
          sql: `select ${parsed.distinct ? "distinct " : ""}${cols}${from}${where}${order}${limit}`,
          note: parsed.limit !== null ? `limit ${parsed.limit}` : undefined,
        },
      ];
  }
}

/** The names the reader can try, from plain lookups to every operator. */
export const PRESETS: { label: string; name: string }[] = [
  { label: "Two properties", name: "findByEmailAndStatus" },
  { label: "Top 3, sorted", name: "findTop3ByAgeGreaterThanOrderByNameDesc" },
  { label: "exists", name: "existsByEmailIgnoreCase" },
  { label: "count", name: "countByStatusIn" },
  { label: "delete", name: "deleteByStatus" },
  { label: "Between", name: "findByAgeBetween" },
  { label: "Containing", name: "findByNameContaining" },
  { label: "Or", name: "findByEmailOrNameAndActiveTrue" },
  { label: "Nested", name: "findByAddressCity" },
  { label: "Typo", name: "findByEmialAndStatus" },
];

/** Statements run by a derived delete and by `@Modifying @Query("delete ...")` for `rows` matches. */
export function deleteStatementCount(rows: number, mode: "derived" | "bulk"): number {
  const n = Math.max(0, Math.floor(rows));
  return mode === "bulk" ? 1 : 1 + n;
}

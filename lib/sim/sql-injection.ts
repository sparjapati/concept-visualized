/**
 * SQL injection, mechanism by mechanism. A small SQL lexer and WHERE-clause evaluator run against a
 * four-row users table, so the sim shows what a database really does with the text it receives: which
 * characters end up as code and which stay data, what the query then matches, and how a bound
 * parameter keeps its value out of the parser. Plus the three things binding does not cover: string-built
 * JPQL, ORDER BY identifiers and LIKE wildcards. Pure and deterministic.
 */

// ---------- the table ----------

export type Row = { id: number; name: string; password: string; role: string };

export const USERS: readonly Row[] = [
  { id: 1, name: "John", password: "pw-john", role: "user" },
  { id: 2, name: "alice", password: "correct horse", role: "user" },
  { id: 3, name: "admin", password: "s3cret", role: "admin" },
  { id: 4, name: "O'Brien", password: "pw-ob", role: "user" },
];

// ---------- lexer ----------

export type Dialect = "postgres" | "mysql";
export type TokenKind = "keyword" | "ident" | "number" | "string" | "operator" | "punct" | "comment" | "param";
export type Token = { kind: TokenKind; text: string; start: number; end: number };
export type Lexed = { ok: true; tokens: Token[] } | { ok: false; error: string; position: number; tokens: Token[] };

const KEYWORDS = new Set(["SELECT", "FROM", "WHERE", "AND", "OR", "NOT", "UNION", "ORDER", "BY", "LIKE", "ESCAPE", "ASC", "DESC", "DROP", "TABLE", "CASE", "WHEN", "THEN", "ELSE", "END", "LIMIT", "INSERT", "UPDATE", "DELETE"]);

/**
 * Split SQL text into tokens the way a parser's first stage does. Quotes pair up from the left, with
 * `''` as an escaped quote; `--` starts a comment to the end of the line (in MySQL only when followed
 * by whitespace; `#` also comments there). An unterminated quote is a syntax error.
 */
export function tokenize(sql: string, dialect: Dialect = "postgres"): Lexed {
  const tokens: Token[] = [];
  let i = 0;
  const push = (kind: TokenKind, start: number, end: number) => tokens.push({ kind, text: sql.slice(start, end), start, end });
  while (i < sql.length) {
    const c = sql[i];
    if (/\s/.test(c)) {
      i++;
    } else if (c === "'") {
      let j = i + 1;
      for (;;) {
        if (j >= sql.length) return { ok: false, error: "unterminated quoted string", position: i, tokens };
        if (sql[j] === "'") {
          if (sql[j + 1] === "'") j += 2;
          else break;
        } else j++;
      }
      push("string", i, j + 1);
      i = j + 1;
    } else if (c === "-" && sql[i + 1] === "-" && (dialect === "postgres" || sql[i + 2] === undefined || /\s/.test(sql[i + 2]))) {
      push("comment", i, sql.length);
      i = sql.length;
    } else if (c === "#" && dialect === "mysql") {
      push("comment", i, sql.length);
      i = sql.length;
    } else if (/[A-Za-z_]/.test(c)) {
      let j = i;
      while (j < sql.length && /[\w.]/.test(sql[j])) j++;
      push(KEYWORDS.has(sql.slice(i, j).toUpperCase()) ? "keyword" : "ident", i, j);
      i = j;
    } else if (/\d/.test(c)) {
      let j = i;
      while (j < sql.length && /\d/.test(sql[j])) j++;
      push("number", i, j);
      i = j;
    } else if (c === "?") {
      push("param", i, i + 1);
      i++;
    } else if ("=<>!".includes(c)) {
      const two = sql.slice(i, i + 2);
      const len = two === "<>" || two === "!=" || two === "<=" || two === ">=" ? 2 : 1;
      push("operator", i, i + len);
      i += len;
    } else {
      push("punct", i, i + 1);
      i++;
    }
  }
  return { ok: true, tokens };
}

// ---------- evaluator ----------

export type Evaluation =
  | { kind: "rows"; rows: Row[] }
  | { kind: "error"; message: string }
  | { kind: "union"; message: string };

class Parser {
  private pos = 0;
  private paramIndex = 0;
  constructor(
    private tokens: Token[],
    private params: string[],
    private row: Row,
  ) {}

  done(): boolean {
    return this.pos >= this.tokens.length;
  }
  peek(): Token | undefined {
    return this.tokens[this.pos];
  }
  private isKw(word: string): boolean {
    const t = this.peek();
    return t !== undefined && t.kind === "keyword" && t.text.toUpperCase() === word;
  }

  or(): boolean {
    let v = this.and();
    while (this.isKw("OR")) {
      this.pos++;
      const rhs = this.and();
      v = v || rhs;
    }
    return v;
  }
  private and(): boolean {
    let v = this.unary();
    while (this.isKw("AND")) {
      this.pos++;
      const rhs = this.unary();
      v = v && rhs;
    }
    return v;
  }
  private unary(): boolean {
    if (this.isKw("NOT")) {
      this.pos++;
      return !this.unary();
    }
    const t = this.peek();
    if (t?.kind === "punct" && t.text === "(") {
      this.pos++;
      const v = this.or();
      const close = this.peek();
      if (!(close?.kind === "punct" && close.text === ")")) throw new Error("syntax error: missing )");
      this.pos++;
      return v;
    }
    const left = this.operand();
    const op = this.peek();
    if (!op || (op.kind !== "operator" && !(op.kind === "keyword" && op.text.toUpperCase() === "LIKE"))) throw new Error(`syntax error: expected a comparison near ${op ? `"${op.text}"` : "end of query"}`);
    this.pos++;
    const right = this.operand();
    if (op.text === "=") return left === right;
    if (op.text === "<>" || op.text === "!=") return left !== right;
    if (op.kind === "keyword") return likeMatch(right, left);
    throw new Error(`unsupported operator ${op.text}`);
  }
  private operand(): string {
    const t = this.peek();
    if (!t) throw new Error("syntax error: unexpected end of query");
    this.pos++;
    if (t.kind === "string") return t.text.slice(1, -1).replace(/''/g, "'");
    if (t.kind === "number") return t.text;
    if (t.kind === "param") return this.params[this.paramIndex++] ?? "";
    if (t.kind === "ident") {
      const col = t.text.split(".").pop() as keyof Row;
      if (!(col in this.row)) throw new Error(`unknown column "${t.text}"`);
      return String(this.row[col]);
    }
    throw new Error(`syntax error near "${t.text}"`);
  }
}

export type Analysis = {
  tokens: Token[];
  /** Statements after splitting on top-level `;` (comments removed). */
  statements: number;
  /** Text of every statement after the first. */
  stacked: string[];
  evaluation: Evaluation;
};

/**
 * Parse `SELECT … FROM users WHERE <condition>` (anything after the condition other than `;` or a
 * comment is a syntax error, `UNION` is reported but not run) and evaluate the condition per row.
 * `params` feed `?` placeholders in order.
 */
export function runQuery(sql: string, params: string[] = [], dialect: Dialect = "postgres"): Analysis {
  const lexed = tokenize(sql, dialect);
  if (!lexed.ok) return { tokens: lexed.tokens, statements: 1, stacked: [], evaluation: { kind: "error", message: `syntax error at position ${lexed.position}: ${lexed.error}` } };
  const code = lexed.tokens.filter((t) => t.kind !== "comment");
  const split = code.findIndex((t) => t.kind === "punct" && t.text === ";");
  const first = split === -1 ? code : code.slice(0, split);
  const rest = split === -1 ? [] : code.slice(split + 1);
  const stacked = rest.length > 0 ? [sql.slice(rest[0].start, rest[rest.length - 1].end)] : [];
  const base = { tokens: lexed.tokens, statements: 1 + stacked.length, stacked };

  const where = first.findIndex((t) => t.kind === "keyword" && t.text.toUpperCase() === "WHERE");
  if (first.length === 0 || first[0].text.toUpperCase() !== "SELECT" || where === -1) {
    return { ...base, evaluation: { kind: "error", message: "this sim runs SELECT … FROM users WHERE …" } };
  }
  const condition = first.slice(where + 1);
  const unionAt = condition.findIndex((t) => t.kind === "keyword" && t.text.toUpperCase() === "UNION");
  if (unionAt !== -1) {
    return { ...base, evaluation: { kind: "union", message: "a UNION SELECT was appended: the attacker chooses which table's columns come back" } };
  }
  try {
    const rows: Row[] = [];
    for (const row of USERS) {
      const p = new Parser(condition, params, row);
      const match = p.or();
      if (!p.done()) throw new Error(`syntax error near "${p.peek()?.text}"`);
      if (match) rows.push(row);
    }
    return { ...base, evaluation: { kind: "rows", rows } };
  } catch (e) {
    return { ...base, evaluation: { kind: "error", message: (e as Error).message } };
  }
}

// ---------- building the query: concatenation versus binding ----------

export const MODES = ["concat", "prepared", "jpql", "derived"] as const;
export type Mode = (typeof MODES)[number];

export type Origin = "template" | "name" | "password";
export type Segment = { text: string; origin: Origin };

export type Built = {
  mode: Mode;
  bound: boolean;
  /** The text the database's parser receives. For bound modes it holds `?` and none of the input. */
  sql: string;
  /** For concatenation: which characters came from the template and which from each input. */
  segments: Segment[];
  /** Values sent separately from the SQL text (bound modes only). */
  params: string[];
  /** The application code that produced it. */
  code: string;
  /** Intermediate layers above the SQL, for JPQL and derived queries. */
  layers: { label: string; text: string }[];
  /** What crosses the wire, in order. */
  wire: string[];
};

const LOGIN_SQL = "SELECT * FROM users WHERE name = ? AND password = ?";

export function build(mode: Mode, name: string, password: string): Built {
  if (mode === "concat") {
    const segments: Segment[] = [
      { text: "SELECT * FROM users WHERE name = '", origin: "template" },
      { text: name, origin: "name" },
      { text: "' AND password = '", origin: "template" },
      { text: password, origin: "password" },
      { text: "'", origin: "template" },
    ];
    const sql = segments.map((s) => s.text).join("");
    return {
      mode,
      bound: false,
      sql,
      segments,
      params: [],
      code: `val sql = "SELECT * FROM users WHERE name = '$name' AND password = '$password'"\nconn.createStatement().executeQuery(sql)`,
      layers: [],
      wire: [`QUERY  ${sql}`],
    };
  }
  const common = {
    mode,
    bound: true,
    sql: LOGIN_SQL,
    segments: [{ text: LOGIN_SQL, origin: "template" as const }],
    params: [name, password],
    wire: [`PARSE  ${LOGIN_SQL}`, `EXECUTE  [${JSON.stringify(name)}, ${JSON.stringify(password)}]`],
  };
  if (mode === "prepared") {
    return {
      ...common,
      code: `conn.prepareStatement("SELECT * FROM users WHERE name = ? AND password = ?").use {\n    it.setString(1, name)\n    it.setString(2, password)\n    it.executeQuery()\n}`,
      layers: [],
    };
  }
  if (mode === "jpql") {
    return {
      ...common,
      code: `em.createQuery("SELECT u FROM User u WHERE u.name = :name AND u.password = :password", User::class.java)\n    .setParameter("name", name)\n    .setParameter("password", password)\n    .resultList`,
      layers: [{ label: "JPQL", text: "SELECT u FROM User u WHERE u.name = :name AND u.password = :password" }],
    };
  }
  return {
    ...common,
    code: `interface UserRepository : JpaRepository<User, Long> {\n    fun findByNameAndPassword(name: String, password: String): List<User>\n}`,
    layers: [
      { label: "Method name", text: "findByNameAndPassword" },
      { label: "Generated JPQL", text: "select u from User u where u.name = ?1 and u.password = ?2" },
    ],
  };
}

export type TokenRole = "code" | "data" | "injected";
export type MarkedToken = Token & { role: TokenRole };

/**
 * Classify each token of the SQL the parser saw. `code`: written by the developer. `data`: a string
 * literal whose both quotes are the developer's, so the input stayed inside it. `injected`: a token
 * containing the user's characters that is not such a literal, i.e. the input became syntax.
 */
export function classifyTokens(tokens: Token[], segments: Segment[]): MarkedToken[] {
  const origin: Origin[] = [];
  for (const s of segments) for (let i = 0; i < s.text.length; i++) origin.push(s.origin);
  return tokens.map((t) => {
    const slice = origin.slice(t.start, t.end);
    if (slice.every((o) => o === "template")) return { ...t, role: "code" };
    const quotesTemplate = t.kind === "string" && origin[t.start] === "template" && origin[t.end - 1] === "template";
    return { ...t, role: quotesTemplate ? "data" : "injected" };
  });
}

export type Verdict = "ok" | "denied" | "bypass" | "error" | "union";

export type LoginResult = {
  built: Built;
  analysis: Analysis;
  marked: MarkedToken[];
  verdict: Verdict;
  headline: string;
  /** Whether any input character was parsed as syntax. */
  brokeOut: boolean;
};

/** Build the login query for what the reader typed, run it, and say what happened. */
export function login(mode: Mode, name: string, password: string, dialect: Dialect = "postgres"): LoginResult {
  const built = build(mode, name, password);
  const analysis = runQuery(built.sql, built.params, dialect);
  const marked = classifyTokens(analysis.tokens, built.segments);
  const brokeOut = marked.some((t) => t.role === "injected");
  const ev = analysis.evaluation;
  let verdict: Verdict;
  let headline: string;
  if (ev.kind === "error") {
    verdict = "error";
    headline = `database error: ${ev.message}`;
  } else if (ev.kind === "union") {
    verdict = "union";
    headline = ev.message;
  } else if (ev.rows.length === 0) {
    verdict = "denied";
    headline = "0 rows: login refused";
  } else {
    const legit = ev.rows.length === 1 && ev.rows[0].name === name && ev.rows[0].password === password;
    verdict = legit ? "ok" : "bypass";
    const who = ev.rows[0];
    headline = legit
      ? `1 row: logged in as ${who.name}`
      : `${ev.rows.length} row${ev.rows.length === 1 ? "" : "s"}: logged in as ${who.name} (${who.role}) without the password`;
  }
  if (analysis.stacked.length > 0) headline += `; a stacked statement followed (${analysis.stacked[0]}), which most drivers refuse unless multi-statement mode is on`;
  return { built, analysis, marked, verdict, headline, brokeOut };
}

export const PAYLOADS: { label: string; name: string; password: string }[] = [
  { label: "Legitimate login", name: "alice", password: "correct horse" },
  { label: "Comment out the password", name: "John' AND 0=0 --", password: "anything" },
  { label: "OR 1=1 only", name: "x' OR '1'='1", password: "x" },
  { label: "Always-true in the password", name: "admin", password: "' OR '1'='1" },
  { label: "A real surname", name: "O'Brien", password: "pw-ob" },
  { label: "Stacked statement", name: "x'; DROP TABLE users; --", password: "x" },
];

// ---------- what JPA and binding do not cover ----------

export const GAP_KINDS = ["string-built", "order-by", "like"] as const;
export type GapKind = (typeof GAP_KINDS)[number];

export type GapOutcome = {
  sql: string;
  /** Plain-language result. */
  result: string;
  rows: Row[];
  /** True when the input was treated as something other than the value or name it was meant to be. */
  compromised: boolean;
  /** Tokens of the SQL with roles, when the query text itself contains the input. */
  marked: MarkedToken[];
};

export type GapView = { kind: GapKind; input: string; unsafe: GapOutcome; safe: GapOutcome; fixLabel: string; fixCode: string; unsafeCode: string };

export const SORT_ALLOW_LIST: Record<string, string> = { name: "name", role: "role", id: "id" };

function sortRows(column: string, desc: boolean): Row[] {
  const key = column as keyof Row;
  const sorted = [...USERS].sort((a, b) => (a[key] < b[key] ? -1 : a[key] > b[key] ? 1 : 0));
  return desc ? sorted.reverse() : sorted;
}

/** The product codes searched in the LIKE case. */
export const COUPONS = ["SALE_10", "SALE-10", "SALE 10", "50%OFF", "100%", "PLAIN"] as const;

/** SQL LIKE: `%` any run of characters, `_` any one character, `escape` makes the next character literal. Case-sensitive. */
export function likeMatch(pattern: string, value: string, escape?: string): boolean {
  let re = "^";
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i];
    if (escape && c === escape && i + 1 < pattern.length) {
      re += pattern[++i].replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    } else if (c === "%") re += ".*";
    else if (c === "_") re += ".";
    else re += c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }
  return new RegExp(`${re}$`, "s").test(value);
}

export function escapeLike(input: string, escape = "!"): string {
  return input.split(escape).join(escape + escape).split("%").join(`${escape}%`).split("_").join(`${escape}_`);
}

function injectedTokens(sql: string, segments: Segment[]): MarkedToken[] {
  const lexed = tokenize(sql);
  return classifyTokens(lexed.tokens, segments);
}

export function gap(kind: GapKind, input: string): GapView {
  if (kind === "string-built") {
    const segments: Segment[] = [
      { text: "SELECT * FROM users WHERE name = '", origin: "template" },
      { text: input, origin: "name" },
      { text: "'", origin: "template" },
    ];
    const sql = segments.map((s) => s.text).join("");
    const unsafeRun = runQuery(sql);
    const marked = injectedTokens(sql, segments);
    const unsafeRows = unsafeRun.evaluation.kind === "rows" ? unsafeRun.evaluation.rows : [];
    const safeRows = USERS.filter((u) => u.name === input);
    return {
      kind,
      input,
      fixLabel: "Bind it: setParameter",
      unsafeCode: `em.createQuery("SELECT u FROM User u WHERE u.name = '$name'", User::class.java)`,
      fixCode: `em.createQuery("SELECT u FROM User u WHERE u.name = :name", User::class.java)\n    .setParameter("name", name)`,
      unsafe: {
        sql,
        rows: unsafeRows,
        marked,
        compromised: marked.some((t) => t.role === "injected"),
        result: unsafeRun.evaluation.kind === "error" ? `database error: ${unsafeRun.evaluation.message}` : unsafeRun.evaluation.kind === "union" ? unsafeRun.evaluation.message : `${unsafeRows.length} row${unsafeRows.length === 1 ? "" : "s"} returned`,
      },
      safe: { sql: "SELECT * FROM users WHERE name = ?", rows: safeRows, marked: [], compromised: false, result: `${safeRows.length} row${safeRows.length === 1 ? "" : "s"} returned, bound as one value` },
    };
  }

  if (kind === "order-by") {
    const segments: Segment[] = [
      { text: "SELECT * FROM users ORDER BY ", origin: "template" },
      { text: input, origin: "name" },
    ];
    const sql = segments.map((s) => s.text).join("");
    const marked = injectedTokens(sql, segments);
    const plainColumn = /^\s*(name|role|id)(\s+(asc|desc))?\s*$/i.test(input);
    const [colRaw, dir] = input.trim().split(/\s+/);
    const key = (colRaw ?? "").toLowerCase();
    const allowed = key in SORT_ALLOW_LIST && (dir === undefined || /^(asc|desc)$/i.test(dir));
    const safeSql = allowed ? `SELECT * FROM users ORDER BY ${SORT_ALLOW_LIST[key]} ${dir?.toUpperCase() === "DESC" ? "DESC" : "ASC"}` : "(rejected before any SQL is built)";
    return {
      kind,
      input,
      fixLabel: "Allow-list the key",
      unsafeCode: `em.createQuery("SELECT u FROM User u ORDER BY $sort", User::class.java)`,
      fixCode: `val column = sortable[sortKey] ?: throw IllegalArgumentException("unsupported sort key")\nem.createQuery("SELECT u FROM User u ORDER BY $column ASC", User::class.java)`,
      unsafe: {
        sql,
        rows: plainColumn ? sortRows(key, dir?.toLowerCase() === "desc") : [],
        marked,
        compromised: marked.some((t) => t.role === "injected" && !(t.kind === "ident" || (t.kind === "keyword" && /^(ASC|DESC)$/i.test(t.text)))),
        result: plainColumn ? "sorted by that column" : "the text is now part of the query: any expression, subquery or CASE runs, and leaks data one bit at a time through the row order",
      },
      safe: {
        sql: safeSql,
        rows: allowed ? sortRows(SORT_ALLOW_LIST[key], dir?.toLowerCase() === "desc") : [],
        marked: [],
        compromised: false,
        result: allowed ? "sorted by a column name we wrote" : "unsupported sort key: the request is refused",
      },
    };
  }

  // like: both versions bind the value; only one escapes the wildcards
  const matchBare = COUPONS.filter((c) => likeMatch(`%${input}%`, c));
  const escaped = escapeLike(input);
  const matchEscaped = COUPONS.filter((c) => likeMatch(`%${escaped}%`, c, "!"));
  const rows = (list: readonly string[]) => list.map((c, i): Row => ({ id: i + 1, name: c, password: "", role: "coupon" }));
  return {
    kind,
    input,
    fixLabel: "Escape %, _ and the escape character",
    unsafeCode: `repo.search("%" + input + "%")   // bound, but % and _ still mean wildcard`,
    fixCode: `repo.search("%" + escapeLike(input) + "%")   // ... LIKE :pattern ESCAPE '!'`,
    unsafe: {
      sql: `SELECT * FROM coupons WHERE code LIKE ?   -- ? = ${JSON.stringify(`%${input}%`)}`,
      rows: rows(matchBare),
      marked: [],
      compromised: matchBare.length > matchEscaped.length,
      result: `${matchBare.length} of ${COUPONS.length} codes match${matchBare.length > matchEscaped.length ? ": wildcards in the input widened the search" : ""}`,
    },
    safe: {
      sql: `SELECT * FROM coupons WHERE code LIKE ? ESCAPE '!'   -- ? = ${JSON.stringify(`%${escaped}%`)}`,
      rows: rows(matchEscaped),
      marked: [],
      compromised: false,
      result: `${matchEscaped.length} of ${COUPONS.length} codes match, the input read literally`,
    },
  };
}

export const GAP_EXAMPLES: Record<GapKind, { label: string; input: string }[]> = {
  "string-built": [
    { label: "alice", input: "alice" },
    { label: "x' OR '1'='1", input: "x' OR '1'='1" },
    { label: "x' UNION SELECT …", input: "x' UNION SELECT name, password FROM users --" },
  ],
  "order-by": [
    { label: "name", input: "name" },
    { label: "role DESC", input: "role DESC" },
    { label: "CASE subquery", input: "(CASE WHEN (SELECT COUNT(*) FROM users WHERE role = 'admin') = 1 THEN name ELSE role END)" },
  ],
  like: [
    { label: "SALE", input: "SALE" },
    { label: "%", input: "%" },
    { label: "SALE_10", input: "SALE_10" },
    { label: "100%", input: "100%" },
  ],
};

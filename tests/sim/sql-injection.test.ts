import { describe, expect, it } from "vitest";
import { COUPONS, MODES, USERS, build, classifyTokens, escapeLike, gap, likeMatch, login, runQuery, tokenize } from "@/lib/sim/sql-injection";

const rows = (sql: string, params: string[] = [], dialect?: "postgres" | "mysql") => {
  const ev = runQuery(sql, params, dialect).evaluation;
  return ev.kind === "rows" ? ev.rows.map((r) => r.name) : ev;
};

describe("tokenize", () => {
  it("keeps a quoted value as one string token, with '' as an escaped quote", () => {
    const lexed = tokenize("SELECT * FROM users WHERE name = 'O''Brien'");
    expect(lexed.ok && lexed.tokens.at(-1)).toMatchObject({ kind: "string", text: "'O''Brien'" });
  });

  it("fails on an unterminated quote", () => {
    expect(tokenize("WHERE name = 'O'Brien'").ok).toBe(false);
  });

  it("treats -- as a comment in PostgreSQL but, in MySQL, only when whitespace follows", () => {
    const pg = tokenize("WHERE a = 1 --' AND b = 2", "postgres");
    const my = tokenize("WHERE a = 1 --' AND b = 2", "mysql");
    expect(pg.ok && pg.tokens.some((t) => t.kind === "comment")).toBe(true);
    expect(my.ok).toBe(false);
    const myOk = tokenize("WHERE a = 1 -- AND b = 2", "mysql");
    expect(myOk.ok && myOk.tokens.some((t) => t.kind === "comment")).toBe(true);
    const hash = tokenize("WHERE a = 1 # x", "mysql");
    expect(hash.ok && hash.tokens.some((t) => t.kind === "comment")).toBe(true);
  });
});

describe("runQuery", () => {
  it("matches rows by equality, with AND binding tighter than OR", () => {
    expect(rows("SELECT * FROM users WHERE name = 'alice' AND password = 'correct horse'")).toEqual(["alice"]);
    expect(rows("SELECT * FROM users WHERE name = 'alice' OR name = 'admin'")).toEqual(["alice", "admin"]);
    expect(rows("SELECT * FROM users WHERE name = 'x' OR '1'='1' AND password = 'x'")).toEqual([]);
    expect(rows("SELECT * FROM users WHERE (name = 'x' OR '1'='1') AND password = 'x'")).toEqual([]);
    expect(rows("SELECT * FROM users WHERE name = 'x' OR '1'='1'")).toEqual(USERS.map((u) => u.name));
  });

  it("binds ? placeholders in order and never re-parses the value", () => {
    expect(rows("SELECT * FROM users WHERE name = ? AND password = ?", ["alice", "correct horse"])).toEqual(["alice"]);
    expect(rows("SELECT * FROM users WHERE name = ? AND password = ?", ["John' AND 0=0 --", "x"])).toEqual([]);
  });

  it("reports stacked statements and UNION", () => {
    const a = runQuery("SELECT * FROM users WHERE name = 'x'; DROP TABLE users; --'");
    expect(a.statements).toBe(2);
    expect(a.stacked[0]).toContain("DROP TABLE users");
    expect(runQuery("SELECT * FROM users WHERE name = 'x' UNION SELECT 1").evaluation.kind).toBe("union");
  });
});

describe("login", () => {
  it("accepts correct credentials in every mode", () => {
    for (const m of MODES) expect(login(m, "alice", "correct horse").verdict, m).toBe("ok");
  });

  it("lets ' AND 0=0 -- log in as John with no password when concatenated", () => {
    const r = login("concat", "John' AND 0=0 --", "anything");
    expect(r.verdict).toBe("bypass");
    expect(r.analysis.evaluation).toMatchObject({ kind: "rows" });
    expect(r.headline).toContain("logged in as John");
    expect(r.brokeOut).toBe(true);
    expect(r.built.sql).toBe("SELECT * FROM users WHERE name = 'John' AND 0=0 --' AND password = 'anything'");
  });

  it("refuses the same payload in every bound mode, and nothing of it reaches the parser", () => {
    for (const m of MODES.filter((x) => x !== "concat")) {
      const r = login(m, "John' AND 0=0 --", "anything");
      expect(r.verdict, m).toBe("denied");
      expect(r.brokeOut).toBe(false);
      expect(r.built.sql).not.toContain("John");
      expect(r.built.params).toEqual(["John' AND 0=0 --", "anything"]);
    }
  });

  it("does not bypass with the naive OR 1=1 name because of operator precedence", () => {
    expect(login("concat", "x' OR '1'='1", "x").verdict).toBe("denied");
    expect(login("concat", "admin", "' OR '1'='1").verdict).toBe("bypass");
  });

  it("breaks on a real surname when concatenated, and handles it when bound", () => {
    expect(login("concat", "O'Brien", "pw-ob").verdict).toBe("error");
    expect(login("prepared", "O'Brien", "pw-ob").verdict).toBe("ok");
  });

  it("marks which characters became code", () => {
    const r = login("concat", "John' AND 0=0 --", "x");
    const injected = r.marked.filter((t) => t.role === "injected").map((t) => t.text);
    expect(injected).toContain("AND");
    expect(r.marked.find((t) => t.kind === "comment")?.role).toBe("injected");
    const legit = login("concat", "alice", "correct horse");
    expect(legit.marked.filter((t) => t.role === "data").map((t) => t.text)).toEqual(["'alice'", "'correct horse'"]);
    expect(legit.brokeOut).toBe(false);
  });

  it("mentions the stacked statement but still returns no rows", () => {
    const r = login("concat", "x'; DROP TABLE users; --", "x");
    expect(r.verdict).toBe("denied");
    expect(r.headline).toContain("stacked statement");
  });

  it("describes the wire: one text query versus a parse then an execute with no SQL in it", () => {
    expect(build("concat", "a", "b").wire).toHaveLength(1);
    const prepared = build("prepared", "a", "b").wire;
    expect(prepared[0]).toContain("PARSE");
    expect(prepared[1]).toContain("EXECUTE");
    expect(prepared[1]).not.toMatch(/SELECT|WHERE/);
  });

  it("classifies a template-only token list as all code", () => {
    const b = build("prepared", "a", "b");
    const lexed = tokenize(b.sql);
    expect(lexed.ok && classifyTokens(lexed.tokens, b.segments).every((t) => t.role === "code")).toBe(true);
  });
});

describe("what binding does not cover", () => {
  it("string-built JPQL leaks all rows; binding returns none for the same input", () => {
    const g = gap("string-built", "x' OR '1'='1");
    expect(g.unsafe.rows).toHaveLength(USERS.length);
    expect(g.unsafe.compromised).toBe(true);
    expect(g.safe.rows).toHaveLength(0);
    expect(gap("string-built", "alice").unsafe.compromised).toBe(false);
  });

  it("ORDER BY: an identifier is SQL text, so a CASE subquery runs; the allow-list refuses it", () => {
    const expr = "(CASE WHEN (SELECT COUNT(*) FROM users WHERE role = 'admin') = 1 THEN name ELSE role END)";
    const g = gap("order-by", expr);
    expect(g.unsafe.compromised).toBe(true);
    expect(g.safe.result).toContain("unsupported sort key");
    expect(g.safe.rows).toHaveLength(0);
  });

  it("ORDER BY: a plain column works both ways, and the allow-list maps to a constant", () => {
    const g = gap("order-by", "role DESC");
    expect(g.unsafe.compromised).toBe(false);
    expect(g.safe.sql).toBe("SELECT * FROM users ORDER BY role DESC");
    expect(g.safe.rows[0].role).toBe("user");
    expect(gap("order-by", "name").safe.rows.map((r) => r.name)).toEqual(["John", "O'Brien", "admin", "alice"]);
  });

  it("LIKE: % and _ widen a bound search until they are escaped", () => {
    expect(gap("like", "%").unsafe.rows).toHaveLength(COUPONS.length);
    expect(gap("like", "%").safe.rows.map((r) => r.name)).toEqual(["50%OFF", "100%"]);
    expect(gap("like", "SALE_10").unsafe.rows).toHaveLength(3);
    expect(gap("like", "SALE_10").safe.rows.map((r) => r.name)).toEqual(["SALE_10"]);
    expect(gap("like", "SALE_10").unsafe.compromised).toBe(true);
    expect(gap("like", "SALE").unsafe.compromised).toBe(false);
  });

  it("escapes the escape character first and matches it literally", () => {
    expect(escapeLike("50%_!")).toBe("50!%!_!!");
    expect(likeMatch("%100!%%", "100%", "!")).toBe(true);
    expect(likeMatch("%100!%%", "1000", "!")).toBe(false);
    expect(likeMatch("a_c", "abc")).toBe(true);
  });
});

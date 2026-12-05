/** Text and data for the SQL injection page, kept apart from its layout in page.tsx. */
import type { AnalogyItem } from "@/components/concept/analogy";
import type { DataTableRow } from "@/components/concept/data-table";
import type { DecisionRow } from "@/components/concept/decision-table";

const row = (key: string, ...cells: React.ReactNode[]): DataTableRow => ({ key, cells });

export const SLIP_ANALOGY: AnalogyItem[] = [
  { analogy: "a bank pre-prints a withdrawal slip once, with a box for “account number” and a box for “amount”", stands_for: "the prepared statement: SQL text with placeholders (? or :name)" },
  { analogy: "the same printed form is reused for every customer all day instead of drafting a new one each time", stands_for: "parse once, execute many: the performance benefit" },
  { analogy: "whatever a customer writes in the “amount” box, even “and also transfer $10,000 to account X”, the teller reads only as the value for that box", stands_for: "a bound parameter: always data, never syntax" },
  { analogy: "that sentence can never become a new instruction on the form", stands_for: "the security benefit" },
  { analogy: "a teller who retypes the customer’s free-form sentence into the bank’s own official instruction sheet before it is stamped", stands_for: "string concatenation: the SQL text now contains the input" },
  { analogy: "the back office can no longer tell the form’s text from what the customer added", stands_for: "the parser sees one undifferentiated string, so data has become code" },
  { analogy: "the slip has boxes for values only: no box for “which ledger to read” or “sort by which column”", stands_for: "identifiers (column and table names) can’t be placeholders" },
  { analogy: "if the form lets customers pick a ledger, the bank checks the choice against a short list it wrote itself", stands_for: "an allow-list" },
];

export const SHORT_ANSWER_BULLETS = [
  <>
    There is no Spring Boot filter, annotation or &ldquo;SQL sanitizer&rdquo; scanning your queries for attacks.
  </>,
  <>
    What protects you is <strong>parameterized queries</strong> (prepared statements). Spring Data JPA and <code>JdbcTemplate</code>{" "}
    generate them automatically <em>when used as intended</em>: the protection comes from how the query-building abstractions work.
  </>,
  <>
    It is entirely possible to write injectable code inside a Spring Boot app: bypass those abstractions with string concatenation and
    you are as exposed as raw JDBC. The layering of Spring Data JPA, JPA, Hibernate and JDBC is <em>why</em> repository queries end up
    parameterized by default.
  </>,
  <>
    Spring Security (authentication and authorization) is a separate concern: it has nothing to do with how a query string and its data
    get sent to the database.
  </>,
];

export const JDBC_CODE = `// Plain JDBC: the raw API everything else (JdbcTemplate, Hibernate) sits on top of
dataSource.connection.use { conn ->
    conn.prepareStatement("SELECT * FROM users WHERE username = ? AND status = ?").use { stmt -> // 1. prepare: SQL text with placeholders
        stmt.setString(1, username) // 2. bind values separately: never concatenated into the SQL string
        stmt.setString(2, "ACTIVE")

        stmt.executeQuery().use { rs -> // 3. execute: the driver sends the bound values, not new SQL text
            while (rs.next()) println(rs.getString("email"))
        }
    }
}`;

export const PREPARED_INTRO =
  "A prepared statement is a SQL statement with placeholders instead of literal values, sent to the database and parsed once; the database returns a handle to the compiled statement rather than executing it. You then execute that handle one or more times, supplying different values (bound separately, in their own message) without the SQL text being re-sent or re-parsed.";

export const WIRE_PREPARED = `-- 1. At prepare time (conn.prepareStatement(...)): sent once
Client -> DB:  PARSE "SELECT * FROM users WHERE username = ? AND status = ?"
DB -> Client:  OK, statement handle #42, expects 2 parameters (VARCHAR, VARCHAR)

-- 2. At execute time (stmt.executeQuery()): sent on every call, with different values
Client -> DB:  EXECUTE handle #42 WITH ["alice", "ACTIVE"]
DB -> Client:  <result rows>

-- a second execute reuses the handle: no SQL text is sent again at all
Client -> DB:  EXECUTE handle #42 WITH ["bob", "ACTIVE"]
DB -> Client:  <result rows>`;

export const WIRE_TEXT =
  "setString(1, username) doesn’t talk to the database at all: it is local bookkeeping inside the PreparedStatement object until you execute. With a driver that uses server-side prepared statements (PostgreSQL’s extended query protocol, for example) the database sees two distinct messages at two different times. The sketch is conceptual pseudo-protocol, not literal bytes.";

export const WIRE_EXPLAIN =
  "The EXECUTE message contains no SQL syntax whatsoever: no SELECT, no WHERE, no quotes, just a handle and two raw values in slots the protocol tags as data. There is nothing for a malicious value to escape into, because the parser already finished its one and only pass at PARSE time, against the placeholder template, before any user input existed in the exchange.";

export const DRIVER_CAVEAT =
  "A caveat on drivers: not every driver works this way by default. MySQL Connector/J defaults to useServerPrepStmts=false: it emulates prepared statements on the client, escaping each value and splicing it into the SQL text before sending a single text query. That is still safe in practice (the driver does the escaping, not you), but the clean “parser never sees the value” picture holds only for server-side preparation. Whichever driver you use, your rule is identical: pass values as parameters and never build the SQL text from input.";

export const STATEMENT_CODE = `// Plain Statement: no placeholders exist; the value is part of the SQL text itself
val rs = conn.createStatement().executeQuery("SELECT * FROM users WHERE username = '$username'") // vulnerable`;

export const WIRE_CONCAT = `Client -> DB:  QUERY "SELECT * FROM users WHERE username = 'bob' OR '1'='1'"
DB -> Client:  <result rows: including every user, not just bob>`;

export const WIRE_CONCAT_EXPLAIN =
  "The entire thing sent is raw SQL text that the parser reads character by character, and by then 'bob' OR '1'='1' and the query’s own WHERE clause are indistinguishable: both are SQL syntax in the same string. That is the concrete meaning of “data and code get merged”: with a prepared statement the input travels in a channel the parser never reads as syntax; with concatenation it travels in the same channel as the keywords.";

export const WORKED_CONCAT = `SELECT * FROM users WHERE name = 'John' AND 0=0 --' AND password = 'whatever'
-- what actually runs, after the comment is dropped:
SELECT * FROM users WHERE name = 'John' AND 0=0`;

export const WORKED_BULLETS = [
  <>
    <strong>Concatenated (vulnerable).</strong> The parser reads the text structurally: <code>&apos;John&apos;</code> closes the string
    literal, <code>AND 0=0</code> is genuine SQL (always true), and <code>--</code> starts a line comment, so{" "}
    <strong>everything after it is discarded</strong>, including the password check. The <code>0=0</code> isn&rsquo;t doing the real work
    (the name match alone finds John); the <code>--</code> is, because it erases whatever check was meant to come after the injection point.
  </>,
  <>
    <strong>Prepared statement (safe).</strong> <code>WHERE name = ? AND password = ?</code> was parsed and locked in at prepare time as
    two value blanks. At execute time the database is only asked whether any row&rsquo;s <code>name</code> equals the exact 16-character
    string <code>John&apos; AND 0=0 --</code>. None does, so zero rows. The quote, <code>AND</code> and <code>--</code> are characters in
    one value, never re-read as syntax.
  </>,
];

export const DETAIL_BULLETS = [
  <>
    <strong>Operator precedence.</strong> The simpler <code>x&apos; OR &apos;1&apos;=&apos;1</code> does <em>not</em> bypass this login:{" "}
    <code>AND</code> binds tighter than <code>OR</code>, so the query becomes{" "}
    <code>name = &apos;x&apos; OR (&apos;1&apos;=&apos;1&apos; AND password = &apos;whatever&apos;)</code> and the password is still required.
    Attackers add a comment, or put the always-true clause in the password field instead.
  </>,
  <>
    <strong>Comment syntax is dialect-specific.</strong> MySQL requires whitespace after <code>--</code> (so <code>--&apos;</code> is{" "}
    <em>not</em> a comment there; the attacker uses <code>-- </code> or <code>#</code>), while PostgreSQL, SQL Server and Oracle accept{" "}
    <code>--</code> directly. Flip the dialect in the sim.
  </>,
  <>
    <strong>Stacked statements usually fail, but that is no protection.</strong> <code>&apos;; DROP TABLE students; --</code> fails on most
    drivers because they reject multiple statements per call by default (MySQL needs <code>allowMultiQueries=true</code>), yet{" "}
    <code>UNION SELECT</code> data theft and boolean-based extraction need only a single statement.
  </>,
  <>
    <strong>A real surname breaks the concatenated query by itself.</strong> <code>O&apos;Brien</code> ends the literal early and leaves a
    stray quote: a syntax error with no attacker involved, and a sign the code is one clever input from worse.
  </>,
];

export const BENEFITS = [
  <>
    <strong>Security:</strong> because parameter values are bound into the placeholder rather than parsed, a value like{" "}
    <code>&apos; OR &apos;1&apos;=&apos;1</code> can never break out into SQL; the database only ever sees one literal for that one placeholder.
  </>,
  <>
    <strong>Performance:</strong> parsing and planning aren&rsquo;t free. A prepared statement does that work once and reuses the compiled
    statement across many executions: valuable inside a loop or for an endpoint hit thousands of times a day. Batch inserts are the
    clearest case.
  </>,
];

export const BATCH_CODE = `// Reusing one prepared statement across many executions: prepare once, bind+execute repeatedly
conn.prepareStatement("INSERT INTO logs (message) VALUES (?)").use { stmt ->
    for (message in messages) {
        stmt.setString(1, message)
        stmt.addBatch() // queue this set of bound values
    }
    stmt.executeBatch() // send them in one round trip against the one prepared statement
}`;

export const SPRING_NOTE =
  "In a Spring Boot app you rarely call connection.prepareStatement() directly: JdbcTemplate.query(sql, rowMapper, args) and Spring Data JPA/Hibernate’s generated JPQL and SQL both use PreparedStatement under the hood. The code in the safe-patterns table below does, at the JDBC level, exactly what the raw example does here.";

export const COMPILED_ONCE =
  "A nuance on “compiled once”: not every database or driver fully plans a query the instant you prepare it. PostgreSQL’s JDBC driver only switches to a named server-side statement after a few executions (prepareThreshold, default 5), and the server may defer planning and choose between a generic plan and per-value custom plans. The security guarantee holds regardless; it is the performance benefit that varies.";

export const SAFE_ROWS: DataTableRow[] = [
  row("derived", <>Derived query methods: <code>findByUsername(username: String)</code></>, "Spring Data generates a parameterized JPQL query; the value is always bound, never concatenated"),
  row("query", <><code>@Query(&quot;SELECT u FROM User u WHERE u.username = :username&quot;)</code> plus <code>@Param</code></>, "Named or positional JPQL parameters are parameterized"),
  row("native", <><code>@Query(value = &quot;...&quot;, nativeQuery = true)</code> <strong>with <code>:name</code>/<code>?1</code> placeholders</strong></>, <>Native SQL is as safe as JPQL <em>when parameterized</em>: <code>nativeQuery = true</code> isn&rsquo;t less safe by itself</>),
  row("jdbc", <><code>JdbcTemplate</code>/<code>NamedParameterJdbcTemplate</code> with <code>?</code>/named placeholders, values passed as separate arguments</>, "The driver sends SQL and parameters separately: a true prepared statement"),
  row("criteria", "Criteria API / Specification / QueryDSL", "Values are bound as parameters by construction. Attribute and function names are still strings or metamodel references, so never feed user input into those"),
  row("containing", <>Derived-query <code>Containing</code> / <code>StartsWith</code> / <code>EndsWith</code></>, <>The value is bound <strong>and</strong> Spring Data JPA escapes <code>%</code>, <code>_</code> and the escape character in it, so wildcards in the input are matched literally</>),
];

export const SAFE_CODE = `interface UserRepository : JpaRepository<User, Long> {
    // Safe: value is bound as a parameter, never merged into the SQL text
    @Query("SELECT u FROM User u WHERE u.username = :username")
    fun findByUsername(@Param("username") username: String): User?
}

// Safe: placeholder in the SQL text, value passed separately
val user = jdbcTemplate.queryForObject("SELECT * FROM users WHERE username = ?", userRowMapper, username)`;

export const UNSAFE_INTRO =
  "An annotation attribute such as @Query(\"...\") must be a compile-time constant, so you can’t concatenate a request value into it. The dangerous code is always where a String is built at runtime.";

export const UNSAFE_ROWS: DataTableRow[] = [
  row("jpql", <><code>entityManager.createQuery(&quot;... WHERE u.name = &apos;$name&apos;&quot;)</code> (string-built JPQL)</>, "The value is concatenated into the query text before the persistence provider parses it. JPQL is injectable too", <><code>createQuery(&quot;... WHERE u.name = :name&quot;).setParameter(&quot;name&quot;, name)</code></>),
  row("native", <><code>entityManager.createNativeQuery(&quot;... WHERE name = &apos;$name&apos;&quot;)</code></>, "Same problem, one level lower", <><code>createNativeQuery(&quot;... WHERE name = :name&quot;).setParameter(&quot;name&quot;, name)</code></>),
  row("template", <><code>jdbcTemplate.queryForList(&quot;SELECT * FROM users WHERE name = &apos;$name&apos;&quot;)</code></>, "No separate parameter was ever passed: the whole string is the query", <>Pass <code>?</code> and the value as an argument</>),
  row("ident", "Sorting or filtering by a user-supplied column or table name", <>Placeholders bind <em>values</em>, not identifiers: <code>ORDER BY ?</code> is accepted by JDBC but sorts by one constant value, it does not name a column. A user-controlled name that is concatenated in is injectable</>, "Map the request value to a fixed set of known-safe names (an allow-list) and splice in only the mapped constant; or use Spring Data Sort on validated properties"),
  row("like", <>Dynamic <code>LIKE</code> built from raw input</>, <>Binding makes this <em>not SQL injection</em>, but a user who sends <code>%</code> or <code>_</code> still matches far more rows than intended (wildcard injection: a data-exposure and denial-of-service risk)</>, <>Escape <code>%</code>, <code>_</code> and the escape character, and declare it with <code>ESCAPE</code>; or use a derived <code>Containing</code> method, which escapes for you</>),
  row("sort", <><code>Sort</code> / <code>JpaSort.unsafe(...)</code> built from user-supplied expressions</>, <>Spring Data rejects sort strings that aren&rsquo;t plain property references, but <code>JpaSort.unsafe</code> deliberately turns that check off</>, "Never pass request input to unsafe; accept a sort key and look it up in an allow-list"),
];

export const UNSAFE_CODE = `// Vulnerable: string-built JPQL; the quote in \`name\` ends the literal and the rest becomes query text
val users = em.createQuery("SELECT u FROM User u WHERE u.name = '$name'", User::class.java).resultList

// Fixed: the same query with a named parameter
val safe = em.createQuery("SELECT u FROM User u WHERE u.name = :name", User::class.java)
    .setParameter("name", name)
    .resultList

// Identifier from the request: an allow-list maps request keys to constants we wrote ourselves
private val sortable = mapOf("name" to "u.name", "created" to "u.createdAt")

fun listUsers(sortKey: String, desc: Boolean): List<User> {
    val column = sortable[sortKey] ?: throw IllegalArgumentException("unsupported sort key")
    val direction = if (desc) "DESC" else "ASC"
    return em.createQuery("SELECT u FROM User u ORDER BY $column $direction", User::class.java).resultList
}

// LIKE: escape the wildcard characters, bind the value, and say which character is the escape
private fun escapeLike(s: String) = s.replace("!", "!!").replace("%", "!%").replace("_", "!_")

@Query("SELECT u FROM User u WHERE u.name LIKE :pattern ESCAPE '!'")
fun searchByName(@Param("pattern") pattern: String): List<User>
// call: searchByName("%" + escapeLike(input) + "%")`;

export const GOTCHAS = [
  <>
    <strong><code>nativeQuery = true</code> is not inherently less safe, and JPQL is not inherently safer:</strong> what matters is
    whether the query uses placeholders, not which language it is written in.
  </>,
  <>
    <strong>Bean Validation (<code>@Pattern</code>, <code>@Size</code>) is not a substitute for parameterized queries.</strong> It can
    shrink the attack surface by rejecting malformed input but is never <em>the</em> defense; the fix is parameterization at the query layer.
  </>,
  <>
    <strong>Identifiers (column or table names, <code>ORDER BY</code> direction) can&rsquo;t be parameterized the normal way:</strong>{" "}
    JDBC placeholders are for values only. Validate them against a fixed allow-list.
  </>,
  <>
    <strong>Escaping by hand is the wrong tool for values.</strong> A hand-rolled <code>replace(&quot;&apos;&quot;, &quot;&apos;&apos;&quot;)</code>{" "}
    depends on the dialect, the connection&rsquo;s character set and modes such as <code>NO_BACKSLASH_ESCAPES</code>; bind the value instead.
    (Escaping <code>LIKE</code> wildcards is different: that is <em>pattern</em> syntax, which binding does not cover.)
  </>,
  <>
    <strong>Second-order injection:</strong> a value bound safely when stored can be dangerous later if other code reads it back and
    concatenates it into a new query. Treat data from your own database as untrusted when building SQL text.
  </>,
  <>
    <strong>A least-privilege database user is defense in depth, not prevention:</strong> it limits the blast radius if an injection
    slips through, but doesn&rsquo;t stop the injection.
  </>,
];

export const BIND = "Bind it as a parameter";
export const ALLOW = "Allow-list or escape it";
export const DECISION_OPTIONS = [BIND, ALLOW];

const d = (question: string, bind: string, bindEx: string, allow: string, allowEx: string): DecisionRow => ({
  question,
  answers: { [BIND]: bind, [ALLOW]: allow },
  examples: { [BIND]: bindEx, [ALLOW]: allowEx },
});

export const DECISION_ROWS: DecisionRow[] = [
  d("Is the input a value compared in WHERE, VALUES or SET?", "Yes: always ? / :name / a derived method", "A login form’s username and password", "Not needed for plain values", "Nobody allow-lists a username: any string is fine once it is bound"),
  d("Is it a column, table or sort direction?", "Can’t: placeholders only carry values", "ORDER BY ? sorts by one constant, not by a column", "Map the request key to a constant you wrote", "A “Sort by: Name / Date” dropdown mapped to u.name / u.createdAt"),
  d("Is it the text of a LIKE search box?", "Yes, and bind the pattern", "A product search sending %shoe% as one bound value", "Also escape %, _ and the escape character in what the user typed, or use Containing", "A user searching for the literal text 100% in discount codes"),
  d("Is the whole filter dynamic (any combination of optional fields)?", "Build it with Specification / Criteria so each value is still bound", "An admin screen with six optional filters", "Never concatenate optional AND clauses from request text", "Hand-building \"AND status = '$s'\" because the status filter is optional"),
  d("Do you need raw SQL (a hint, a vendor function)?", "Native query with named parameters for every value", "A report query using a window function with a bound date range", "Keep any non-value fragment a constant in your code", "A fixed FOR UPDATE SKIP LOCKED clause chosen by an enum, not typed by the user"),
];

export const TAKEAWAYS = [
  <>
    Spring Boot has no SQL-injection filter. Protection is <strong>parameterized queries</strong>, which Spring Data JPA, JPQL parameters
    and <code>JdbcTemplate</code> placeholders give you automatically.
  </>,
  <>A bound value is never parsed as SQL; a concatenated value is part of the SQL text, so a stray quote or <code>--</code> changes the query&rsquo;s structure.</>,
  <>Binding covers <strong>values only</strong>: identifiers need an allow-list, and <code>LIKE</code> wildcards need escaping on top of binding.</>,
  <>String-built JPQL and <code>createNativeQuery</code> are exactly as injectable as string-built SQL.</>,
  <>Bean Validation and least-privilege database accounts are defense in depth, never the fix.</>,
];

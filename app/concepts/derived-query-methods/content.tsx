/** Text and data for the derived query methods page, kept apart from its layout in page.tsx. */
import type { AnalogyItem } from "@/components/concept/analogy";
import type { DataTableRow } from "@/components/concept/data-table";
import type { DecisionRow } from "@/components/concept/decision-table";
import type { Pitfall } from "@/components/concept/pitfall-list";

const row = (key: string, ...cells: React.ReactNode[]): DataTableRow => ({ key, cells });

export const GRAMMAR = `[find|read|get|query|search|stream|count|exists|delete|remove]
[Subject words][Distinct][First<N>/Top<N>]
By
[Property][Operator][IgnoreCase] [And/Or] [Property][Operator] ...
[AllIgnoreCase]
[OrderBy [Property][Asc/Desc] ...]`;

export const FASTFOOD_ANALOGY: AnalogyItem[] = [
  { analogy: "the cashier who only understands a fixed script", stands_for: "Spring Data JPA’s PartTree parser" },
  { analogy: "the small fixed vocabulary of slots (Large, No <item>, Extra <item>)", stands_for: "the prefix, By, And/Or and operator keywords" },
  { analogy: "the structured kitchen ticket the cashier writes", stands_for: "the JPA query built from the name" },
  { analogy: "every item you name must be on the menu", stands_for: "every property must exist on the entity" },
  { analogy: "the cashier stops you at “No Anchovies” when there are none", stands_for: "the PropertyReferenceException at startup" },
  { analogy: "the kitchen never hears your sentence, only the ticket", stands_for: "Hibernate seeing only the query, never the method name" },
];

export const PREFIXES: DataTableRow[] = [
  row("find", <code key="c">find / read / get / query / search / stream</code>, "Select matching entities"),
  row("exists", <code key="c">exists</code>, <>Returns <code>boolean</code></>),
  row("count", <code key="c">count</code>, <>Returns <code>long</code></>),
  row("delete", <code key="c">delete / remove</code>, <>Deletes matches; returns <code>void</code> or the deleted count</>),
];

export const STEPS: React.ReactNode[] = [
  <>
    <strong>Strip the prefix.</strong> <code>findBy</code> is recognised by a regex over the start of the name. Subject words,{" "}
    <code>Distinct</code> and <code>First</code>/<code>Top</code> are read from what sat between the verb and <code>By</code>.
  </>,
  <>
    <strong>Split off the <code>OrderBy…</code> clause.</strong> The sort spec is separated from the predicate.
  </>,
  <>
    <strong>Split the predicate on <code>Or</code>, then each piece on <code>And</code>.</strong> An <code>Or</code>/<code>And</code> only
    counts when a capital letter follows, so <code>Order</code> and <code>Brand</code> survive. For each piece the operator keyword is
    stripped from the end (<code>IgnoreCase</code> first, then the longest matching keyword such as <code>GreaterThanEqual</code>).
  </>,
  <>
    <strong>Match each part against the entity’s real properties.</strong> A reflection-based lookup, not string guessing.{" "}
    <code>Email</code> becomes <code>User.email</code>. Nested paths work as <code>findByAddress_City</code> (explicit underscore) or{" "}
    <code>findByAddressCity</code> (implicit: Spring Data tries progressively shorter heads until one resolves).
  </>,
  <>
    <strong>Fail fast if a property doesn’t exist.</strong> The application fails to start with a <code>PropertyReferenceException</code>{" "}
    wrapped in a <code>BeanCreationException</code>, usually with a “Did you mean ‘email’?” hint. It happens when the repository bean is
    created at startup, not on the first call (unless you opt into lazy repository bootstrapping).
  </>,
  <>
    <strong>Build the query.</strong> In the Spring Data JPA 3.x line Spring Boot 3 uses it is built with the JPA Criteria API, equivalent
    to the JPQL the sim shows.
  </>,
  <>
    <strong>Hand it to Hibernate</strong>, which compiles it to SQL and executes it over JDBC. Aliases and column order vary by
    Hibernate version.
  </>,
];

export const MISCONCEPTION =
  "It’s not Hibernate that parses the method name, it’s Spring Data JPA. Hibernate never sees a method name: by the time it gets involved, Spring Data has already turned the name into a JPA query, and Hibernate only compiles that into SQL, exactly as it would for a hand-written @Query. The parsing lives in Spring Data Commons (PartTree), which is why the same grammar works for MongoDB and other Spring Data modules.";

export const KEYWORDS: DataTableRow[] = [
  row("and", <code key="c">And / Or</code>, <code key="m">findByLastnameAndFirstname</code>, <code key="g">WHERE lastname = ?1 AND firstname = ?2</code>),
  row("eq", <code key="c">(none) / Is / Equals</code>, <code key="m">findByFirstname</code>, <code key="g">WHERE firstname = ?1</code>),
  row("between", <code key="c">Between</code>, <code key="m">findByCreatedAtBetween</code>, <code key="g">WHERE createdAt BETWEEN ?1 AND ?2</code>),
  row("lt", <code key="c">LessThan(Equal) / GreaterThan(Equal)</code>, <code key="m">findByAgeLessThan</code>, <code key="g">WHERE age {"<"} ?1</code>),
  row("after", <code key="c">After / Before</code>, <code key="m">findByCreatedAtAfter</code>, <><code>WHERE createdAt {">"} ?1</code> (<code>Before</code> is <code>{"<"}</code>)</>),
  row("null", <code key="c">IsNull / IsNotNull</code>, <code key="m">findByDeletedAtIsNull</code>, <code key="g">WHERE deletedAt IS NULL</code>),
  row("like", <code key="c">Like / NotLike</code>, <code key="m">findByNameLike</code>, <><code>WHERE name LIKE ?1</code>; you supply the <code>%</code> wildcards yourself</>),
  row("contains", <code key="c">StartingWith / EndingWith / Containing (and Not…)</code>, <code key="m">findByNameContaining</code>, <>Spring adds the wildcards and escapes any in your value</>),
  row("in", <code key="c">In / NotIn</code>, <code key="m">findByStatusIn(Collection)</code>, <code key="g">WHERE status IN ?1</code>),
  row("true", <code key="c">True / False</code>, <code key="m">findByActiveTrue</code>, <code key="g">WHERE active = true</code>),
  row("ic", <code key="c">IgnoreCase</code>, <code key="m">findByEmailIgnoreCase</code>, <code key="g">WHERE UPPER(email) = UPPER(?1)</code>),
  row("top", <code key="c">Top&lt;N&gt; / First&lt;N&gt;</code>, <code key="m">findTop3ByOrderByAgeDesc</code>, <>No <code>WHERE</code>; the limit is applied as <code>LIMIT 3</code></>),
  row("distinct", <code key="c">Distinct</code>, <code key="m">findDistinctByStatus</code>, <code key="g">SELECT DISTINCT … WHERE status = ?1</code>),
  row("order", <code key="c">OrderBy…Asc/Desc</code>, <code key="m">findByStatusOrderByCreatedAtDesc</code>, <>adds <code>ORDER BY createdAt DESC</code></>),
  row("not", <code key="c">Not</code>, <code key="m">findByStatusNot</code>, <code key="g">WHERE status {"<>"} ?1</code>),
];

export const GRAMMAR_POINTS: React.ReactNode[] = [
  <>
    <strong>Subject words</strong> between the prefix and <code>By</code> that start with a capital are ignored, so{" "}
    <code>findUserByEmail</code> and <code>findByEmail</code> are the same query. Only <code>Distinct</code> and <code>First</code>/
    <code>Top</code> mean something there; a bare <code>First</code>/<code>Top</code> means 1.
  </>,
  <>
    <strong>Properties</strong> must be real camelCase field names on the entity, chained with <code>And</code>/<code>Or</code>.{" "}
    <code>And</code> binds tighter than <code>Or</code>, as in SQL: <code>findByAAndBOrC</code> means <code>(a and b) or c</code>.
  </>,
  <>
    <strong>Operators</strong> are a suffix on a property. <code>IgnoreCase</code> after the operator makes one comparison
    case-insensitive; <code>AllIgnoreCase</code> after the last property applies it to every <code>String</code> property.
  </>,
  <>
    <strong><code>OrderBy</code></strong> goes last. Several keys follow one another with no <code>And</code>:{" "}
    <code>OrderByStatusAscCreatedAtDesc</code>.
  </>,
];

export const RETURN_POINTS: React.ReactNode[] = [
  <>
    <code>List&lt;T&gt;</code>; <code>T</code> (single result: <code>null</code> if none, throws{" "}
    <code>IncorrectResultSizeDataAccessException</code> if more than one); <code>Optional&lt;T&gt;</code>; <code>Streamable&lt;T&gt;</code>.
    The name doesn’t decide this: you declare the return type and Spring Data adapts the same query to it.
  </>,
  <>
    <code>Page&lt;T&gt;</code> / <code>Slice&lt;T&gt;</code> when the method takes a <code>Pageable</code>.
  </>,
  <>
    <code>existsBy…</code> returns <code>boolean</code>, <code>countBy…</code> returns <code>long</code>, and{" "}
    <code>deleteBy…</code>/<code>removeBy…</code> return <code>void</code> or the deleted row count.
  </>,
];

export const DELETE_NOTE: React.ReactNode = (
  <>
    <strong>A derived <code>deleteBy</code> is not a single <code>DELETE … WHERE</code>.</strong> It first <code>SELECT</code>s the
    matching entities, then removes them one by one (<code>em.remove</code>, so lifecycle callbacks and cascades run), issuing one{" "}
    <code>DELETE … WHERE id = ?</code> per row, and it needs a transaction (<code>TransactionRequiredException</code> otherwise). For a
    bulk delete use <code>{'@Modifying @Query("delete from User u where …")'}</code>: one statement, but it bypasses the persistence context.
  </>
);

export const REPOSITORY_CODE = `interface UserRepository : JpaRepository<User, Long> {
    fun findByEmailAndStatus(email: String, status: String): List<User>
    fun findTop3ByAgeGreaterThanOrderByNameDesc(age: Int): List<User>
    fun existsByEmailIgnoreCase(email: String): Boolean
    fun countByStatusIn(statuses: Collection<String>): Long
    fun findFirstByOrderByCreatedAtDesc(): User?

    // Too long: switch to @Query instead of a name nobody can read.
    // findByStatusAndCreatedAtBetweenAndUser_DepartmentNameIgnoreCaseOrderByCreatedAtDesc
    @Query("select u from User u where u.status = :status and u.createdAt between :from and :to")
    fun recent(status: String, from: Instant, to: Instant): List<User>

    @Modifying
    @Query("delete from User u where u.status = :status")
    fun purge(status: String): Int
}`;

export const DECIDE_OPTIONS = ["Derived method name", "@Query (JPQL)", "Specification / Criteria", "Native SQL"];

export const DECIDE_ROWS: DecisionRow[] = [
  {
    question: "How many conditions, and is the filter fixed at compile time?",
    answers: {
      "Derived method name": "One to three fixed conditions.",
      "@Query (JPQL)": "Any fixed query, however many joins.",
      "Specification / Criteria": "The set of filters changes per request.",
      "Native SQL": "Fixed, but it needs vendor features.",
    },
    examples: {
      "Derived method name": "“All active users in a city” on an admin list.",
      "@Query (JPQL)": "A monthly invoices report with a fixed shape.",
      "Specification / Criteria": "A search page where the user ticks any combination of filters.",
      "Native SQL": "A full-text search using MySQL’s MATCH … AGAINST.",
    },
  },
  {
    question: "Does it need a join to an unrelated entity, a GROUP BY or a subquery?",
    answers: {
      "Derived method name": "No: only the entity’s own fields and embedded paths.",
      "@Query (JPQL)": "Yes: JPQL joins, aggregates and constructor expressions.",
      "Specification / Criteria": "Yes, but built in code.",
      "Native SQL": "Yes, plus window functions and hints.",
    },
    examples: {
      "Derived method name": "Look up a user by email.",
      "@Query (JPQL)": "Total order value per customer.",
      "Specification / Criteria": "An optional join added only when a “has orders” filter is set.",
      "Native SQL": "Ranking customers with ROW_NUMBER().",
    },
  },
  {
    question: "Do you want a startup check that the query is valid?",
    answers: {
      "Derived method name": "Yes: the name is parsed at startup.",
      "@Query (JPQL)": "Yes: JPQL is validated at startup.",
      "Specification / Criteria": "No: errors surface when the code runs.",
      "Native SQL": "No: the SQL goes to the database as written.",
    },
    examples: {
      "Derived method name": "A typo like findByEmial fails the boot, not a customer.",
      "@Query (JPQL)": "A mistyped entity name fails the boot.",
      "Specification / Criteria": "A wrong attribute name is found only when that filter is used.",
      "Native SQL": "A misspelt column is found on the first call.",
    },
  },
  {
    question: "Will a teammate read the method name and understand it at a glance?",
    answers: {
      "Derived method name": "Yes while it stays short.",
      "@Query (JPQL)": "Yes: the query reads like the SQL and the method name stays short.",
      "Specification / Criteria": "Moderate: the logic lives in builder code.",
      "Native SQL": "Moderate: readable SQL, but tied to one database.",
    },
    examples: {
      "Derived method name": "findByEmail, existsByNameIgnoreCase.",
      "@Query (JPQL)": "findOverdueInvoices.",
      "Specification / Criteria": "A UserSpecs.hasStatus(…) helper.",
      "Native SQL": "A reporting view of one specific MySQL schema.",
    },
  },
];

export const TAKEAWAYS: React.ReactNode[] = [
  <>
    <strong>Spring Data parses the name, not Hibernate.</strong> Hibernate only ever sees the finished query.
  </>,
  <>
    <strong>The name is a small grammar:</strong> a verb, <code>By</code>, properties joined by <code>And</code>/<code>Or</code> (And
    binds tighter), an operator suffix on each, then <code>OrderBy</code>.
  </>,
  <>
    <strong>A bad property fails the boot, not the request.</strong> That startup validation is the real payoff over a raw query string.
  </>,
  <>
    <strong>Mind the edges:</strong> <code>Like</code> needs your own <code>%</code>, <code>Containing</code> adds them,{" "}
    <code>findByX</code> returns whatever type you declared, and a derived <code>deleteBy</code> deletes row by row.
  </>,
  <>
    <strong>Stop at three conditions or a join.</strong> Past that, an <code>@Query</code> or a <code>Specification</code> reads better.
  </>,
];

export const PITFALLS: Pitfall[] = [
  {
    mistake: "Passing null to mean “don’t filter on this”",
    consequence:
      "Spring Data JPA turns a null argument into IS NULL, so findByStatus(null) returns only rows whose status is null, not every row. For optional filters use a Specification, Query by Example or an @Query with an explicit “:status is null or …” clause.",
  },
  {
    mistake: "Using findFirstBy or findTop3By without OrderBy",
    consequence:
      "A LIMIT with no ORDER BY returns whichever rows the database finds first, which can change after an insert, a vacuum or a new index. Always pair First/Top with OrderBy on a unique enough key.",
  },
  {
    mistake: "Returning Page when nobody shows a total",
    consequence:
      "A Page runs an extra count query for every page requested, which on a large table can cost more than the page itself. Return Slice for “load more” or infinite scroll: it only checks whether a next slice exists.",
  },
  {
    mistake: "Adding IgnoreCase to a lookup on an indexed column",
    consequence:
      "It compiles to UPPER(email) = UPPER(?), and on databases that compare case-sensitively, such as PostgreSQL, a plain index on email can’t serve that. Add an index on the same expression, or store a normalised (lowercased) copy and query that.",
  },
  {
    mistake: "Checking existence with countBy… > 0",
    consequence:
      "A count has to visit every matching row; existsBy… can stop at the first one. Use existsBy when the question is yes or no.",
  },
];

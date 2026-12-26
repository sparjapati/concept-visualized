/** Text and data for the JPA / Hibernate / Spring Data page, kept apart from its layout in page.tsx. */
import type { AnalogyItem } from "@/components/concept/analogy";
import type { DataTableRow } from "@/components/concept/data-table";
import type { DecisionRow } from "@/components/concept/decision-table";
import type { Pitfall } from "@/components/concept/pitfall-list";

const row = (key: string, ...cells: React.ReactNode[]): DataTableRow => ({ key, cells });

export const LAYERS: DataTableRow[] = [
  row("code", <strong key="s">Your code</strong>, <code key="c">userRepository.findByEmail(…)</code>, "States what you want, never how"),
  row("data", <strong key="s">Spring Data JPA</strong>, "Generated repository proxy", "Removes repository boilerplate; turns method names into queries"),
  row("jpa", <strong key="s">JPA</strong>, "A specification: annotations and interfaces", "Defines @Entity, @Id, EntityManager; does no work itself"),
  row("hib", <strong key="s">Hibernate</strong>, "The JPA implementation", "Manages entities, generates and orders the SQL"),
  row("pool", <strong key="s">HikariCP</strong>, "The connection pool", "Lends already-open connections, takes them back"),
  row("jdbc", <strong key="s">JDBC driver</strong>, <code key="c">mysql-connector-j</code>, "Speaks the database’s wire protocol"),
  row("db", <strong key="s">MySQL</strong>, "The database", "Executes SQL, stores the bytes"),
];

export const RESTAURANT_ANALOGY: AnalogyItem[] = [
  { analogy: "the kitchen and pantry", stands_for: "MySQL, where the data lives and gets executed on" },
  { analogy: "the standard order-ticket format any waiter can write and any kitchen reads", stands_for: "JDBC" },
  { analogy: "a fixed crew of runners with a pass to the kitchen door, returned after each order", stands_for: "HikariCP’s pooled connections" },
  { analogy: "the menu rulebook that defines what a dish, an order and a table look like", stands_for: "the JPA specification (@Entity, @Id, EntityManager)" },
  { analogy: "the chef who reads the rulebook and turns “1 Burger” into kitchen steps", stands_for: "Hibernate generating SQL" },
  { analogy: "the board pinned up for your table with everything already ordered", stands_for: "the persistence context, the first-level cache" },
  { analogy: "at the end of the meal the chef compares the board with what was first served and sends only the differences", stands_for: "dirty checking and the flush at commit" },
  { analogy: "the waiter who takes shorthand orders and already knows the ticket format", stands_for: "Spring Data JPA turning findByEmail into a query" },
];

export const SAVE_CODE = `@Entity
@Table(name = "users")   // "user" is a reserved word in several databases
class User(
    @Column(nullable = false) var email: String
) {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    var id: Long? = null
        protected set
}

interface UserRepository : JpaRepository<User, Long> {
    fun findByEmail(email: String): User?   // Spring Data derives the query from the name
}

userRepository.save(user)`;

export const CHAIN: React.ReactNode[] = [
  <>
    <strong>Spring Data JPA</strong> generated a proxy implementing <code>UserRepository</code> at startup; you never wrote{" "}
    <code>save()</code>’s body.
  </>,
  <>
    The proxy runs <code>SimpleJpaRepository.save</code>, itself <code>@Transactional</code>, so it starts a transaction if your service
    didn’t. A <code>null</code> id means new, so it calls <code>EntityManager.persist</code>; an entity that already has an id goes
    through <code>merge</code>, which first loads the row with a <code>SELECT</code>.
  </>,
  <>
    <strong>Hibernate</strong> reads the <code>@Entity</code>/<code>@Column</code> annotations and generates{" "}
    <code>insert into users (email) values (?)</code>. With <code>IDENTITY</code> it must run the INSERT now to learn the id; with a{" "}
    <code>SEQUENCE</code> it fetches the id first and queues the INSERT until the flush at commit.
  </>,
  <>
    Hibernate takes a connection from <strong>HikariCP</strong> (borrowed when the transaction begins, returned after commit) and hands
    the SQL and bound parameters to the <strong>JDBC</strong> driver, which speaks MySQL’s wire protocol.
  </>,
  <>
    <strong>MySQL</strong> executes it and returns the generated id, which flows back up and is set on <code>user.id</code>.
  </>,
];

export const KOTLIN_NOTE =
  "JPA needs a no-arg constructor and non-final classes, so a Kotlin entity needs the kotlin-jpa and kotlin-spring (allopen) compiler plugins, or explicit open and default arguments. The snippet omits that setup.";

export const CONTEXT_POINTS: React.ReactNode[] = [
  <>
    <strong>First-level cache.</strong> <code>findById(1)</code> twice in one session runs one SELECT; the second call returns the same
    managed instance. Only lookups by id (<code>em.find</code>) are served from it: a JPQL or Criteria query, which is what{" "}
    <code>findAll()</code> and every derived query run, always hits the database, then maps each row onto the instance already in the
    context.
  </>,
  <>
    <strong>Dirty checking.</strong> On load Hibernate keeps a snapshot of the entity’s fields. At flush it compares each managed entity
    with its snapshot and issues an UPDATE for any that differ. That’s why changing a managed entity inside a transaction persists{" "}
    <strong>without calling save()</strong>, and why changing one outside a transaction silently persists nothing.
  </>,
  <>
    <strong>Flush.</strong> Hibernate queues INSERT/UPDATE/DELETE and sends them at flush: before a query touching affected tables
    (<code>FlushModeType.AUTO</code>) and always at commit. A <code>readOnly = true</code> transaction skips the dirty check.
  </>,
  <>
    <strong>Lifetime.</strong> With <code>@Transactional</code> the session spans the transaction. Without it, each repository CRUD method
    (<code>findById</code>, <code>save</code>, <code>findAll</code>) gets its own short <code>@Transactional</code> from{" "}
    <code>SimpleJpaRepository</code>, and the session closes when it returns, leaving the entity <strong>detached</strong>. Derived query
    methods you declare yourself get no transaction unless you add one.
  </>,
  <>
    <strong>Open-in-view.</strong> <code>spring.jpa.open-in-view</code> is <strong>true by default</strong> (Spring Boot logs a warning at
    startup). The session then stays open for the whole web request, so lazy loading in a controller or view works, at the price of
    statements running in auto-commit and a connection borrowed per lazy load.
  </>,
];

export const POOL_POINTS: React.ReactNode[] = [
  <>
    JDBC connections are expensive to open, so Spring Boot puts <strong>HikariCP</strong> in front of the driver, with{" "}
    <code>maximumPoolSize = 10</code> by default.
  </>,
  <>
    A transaction <strong>borrows a connection when it begins and returns it after commit or rollback</strong>, whether or not it runs any
    SQL in between. A long <code>@Transactional</code> method (one that also calls a slow HTTP API, say) holds a connection the whole time.
  </>,
  <>
    When all 10 are lent out, the next caller waits up to <code>connectionTimeout</code> (30 s by default), then fails.
  </>,
];

export const LAZY_POINTS: React.ReactNode[] = [
  <>
    <strong>Lazy loading and <code>LazyInitializationException</code>.</strong> <code>@OneToMany</code> is lazy by default;{" "}
    <code>@ManyToOne</code> and <code>@OneToOne</code> are <strong>eager</strong> by default in JPA. Touching a lazy association after the
    session that could load it has closed throws.
  </>,
  <>
    <strong>N+1 queries.</strong> One query for the parent rows plus one per row to load a lazy association, usually from iterating a
    lazy collection. Fix it with <code>join fetch</code>, an <code>@EntityGraph</code>, or batch fetching (<code>@BatchSize</code> /{" "}
    <code>hibernate.default_batch_fetch_size</code>), which loads several collections per <code>IN (...)</code> query.
  </>,
  <>
    <strong><code>@Transactional</code>.</strong> A Spring-level boundary that decides how long the session stays open and how long a
    connection is held, which is <em>why</em> the two problems above happen where they do.
  </>,
];

export const SWAP_POINTS: React.ReactNode[] = [
  <>
    <strong>MySQL → PostgreSQL:</strong> change the JDBC driver and the datasource URL. Hibernate 6 detects the dialect from the
    connection, so you rarely set one by hand. Entities and repositories stay identical, apart from vendor-specific column types and native
    queries.
  </>,
  <>
    <strong>Hibernate → EclipseLink:</strong> change one dependency. The <code>@Entity</code>/<code>@Id</code> annotations are the JPA
    spec, so they stay identical: that is the point of JPA being a spec.
  </>,
  <>
    <strong>Spring Data JPA → plain JPA:</strong> you write <code>entityManager.find(User::class.java, id)</code> instead of{" "}
    <code>userRepository.findById(id)</code>. Same machinery underneath, more boilerplate at the call site.
  </>,
  <>
    You <strong>cannot</strong> swap out JPA itself while keeping Hibernate or Spring Data JPA: Hibernate implements it and Spring Data JPA
    is built on top of it, so neither is an alternative to it.
  </>,
];

export const CACHE_NOTE =
  "Hibernate also offers an optional second-level cache shared across sessions. It is off by default: you need a cache provider such as Ehcache or Caffeine via JCache, plus @Cacheable/@Cache on the entity. It is one instance of the application-level cache layer.";

export const DECIDE_OPTIONS = ["Spring Data repository", "Plain EntityManager", "JdbcTemplate / jOOQ"];

export const DECIDE_ROWS: DecisionRow[] = [
  {
    question: "Is the access pattern mostly CRUD plus a few simple lookups by field?",
    answers: {
      "Spring Data repository": "Yes: the generated repository covers it with no body.",
      "Plain EntityManager": "Overkill: you hand-write the find and persist calls the repository already generates.",
      "JdbcTemplate / jOOQ": "Overkill: you map rows to objects by hand.",
    },
    examples: {
      "Spring Data repository": "A “list and edit customers” admin screen.",
      "Plain EntityManager": "Ordering à la carte by walking to the kitchen yourself when the waiter already knows the menu.",
      "JdbcTemplate / jOOQ": "Counting stock with a clipboard when the till already tracks it.",
    },
  },
  {
    question: "Do you need dynamic or Criteria queries, EntityManager.unwrap, or fine control over flush and detach?",
    answers: {
      "Spring Data repository": "Possible via @Query, Specifications and custom fragments, but you add escape hatches.",
      "Plain EntityManager": "Best fit: you hold the EntityManager directly.",
      "JdbcTemplate / jOOQ": "Not applicable: there is no entity lifecycle at all.",
    },
    examples: {
      "Spring Data repository": "Asking the waiter for a standard dish with one substitution.",
      "Plain EntityManager": "Cooking at the chef’s own station.",
      "JdbcTemplate / jOOQ": "Skipping the chef and writing the kitchen ticket yourself.",
    },
  },
  {
    question: "Do you want the persistence context (dirty checking, identity map, lazy loading) working for you?",
    answers: {
      "Spring Data repository": "Yes: it is the same Hibernate session underneath.",
      "Plain EntityManager": "Yes, and you manage it explicitly.",
      "JdbcTemplate / jOOQ": "No: every call is an explicit SQL statement.",
    },
    examples: {
      "Spring Data repository": "The order board for your table does the bookkeeping.",
      "Plain EntityManager": "You pin and unpin the order board yourself.",
      "JdbcTemplate / jOOQ": "No board: every order is a fresh ticket.",
    },
  },
  {
    question: "Is it a heavy reporting query, a bulk update, or a hot path where you need exact SQL?",
    answers: {
      "Spring Data repository": "Poor fit beyond @Query(nativeQuery = true) and @Modifying.",
      "Plain EntityManager": "Native queries work, but you still go through the entity layer.",
      "JdbcTemplate / jOOQ": "Best fit: you write the SQL and keep full control.",
    },
    examples: {
      "Spring Data repository": "Asking the waiter for a banquet’s worth of one dish.",
      "Plain EntityManager": "The chef hand-batching a banquet.",
      "JdbcTemplate / jOOQ": "The kitchen prepping a banquet from its own recipe card.",
    },
  },
];

export const TAKEAWAYS: React.ReactNode[] = [
  <>
    <strong>The four names are layers, not rivals.</strong> JPA is a spec, Hibernate implements it, Spring Data JPA sits on top, and
    HikariCP and JDBC carry the SQL to MySQL.
  </>,
  <>
    <strong>The persistence context is the hidden layer.</strong> It answers lookups by id from memory, tracks changes, and writes them at
    flush, which is why changing a managed entity needs no save().
  </>,
  <>
    <strong>Transactions decide almost everything:</strong> how long the session lives, whether lazy loading works, whether a change is
    written, and how long a connection is held.
  </>,
  <>
    <strong>N+1 and <code>LazyInitializationException</code> are two faces of lazy loading.</strong> One is too many queries inside a
    session; the other is a query after the session is gone. Fetch what you need up front.
  </>,
  <>
    <strong>Mind the pool.</strong> A connection is held for the whole transaction, so slow work inside <code>@Transactional</code> caps
    your throughput at pool size ÷ hold time.
  </>,
];

export const PITFALLS: Pitfall[] = [
  {
    mistake: "Making an entity a Kotlin data class",
    consequence:
      "The generated equals and hashCode use every constructor property, so the hash changes once the id is assigned (an entity added to a HashSet before save can’t be found after it) and comparing entities can touch lazy associations. Use a plain class with equals on the id and a hashCode that doesn’t change.",
  },
  {
    mistake: "Expecting batched inserts with IDENTITY ids",
    consequence:
      "Hibernate has to run each INSERT immediately to learn its id, so its user guide says it turns JDBC insert batching off for entities with identity ids: saving 10,000 rows is 10,000 round trips. Use a SEQUENCE with an allocation size and set hibernate.jdbc.batch_size, which is off by default.",
  },
  {
    mistake: "Fixing LazyInitializationException with FetchType.EAGER",
    consequence:
      "The association is then loaded everywhere the entity is, including every query that never needed it, and a JPQL query loads it with an extra SELECT per row: N+1 moved, not fixed. Fetch what each use case needs with join fetch or an @EntityGraph.",
  },
  {
    mistake: "Combining join fetch of a collection with pagination",
    consequence:
      "SQL can’t limit parents when each one spans several joined rows, so Hibernate loads the whole result and pages it in memory, logging only a warning. Set hibernate.query.fail_on_pagination_over_collection_fetch=true to make it an error, and page the parent ids first, then fetch their children.",
  },
  {
    mistake: "Running a bulk @Modifying update and then reading the same entities",
    consequence:
      "The UPDATE goes straight to the database, while entities already in the persistence context keep their old values; change one of them afterwards and the flush writes its stale columns back over the bulk update (Hibernate updates every column unless the entity is @DynamicUpdate). Use @Modifying(clearAutomatically = true), or run bulk updates in their own transaction.",
  },
  {
    mistake: "Putting cascade = REMOVE (or ALL) on a @ManyToOne",
    consequence:
      "Deleting one order then deletes its customer, and everything that cascades from the customer, though other orders still point at it. Cascade from parent to children (@OneToMany), never from a child to a shared parent.",
  },
];

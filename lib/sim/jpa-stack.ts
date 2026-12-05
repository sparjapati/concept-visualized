/**
 * One repository call traced down the Spring Data JPA / Hibernate stack: which layer does what,
 * when the persistence context answers instead of the database, when a connection is borrowed,
 * which SQL really runs, and what breaks outside a transaction. Pure and deterministic.
 */

export type Lane = "service" | "proxy" | "em" | "hibernate" | "pool" | "db";

export const LANES: { id: Lane; label: string; sub: string }[] = [
  { id: "service", label: "Your service", sub: "@Service, @Transactional" },
  { id: "proxy", label: "Spring Data proxy", sub: "SimpleJpaRepository" },
  { id: "em", label: "EntityManager", sub: "persistence context" },
  { id: "hibernate", label: "Hibernate", sub: "SQL, flush, dirty check" },
  { id: "pool", label: "HikariCP + JDBC", sub: "pooled connection" },
  { id: "db", label: "MySQL", sub: "executes the SQL" },
];

export type Op = "find" | "save" | "merge" | "dirty" | "lazy";
export type Fix = "none" | "join-fetch" | "batch";
export type IdStrategy = "identity" | "sequence";

export const OPS: Op[] = ["find", "save", "merge", "dirty", "lazy"];

export type Config = {
  op: Op;
  /** The service method is `@Transactional`. */
  transactional: boolean;
  /** `spring.jpa.open-in-view`: one EntityManager for the whole web request (Spring Boot's default). */
  osiv: boolean;
  /** The entity (or, for `lazy`, its collections) is already in the persistence context. */
  cached: boolean;
  /** How many `Author` rows `findAll()` returns (`lazy` only). */
  authors: number;
  fix: Fix;
  idStrategy: IdStrategy;
};

export const MIN_AUTHORS = 1;
export const MAX_AUTHORS = 8;
/** `@BatchSize(size = 3)`: three collections per `IN (...)` query. */
export const BATCH_SIZE = 3;
/** HikariCP's default `maximumPoolSize`. */
export const DEFAULT_POOL_SIZE = 10;

export const DEFAULT_CONFIG: Config = {
  op: "find",
  transactional: true,
  osiv: false,
  cached: false,
  authors: 3,
  fix: "none",
  idStrategy: "identity",
};

export type CtxState = "managed" | "new" | "dirty" | "proxy" | "loaded" | "detached";
export type CtxEntry = { label: string; state: CtxState };
export type Tone = "primary" | "success" | "failure" | "side";

export type Frame = {
  lane: Lane;
  dir: "down" | "up" | "here";
  title: string;
  detail: string;
  sql?: string;
  tone: Tone;
  ctx: CtxEntry[];
  /** A session (persistence context) exists at this point. */
  sessionOpen: boolean;
  /** A JDBC connection is borrowed from the pool at this point. */
  connHeld: boolean;
};

export type Outcome = { kind: "ok" | "exception" | "lost"; title: string; detail: string };

export type Trace = {
  config: Config;
  frames: Frame[];
  sql: string[];
  outcome: Outcome;
  metrics: { sqlCount: number; connectionBorrows: number; connectionHeldFrames: number };
  notes: string[];
};

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(n)));

/** Drops the settings that have no effect for the chosen operation, and says which were dropped. */
export function normalise(config: Config): { config: Config; notes: string[] } {
  const notes: string[] = [];
  const c: Config = { ...config, authors: clamp(config.authors, MIN_AUTHORS, MAX_AUTHORS) };
  const shared = c.transactional || c.osiv;
  if (c.cached && c.op !== "save" && !shared) {
    c.cached = false;
    notes.push("“Already in the persistence context” has no effect here: without @Transactional or open-in-view, nothing keeps a context alive between calls.");
  }
  if (c.cached && c.op === "save") c.cached = false;
  if (c.op !== "lazy") c.fix = "none";
  if (c.op !== "save") c.idStrategy = "identity";
  return { config: c, notes };
}

const AUTHOR_SELECT = "select a1_0.id,a1_0.name from authors a1_0";
const USER_SELECT = "select u1_0.id,u1_0.email from users u1_0 where u1_0.id=?";
const BOOKS_SELECT = "select b1_0.author_id,b1_0.id,b1_0.title from books b1_0 where b1_0.author_id=?";
const BOOKS_BATCH = (n: number) => `select b1_0.author_id,b1_0.id,b1_0.title from books b1_0 where b1_0.author_id in (${Array(n).fill("?").join(",")})`;
const JOIN_FETCH = "select a1_0.id,a1_0.name,b1_0.author_id,b1_0.id,b1_0.title from authors a1_0 left join books b1_0 on a1_0.id=b1_0.author_id";

class Builder {
  frames: Frame[] = [];
  sql: string[] = [];
  ctx: CtxEntry[];
  session: boolean;
  conn = false;
  borrows = 0;

  constructor(initialCtx: CtxEntry[], session: boolean) {
    this.ctx = initialCtx;
    this.session = session;
  }

  push(lane: Lane, dir: Frame["dir"], title: string, detail: string, opts: { sql?: string; tone?: Tone } = {}) {
    if (opts.sql) this.sql.push(opts.sql);
    this.frames.push({
      lane,
      dir,
      title,
      detail,
      sql: opts.sql,
      tone: opts.tone ?? "primary",
      ctx: this.ctx.map((e) => ({ ...e })),
      sessionOpen: this.session,
      connHeld: this.conn,
    });
  }

  setCtx(entries: CtxEntry[]) {
    this.ctx = entries;
  }

  detachAll() {
    this.ctx = this.ctx.map((e) => (e.state === "proxy" ? e : { ...e, state: "detached" }));
  }
}

const authorsCtx = (n: number, books: "proxy" | "loaded" | "none"): CtxEntry[] => [
  { label: `Author ×${n}`, state: "managed" },
  ...(books === "none" ? [] : [{ label: books === "proxy" ? `books ×${n} (lazy)` : `books ×${n} (loaded)`, state: books } as CtxEntry]),
];

/** Builds the frames of one run: begin, the repository call(s), your code, commit. */
export function trace(input: Config): Trace {
  const { config: c, notes } = normalise(input);
  const userCtx: CtxEntry[] = c.cached ? [{ label: "User#1", state: "managed" }] : [];
  const initialCtx: CtxEntry[] = c.op === "lazy" ? (c.cached ? authorsCtx(c.authors, "loaded") : []) : userCtx;
  // With open-in-view the request's EntityManager already exists when the service is called.
  const b = new Builder(initialCtx, c.osiv);
  let pendingWrites: { sql: string; result: string; why: string }[] = [];

  // ---- the outer @Transactional boundary
  if (c.transactional) {
    b.push("service", "here", "@Transactional: begin", "Spring's proxy around your service starts a transaction through JpaTransactionManager.");
    b.session = true;
    b.push("em", "down", c.osiv ? "Reuses the request's EntityManager" : "Opens an EntityManager", c.osiv ? "Open-in-view already bound one to this request; the transaction joins it." : "A new persistence context, empty, scoped to this transaction.");
    b.conn = true;
    b.borrows += 1;
    b.push("pool", "down", "Borrows a connection", "HikariCP lends one of its pooled connections and Hibernate switches auto-commit off. It stays borrowed until commit, even if no SQL runs.");
  }

  const outer = c.transactional;
  const readOnlyHint = (ro: boolean) => (ro ? "readOnly = true" : "read-write");

  /** Opens the repository method's own transaction when the service has none. */
  function repoBegin(ro: boolean) {
    b.push("proxy", "down", outer ? "Joins your transaction" : "Starts its own transaction", outer ? `SimpleJpaRepository is @Transactional(${readOnlyHint(ro)}): it joins the one already running.` : `SimpleJpaRepository is @Transactional(${readOnlyHint(ro)}) and nothing is running, so it begins one just for this call.`);
    if (outer) return;
    if (!b.session) {
      b.session = true;
      b.push("em", "down", "Opens an EntityManager", "A fresh, empty persistence context lasting only for this call.");
    } else {
      b.push("em", "down", "Reuses the request's EntityManager", "Open-in-view bound it to the thread, so the call uses it instead of opening one.");
    }
    b.conn = true;
    b.borrows += 1;
    b.push("pool", "down", "Borrows a connection", "The transaction begins: HikariCP lends a connection.");
  }

  function repoCommit(ro: boolean) {
    if (outer) return;
    if (ro) {
      b.push("hibernate", "here", "Commit, no flush", "A read-only transaction skips the dirty check.", { tone: "success" });
    } else {
      flush(true);
    }
    b.conn = false;
    b.push("pool", "up", "Commits, returns the connection", "COMMIT is sent and the connection goes back to the pool.", { tone: "success" });
    if (!c.osiv) {
      b.session = false;
      b.detachAll();
      b.push("em", "up", "Closes the EntityManager", "The persistence context is gone: every entity it held is now detached.", { tone: "side" });
    } else {
      b.push("em", "here", "Keeps the EntityManager", "Open-in-view keeps the session for the rest of the request, so entities stay managed.", { tone: "side" });
    }
  }

  /** Runs one statement; borrows a connection for it when no transaction holds one. */
  function runSql(sql: string, result: string, why: string) {
    b.push("hibernate", "down", "Hibernate renders SQL", why, { sql });
    const own = !b.conn;
    if (own) {
      b.conn = true;
      b.borrows += 1;
    }
    b.push("pool", "down", own ? "Borrows a connection for one statement" : "JDBC runs it on the held connection", own ? "No transaction is open, so this statement runs in auto-commit on a connection lent just for it." : "PreparedStatement, bound parameters, over the transaction's connection.");
    b.push("db", "here", "MySQL executes", result, { tone: "success" });
    if (own) {
      b.conn = false;
      b.push("pool", "up", "Returns the connection", "Auto-commit finished the statement; the connection goes straight back to the pool.");
    }
  }

  /** Dirty checking and the queued writes, as at commit. */
  function flush(atCommit: boolean) {
    const pending = pendingWrites;
    b.push(
      "hibernate",
      "here",
      atCommit ? "Flush: dirty check, then writes" : "Flush",
      pending.length
        ? "Hibernate compares every managed entity with the snapshot taken when it was loaded, and queues a write for each that differs."
        : "Hibernate compares every managed entity with its load-time snapshot: nothing is pending, so no further write is sent.",
    );
    for (const w of pending) runSql(w.sql, w.result, w.why);
    pendingWrites = [];
    b.setCtx(b.ctx.map((e) => (e.state === "dirty" || e.state === "new" ? { label: e.label.replace(/ \(.*\)$/, ""), state: "managed" } : e)));
  }

  const returnToService = (what: string) => b.push("service", "up", "Back in your code", what, { tone: "success" });

  function loadUser(): void {
    b.push("service", "down", "userRepository.findById(1)", "A plain method call on the Spring Data proxy.");
    repoBegin(true);
    if (b.ctx.some((e) => e.label === "User#1" && e.state !== "detached")) {
      b.push("em", "here", "First-level cache hit", "em.find(User, 1) finds User#1 already managed in this persistence context: the same instance comes back, with no SQL and no database round trip.", { tone: "success" });
    } else {
      b.push("em", "down", "em.find(User, 1)", "Looks in the persistence context first: User#1 is not there.");
      runSql(USER_SELECT, "One row: id 1.", "A find by id becomes a select by primary key.");
      b.setCtx([{ label: "User#1", state: "managed" }]);
      b.push("hibernate", "up", "Hydrates the entity", "Builds the User, stores it in the persistence context and keeps a snapshot of its fields for later dirty checking.", { tone: "success" });
    }
    repoCommit(true);
    returnToService(b.session ? "A managed User." : "A detached User: the session that loaded it has closed.");
  }

  // ---- the operation
  switch (c.op) {
    case "find": {
      loadUser();
      break;
    }

    case "save": {
      b.push("service", "down", "userRepository.save(User(email))", "The entity is new: its id is null.");
      repoBegin(false);
      b.push("proxy", "here", "isNew? yes: em.persist(user)", "SimpleJpaRepository.save sees a null id and calls persist, not merge.");
      if (c.idStrategy === "identity") {
        b.setCtx([{ label: "User (new)", state: "managed" }]);
        runSql("insert into users (email) values (?)", "Row inserted; MySQL returns the generated id (AUTO_INCREMENT).", "IDENTITY: the id only exists after the insert, so Hibernate must run it right now, before commit.");
        b.setCtx([{ label: "User#1", state: "managed" }]);
        b.push("hibernate", "up", "Id assigned", "The generated key is set on user.id and the entity is now managed as User#1.", { tone: "success" });
      } else {
        runSql("select next_val from users_seq", "Returns the next id block (allocationSize 50, so this runs once per 50 inserts).", "SEQUENCE: the id comes from the database first, so the insert can wait.");
        b.setCtx([{ label: "User#1 (insert queued)", state: "new" }]);
        b.push("em", "here", "Insert queued, not run", "The entity is managed with its id, and its INSERT sits in Hibernate's action queue until the flush.", { tone: "side" });
        pendingWrites = [{ sql: "insert into users (email,id) values (?,?)", result: "Row inserted.", why: "The queued INSERT, sent at flush: IDENTITY would have sent it already." }];
      }
      repoCommit(false);
      returnToService("The same instance, now with an id.");
      break;
    }

    case "merge": {
      b.push("service", "down", "userRepository.save(User(id = 1, email = new))", "A detached object that already has an id, e.g. built from a request DTO.");
      repoBegin(false);
      b.push("proxy", "here", "isNew? no: em.merge(user)", "A non-null id means “existing”, so save calls merge: it must find the managed copy first.");
      if (c.cached && b.ctx.some((e) => e.label === "User#1")) {
        b.push("em", "here", "Finds User#1 in the context", "The managed copy is already there: no SELECT.", { tone: "success" });
      } else {
        b.push("em", "down", "em.find(User, 1) inside merge", "No managed copy yet, so merge has to load one.");
        runSql(USER_SELECT, "One row: id 1.", "The extra SELECT save() costs you whenever the id is already set.");
        b.setCtx([{ label: "User#1", state: "managed" }]);
      }
      b.setCtx([{ label: "User#1 (email changed)", state: "dirty" }]);
      b.push("em", "here", "Copies state onto the managed copy", "merge copies the detached object's fields onto the managed instance, which now differs from its snapshot. The argument itself stays detached.", { tone: "side" });
      pendingWrites = [{ sql: "update users set email=? where id=?", result: "1 row updated.", why: "Dirty checking found email changed against the snapshot." }];
      repoCommit(false);
      returnToService("The managed copy, not the object you passed in.");
      break;
    }

    case "dirty": {
      loadUser();
      const tracked = outer || c.osiv;
      b.setCtx(b.ctx.map((e) => (e.label === "User#1" ? { label: "User#1 (email changed)", state: tracked ? "dirty" : "detached" } : e)));
      b.push(
        "service",
        "here",
        'user.email = "new@example.com"',
        outer
          ? "A plain setter, and no save() anywhere. The entity is managed inside a running transaction, so Hibernate will notice."
          : c.osiv
            ? "A plain setter. The entity is still managed (open-in-view), but no transaction is running."
            : "A plain setter on a detached entity: nothing is tracking it any more.",
        { tone: "side" },
      );
      if (outer) {
        pendingWrites = [{ sql: "update users set email=? where id=?", result: "1 row updated.", why: "Dirty checking found email changed against the snapshot, so it writes without being asked." }];
      }
      break;
    }

    case "lazy": {
      const n = c.authors;
      b.push("service", "down", "authorRepository.findAll()", `Returns every author (${n} in this table).`);
      repoBegin(true);
      b.push("em", "down", "Runs a query, not em.find", c.cached ? "A query always runs its SQL, even though these authors are already in the persistence context." : "findAll is a Criteria query.");
      if (c.fix === "join-fetch") {
        runSql(JOIN_FETCH, `${n} authors with all their books in one result set.`, "`join fetch` (or an @EntityGraph) pulls the books into the same SELECT.");
        b.setCtx(authorsCtx(n, "loaded"));
      } else {
        runSql(AUTHOR_SELECT, `${n} row${n === 1 ? "" : "s"}.`, "Only the authors table: books is a lazy @OneToMany.");
        b.setCtx(c.cached ? authorsCtx(n, "loaded") : authorsCtx(n, "proxy"));
      }
      b.push("hibernate", "up", c.fix === "join-fetch" || c.cached ? "Hydrates authors and books" : "Hydrates authors; books stay proxies", c.fix === "join-fetch" || c.cached ? "Every collection is already initialised." : "Each author.books is an uninitialised PersistentBag: a placeholder that would load on first touch.", { tone: "success" });
      repoCommit(true);
      returnToService(b.session ? `${n} managed author${n === 1 ? "" : "s"}.` : `${n} detached author${n === 1 ? "" : "s"}, their collections still uninitialised.`);

      const initialised = c.fix === "join-fetch" || c.cached;
      if (initialised) {
        b.push("service", "here", `for (a in authors) a.books.size`, "Every collection is already loaded, so the loop touches no database.", { tone: "success" });
      } else if (!b.session) {
        b.push("em", "here", "LazyInitializationException", "failed to lazily initialize a collection of role 'Author.books': could not initialize proxy - no Session. The session that could load it closed when the repository method returned.", { tone: "failure" });
        b.setCtx(b.ctx.map((e) => (e.state === "proxy" ? { ...e, state: "detached" } : e)));
        return finish(c, b, notes, { kind: "exception", title: "LazyInitializationException", detail: "The first touch of a lazy collection found no open session. Only the authors query ran." });
      } else {
        const groups = c.fix === "batch" ? Math.ceil(n / BATCH_SIZE) : n;
        for (let i = 0; i < groups; i++) {
          const size = c.fix === "batch" ? Math.min(BATCH_SIZE, n - i * BATCH_SIZE) : 1;
          const label = c.fix === "batch" ? `authors ${i * BATCH_SIZE + 1} to ${i * BATCH_SIZE + size}` : `author ${i + 1}`;
          const sql = c.fix === "batch" ? BOOKS_BATCH(size) : BOOKS_SELECT;
          const own = !b.conn;
          if (own) {
            b.conn = true;
            b.borrows += 1;
          }
          b.push("hibernate", "down", `Lazy load: books of ${label}`, own ? "Touching the collection fires a SELECT. No transaction is open, so it borrows a connection in auto-commit for this one statement." : "Touching the collection fires a SELECT on the transaction's connection.", { sql, tone: "failure" });
          if (own) b.conn = false;
        }
        b.setCtx(authorsCtx(n, "loaded"));
        b.push("service", "here", "for (a in authors) a.books.size", c.fix === "batch" ? `Batch fetching loaded ${BATCH_SIZE} collections per query: ${groups} extra quer${groups === 1 ? "y" : "ies"} instead of ${n}.` : `One query per author: 1 + ${n} = ${n + 1} statements. This is N+1.`, { tone: c.fix === "batch" ? "side" : "failure" });
      }
      break;
    }
  }

  // ---- the outer commit
  if (outer) {
    if (c.op === "lazy") {
      pendingWrites = [];
    }
    b.push("service", "here", "Service method returns", "The transaction interceptor now commits.");
    flush(true);
    b.conn = false;
    b.push("pool", "up", "Commits, returns the connection", "COMMIT is sent and the connection goes back to the pool.", { tone: "success" });
    if (c.osiv) {
      b.push("em", "here", "Keeps the EntityManager", "Open-in-view keeps the session until the web request ends.", { tone: "side" });
    } else {
      b.session = false;
      b.detachAll();
      b.push("em", "up", "Closes the EntityManager", "The persistence context is gone.", { tone: "side" });
    }
  } else if (c.op === "dirty") {
    b.push("service", "here", "Service method returns", c.osiv ? "The session is still open, but no transaction ever ran, so nothing flushes. The session closes at the end of the request, unflushed." : "No session, no transaction: the change had nowhere to go.", { tone: "failure" });
  }

  const outcome: Outcome = (() => {
    if (c.op === "dirty") {
      return outer
        ? { kind: "ok", title: "Persisted without save()", detail: "The UPDATE was written at commit because dirty checking compared the entity with its snapshot." }
        : { kind: "lost", title: "The change was silently lost", detail: "The entity was no longer tracked in a transaction, so no UPDATE ever ran. Nothing failed." };
    }
    if (c.op === "lazy") {
      const extra = b.sql.length - 1;
      if (extra <= 0) return { kind: "ok", title: "One query", detail: `${b.sql.length} statement for ${c.authors} author${c.authors === 1 ? "" : "s"} and their books.` };
      return c.fix === "batch"
        ? { kind: "ok", title: "Fewer queries", detail: `${b.sql.length} statements: 1 for the authors plus ${extra} batched (${BATCH_SIZE} collections each).` }
        : { kind: "ok", title: c.authors === 1 ? "1 + 1 queries" : "N+1 queries", detail: `${b.sql.length} statements: 1 for the authors plus ${extra}, one per author.` };
    }
    if (c.op === "find") {
      return b.sql.length === 0 ? { kind: "ok", title: "No SQL at all", detail: "The persistence context answered from memory." } : { kind: "ok", title: "One SELECT", detail: "A cache miss goes to the database once." };
    }
    return { kind: "ok", title: `${b.sql.length} statement${b.sql.length === 1 ? "" : "s"}`, detail: c.op === "save" ? (c.idStrategy === "identity" ? "IDENTITY ran the INSERT immediately, inside the transaction." : "SEQUENCE fetched the id first and deferred the INSERT to the flush.") : "merge loaded the row, copied the changes on and wrote an UPDATE at the flush." };
  })();

  return finish(c, b, notes, outcome);
}

function finish(c: Config, b: Builder, notes: string[], outcome: Outcome): Trace {
  return {
    config: c,
    frames: b.frames,
    sql: b.sql,
    outcome,
    metrics: {
      sqlCount: b.sql.length,
      connectionBorrows: b.borrows,
      connectionHeldFrames: b.frames.filter((f) => f.connHeld).length,
    },
    notes,
  };
}

const cache = new Map<string, Trace>();
const keyOf = (c: Config) => `${c.op}|${c.transactional}|${c.osiv}|${c.cached}|${c.authors}|${c.fix}|${c.idStrategy}`;

/** The trace of a config, computed once per distinct config. */
export function traceOf(config: Config): Trace {
  const key = keyOf(config);
  let t = cache.get(key);
  if (!t) {
    t = trace(config);
    cache.set(key, t);
  }
  return t;
}

/** The scenarios the prose's "show me" buttons put the sim into. */
export const PRESETS = {
  cacheHit: { ...DEFAULT_CONFIG, op: "find", transactional: true, cached: true },
  dirtyTx: { ...DEFAULT_CONFIG, op: "dirty", transactional: true },
  dirtyLost: { ...DEFAULT_CONFIG, op: "dirty", transactional: false },
  lazyBoom: { ...DEFAULT_CONFIG, op: "lazy", transactional: false, osiv: false, authors: 3 },
  nPlusOne: { ...DEFAULT_CONFIG, op: "lazy", transactional: true, authors: 5 },
  joinFetch: { ...DEFAULT_CONFIG, op: "lazy", transactional: true, authors: 5, fix: "join-fetch" },
  identity: { ...DEFAULT_CONFIG, op: "save", transactional: true, idStrategy: "identity" },
  sequence: { ...DEFAULT_CONFIG, op: "save", transactional: true, idStrategy: "sequence" },
  merge: { ...DEFAULT_CONFIG, op: "merge", transactional: true },
} as const satisfies Record<string, Config>;

// ---- connection pool pressure

export type PoolPressure = {
  /** Requests per second the pool can serve if every one holds a connection for `holdMs`. */
  capacityPerSec: number;
  /** Arrival rate ÷ capacity: above 1 the queue grows without bound. */
  utilisation: number;
  /** Connections in use on average (Little's law: arrival rate × hold time). */
  inUse: number;
  state: "healthy" | "busy" | "saturated";
};

/** Little's law for a connection pool: how a transaction's connection-hold time sets its ceiling. */
export function poolPressure(poolSize: number, holdMs: number, arrivalsPerSec: number): PoolPressure {
  const size = Math.max(1, Math.floor(poolSize));
  const hold = Math.max(1, holdMs);
  const capacityPerSec = (size * 1000) / hold;
  const utilisation = arrivalsPerSec / capacityPerSec;
  const inUse = Math.min(size, (arrivalsPerSec * hold) / 1000);
  return { capacityPerSec, utilisation, inUse, state: utilisation >= 1 ? "saturated" : utilisation >= 0.7 ? "busy" : "healthy" };
}

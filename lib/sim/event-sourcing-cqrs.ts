/**
 * An event-sourced bank account: commands are decided against the state folded from the stream,
 * accepted ones append an event with the next version (optimistic concurrency on an expected
 * version), snapshots shorten the replay on load, and a projection (the CQRS read model) applies
 * the events after an adjustable lag or rebuilds itself from event 1. Pure functions; the UI
 * drives time through `advance`.
 */

export const ACCOUNT_ID = "42";
export const OWNER_NAMES = ["Asha", "Asha Rao"] as const;
/** Sim-clock milliseconds per event while a projection rebuilds from scratch (illustrative). */
export const REBUILD_MS = 150;

export type EventType = "AccountOpened" | "Deposited" | "Withdrawn" | "OwnerRenamed";

export type Client = "A" | "B";

export type DomainEvent = {
  /** Position in the stream, from 1. The stream's version is the version of its last event. */
  version: number;
  type: EventType;
  amount?: number;
  owner?: string;
  /** Sim time the event was appended. */
  at: number;
  /** Which client's command produced it. */
  by: Client;
};

export type AccountState = {
  exists: boolean;
  owner: string;
  balance: number;
  /** Version of the last event folded in; 0 for a stream with no events. */
  version: number;
};

export const EMPTY_ACCOUNT: AccountState = { exists: false, owner: "", balance: 0, version: 0 };

export type Command = { type: "deposit"; amount: number } | { type: "withdraw"; amount: number } | { type: "rename" };

export type Snapshot = { version: number; state: AccountState };

/** The read model's row: a denormalised view, shaped for the account screen. */
export type ReadModelView = { owner: string; balance: number; transactions: number };

export type Projection = {
  /** Version of the last event applied. */
  position: number;
  view: ReadModelView;
  rebuilding: boolean;
  /** Sim time accumulated towards the next event while rebuilding. */
  acc: number;
};

export type World = {
  streamId: string;
  events: DomainEvent[];
  snapshot: Snapshot | null;
  projection: Projection;
  /** Sim time; only moves while the projector runs. */
  now: number;
  /** The version client A's last accepted command wrote: the token for read-your-writes. */
  lastWrite: number | null;
  stats: {
    /** Events replayed by command handlers loading the aggregate. */
    aggregateReplayed: number;
    /** Events applied by the projection, rebuilds included. */
    projectionApplied: number;
    conflicts: number;
    rejected: number;
  };
};

export type LoadResult = { state: AccountState; replayed: number; fromSnapshot: number | null };

export type CommandResult =
  | { kind: "appended"; version: number; event: DomainEvent; replayed: number; fromSnapshot: number | null }
  | { kind: "rejected"; reason: string; replayed: number; fromSnapshot: number | null }
  | {
      kind: "conflict";
      expected: number;
      actual: number;
      /** The balance client B decided on, from the version it had loaded. */
      staleBalance: number;
      /** B reloads and decides again; set by `staleCommand`. */
      retry: Exclude<CommandResult, { kind: "conflict" }>;
    };

/** The evolve function: one event's effect on the state. Never rejects; events are facts. */
export function apply(state: AccountState, event: DomainEvent): AccountState {
  switch (event.type) {
    case "AccountOpened":
      return { exists: true, owner: event.owner ?? "", balance: 0, version: event.version };
    case "Deposited":
      return { ...state, balance: state.balance + (event.amount ?? 0), version: event.version };
    case "Withdrawn":
      return { ...state, balance: state.balance - (event.amount ?? 0), version: event.version };
    case "OwnerRenamed":
      return { ...state, owner: event.owner ?? state.owner, version: event.version };
  }
}

export function fold(events: readonly DomainEvent[], from: AccountState = EMPTY_ACCOUNT): AccountState {
  return events.reduce(apply, from);
}

/** Time travel: the state after the first `n` events. */
export function stateAt(events: readonly DomainEvent[], n: number): AccountState {
  return fold(events.slice(0, Math.max(0, n)));
}

type NewEvent = Pick<DomainEvent, "type" | "amount" | "owner">;

/** The decide function: business rules run against the current state; may refuse the command. */
export function decide(state: AccountState, command: Command): { ok: true; event: NewEvent } | { ok: false; reason: string } {
  if (!state.exists) return { ok: false, reason: "no such account" };
  switch (command.type) {
    case "deposit":
      return { ok: true, event: { type: "Deposited", amount: command.amount } };
    case "withdraw":
      return command.amount > state.balance
        ? { ok: false, reason: `insufficient funds: balance ${state.balance}, withdraw ${command.amount}` }
        : { ok: true, event: { type: "Withdrawn", amount: command.amount } };
    case "rename": {
      const owner = state.owner === OWNER_NAMES[0] ? OWNER_NAMES[1] : OWNER_NAMES[0];
      return { ok: true, event: { type: "OwnerRenamed", owner } };
    }
  }
}

function version(world: World): number {
  return world.events.length;
}

const EMPTY_VIEW: ReadModelView = { owner: "", balance: 0, transactions: 0 };

/** The projection's handler: how one event changes the read model's row. */
export function project(view: ReadModelView, event: DomainEvent): ReadModelView {
  switch (event.type) {
    case "AccountOpened":
      return { owner: event.owner ?? "", balance: 0, transactions: 0 };
    case "Deposited":
      return { ...view, balance: view.balance + (event.amount ?? 0), transactions: view.transactions + 1 };
    case "Withdrawn":
      return { ...view, balance: view.balance - (event.amount ?? 0), transactions: view.transactions + 1 };
    case "OwnerRenamed":
      return { ...view, owner: event.owner ?? view.owner };
  }
}

export function createWorld(): World {
  const events: DomainEvent[] = [
    { version: 1, type: "AccountOpened", owner: OWNER_NAMES[0], at: 0, by: "A" },
    { version: 2, type: "Deposited", amount: 100, at: 0, by: "A" },
  ];
  return {
    streamId: `account-${ACCOUNT_ID}`,
    events,
    snapshot: null,
    projection: { position: events.length, view: events.reduce(project, EMPTY_VIEW), rebuilding: false, acc: 0 },
    now: 0,
    lastWrite: null,
    stats: { aggregateReplayed: 0, projectionApplied: 0, conflicts: 0, rejected: 0 },
  };
}

/** Rehydrate: start from the latest snapshot if there is one, then replay the events after it. */
export function loadAggregate(world: World): LoadResult {
  const snap = world.snapshot;
  const from = snap ? snap.version : 0;
  const rest = world.events.slice(from);
  return { state: fold(rest, snap ? snap.state : EMPTY_ACCOUNT), replayed: rest.length, fromSnapshot: snap ? snap.version : null };
}

/**
 * Load, decide, append. With an `expectedVersion`, the append succeeds only if the stream is still
 * at that version, which is how an event store stops two writers deciding on the same state.
 */
export function handleCommand(
  world: World,
  command: Command,
  opts: { client?: Client; expectedVersion?: number } = {},
): { world: World; result: CommandResult } {
  const client = opts.client ?? "A";
  const load = loadAggregate(world);
  const loaded = { ...world, stats: { ...world.stats, aggregateReplayed: world.stats.aggregateReplayed + load.replayed } };
  const d = decide(load.state, command);
  if (!d.ok) {
    return {
      world: { ...loaded, stats: { ...loaded.stats, rejected: loaded.stats.rejected + 1 } },
      result: { kind: "rejected", reason: d.reason, replayed: load.replayed, fromSnapshot: load.fromSnapshot },
    };
  }
  const expected = opts.expectedVersion ?? load.state.version;
  const actual = version(world);
  if (expected !== actual) {
    return {
      world: { ...loaded, stats: { ...loaded.stats, conflicts: loaded.stats.conflicts + 1 } },
      result: {
        kind: "conflict",
        expected,
        actual,
        staleBalance: load.state.balance,
        retry: { kind: "rejected", reason: "not retried", replayed: 0, fromSnapshot: null },
      },
    };
  }
  const event: DomainEvent = { ...d.event, version: actual + 1, at: world.now, by: client };
  return {
    world: { ...loaded, events: [...world.events, event], lastWrite: client === "A" ? event.version : world.lastWrite },
    result: { kind: "appended", version: event.version, event, replayed: load.replayed, fromSnapshot: load.fromSnapshot },
  };
}

/**
 * Client B loaded the account one event ago (at version − 1) and decides on that stale state. Its
 * append carries the version it loaded, so the store rejects it; B then reloads and decides again.
 */
export function staleCommand(world: World, command: Command): { world: World; result: CommandResult } {
  const loadedAt = Math.max(1, version(world) - 1);
  const stale = stateAt(world.events, loadedAt);
  const d = decide(stale, command);
  const counted = { ...world, stats: { ...world.stats, aggregateReplayed: world.stats.aggregateReplayed + loadedAt } };
  if (!d.ok) {
    return {
      world: { ...counted, stats: { ...counted.stats, rejected: counted.stats.rejected + 1 } },
      result: { kind: "rejected", reason: `B’s own view (v${loadedAt}) already fails: ${d.reason}`, replayed: loadedAt, fromSnapshot: null },
    };
  }
  const actual = version(world);
  if (loadedAt === actual) {
    // Nothing moved since B loaded (only possible with one event): the append just succeeds.
    return handleCommand(world, command, { client: "B", expectedVersion: loadedAt });
  }
  const conflicted = { ...counted, stats: { ...counted.stats, conflicts: counted.stats.conflicts + 1 } };
  const retry = handleCommand(conflicted, command, { client: "B" });
  if (retry.result.kind === "conflict") throw new Error("a fresh load cannot conflict");
  return {
    world: retry.world,
    result: { kind: "conflict", expected: loadedAt, actual, staleBalance: stale.balance, retry: retry.result },
  };
}

export function takeSnapshot(world: World): World {
  const state = loadAggregate(world).state;
  return { ...world, snapshot: { version: state.version, state } };
}

/** Drop the read model and replay the stream from event 1 into it. */
export function startRebuild(world: World): World {
  return { ...world, projection: { position: 0, view: EMPTY_VIEW, rebuilding: true, acc: 0 } };
}

function applyNext(world: World): World {
  const p = world.projection;
  const event = world.events[p.position];
  const position = p.position + 1;
  return {
    ...world,
    projection: { ...p, position, view: project(p.view, event), rebuilding: p.rebuilding && position < world.events.length },
    stats: { ...world.stats, projectionApplied: world.stats.projectionApplied + 1 },
  };
}

/**
 * Moves sim time on by `dtMs` while the projector runs. Live, the projector applies each event
 * `lagMs` after it was appended, in order; rebuilding, it replays one event per `REBUILD_MS`.
 */
export function advance(world: World, dtMs: number, opts: { lagMs: number; running: boolean }): World {
  if (!opts.running) return world;
  const dt = Math.max(0, dtMs);
  let w: World = { ...world, now: world.now + dt };
  if (w.projection.rebuilding) {
    let acc = w.projection.acc + dt;
    while (acc >= REBUILD_MS && w.projection.position < w.events.length) {
      acc -= REBUILD_MS;
      w = applyNext(w);
    }
    return { ...w, projection: { ...w.projection, acc: w.projection.rebuilding ? acc : 0 } };
  }
  while (w.projection.position < w.events.length && w.events[w.projection.position].at + opts.lagMs <= w.now) {
    w = applyNext(w);
  }
  return w;
}

/** Whether the projector has anything left to do (the UI's clock runs only then). */
export function projectorBusy(world: World): boolean {
  return world.projection.position < world.events.length;
}

export function readModelView(world: World): ReadModelView {
  return world.projection.view;
}

export type ProjectionStatus =
  | { kind: "fresh" }
  | { kind: "stale"; behind: number }
  | { kind: "waiting"; forVersion: number; behind: number }
  | { kind: "rebuilding"; done: number; total: number };

/**
 * What a query against the read model returns. With read-your-writes on, the UI holds its query
 * until the projection has reached the version its own last write returned.
 */
export function projectionStatus(world: World, readYourWrites: boolean): ProjectionStatus {
  const p = world.projection;
  const total = world.events.length;
  if (p.rebuilding) return { kind: "rebuilding", done: p.position, total };
  const behind = total - p.position;
  if (readYourWrites && world.lastWrite !== null && p.position < world.lastWrite) {
    return { kind: "waiting", forVersion: world.lastWrite, behind };
  }
  return behind > 0 ? { kind: "stale", behind } : { kind: "fresh" };
}

/** Sim milliseconds until the projector applies its next event (live mode), or null. */
export function nextApplyIn(world: World, lagMs: number): number | null {
  if (world.projection.rebuilding || !projectorBusy(world)) return null;
  return Math.max(0, world.events[world.projection.position].at + lagMs - world.now);
}

import {
  RESOURCES,
  clearCache,
  deploy,
  emptyWorld,
  handleRequest,
  type Hop,
  type Network,
  type Outcome,
  type PwaWorld,
  type Resource,
  type StrategyId,
} from "@/lib/sim/pwa";

/** How many past requests the log keeps. */
export const LOG_SIZE = 3;

/** Animation milliseconds (sim clock) a hop takes on screen; not the hop's modelled latency. */
export function hopAnimMs(hop: Hop, network: Network): number {
  if (hop.to === "cache") return hop.kind === "write" ? 350 : 450;
  if (!hop.ok) return 600;
  return network === "slow" ? 2400 : 800;
}

export type TimedHop = { hop: Hop; start: number; end: number };

/** Each hop's start and end on the animation timeline, one after another. */
export function timeline(outcome: Outcome): TimedHop[] {
  let t = 0;
  return outcome.hops.map((hop) => {
    const d = hopAnimMs(hop, outcome.network);
    const timed = { hop, start: t, end: t + d };
    t += d;
    return timed;
  });
}

export const timelineEnd = (outcome: Outcome) => {
  const t = timeline(outcome);
  return t.length === 0 ? 0 : t[t.length - 1].end;
};

export type Prep = "empty" | "cached" | "cached-then-deploy";

export type PwaState = {
  world: PwaWorld;
  strategy: StrategyId;
  network: Network;
  /** Newest first. */
  log: Outcome[];
  /** The request being animated, and how far into its timeline (sim-clock ms) it is. */
  anim: { outcome: Outcome; elapsedMs: number } | null;
};

export type PwaAction =
  | { type: "strategy"; strategy: StrategyId }
  | { type: "network"; network: Network }
  | { type: "request"; resource: Resource }
  | { type: "deploy" }
  | { type: "clear" }
  | { type: "reset" }
  | { type: "tick"; dtMs: number }
  /** Jump the running animation to its end. */
  | { type: "settle" }
  /** A prose "show me": set up the cache, pick a strategy and network, and fire one request. */
  | { type: "demo"; strategy: StrategyId; network: Network; prep: Prep; resource: Resource };

export const initialPwaState = (): PwaState => ({
  world: emptyWorld(),
  strategy: "network-first",
  network: "online",
  log: [],
  anim: null,
});

/** A world where an online visit has stored v1 of everything (and, optionally, the server has since moved to v2). */
export function preparedWorld(prep: Prep): PwaWorld {
  if (prep === "empty") return emptyWorld();
  let world = emptyWorld();
  for (const r of RESOURCES) world = handleRequest(world, r, "network-first", "online").world;
  return prep === "cached-then-deploy" ? deploy(world) : world;
}

function fire(state: PwaState, resource: Resource): PwaState {
  const { world, outcome } = handleRequest(state.world, resource, state.strategy, state.network);
  return {
    ...state,
    world,
    log: [outcome, ...state.log].slice(0, LOG_SIZE),
    anim: { outcome, elapsedMs: 0 },
  };
}

export function pwaReducer(state: PwaState, action: PwaAction): PwaState {
  switch (action.type) {
    case "strategy":
      return { ...state, strategy: action.strategy };
    case "network":
      return { ...state, network: action.network };
    case "request":
      return fire(state, action.resource);
    case "deploy":
      return { ...state, world: deploy(state.world) };
    case "clear":
      return { ...state, world: clearCache(state.world) };
    case "reset":
      return { ...initialPwaState(), strategy: state.strategy, network: state.network };
    case "tick": {
      if (!state.anim) return state;
      const elapsedMs = state.anim.elapsedMs + Math.max(action.dtMs, 0);
      if (elapsedMs >= timelineEnd(state.anim.outcome)) return { ...state, anim: null };
      return { ...state, anim: { ...state.anim, elapsedMs } };
    }
    case "settle":
      return { ...state, anim: null };
    case "demo": {
      const prepared: PwaState = {
        ...state,
        world: preparedWorld(action.prep),
        strategy: action.strategy,
        network: action.network,
        log: [],
        anim: null,
      };
      return fire(prepared, action.resource);
    }
  }
}

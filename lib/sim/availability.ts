export type Config = {
  mode: "single" | "passive" | "active";
  fault: "none" | "node" | "zone" | "database";
  split: boolean;
  time: number;
  load: number;
  degrade: boolean;
};
export const initial: Config = { mode: "active", fault: "none", split: true, time: 0, load: 400, degrade: false };
const scenarios = {
  healthy: {},
  failure: { fault: "node" },
  standby: { mode: "passive", fault: "node", time: 4 },
  zone: { fault: "zone", split: false, time: 12 },
  database: { fault: "database", time: 12 },
  peak: { fault: "zone", load: 800, time: 12 },
} as const;
export type Scenario = keyof typeof scenarios;
export function preset(name: Scenario): Config {
  return { ...initial, ...scenarios[name] };
}
export function update(s: Config, action: Partial<Config> | { preset: Scenario }): Config {
  return "preset" in action ? preset(action.preset) : { ...s, ...action };
}

export const detect = 4;
export const promote = 6;
function snapshot(s: Config, t: number) {
  const failedA = s.fault === "node" || s.fault === "zone";
  const failedB = s.fault === "zone" && !s.split;
  const reroute = failedA && t >= detect;
  const promoted = reroute && t >= detect + promote;
  const a = reroute ? 0 : s.mode === "active" ? s.load / 2 : s.load;
  const b = s.mode === "active" ? s.load - a : s.mode === "passive" && promoted ? s.load : 0;
  const nodes = [a, b].map((incoming, i) => {
    const down = i ? failedB : failedA;
    const offline = down || s.fault === "database";
    const reduced = !offline && s.degrade && incoming > 500;
    const served = offline ? 0 : Math.min(incoming, reduced ? 800 : 500);
    return { incoming, down, served, reduced };
  });
  const served = nodes[0].served + nodes[1].served;
  const reduced = nodes.reduce((sum, n) => sum + (n.reduced ? n.served : 0), 0);
  return { nodes, served, reduced };
}

export function evaluate(s: Config) {
  // The model changes routing only at detection and at standby promotion.
  const cuts = [0, detect, detect + promote].filter(t => t < s.time);
  const lost = cuts.reduce((sum, t, i) =>
    sum + ((cuts[i + 1] ?? s.time) - t) * (s.load - snapshot(s, t).served), 0);
  return { ...snapshot(s, s.time), lost };
}

export function budget(target: number, failedPercent: number, seconds: number) {
  const allowed = 30 * 86400 * (1 - target / 100);
  const equivalent = seconds * failedPercent / 100;
  return { allowed, equivalent, used: equivalent / allowed * 100 };
}

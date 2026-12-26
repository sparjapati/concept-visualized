export function capacity(hosts: number, size: number, limit: number, loseHost: boolean) {
  return Math.min((hosts - Number(loseHost)) * size * 200, limit);
}

export type Scaling = {
  policy: "fixed" | "reactive" | "predictive";
  startup: number;
  hold: number;
  limit: number;
  surprise: boolean;
};
export const defaults: Scaling = { policy: "reactive", startup: 20, hold: 30, limit: 1600, surprise: false };
const expected = [300, 300, 300, 300, 900, 900, 900, 900, 300, 300, 900, 900, 900, 300, 300, 300, 300, 300, 300, 300];
export const tick = 10;

export function simulate(config: Scaling) {
  let ready = 2;
  let lowSince: number | undefined;
  let arrivals: number[] = [];
  let missed = 0;
  let instanceSeconds = 0;
  const frames = expected.map((base, index) => {
    const time = index * tick;
    const demand = config.surprise && index >= 6 && index < 8 ? 1500 : base;
    // Predictive scaling adds a floor based on the busiest forecast interval before new hosts could arrive.
    const forecast = Math.max(...expected.slice(index, index + config.startup / tick + 1));
    const signal = config.policy === "predictive" ? Math.max(demand, forecast) : demand;
    const target = config.policy === "fixed" ? 2 : Math.min(8, Math.max(2, Math.ceil(signal / 150)));
    const add = Math.max(0, target - ready - arrivals.length);
    for (let i = 0; i < add; i++) arrivals.push(time + config.startup);
    ready += arrivals.filter(at => at <= time).length;
    arrivals = arrivals.filter(at => at > time);
    if (target < ready) {
      lowSince ??= time;
      if (time - lowSince >= config.hold) ready = target;
    } else {
      lowSince = undefined;
    }
    const available = capacity(ready, 1, config.limit, false);
    const served = Math.min(demand, available);
    missed += (demand - served) * tick;
    instanceSeconds += (ready + arrivals.length) * tick;
    return { time, demand, ready, target, pending: arrivals.length, available, served };
  });
  return { frames, missed, instanceSeconds };
}

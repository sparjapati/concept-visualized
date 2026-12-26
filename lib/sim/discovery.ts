export type Discovery = {
  strategy: "poll" | "watch";
  poll: number;
  lease: number;
  outage: boolean;
  second: number;
};
export const initial: Discovery = { strategy: "poll", poll: 10, lease: 6, outage: false, second: 6 };

export function replay(s: Discovery) {
  let routes = ["A", "B"];
  let failed = 0;
  return Array.from({ length: 31 }, (_, time) => {
    const live = ["A", ...(time === 0 ? ["B"] : []), ...(time >= 4 ? ["C"] : [])];
    const registry = ["A", ...(time < s.lease ? ["B"] : []), ...(time >= 4 ? ["C"] : [])];
    const isolated = s.outage && time >= 1 && time < 16;
    if (!isolated && (s.strategy === "watch" || time % s.poll === 0)) routes = registry;
    const errors = routes.filter(id => !live.includes(id)).length * 12 / routes.length;
    failed += errors;
    return { live, registry, routes, isolated, errors, failed };
  });
}

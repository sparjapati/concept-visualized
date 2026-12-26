export type Pressure = { policy: "pause" | "shed" | "buffer"; slots: number; slow: boolean; second: number };
export const initial: Pressure = { policy: "shed", slots: 40, slow: false, second: 5 };

export function simulate(s: Pressure) {
  let queue = 0, upstream = 0, totalRejected = 0, totalProcessed = 0, totalOffered = 0;
  return Array.from({ length: 41 }, (_, time) => {
    const offered = time >= 5 && time < 10 ? 80 : 10;
    const rate = s.slow && time >= 5 && time < 15 ? 10 : 20;
    const available = upstream + offered;
    const admitted = s.policy === "buffer" ? available : Math.min(available, rate + s.slots - queue);
    const rejected = s.policy === "shed" ? available - admitted : 0;
    upstream = available - admitted - rejected;
    const processed = Math.min(queue + admitted, rate);
    queue += admitted - processed;
    totalOffered += offered;
    totalProcessed += processed;
    totalRejected += rejected;
    return { offered, rate, admitted, processed, queue, rejected, upstream, totalRejected, totalProcessed, totalOffered };
  });
}

export const jobsPerWorker = 10;

// Sample at minute boundaries. Retire idle capacity between batches, newest requests first.
export function simulateQueue(limit: number, delay: number, drain: number) {
  let readyAt = [0, 0];
  let queued = 0;
  return Array.from({ length: 16 }, (_, minute) => {
    const arrivals = minute >= 2 && minute < 6 ? 80 : 20;
    const backlog = queued;
    const requested = Math.ceil((arrivals + backlog / drain) / jobsPerWorker);
    const target = Math.min(limit, requested);
    readyAt = readyAt.slice(0, target);
    while (readyAt.length < target) readyAt.push(minute + delay);
    const ready = readyAt.filter(t => t <= minute).length;
    const processed = Math.min(backlog + arrivals, ready * jobsPerWorker);
    queued = backlog + arrivals - processed;
    return { minute: minute + 1, arrivals, backlog, requested, target, ready, processed, queued };
  });
}

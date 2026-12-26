import { expect, it } from "vitest";
import { initial, simulate } from "@/lib/sim/backpressure";

it("bounds backlog and rejects the excess", () => {
  const rows = simulate(initial);
  expect(rows[5]).toMatchObject({ queue: 40, rejected: 20, processed: 20 });
  expect(rows[6].rejected).toBe(60);
  expect(rows[13].queue).toBe(0);
});
it("keeps waiting work upstream with backpressure", () => {
  const rows = simulate({ ...initial, policy: "pause" });
  expect(rows[5].upstream).toBe(20);
  expect(rows[10].totalRejected).toBe(0);
});
it("conserves work under each policy, including when the consumer slows down", () => {
  for (const policy of ["pause", "shed", "buffer"] as const) {
    for (const r of simulate({ ...initial, policy, slow: true })) {
      expect(r.totalProcessed + r.upstream + r.queue + r.totalRejected).toBe(r.totalOffered);
    }
  }
});
it("can reject immediately without a waiting room", () => {
  expect(simulate({ ...initial, slots: 0 })[5].rejected).toBe(60);
});

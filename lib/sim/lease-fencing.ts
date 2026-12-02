/**
 * One outbox row (row 7) claimed under a lease with a fencing token (`claim_token`), and a
 * publisher A that stops responding after claiming it: it either crashes, or pauses (a 40 s GC
 * pause) and later wakes up still believing it holds the claim. Times are the database clock's
 * `now()`, in seconds.
 *
 * The lease bounds how long A blocks progress: once `lease_until` passes, publisher B re-claims the
 * row with a higher token and publishes it. The fencing check (`WHERE claimed_by = me AND
 * claim_token = myToken`) keeps a woken-up A out of the database, but nothing stops A's late send to
 * Kafka, which knows nothing of the token. Without fencing, A's late write lands on B's row.
 *
 * `leaseScenario(config)` returns every frame, start to end. Pure.
 */

export type StalledHow = "crash" | "pause";
export type LateSend = "acked" | "fails";
export type LeaseConfig = {
  /** What happens to A right after it claims row 7. */
  worker: StalledHow;
  /** Whether the final writes check `claimed_by` and `claim_token`. */
  fencing: boolean;
  /** A's publish once it wakes from a pause: the broker acks it, or it errors. */
  lateSend: LateSend;
};

export const LEASE_SECONDS = 30;
export const PAUSE_SECONDS = 40;
export const ROW_ID = 7;

export type LeaseRow = {
  status: "PENDING" | "PROCESSING" | "PUBLISHED";
  claimedBy: string | null;
  claimToken: number;
  leaseUntil: number | null;
  attempts: number;
  publishedBy: string | null;
};

export type PublisherState = "idle" | "claimed" | "paused" | "crashed" | "woke" | "done" | "fenced" | "overwrote";
export type PublisherView = { state: PublisherState; token: number | null };

export type LeaseTone = "primary" | "success" | "failure" | "side" | "muted";
export type LeaseLine = { who: string; text: string; tone: LeaseTone };

export type LeaseFrame = {
  now: number;
  row: LeaseRow;
  publishers: { A: PublisherView; B: PublisherView };
  /** Each Kafka send of row 7, by publisher. */
  kafka: string[];
  line: LeaseLine | null;
  caption: string;
};

export function leaseExpired(f: LeaseFrame): boolean {
  return f.row.status === "PROCESSING" && f.row.leaseUntil !== null && f.row.leaseUntil < f.now;
}

export function kafkaSends(f: LeaseFrame): string[] {
  return f.kafka;
}

export function describeLeaseLine(line: LeaseLine): string {
  return `${line.who}: ${line.text}`;
}

type Change = {
  now?: number;
  row?: Partial<LeaseRow>;
  A?: Partial<PublisherView>;
  B?: Partial<PublisherView>;
  send?: string;
  line: LeaseLine;
  caption: string;
};

export function leaseScenario(config: LeaseConfig): LeaseFrame[] {
  const first: LeaseFrame = {
    now: 0,
    row: { status: "PENDING", claimedBy: null, claimToken: 0, leaseUntil: null, attempts: 0, publishedBy: null },
    publishers: { A: { state: "idle", token: null }, B: { state: "idle", token: null } },
    kafka: [],
    line: null,
    caption: "Row 7 of the outbox is PENDING. Publishers A and B both poll for work.",
  };
  const frames = [first];
  const push = (c: Change) => {
    const prev = frames[frames.length - 1];
    frames.push({
      now: c.now ?? prev.now,
      row: { ...prev.row, ...c.row },
      publishers: { A: { ...prev.publishers.A, ...c.A }, B: { ...prev.publishers.B, ...c.B } },
      kafka: c.send ? [...prev.kafka, c.send] : prev.kafka,
      line: c.line,
      caption: c.caption,
    });
  };

  push({
    row: { status: "PROCESSING", claimedBy: "A", claimToken: 1, leaseUntil: LEASE_SECONDS },
    A: { state: "claimed", token: 1 },
    line: { who: "A", text: `claims row 7: token 1, lease_until ${LEASE_SECONDS} s`, tone: "primary" },
    caption: `A claims row 7: status PROCESSING, claimed_by A, claim_token 1, and a lease until ${LEASE_SECONDS} s on the database’s clock.`,
  });

  const stalledAt = LEASE_SECONDS + 1;
  push(
    config.worker === "crash"
      ? {
          now: stalledAt,
          A: { state: "crashed" },
          line: { who: "A", text: "crashes (pod killed); lease runs out", tone: "failure" },
          caption: "A is killed. Without an expiry its row would stay PROCESSING forever, since nobody else touches it. The lease runs out instead.",
        }
      : {
          now: stalledAt,
          A: { state: "paused" },
          line: { who: "A", text: `${PAUSE_SECONDS} s GC pause; lease expires at ${LEASE_SECONDS} s`, tone: "side" },
          caption: `A freezes in a ${PAUSE_SECONDS} s GC pause. It hasn’t crashed and will wake up, but its lease expires at ${LEASE_SECONDS} s.`,
        },
  );

  push({
    row: { claimedBy: "B", claimToken: 2, leaseUntil: stalledAt + LEASE_SECONDS },
    B: { state: "claimed", token: 2 },
    line: { who: "B", text: "lease expired: re-claims row 7, token 2", tone: "primary" },
    caption: "B’s claim query also picks up expired claims (PROCESSING and lease_until < now()). It takes row 7 with token 2.",
  });

  push({
    now: stalledAt + 1,
    send: "B",
    line: { who: "B", text: "publishes row 7; Kafka acks", tone: "success" },
    caption: "B publishes row 7 and the broker acknowledges it.",
  });

  push({
    row: { status: "PUBLISHED", publishedBy: "B" },
    B: { state: "done" },
    line: {
      who: "B",
      text: config.fencing ? "PUBLISHED where token=2: 1 row" : "PUBLISHED where id=7: 1 row",
      tone: "success",
    },
    caption: "B records the publish. Its claim is the current one, so its update matches.",
  });

  if (config.worker === "crash") {
    frames[frames.length - 1] = {
      ...frames[frames.length - 1],
      caption:
        "B records the publish. Crash recovered: the lease expired and the claim query picked the row up again, with no coordinator and no manual step. Published once.",
    };
    return frames;
  }

  push({
    now: PAUSE_SECONDS + 1,
    A: { state: "woke" },
    line: { who: "A", text: "wakes; still thinks it owns row 7", tone: "side" },
    caption: "A wakes up. Nothing told it the lease expired: from its point of view it still holds row 7 with token 1.",
  });

  if (config.lateSend === "acked") {
    push({
      send: "A",
      line: { who: "A", text: "publishes row 7 again: DUPLICATE", tone: "failure" },
      caption: "A publishes row 7. Kafka knows nothing about claim_token and accepts it: a duplicate. Fencing can’t stop this.",
    });
    push(
      config.fencing
        ? {
            A: { state: "fenced" },
            line: { who: "A", text: "PUBLISHED where token=1: 0 rows, fenced", tone: "success" },
            caption:
              "A’s update checks claimed_by = A AND claim_token = 1, which no longer matches: 0 rows. Fenced out of the database, but the duplicate on Kafka stands; the consumer’s inbox has to absorb it.",
          }
        : {
            row: { claimedBy: "A", publishedBy: "A" },
            A: { state: "overwrote" },
            line: { who: "A", text: "PUBLISHED where id=7: overwrites B’s row", tone: "failure" },
            caption:
              "With no ownership check, A’s update matches and overwrites B’s record of the publish. And the duplicate on Kafka is there either way.",
          },
    );
    return frames;
  }

  push({
    line: { who: "A", text: "publish fails (broker error)", tone: "side" },
    caption: "A’s late publish errors. Its error path wants to put row 7 back to PENDING for a retry.",
  });

  if (config.fencing) {
    push({
      A: { state: "fenced" },
      line: { who: "A", text: "back to PENDING where token=1: 0 rows", tone: "success" },
      caption:
        "The retry update checks claimed_by = A AND claim_token = 1: 0 rows. A can’t reset B’s row or bump its attempts. Row 7 stays PUBLISHED, published once.",
    });
    return frames;
  }

  push({
    row: { status: "PENDING", claimedBy: null, leaseUntil: null, attempts: 1 },
    A: { state: "overwrote" },
    line: { who: "A", text: "PENDING, attempts+1 where id=7: 1 row", tone: "failure" },
    caption: "With no ownership check, A resets B’s already-published row to PENDING and bumps its attempt counter.",
  });

  push({
    now: PAUSE_SECONDS + 2,
    row: { status: "PUBLISHED", claimedBy: "B", claimToken: 3, publishedBy: "B" },
    B: { state: "done", token: 3 },
    send: "B",
    line: { who: "B", text: "re-claims (token 3), publishes it again", tone: "failure" },
    caption: "The next poll finds row 7 PENDING and publishes it a second time.",
  });
  return frames;
}

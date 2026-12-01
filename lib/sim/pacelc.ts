/**
 * PACELC's "else" branch: on a healthy network, consistency costs a wait for other replicas'
 * acknowledgements (EC), while acknowledging locally is fast but leaves replicas behind (EL).
 * Also how a node decides a partition happened at all: a reply that misses its timeout.
 */

export type ElseChoice = "EC" | "EL";

export type NetworkPath = { id: string; label: string; rttLabel: string; rttMs: number };

/** Typical round trips; `rttMs` is the figure the visual computes with. */
export const NETWORK_PATHS: NetworkPath[] = [
  { id: "same-az", label: "Same availability zone", rttLabel: "~0.5 ms", rttMs: 0.5 },
  { id: "cross-az", label: "Cross-AZ, same region", rttLabel: "~1–2 ms", rttMs: 1.5 },
  { id: "mumbai-singapore", label: "Mumbai ↔ Singapore", rttLabel: "~60 ms", rttMs: 60 },
  { id: "mumbai-virginia", label: "Mumbai ↔ Virginia", rttLabel: "~200 ms", rttMs: 200 },
];

/** Committing on the local replica alone: "completes in a millisecond". */
export const LOCAL_COMMIT_MS = 1;

/**
 * Time until a write is acknowledged. `acksNeeded` counts the local replica; EC waits for the
 * slowest of the nearest `acksNeeded - 1` remote acks, EL answers after the local commit.
 */
export function writeLatencyMs(choice: ElseChoice, remoteRttsMs: number[], acksNeeded: number): number {
  if (!Number.isInteger(acksNeeded) || acksNeeded < 1 || acksNeeded > remoteRttsMs.length + 1) {
    throw new RangeError(`acksNeeded ${acksNeeded} must be 1..${remoteRttsMs.length + 1}`);
  }
  if (choice === "EL" || acksNeeded === 1) return LOCAL_COMMIT_MS;
  const sorted = [...remoteRttsMs].sort((a, b) => a - b);
  return LOCAL_COMMIT_MS + sorted[acksNeeded - 2];
}

/** How long a remote replica can lag an acknowledged write: none under EC, at least a one-way trip under EL. */
export function stalenessWindowMs(choice: ElseChoice, remoteRttsMs: number[]): number {
  if (choice === "EC" || remoteRttsMs.length === 0) return 0;
  return Math.max(...remoteRttsMs) / 2;
}

/** A reply a node is waiting for; `delayMs: null` means it never arrives (the link is cut). */
export type SampleReply = { id: string; label: string; delayMs: number | null };

export const SAMPLE_REPLIES: SampleReply[] = [
  { id: "normal", label: "Normal reply", delayMs: 2 },
  { id: "congested", label: "Congested link", delayMs: 300 },
  { id: "gc", label: "4-second GC pause", delayMs: 4000 },
  { id: "cut", label: "Cable actually cut", delayMs: null },
];

/** healthy: answered in time. false-alarm: alive but slow, declared partitioned anyway. partition: really cut. */
export type ReplyVerdict = "healthy" | "false-alarm" | "partition";

/** What a node concludes with timeout T: it cannot tell slow from gone, so both are declared after T. */
export function classifyReply(delayMs: number | null, timeoutMs: number): { verdict: ReplyVerdict; declaredAfterMs: number | null } {
  if (delayMs === null) return { verdict: "partition", declaredAfterMs: timeoutMs };
  if (delayMs <= timeoutMs) return { verdict: "healthy", declaredAfterMs: null };
  return { verdict: "false-alarm", declaredAfterMs: timeoutMs };
}

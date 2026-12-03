import { framePlayerReducer, initialFramePlayer, type FramePlayerState } from "@/components/viz/frame-player";
import { replicationFrames, type ReplicationFrame, type ReplicationMode, type ReplicationScenario, type ShardKey } from "@/lib/sim/db-scaling";

/** One replication run: a scenario under one replication mode. */
export type ReplicationVariant = { mode: ReplicationMode; scenario: ReplicationScenario };

const cache = new Map<string, ReplicationFrame[]>();

/** Every frame of a replication run, computed once. */
export function replFrames({ mode, scenario }: ReplicationVariant): ReplicationFrame[] {
  const key = `${mode}/${scenario}`;
  let frames = cache.get(key);
  if (!frames) {
    frames = replicationFrames(mode, scenario);
    cache.set(key, frames);
  }
  return frames;
}

export type ReplicationSimState = FramePlayerState<ReplicationVariant>;
export const replicationReducer = framePlayerReducer<ReplicationVariant>((v) => replFrames(v).length - 1);
export const initialReplicationState = (): ReplicationSimState =>
  initialFramePlayer<ReplicationVariant>({ mode: "async", scenario: "read-your-writes" });

/** The shard-key chooser: which key, and whether order IDs carry their partition. */
export type ShardKeyState = { key: ShardKey; partitionInOrderId: boolean };
export type ShardKeyAction = { type: "set"; key?: ShardKey; partitionInOrderId?: boolean };

export function shardKeyReducer(state: ShardKeyState, action: ShardKeyAction): ShardKeyState {
  return {
    key: action.key ?? state.key,
    partitionInOrderId: action.partitionInOrderId ?? state.partitionInOrderId,
  };
}
export const initialShardKeyState = (): ShardKeyState => ({ key: "order-id", partitionInOrderId: false });

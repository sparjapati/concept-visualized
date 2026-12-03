"use client";

import { createSimStore } from "@/components/viz/sim-store";
import { initialReplicationState, initialShardKeyState, replicationReducer, shardKeyReducer } from "./state";

const replication = createSimStore("Replication", replicationReducer, initialReplicationState);

/** Shares the replication run between the sim and the "show me" buttons in the replication chapter. */
export const ReplicationProvider = replication.Provider;
export const useReplication = replication.useSim;
export const ShowMeReplication = replication.ShowMe;

const shardKey = createSimStore("ShardKey", shardKeyReducer, initialShardKeyState);

/** Shares the chosen shard key between the chooser and the "show me" buttons in the sharding chapter. */
export const ShardKeyProvider = shardKey.Provider;
export const useShardKey = shardKey.useSim;
export const ShowMeShardKey = shardKey.ShowMe;

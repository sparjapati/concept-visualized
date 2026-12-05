"use client";

import { createSimStore } from "@/components/viz/sim-store";
import {
  canStep,
  canStepDeadlock,
  randomSchedule,
  replay,
  replayDeadlock,
  type LockOrder,
  type Mode,
  type ThreadId,
} from "@/lib/sim/java-concurrency";

// --- the two threads and one counter -----------------------------------------------------------

/** Which tool protects `count++`, how many increments each thread does, and the schedule played so far. */
export type CounterState = { mode: Mode; increments: number; schedule: ThreadId[]; seed: number };
export type CounterAction =
  | { type: "set"; mode?: Mode; increments?: number; schedule?: ThreadId[] }
  | { type: "step"; thread: ThreadId }
  | { type: "reset" }
  | { type: "roll" };

export const initialCounterState = (): CounterState => ({ mode: "plain", increments: 1, schedule: [], seed: 0 });

export function counterReducer(state: CounterState, action: CounterAction): CounterState {
  switch (action.type) {
    case "set": {
      const mode = action.mode ?? state.mode;
      const increments = action.increments ?? state.increments;
      return { ...state, mode, increments, schedule: action.schedule ?? [] };
    }
    case "step": {
      const world = replay(state.mode, state.increments, state.schedule);
      if (!canStep(world, action.thread)) return state;
      return { ...state, schedule: [...state.schedule, action.thread] };
    }
    case "reset":
      return { ...state, schedule: [] };
    case "roll": {
      const seed = state.seed + 1;
      return { ...state, seed, schedule: randomSchedule(state.mode, state.increments, seed) };
    }
  }
}

const counter = createSimStore("Counter", counterReducer, initialCounterState);
export const CounterProvider = counter.Provider;
export const useCounter = counter.useSim;
export const ShowMeCounter = counter.ShowMe;

// --- two locks ---------------------------------------------------------------------------------

export type LocksState = { order: LockOrder; schedule: ThreadId[] };
export type LocksAction = { type: "set"; order?: LockOrder; schedule?: ThreadId[] } | { type: "step"; thread: ThreadId } | { type: "reset" };

export const initialLocksState = (): LocksState => ({ order: "opposite", schedule: [] });

export function locksReducer(state: LocksState, action: LocksAction): LocksState {
  switch (action.type) {
    case "set":
      return { order: action.order ?? state.order, schedule: action.schedule ?? [] };
    case "step": {
      const world = replayDeadlock(state.order, state.schedule);
      if (!canStepDeadlock(world, action.thread)) return state;
      return { ...state, schedule: [...state.schedule, action.thread] };
    }
    case "reset":
      return { ...state, schedule: [] };
  }
}

const locks = createSimStore("Locks", locksReducer, initialLocksState);
export const LocksProvider = locks.Provider;
export const useLocks = locks.useSim;
export const ShowMeLocks = locks.ShowMe;

// --- executor sizing ---------------------------------------------------------------------------

export type PoolKind = "fixed" | "virtual";
export type PoolState = {
  cores: number;
  waitMs: number;
  computeMs: number;
  poolSize: number;
  kind: PoolKind;
  arrivalPerSec: number;
  /** null = the unbounded queue `newFixedThreadPool` gives you. */
  queueCapacity: number | null;
};
export type PoolAction = { type: "set"; patch: Partial<PoolState> };

export const initialPoolState = (): PoolState => ({
  cores: 8,
  waitMs: 90,
  computeMs: 10,
  poolSize: 16,
  kind: "fixed",
  arrivalPerSec: 1000,
  queueCapacity: null,
});

export const poolReducer = (state: PoolState, action: PoolAction): PoolState => ({ ...state, ...action.patch });

const pool = createSimStore("Pool", poolReducer, initialPoolState);
export const PoolProvider = pool.Provider;
export const usePool = pool.useSim;
export const ShowMePool = pool.ShowMe;


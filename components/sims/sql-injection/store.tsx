"use client";

import { createSimStore } from "@/components/viz/sim-store";
import type { Dialect, GapKind, Mode } from "@/lib/sim/sql-injection";

/** The login form: what the reader typed, how the query is built, and which database dialect parses it. */
export type LoginState = { mode: Mode; dialect: Dialect; name: string; password: string };
export type LoginAction = { type: "set"; patch: Partial<LoginState> };

export function loginReducer(state: LoginState, action: LoginAction): LoginState {
  return { ...state, ...action.patch };
}

const login = createSimStore("SqlLogin", loginReducer, (): LoginState => ({ mode: "concat", dialect: "postgres", name: "John' AND 0=0 --", password: "anything" }));

export const LoginProvider = login.Provider;
export const useLogin = login.useSim;
export const ShowMeLogin = login.ShowMe;

/** The "what binding doesn't cover" sim: which gap and what was typed. */
export type GapState = { kind: GapKind; input: string };
export type GapAction = { type: "set"; patch: Partial<GapState> };

export function gapReducer(state: GapState, action: GapAction): GapState {
  return { ...state, ...action.patch };
}

const gaps = createSimStore("SqlGaps", gapReducer, (): GapState => ({ kind: "string-built", input: "x' OR '1'='1" }));

export const GapProvider = gaps.Provider;
export const useGaps = gaps.useSim;
export const ShowMeGap = gaps.ShowMe;

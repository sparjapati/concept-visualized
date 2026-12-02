/**
 * State for a sim that steps through precomputed frames of one variant (a mode or a scenario the
 * reader picks): which variant, which step, and whether auto-play is on. `totalOf(variant)` is the
 * last step index. Shared through `createSimStore` so prose "show me" buttons can pick a variant
 * (and start it playing); `useFramePlayer` drives auto-play and adapts it to `StepPlayer`.
 */
export type FramePlayerState<V> = { variant: V; step: number; playing: boolean };

export type FramePlayerAction<V> =
  | { type: "setVariant"; variant: V; play?: boolean }
  | { type: "setStep"; step: number }
  | { type: "advance" }
  | { type: "setPlaying"; on: boolean }
  | { type: "togglePlaying" };

export function initialFramePlayer<V>(variant: V): FramePlayerState<V> {
  return { variant, step: 0, playing: false };
}

export function framePlayerReducer<V>(totalOf: (variant: V) => number) {
  return function reducer(state: FramePlayerState<V>, action: FramePlayerAction<V>): FramePlayerState<V> {
    const total = totalOf(state.variant);
    switch (action.type) {
      case "setVariant":
        return { variant: action.variant, step: 0, playing: Boolean(action.play) && totalOf(action.variant) > 0 };
      case "setStep":
        return { ...state, step: Math.min(Math.max(action.step, 0), total), playing: false };
      case "advance": {
        if (state.step >= total) return state.playing ? { ...state, playing: false } : state;
        const step = state.step + 1;
        return { ...state, step, playing: state.playing && step < total };
      }
      case "setPlaying": {
        const on = action.on && state.step < total;
        return on === state.playing ? state : { ...state, playing: on };
      }
      case "togglePlaying":
        if (state.playing) return { ...state, playing: false };
        return state.step >= total ? { ...state, step: 0, playing: true } : { ...state, playing: true };
    }
  };
}

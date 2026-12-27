import { DEFAULT_CLIP, TIME_FRAMES, type ClipConfig } from "@/lib/sim/music-recognition";

export type MusicAction = { type: "set"; patch: Partial<ClipConfig> } | { type: "preset"; config: Partial<ClipConfig> } | { type: "reset" };

/** Keeps the clip inside the song when its length or start changes. */
function clamp(config: ClipConfig): ClipConfig {
  const start = Math.max(0, Math.min(config.start, TIME_FRAMES - config.length));
  return { ...config, start };
}

export function musicReducer(state: ClipConfig, action: MusicAction): ClipConfig {
  switch (action.type) {
    case "set":
      return clamp({ ...state, ...action.patch });
    case "preset":
      return clamp({ ...DEFAULT_CLIP, ...action.config });
    case "reset":
      return DEFAULT_CLIP;
  }
}

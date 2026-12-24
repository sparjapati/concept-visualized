import {
  CHAIN_PRESETS,
  DEFAULT_PRESET,
  MAX_CHAIN,
  MAX_COPIES,
  PRESETS,
  type ChainComponent,
  type ChainPresetId,
  type EstimateInput,
  type PresetId,
} from "@/lib/sim/back-of-envelope-estimation";

export type EstimationTab = "estimate" | "availability";

export type EstimationState = {
  tab: EstimationTab;
  /** The preset the inputs came from, or null once the reader has moved a slider. */
  preset: PresetId | null;
  input: EstimateInput;
  chainPreset: ChainPresetId | null;
  chain: ChainComponent[];
  /** Common-cause share of failures in a redundant group (beta factor). */
  beta: number;
  nextId: number;
};

export type EstimationAction =
  | { type: "tab"; tab: EstimationTab }
  | { type: "preset"; preset: PresetId }
  | { type: "input"; patch: Partial<EstimateInput> }
  | { type: "chainPreset"; preset: ChainPresetId }
  | { type: "add" }
  | { type: "remove"; id: number }
  | { type: "update"; id: number; patch: Partial<Omit<ChainComponent, "id">> }
  | { type: "beta"; beta: number }
  | { type: "reset" }
  /** Puts the sim into the state a paragraph describes. */
  | { type: "demo"; tab: EstimationTab; preset?: PresetId; chainPreset?: ChainPresetId; beta?: number };

const withChain = (preset: ChainPresetId) => {
  const chain = CHAIN_PRESETS[preset].chain.map((c) => ({ ...c }));
  return { chainPreset: preset, chain, nextId: Math.max(...chain.map((c) => c.id)) + 1 };
};

export const initialEstimationState = (): EstimationState => ({
  tab: "estimate",
  preset: DEFAULT_PRESET,
  input: { ...PRESETS[DEFAULT_PRESET].input },
  beta: 0,
  ...withChain("stack"),
});

export function estimationReducer(state: EstimationState, action: EstimationAction): EstimationState {
  switch (action.type) {
    case "tab":
      return { ...state, tab: action.tab };
    case "preset":
      return { ...state, preset: action.preset, input: { ...PRESETS[action.preset].input } };
    case "input":
      return { ...state, preset: null, input: { ...state.input, ...action.patch } };
    case "chainPreset":
      return { ...state, ...withChain(action.preset) };
    case "add":
      if (state.chain.length >= MAX_CHAIN) return state;
      return {
        ...state,
        chainPreset: null,
        chain: [...state.chain, { id: state.nextId, name: `Service ${state.nextId}`, availability: 0.999, copies: 1 }],
        nextId: state.nextId + 1,
      };
    case "remove":
      if (state.chain.length <= 1) return state;
      return { ...state, chainPreset: null, chain: state.chain.filter((c) => c.id !== action.id) };
    case "update": {
      const copies = action.patch.copies;
      const patch = copies === undefined ? action.patch : { ...action.patch, copies: Math.min(MAX_COPIES, Math.max(1, copies)) };
      return { ...state, chainPreset: null, chain: state.chain.map((c) => (c.id === action.id ? { ...c, ...patch } : c)) };
    }
    case "beta":
      return { ...state, beta: action.beta };
    case "reset":
      return { ...initialEstimationState(), tab: state.tab };
    case "demo": {
      let next: EstimationState = { ...state, tab: action.tab };
      if (action.preset) next = { ...next, preset: action.preset, input: { ...PRESETS[action.preset].input } };
      if (action.chainPreset) next = { ...next, ...withChain(action.chainPreset) };
      next = { ...next, beta: action.beta ?? (action.tab === "availability" ? 0 : next.beta) };
      return next;
    }
  }
}

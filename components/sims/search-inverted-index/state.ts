import { DEFAULT_SEARCH, type AnalyzerOptions, type SearchConfig } from "@/lib/sim/search-inverted-index";

export const DEFAULT_QUERY = "running shoes";

export type SearchState = { query: string; cfg: SearchConfig };

export type SearchAction =
  | { type: "query"; query: string }
  | { type: "set"; patch: Partial<SearchConfig> }
  | { type: "analyzer"; patch: Partial<AnalyzerOptions> }
  | { type: "reset" }
  /** Puts the sim into the state a paragraph describes: a query plus settings on top of the defaults. */
  | { type: "demo"; query: string; patch?: Partial<SearchConfig> };

export const initialSearchState = (): SearchState => ({ query: DEFAULT_QUERY, cfg: DEFAULT_SEARCH });

export function searchReducer(state: SearchState, action: SearchAction): SearchState {
  switch (action.type) {
    case "query":
      return { ...state, query: action.query };
    case "set":
      return { ...state, cfg: { ...state.cfg, ...action.patch } };
    case "analyzer":
      return { ...state, cfg: { ...state.cfg, analyzer: { ...state.cfg.analyzer, ...action.patch } } };
    case "reset":
      return initialSearchState();
    case "demo":
      return { query: action.query, cfg: { ...DEFAULT_SEARCH, ...action.patch } };
  }
}

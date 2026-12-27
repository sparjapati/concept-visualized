"use client";

import { createSimStore } from "@/components/viz/sim-store";
import { initialPipelineState, pipelineReducer } from "./state";

const store = createSimStore("Pipeline", pipelineReducer, initialPipelineState);

/** Shares the ingest pipeline sim between the visual and the "show me" buttons in the prose. */
export const PipelineProvider = store.Provider;
export const usePipeline = store.useSim;
/** A prose button that applies settings to the pipeline sim and replays it. */
export const ShowMePipeline = store.ShowMe;

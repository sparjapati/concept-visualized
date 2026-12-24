"use client";

import { createSimStore } from "@/components/viz/sim-store";
import { initialKafkaState, kafkaReducer } from "./state";

const store = createSimStore("Kafka", kafkaReducer, initialKafkaState);

/** Shares the Kafka sim between the visual and the "show me" buttons in the page's prose. */
export const KafkaProvider = store.Provider;
export const useKafka = store.useSim;
/** A prose button that starts the sim with preset settings and scheduled failures. */
export const ShowMeKafka = store.ShowMe;

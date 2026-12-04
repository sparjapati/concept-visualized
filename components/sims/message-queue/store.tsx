"use client";

import { createSimStore } from "@/components/viz/sim-store";
import { deliveryReducer, initialDeliveryState } from "./state";

const store = createSimStore("MqDelivery", deliveryReducer, initialDeliveryState);

/** Shares the delivery mode between the sim and the "show me" buttons in the page's prose. */
export const DeliveryProvider = store.Provider;
export const useDelivery = store.useSim;
/** A prose button that plays one mode from the start. */
export const ShowMeDelivery = store.ShowMe;

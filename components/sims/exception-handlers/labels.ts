import type { AdviceProfile, LocalHandler, Where } from "@/lib/sim/exception-handlers";

export const WHERE_LABELS: Record<Where, string> = {
  controller: "Controller or service",
  preauthorize: "@PreAuthorize method",
  filter: "Servlet filter",
  "security-chain": "Security filter chain",
  async: "@Async method",
};

export const LOCAL_LABELS: Record<LocalHandler, string> = {
  none: "No local handler",
  order: "OrderNotFoundException",
  runtime: "RuntimeException",
};

export const PROFILE_LABELS: Record<AdviceProfile, string> = {
  off: "Not present",
  order: "OrderNotFoundException",
  domain: "ClientFaultException",
  runtime: "RuntimeException",
  catchall: "Exception (catch-all)",
  "domain-catchall": "ClientFault + catch-all",
  access: "AccessDeniedException",
};

export const ORDER_LABELS: Record<string, string> = { "1": "@Order(1)", "2": "@Order(2)", none: "no @Order" };

"use client";

import { useEffect, useReducer } from "react";
import { RotateCw, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { offlineBanner, offlineReducer } from "@/lib/offline-status";

/**
 * A bar along the bottom when the page on screen may be a saved copy: the service worker answered this page load
 * from the cache (offline, site unreachable, or too slow to answer), or the connection dropped while the app was open. Offers Retry, then Refresh once back online.
 */
export function OfflineBanner() {
  const [status, dispatch] = useReducer(offlineReducer, null);

  useEffect(() => {
    const sw = "serviceWorker" in navigator ? navigator.serviceWorker : null;
    const onMessage = (e: MessageEvent) => {
      if (e.data?.type === "cv-status" && e.data.fromCache) {
        dispatch({
          type: "served-from-cache",
          savedAt: e.data.savedAt ?? null,
          online: navigator.onLine,
          slow: typeof e.data.slow === "boolean" ? e.data.slow : undefined,
        });
      }
    };
    const onOffline = () => dispatch({ type: "went-offline" });
    const onOnline = () => dispatch({ type: "came-online" });
    sw?.addEventListener("message", onMessage);
    sw?.controller?.postMessage({ type: "cv-status" });
    window.addEventListener("offline", onOffline);
    window.addEventListener("online", onOnline);
    return () => {
      sw?.removeEventListener("message", onMessage);
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("online", onOnline);
    };
  }, []);

  const banner = offlineBanner(status);
  if (!banner) return null;
  return (
    <div ref={publishHeight} data-offline-bar className="pointer-events-none fixed inset-x-0 bottom-0 z-50 flex justify-center px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      <div
        role="status"
        className="pointer-events-auto flex max-w-xl flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border bg-background px-3 py-2 text-sm shadow-lg"
      >
        <span className="min-w-0 flex-1 text-pretty">{banner.message}</span>
        <div className="flex items-center gap-1">
          {banner.action && (
            <Button size="sm" onClick={() => window.location.reload()}>
              <RotateCw aria-hidden />
              {banner.action === "retry" ? "Retry" : "Refresh"}
            </Button>
          )}
          <Button size="icon-sm" variant="ghost" aria-label="Dismiss" onClick={() => dispatch({ type: "dismiss" })}>
            <X aria-hidden />
          </Button>
        </div>
      </div>
    </div>
  );
}

/** Publishes the bar's height as --offline-bar-height, so floating buttons can sit just above it however it wraps. */
function publishHeight(element: HTMLDivElement) {
  const root = document.documentElement;
  const observer = new ResizeObserver(() => root.style.setProperty("--offline-bar-height", `${element.offsetHeight}px`));
  observer.observe(element);
  return () => {
    observer.disconnect();
    root.style.removeProperty("--offline-bar-height");
  };
}

/**
 * What the offline bar shows. The service worker serves pages network first, so a saved copy is only shown when
 * the network failed or took longer than its timeout (3.5 s): on a full page load it tells the page which, with the
 * time the copy was saved, and the browser's offline/online events cover moves between pages inside the app.
 */
export type OfflineStatus =
  | null
  /**
   * This page load came from the cache. `online` is navigator.onLine at the time. `slow`: the site was still
   * answering when the worker gave up waiting; otherwise the request failed. `undefined` from an older worker that
   * doesn't say.
   */
  | { kind: "saved"; savedAt: number | null; online: boolean; slow?: boolean }
  /** The connection dropped while the app was open. */
  | { kind: "offline" }
  /** The connection came back after the bar was showing. */
  | { kind: "back" };

export type OfflineEvent =
  | { type: "served-from-cache"; savedAt: number | null; online: boolean; slow?: boolean }
  | { type: "went-offline" }
  | { type: "came-online" }
  | { type: "dismiss" };

export function offlineReducer(state: OfflineStatus, event: OfflineEvent): OfflineStatus {
  switch (event.type) {
    case "served-from-cache":
      return { kind: "saved", savedAt: event.savedAt, online: event.online, slow: event.slow };
    case "went-offline":
      // Keep the saved time if this page is already known to be a saved copy.
      return state?.kind === "saved" ? { ...state, online: false } : { kind: "offline" };
    case "came-online":
      return state === null ? null : { kind: "back" };
    case "dismiss":
      return null;
  }
}

/** "24 Dec, 18:40", in the reader's locale and time zone. */
export function formatSavedAt(savedAt: number, locale?: string, timeZone?: string): string {
  const d = new Date(savedAt);
  const day = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", timeZone }).format(d);
  const time = new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit", timeZone }).format(d);
  return `${day}, ${time}`;
}

export type OfflineBanner = { message: string; action: "retry" | "refresh" | null };

export function offlineBanner(status: OfflineStatus, locale?: string, timeZone?: string): OfflineBanner | null {
  if (status === null) return null;
  if (status.kind === "back") return { message: "Back online.", action: "refresh" };
  if (status.kind === "offline") return { message: "You’re offline. Pages you’ve opened before still work.", action: null };
  const copy = status.savedAt === null ? "a saved copy" : `a saved copy from ${formatSavedAt(status.savedAt, locale, timeZone)}`;
  return { message: `${savedCopyReason(status)}, showing ${copy}.`, action: "retry" };
}

/** Offline wins: a slow answer while the device reports no connection is still the connection's fault. */
function savedCopyReason({ online, slow }: { online: boolean; slow?: boolean }): string {
  if (!online) return "You’re offline";
  if (slow === true) return "The site is slow to respond";
  if (slow === false) return "Couldn’t reach the site";
  return "The site is slow or unreachable";
}

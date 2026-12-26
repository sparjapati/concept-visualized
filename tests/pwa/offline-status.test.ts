import { describe, expect, it } from "vitest";
import { formatSavedAt, offlineBanner, offlineReducer, type OfflineStatus } from "@/lib/offline-status";

const SAVED = Date.UTC(2026, 11, 24, 18, 40);

describe("offline bar state", () => {
  it("shows nothing until something goes wrong", () => {
    expect(offlineBanner(null)).toBeNull();
    expect(offlineReducer(null, { type: "came-online" })).toBeNull();
  });

  it("says a page load came from the cache, when it was saved, and offers a retry", () => {
    const s = offlineReducer(null, { type: "served-from-cache", savedAt: SAVED, online: false });
    expect(offlineBanner(s, "en-GB", "UTC")).toEqual({ message: "You’re offline, showing a saved copy from 24 Dec, 18:40.", action: "retry" });
  });

  it("says the site was unreachable when the request failed but the device thinks it is online", () => {
    const s = offlineReducer(null, { type: "served-from-cache", savedAt: null, online: true, slow: false });
    expect(offlineBanner(s)).toEqual({ message: "Couldn’t reach the site, showing a saved copy.", action: "retry" });
  });

  it("says the site is slow when the worker stopped waiting for it", () => {
    const s = offlineReducer(null, { type: "served-from-cache", savedAt: SAVED, online: true, slow: true });
    expect(offlineBanner(s, "en-GB", "UTC")).toEqual({
      message: "The site is slow to respond, showing a saved copy from 24 Dec, 18:40.",
      action: "retry",
    });
  });

  it("says offline rather than slow when the device has no connection", () => {
    const s = offlineReducer(null, { type: "served-from-cache", savedAt: null, online: false, slow: true });
    expect(offlineBanner(s)?.message).toBe("You’re offline, showing a saved copy.");
  });

  it("covers both causes when an older service worker doesn't say which", () => {
    const s = offlineReducer(null, { type: "served-from-cache", savedAt: null, online: true });
    expect(offlineBanner(s)?.message).toBe("The site is slow or unreachable, showing a saved copy.");
  });

  it("notes a dropped connection without a button, keeping a known saved time", () => {
    expect(offlineBanner(offlineReducer(null, { type: "went-offline" }))?.action).toBeNull();
    const saved: OfflineStatus = { kind: "saved", savedAt: SAVED, online: true, slow: true };
    expect(offlineReducer(saved, { type: "went-offline" })).toEqual({ kind: "saved", savedAt: SAVED, online: false, slow: true });
  });

  it("offers a refresh once the connection is back, and can be dismissed", () => {
    const back = offlineReducer({ kind: "offline" }, { type: "came-online" });
    expect(offlineBanner(back)).toEqual({ message: "Back online.", action: "refresh" });
    expect(offlineReducer(back, { type: "dismiss" })).toBeNull();
  });

  it("formats the saved time in the given locale and zone", () => {
    expect(formatSavedAt(SAVED, "en-GB", "Asia/Kolkata")).toBe("25 Dec, 00:10");
  });
});

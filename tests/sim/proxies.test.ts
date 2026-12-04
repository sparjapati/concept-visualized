import { describe, expect, it } from "vitest";
import { CLIENT_IP, FORGED_IP, PATHS, readXff, runPath } from "@/lib/sim/proxies";

describe("runPath", () => {
  it("shows the shop your real IP only when there is no middle box", () => {
    expect(runPath("direct").view.destination.ip.visibility).toBe("sees");
    for (const p of PATHS.filter((x) => x !== "direct")) expect(runPath(p).view.destination.ip.visibility, p).toBe("substituted");
  });

  it("never lets the local network read the content", () => {
    for (const p of PATHS) expect(runPath(p).view.local.content.visibility, p).toBe("hidden");
  });

  it("lets a CONNECT proxy see the site but not the content, unless it intercepts with its own CA", () => {
    expect(runPath("forward").view.middle).toMatchObject({ site: { visibility: "sees" }, content: { visibility: "hidden" } });
    expect(runPath("forward-mitm").view.middle.content.visibility).toBe("sees");
  });

  it("hides the site from the café behind a VPN, and shows it to the gateway instead", () => {
    const vpn = runPath("vpn");
    expect(vpn.view.local.site.visibility).toBe("hidden");
    expect(vpn.view.middle.site.visibility).toBe("sees");
  });

  it("lets a reverse proxy read everything, because it terminates TLS for the server", () => {
    const r = runPath("reverse");
    expect(r.actsFor).toBe("the server");
    expect(r.view.middle.content.visibility).toBe("sees");
    expect(r.hops[1].carries).toBe("plain");
  });
});

describe("readXff", () => {
  it("is fooled by a forged header when it trusts the leftmost entry", () => {
    expect(readXff(true, "leftmost")).toMatchObject({ header: [FORGED_IP, CLIENT_IP], appSees: FORGED_IP, fooled: true });
  });

  it("finds the real client by taking the entry its own proxy appended", () => {
    expect(readXff(true, "rightmost-untrusted")).toMatchObject({ appSees: CLIENT_IP, fooled: false });
    expect(readXff(false, "leftmost")).toMatchObject({ appSees: CLIENT_IP, fooled: false });
  });
});

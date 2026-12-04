/**
 * Forward proxy, reverse proxy and VPN: one HTTPS request from a laptop to a shop, sent five ways,
 * and what each observer can see of it: the local network, the box in the middle, and the far end.
 * Plus how an app should read X-Forwarded-For when a client can forge it. Pure.
 */

export const PATHS = ["direct", "forward", "forward-mitm", "vpn", "reverse"] as const;
export type Path = (typeof PATHS)[number];

export const OBSERVERS = ["local", "middle", "destination"] as const;
export type Observer = (typeof OBSERVERS)[number];

export const FACTS = ["ip", "site", "content"] as const;
export type Fact = (typeof FACTS)[number];

/** sees: the real thing. hidden: can’t see it. substituted: sees the middle box’s value instead. */
export type Visibility = "sees" | "hidden" | "substituted" | "none";

export type Cell = { visibility: Visibility; text: string };

export type Hop = { from: string; to: string; carries: "tls" | "connect-tls" | "tunnel" | "tls-reissued" | "plain" };

export type PathResult = {
  hops: Hop[];
  /** Whose agent the middle box is. */
  actsFor: string;
  /** Who set it up. */
  configuredBy: string;
  /** What the middle box is called on this path, or null when there is none. */
  middleName: string | null;
  /** What the observer on the far end is. */
  destinationName: string;
  /** What the local network is on this path. */
  localName: string;
  view: Record<Observer, Record<Fact, Cell>>;
  caption: string;
};

export const CLIENT_IP = "203.0.113.7";
export const MIDDLE_IP = "198.51.100.20";
export const SITE = "shop.example.com";

const sees = (text: string): Cell => ({ visibility: "sees", text });
const hidden = (text = "hidden"): Cell => ({ visibility: "hidden", text });
const substituted = (text: string): Cell => ({ visibility: "substituted", text });
const none: Cell = { visibility: "none", text: "—" };

const CONTENT = "GET /cart, cookies";

export function runPath(path: Path): PathResult {
  switch (path) {
    case "direct":
      return {
        hops: [{ from: "Laptop", to: "Shop", carries: "tls" }],
        actsFor: "nobody",
        configuredBy: "nobody",
        middleName: null,
        destinationName: "The shop",
        localName: "Café Wi-Fi",
        view: {
          local: { ip: sees(CLIENT_IP), site: sees(`${SITE} (DNS, SNI)`), content: hidden("encrypted") },
          middle: { ip: none, site: none, content: none },
          destination: { ip: sees(CLIENT_IP), site: sees(SITE), content: sees(CONTENT) },
        },
        caption:
          "TLS runs end to end. The Wi-Fi can see your IP and which site you’re visiting (from DNS and the TLS hostname), but not what you do there. The shop sees everything, including your IP.",
      };
    case "forward":
      return {
        hops: [
          { from: "Laptop", to: "Proxy", carries: "connect-tls" },
          { from: "Proxy", to: "Shop", carries: "tls" },
        ],
        actsFor: "the client",
        configuredBy: "the client (HTTPS_PROXY, browser settings)",
        middleName: "Forward proxy",
        destinationName: "The shop",
        localName: "Office network",
        view: {
          local: { ip: sees(CLIENT_IP), site: sees(`${SITE} (CONNECT line)`), content: hidden("encrypted") },
          middle: { ip: sees(CLIENT_IP), site: sees(`${SITE} (CONNECT line)`), content: hidden("blind tunnel") },
          destination: { ip: substituted(`${MIDDLE_IP} (the proxy)`), site: sees(SITE), content: sees(CONTENT) },
        },
        caption:
          "The laptop asks the proxy to CONNECT shop.example.com:443, then runs TLS through it. The proxy can allow or block the hostname and log the volume, but relays encrypted bytes it can’t read. The shop sees the proxy’s IP, not yours.",
      };
    case "forward-mitm":
      return {
        hops: [
          { from: "Laptop", to: "Proxy", carries: "tls-reissued" },
          { from: "Proxy", to: "Shop", carries: "tls" },
        ],
        actsFor: "the organisation",
        configuredBy: "corporate IT, plus a root CA on every laptop",
        middleName: "Intercepting proxy",
        destinationName: "The shop",
        localName: "Office network",
        view: {
          local: { ip: sees(CLIENT_IP), site: sees(SITE), content: hidden("encrypted") },
          middle: { ip: sees(CLIENT_IP), site: sees(SITE), content: sees(`${CONTENT}: decrypted`) },
          destination: { ip: substituted(`${MIDDLE_IP} (the proxy)`), site: sees(SITE), content: sees(CONTENT) },
        },
        caption:
          "IT installed its own root CA on the laptop, so the proxy can present a certificate for shop.example.com that the laptop trusts. It decrypts, inspects and re-encrypts: a sanctioned man-in-the-middle, the way mitmproxy and Charles work too.",
      };
    case "vpn":
      return {
        hops: [
          { from: "Laptop", to: "VPN gateway", carries: "tunnel" },
          { from: "Gateway", to: "Shop", carries: "tls" },
        ],
        actsFor: "the whole machine",
        configuredBy: "the client and the network operator",
        middleName: "VPN gateway",
        destinationName: "The shop",
        localName: "Café Wi-Fi",
        view: {
          local: { ip: sees(CLIENT_IP), site: hidden("inside the tunnel"), content: hidden("encrypted") },
          middle: { ip: sees(CLIENT_IP), site: sees(`${SITE} (DNS, SNI)`), content: hidden("still TLS") },
          destination: { ip: substituted(`${MIDDLE_IP} (the gateway)`), site: sees(SITE), content: sees(CONTENT) },
        },
        caption:
          "Every packet from the laptop, for every app, goes through an encrypted tunnel. The Wi-Fi sees only that you use a VPN; the gateway now sees which sites you visit instead. You’ve moved your trust from the café to the VPN provider, not removed it.",
      };
    case "reverse":
      return {
        hops: [
          { from: "Laptop", to: "Reverse proxy", carries: "tls" },
          { from: "Proxy", to: "Backend", carries: "plain" },
        ],
        actsFor: "the server",
        configuredBy: "the shop’s operators; the client doesn’t know",
        middleName: "Reverse proxy",
        destinationName: "Shop backend",
        localName: "Café Wi-Fi",
        view: {
          local: { ip: sees(CLIENT_IP), site: sees(`${SITE} (DNS, SNI)`), content: hidden("encrypted") },
          middle: { ip: sees(CLIENT_IP), site: sees(SITE), content: sees(`${CONTENT}: it ends TLS`) },
          destination: { ip: substituted(`${MIDDLE_IP}, real one in X-Forwarded-For`), site: sees(SITE), content: sees(CONTENT) },
        },
        caption:
          "The laptop thinks the proxy is the shop: it terminates TLS, routes /cart to a backend over the private network, and hides the backends’ addresses. The backend sees the proxy’s IP, and must read the real one from X-Forwarded-For, trusted only from the proxy.",
      };
  }
}

/* ------------------------------------------------------------------------------------------------
 * Reading X-Forwarded-For safely
 * --------------------------------------------------------------------------------------------- */

export const FORGED_IP = "1.2.3.4";
export const READS = ["leftmost", "rightmost-untrusted"] as const;
export type XffRead = (typeof READS)[number];

export type XffResult = {
  /** The header as it reaches the app: what the client sent, plus what the proxy appended. */
  header: string[];
  /** The address the app takes as the client. */
  appSees: string;
  fooled: boolean;
};

/**
 * The proxy appends the address it actually received the connection from
 * (nginx’s $proxy_add_x_forwarded_for). The app either trusts the leftmost entry, or walks from the
 * right past its own trusted proxies and takes the first address it didn’t add itself.
 */
export function readXff(forged: boolean, read: XffRead): XffResult {
  const header = [...(forged ? [FORGED_IP] : []), CLIENT_IP];
  const appSees = read === "leftmost" ? header[0] : header[header.length - 1];
  return { header, appSees, fooled: appSees !== CLIENT_IP };
}

import { lookup as dnsLookup } from "node:dns/promises";
import { isIP, isIPv4 } from "node:net";

/**
 * Vérification anti-SSRF d'une URL source externe (Phase 6).
 *
 * Contrôles appliqués à chaque saut (URL initiale et redirections) :
 * - schéma `https:` uniquement, sans identifiants intégrés, port 443 ;
 * - hôtes locaux / internes bloqués (`localhost`, `.local`, `.internal`, etc.) ;
 * - résolution DNS puis refus de toute adresse privée, boucle locale, lien-local,
 *   métadonnées cloud, multicast ou réservée (IPv4 et IPv6) ;
 * - redirections suivies manuellement, plafonnées (3) et revalidées ;
 * - délai global maximal et lecture du corps bornée.
 *
 * Le module accepte `fetch` et `lookup` injectés pour être vérifié sans réseau.
 */

export const URL_VERIFICATION_TIMEOUT_MS = 8_000;
export const URL_VERIFICATION_MAX_REDIRECTS = 3;
export const URL_VERIFICATION_MAX_RESPONSE_BYTES = 1_000_000;

export type UrlVerificationFailureReason =
  | "invalid_url"
  | "protocol_not_allowed"
  | "credentials_not_allowed"
  | "port_not_allowed"
  | "blocked_hostname"
  | "dns_failure"
  | "private_address"
  | "timeout"
  | "too_many_redirects"
  | "redirect_invalid"
  | "response_too_large"
  | "request_failed";

export type UrlVerificationResult =
  | { ok: true; finalUrl: string; status: number; redirects: number }
  | { ok: false; reason: UrlVerificationFailureReason };

export type DnsLookupResult = { address: string; family: number };
export type DnsLookup = (hostname: string) => Promise<DnsLookupResult[]>;
export type FetchLike = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

export type VerifyExternalUrlOptions = {
  fetchImpl?: FetchLike;
  lookup?: DnsLookup;
  timeoutMs?: number;
  maxRedirects?: number;
  maxResponseBytes?: number;
};

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "metadata",
  "metadata.google.internal",
  "instance-data",
  "instance-data.ec2.internal",
  "metadata.azure.internal",
]);

const BLOCKED_HOSTNAME_SUFFIXES = [
  ".localhost",
  ".local",
  ".internal",
  ".localdomain",
  ".home.arpa",
];

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

function normalizeHostname(hostname: string): string {
  let host = hostname.trim().toLowerCase();

  if (host.startsWith("[") && host.endsWith("]")) {
    host = host.slice(1, -1);
  }

  return host.replace(/\.+$/, "");
}

function isBlockedHostname(hostname: string): boolean {
  const host = normalizeHostname(hostname);

  if (!host) {
    return true;
  }

  if (BLOCKED_HOSTNAMES.has(host)) {
    return true;
  }

  return BLOCKED_HOSTNAME_SUFFIXES.some((suffix) => host.endsWith(suffix));
}

function isPrivateIPv4(address: string): boolean {
  if (!isIPv4(address)) {
    return true;
  }

  const octets = address.split(".").map((part) => Number.parseInt(part, 10));
  const [a = 0, b = 0, c = 0] = octets;

  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 0 && c === 0) ||
    (a === 192 && b === 0 && c === 2) ||
    (a === 192 && b === 88 && c === 99) ||
    (a === 192 && b === 168) ||
    (a === 198 && (b === 18 || b === 19)) ||
    (a === 198 && b === 51 && c === 100) ||
    (a === 203 && b === 0 && c === 113) ||
    a >= 224
  );
}

/** Décompose une adresse IPv6 en 8 groupes de 16 bits (avec IPv4 intégrée). */
function parseIPv6Groups(address: string): number[] | null {
  let input = address.trim().toLowerCase();
  const zoneIndex = input.indexOf("%");

  if (zoneIndex !== -1) {
    input = input.slice(0, zoneIndex);
  }

  let embeddedTail: number[] | null = null;
  const lastColon = input.lastIndexOf(":");
  const tail = lastColon >= 0 ? input.slice(lastColon + 1) : "";

  if (tail.includes(".")) {
    if (!isIPv4(tail)) {
      return null;
    }

    const octets = tail.split(".").map((part) => Number.parseInt(part, 10));
    const high = ((octets[0] ?? 0) << 8) | (octets[1] ?? 0);
    const low = ((octets[2] ?? 0) << 8) | (octets[3] ?? 0);
    embeddedTail = [high, low];
    input = `${input.slice(0, lastColon + 1)}0:0`;
  }

  const halves = input.split("::");

  if (halves.length > 2) {
    return null;
  }

  const left = halves[0] ? halves[0].split(":") : [];
  const right = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  let rawGroups: string[];

  if (halves.length === 2) {
    const fill = 8 - left.length - right.length;

    if (fill < 0) {
      return null;
    }

    rawGroups = [...left, ...Array.from({ length: fill }, () => "0"), ...right];
  } else {
    rawGroups = left;
  }

  if (rawGroups.length !== 8) {
    return null;
  }

  const groups: number[] = [];

  for (const group of rawGroups) {
    if (!/^[0-9a-f]{1,4}$/.test(group)) {
      return null;
    }

    groups.push(Number.parseInt(group, 16));
  }

  if (embeddedTail) {
    groups[6] = embeddedTail[0]!;
    groups[7] = embeddedTail[1]!;
  }

  return groups;
}

function isPrivateIPv6(address: string): boolean {
  const groups = parseIPv6Groups(address);

  if (!groups) {
    return true;
  }

  const [g0 = 0, g1 = 0, g2 = 0, g3 = 0, g4 = 0, g5 = 0, g6 = 0, g7 = 0] = groups;
  const firstSixZero = g0 === 0 && g1 === 0 && g2 === 0 && g3 === 0 && g4 === 0 && g5 === 0;

  // :: (non spécifiée), ::1 (boucle locale) et ::/96 (compatibilité IPv4).
  if (firstSixZero && g6 === 0 && (g7 === 0 || g7 === 1)) {
    return true;
  }

  if (firstSixZero) {
    return true;
  }

  const embeddedIpv4 = `${g6 >> 8}.${g6 & 0xff}.${g7 >> 8}.${g7 & 0xff}`;

  // ::ffff:0:0/96 (IPv4 mappée).
  if (g0 === 0 && g1 === 0 && g2 === 0 && g3 === 0 && g4 === 0 && g5 === 0xffff) {
    return isPrivateIPv4(embeddedIpv4);
  }

  // 64:ff9b::/96 (NAT64).
  if (g0 === 0x0064 && g1 === 0xff9b && g2 === 0 && g3 === 0 && g4 === 0 && g5 === 0) {
    return isPrivateIPv4(embeddedIpv4);
  }

  // fc00::/7 (adresses locales uniques).
  if ((g0 & 0xfe00) === 0xfc00) {
    return true;
  }

  // fe80::/10 (lien local) et fec0::/10 (site local, obsolète).
  if ((g0 & 0xffc0) === 0xfe80 || (g0 & 0xffc0) === 0xfec0) {
    return true;
  }

  // ff00::/8 (multicast).
  if ((g0 & 0xff00) === 0xff00) {
    return true;
  }

  // 2001:db8::/32 (documentation), 2001:0::/32 (Teredo), 2001:10::/28 (ORCHID).
  if (g0 === 0x2001) {
    if (g1 === 0x0db8 || g1 === 0x0000 || (g1 & 0xfff0) === 0x0010) {
      return true;
    }
  }

  // 2002::/16 (6to4) et 100::/64 (discard).
  if (g0 === 0x2002) {
    return true;
  }

  if (g0 === 0x0100 && g1 === 0 && g2 === 0 && g3 === 0) {
    return true;
  }

  return false;
}

export function isPublicIpAddress(address: string): boolean {
  const normalized = address.trim();

  if (isIPv4(normalized)) {
    return !isPrivateIPv4(normalized);
  }

  if (isIP(normalized) === 6) {
    return !isPrivateIPv6(normalized);
  }

  return false;
}

function validateUrlSyntax(
  rawUrl: string,
): { ok: true; url: URL } | { ok: false; reason: UrlVerificationFailureReason } {
  let url: URL;

  try {
    url = new URL(rawUrl);
  } catch {
    return { ok: false, reason: "invalid_url" };
  }

  if (url.protocol !== "https:") {
    return { ok: false, reason: "protocol_not_allowed" };
  }

  if (url.username !== "" || url.password !== "") {
    return { ok: false, reason: "credentials_not_allowed" };
  }

  if (url.port !== "" && url.port !== "443") {
    return { ok: false, reason: "port_not_allowed" };
  }

  const host = normalizeHostname(url.hostname);

  if (!host) {
    return { ok: false, reason: "invalid_url" };
  }

  if (isIP(host) === 0 && isBlockedHostname(host)) {
    return { ok: false, reason: "blocked_hostname" };
  }

  return { ok: true, url };
}

async function resolveAndCheckHost(
  hostname: string,
  lookup: DnsLookup,
  signal: AbortSignal,
): Promise<{ ok: true } | { ok: false; reason: UrlVerificationFailureReason }> {
  const host = normalizeHostname(hostname);

  if (isBlockedHostname(host)) {
    return { ok: false, reason: "blocked_hostname" };
  }

  if (isIP(host) !== 0) {
    return isPublicIpAddress(host) ? { ok: true } : { ok: false, reason: "private_address" };
  }

  let addresses: DnsLookupResult[];

  try {
    addresses = await lookup(host);
  } catch {
    return { ok: false, reason: signal.aborted ? "timeout" : "dns_failure" };
  }

  if (!Array.isArray(addresses) || addresses.length === 0) {
    return { ok: false, reason: "dns_failure" };
  }

  for (const entry of addresses) {
    if (!entry || typeof entry.address !== "string" || !isPublicIpAddress(entry.address)) {
      return { ok: false, reason: "private_address" };
    }
  }

  return { ok: true };
}

async function cancelBody(response: Response): Promise<void> {
  try {
    await response.body?.cancel();
  } catch {
    // Corps déjà consommé ou fermé.
  }
}

async function readBoundedBody(
  response: Response,
  maxBytes: number,
): Promise<"ok" | "too_large" | "error"> {
  const contentLength = response.headers.get("content-length");

  if (contentLength) {
    const declared = Number(contentLength);

    if (Number.isFinite(declared) && declared > maxBytes) {
      await cancelBody(response);
      return "too_large";
    }
  }

  if (!response.body) {
    return "ok";
  }

  const reader = response.body.getReader();
  let total = 0;

  try {
    for (;;) {
      const { done, value } = await reader.read();

      if (done) {
        return "ok";
      }

      total += value?.byteLength ?? 0;

      if (total > maxBytes) {
        try {
          await reader.cancel();
        } catch {
          // Flux déjà fermé.
        }

        return "too_large";
      }
    }
  } catch {
    return "error";
  }
}

function defaultLookup(hostname: string): Promise<DnsLookupResult[]> {
  return dnsLookup(hostname, { all: true, verbatim: true });
}

export async function verifyExternalUrl(
  rawUrl: string,
  options: VerifyExternalUrlOptions = {},
): Promise<UrlVerificationResult> {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const lookup = options.lookup ?? defaultLookup;
  const timeoutMs = options.timeoutMs ?? URL_VERIFICATION_TIMEOUT_MS;
  const maxRedirects = options.maxRedirects ?? URL_VERIFICATION_MAX_REDIRECTS;
  const maxResponseBytes = options.maxResponseBytes ?? URL_VERIFICATION_MAX_RESPONSE_BYTES;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let currentUrl = rawUrl;
  let redirects = 0;

  try {
    for (;;) {
      const syntax = validateUrlSyntax(currentUrl);

      if (!syntax.ok) {
        return syntax;
      }

      const current = syntax.url;
      const hostCheck = await resolveAndCheckHost(current.hostname, lookup, controller.signal);

      if (!hostCheck.ok) {
        return hostCheck;
      }

      if (controller.signal.aborted) {
        return { ok: false, reason: "timeout" };
      }

      const requestInit: RequestInit = {
        method: "HEAD",
        redirect: "manual",
        credentials: "omit",
        signal: controller.signal,
        headers: {
          accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.5",
          "user-agent": "CyberBrief-AI-URLVerifier/0.6",
        },
      };

      let response: Response;
      let usedGet = false;

      try {
        response = await fetchImpl(current.toString(), requestInit);
      } catch {
        return { ok: false, reason: controller.signal.aborted ? "timeout" : "request_failed" };
      }

      if (response.status === 405 || response.status === 501) {
        usedGet = true;
        await cancelBody(response);

        try {
          response = await fetchImpl(current.toString(), { ...requestInit, method: "GET" });
        } catch {
          return { ok: false, reason: controller.signal.aborted ? "timeout" : "request_failed" };
        }
      }

      if (REDIRECT_STATUSES.has(response.status)) {
        const location = response.headers.get("location");
        await cancelBody(response);

        if (!location) {
          return { ok: false, reason: "redirect_invalid" };
        }

        if (redirects >= maxRedirects) {
          return { ok: false, reason: "too_many_redirects" };
        }

        let next: URL;

        try {
          next = new URL(location, current);
        } catch {
          return { ok: false, reason: "redirect_invalid" };
        }

        redirects += 1;
        currentUrl = next.toString();
        continue;
      }

      if (usedGet) {
        const sizeCheck = await readBoundedBody(response, maxResponseBytes);

        if (sizeCheck === "too_large") {
          return { ok: false, reason: "response_too_large" };
        }

        if (sizeCheck === "error") {
          return { ok: false, reason: controller.signal.aborted ? "timeout" : "request_failed" };
        }
      } else {
        await cancelBody(response);
      }

      return { ok: true, finalUrl: current.toString(), status: response.status, redirects };
    }
  } finally {
    clearTimeout(timer);
  }
}

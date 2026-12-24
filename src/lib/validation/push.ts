import { z } from "zod";

/** Appareil abonné, tel que le navigateur le décrit. */
export type PushDevice = { endpoint: string; keys: { p256dh: string; auth: string } };

const MAX_ENDPOINT_LENGTH = 1000;
const MAX_INPUT_LENGTH = 4000;

/** Services de Google, Mozilla, Apple et Microsoft. */
const pushHosts = [
  /^fcm\.googleapis\.com$/,
  /^([a-z0-9-]+\.)*push\.services\.mozilla\.com$/,
  /^([a-z0-9-]+\.)*push\.apple\.com$/,
  /^([a-z0-9-]+\.)*notify\.windows\.com$/,
];

/**
 * Le site enverra des requêtes à cette adresse, fournie par un navigateur :
 * l'hôte est vérifié sur l'URL analysée, jamais sur le texte brut.
 */
export function isPushEndpoint(value: string): boolean {
  if (value.length > MAX_ENDPOINT_LENGTH || !URL.canParse(value)) {
    return false;
  }

  const url = new URL(value);

  return (
    url.protocol === "https:" &&
    url.port === "" &&
    url.username === "" &&
    url.password === "" &&
    pushHosts.some((host) => host.test(url.hostname))
  );
}

const endpointSchema = z.string().refine(isPushEndpoint);

const deviceSchema = z.object({
  endpoint: endpointSchema,
  keys: z.object({
    // Point P-256 non compressé (65 octets) et secret de 16 octets, en base64url.
    p256dh: z.string().regex(/^B[A-Za-z0-9_-]{86}$/),
    auth: z.string().regex(/^[A-Za-z0-9_-]{22}$/),
  }),
});

export function parsePushSubscription(value: unknown): PushDevice | null {
  if (typeof value !== "string" || value.length > MAX_INPUT_LENGTH) {
    return null;
  }

  try {
    return deviceSchema.safeParse(JSON.parse(value)).data ?? null;
  } catch {
    return null;
  }
}

export function parsePushEndpoint(value: unknown): string | null {
  return endpointSchema.safeParse(value).data ?? null;
}

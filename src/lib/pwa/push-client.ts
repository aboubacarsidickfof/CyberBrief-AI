import { registerServiceWorker } from "./register";

/** Abonnement de ce navigateur, sans rien demander au lecteur. */

export type PushSupport = "supported" | "denied" | "missing";

export function getPushSupport(): PushSupport {
  if (!("serviceWorker" in navigator && "PushManager" in window && "Notification" in window)) {
    return "missing";
  }

  return Notification.permission === "denied" ? "denied" : "supported";
}

function toBase64Url(buffer: ArrayBuffer): string {
  return btoa(String.fromCharCode(...new Uint8Array(buffer)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

/** `null` aussi quand l'abonnement a été créé avec une ancienne clé du site. */
export async function getPushSubscription(publicKey: string): Promise<PushSubscription | null> {
  const registration = await navigator.serviceWorker.getRegistration("/");
  const subscription = (await registration?.pushManager.getSubscription()) ?? null;
  const key = subscription?.options.applicationServerKey;

  return key && toBase64Url(key) === publicKey ? subscription : null;
}

/** L'autorisation doit déjà être accordée. */
export async function createPushSubscription(
  publicKey: string,
): Promise<{ registration: ServiceWorkerRegistration; subscription: PushSubscription }> {
  await registerServiceWorker();
  const registration = await navigator.serviceWorker.ready;
  const previous = await registration.pushManager.getSubscription();
  await previous?.unsubscribe();

  return {
    registration,
    subscription: await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: publicKey,
    }),
  };
}

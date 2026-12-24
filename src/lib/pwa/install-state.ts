import { detectInstallPlatform, type InstallPlatform } from "./platform";

/** `prompt` : le navigateur peut installer directement ; sinon, étapes à montrer. */
export type InstallState = "installed" | "prompt" | InstallPlatform;

/** Chrome et Edge seulement, absent des types du DOM. */
type InstallPromptEvent = Event & { prompt(): Promise<unknown> };

let promptEvent: InstallPromptEvent | null = null;
let installed = false;
let listening = false;
const subscribers = new Set<() => void>();

function notify(): void {
  subscribers.forEach((subscriber) => subscriber());
}

/** À appeler dès le chargement : le navigateur n'envoie l'invitation qu'une fois. */
export function listenToInstallEvents(): void {
  if (listening) {
    return;
  }

  listening = true;
  window.addEventListener("beforeinstallprompt", (event) => {
    // Pas d'invitation automatique pendant la lecture.
    event.preventDefault();
    promptEvent = event as InstallPromptEvent;
    notify();
  });
  window.addEventListener("appinstalled", () => {
    installed = true;
    promptEvent = null;
    notify();
  });
}

export function subscribeToInstallState(subscriber: () => void): () => void {
  subscribers.add(subscriber);
  return () => subscribers.delete(subscriber);
}

export function getInstallState(): InstallState {
  if (installed || window.matchMedia("(display-mode: standalone)").matches) {
    return "installed";
  }

  return promptEvent
    ? "prompt"
    : detectInstallPlatform(navigator.userAgent, navigator.maxTouchPoints);
}

/** Une invitation ne sert qu'une fois ; en cas de refus, les étapes la remplacent. */
export async function promptInstall(): Promise<void> {
  const event = promptEvent;
  promptEvent = null;

  try {
    await event?.prompt();
  } finally {
    notify();
  }
}

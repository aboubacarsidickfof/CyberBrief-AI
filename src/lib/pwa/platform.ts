export type InstallPlatform = "ios" | "android" | "macSafari" | "desktop" | "other";

/** Choisit les étapes d'installation à montrer. */
export function detectInstallPlatform(userAgent: string, maxTouchPoints: number): InstallPlatform {
  const isMac = userAgent.includes("Macintosh");

  // L'iPad se présente comme un Mac, mais il est tactile.
  if (/iPhone|iPad|iPod/.test(userAgent) || (isMac && maxTouchPoints > 1)) {
    return "ios";
  }

  if (userAgent.includes("Android")) {
    return "android";
  }

  if (userAgent.includes("Firefox")) {
    return "other";
  }

  return isMac && !/Chrome|Chromium|Edg/.test(userAgent) ? "macSafari" : "desktop";
}

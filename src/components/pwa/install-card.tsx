"use client";

import { useSyncExternalStore } from "react";

import { SettingsSection } from "@/components/dashboard/settings-section";
import { buttonVariants } from "@/components/ui/button";
import type { Dictionary } from "@/lib/i18n/types";
import {
  getInstallState,
  promptInstall,
  type InstallState,
  subscribeToInstallState,
} from "@/lib/pwa/install-state";

type InstallCardProps = { copy: Dictionary["dashboard"]["settings"]["install"] };

/** Absente du rendu serveur, qui ne sait pas si l'application est installée. */
export function InstallCard({ copy }: InstallCardProps) {
  const state = useSyncExternalStore<InstallState>(
    subscribeToInstallState,
    getInstallState,
    () => "installed",
  );

  if (state === "installed") {
    return null;
  }

  return (
    <SettingsSection id="install" title={copy.title} text={copy.text}>
      {state === "prompt" ? (
        <button type="button" onClick={() => void promptInstall()} className={buttonVariants()}>
          {copy.button}
        </button>
      ) : (
        <p className="text-sm leading-relaxed">{copy.steps[state]}</p>
      )}
    </SettingsSection>
  );
}

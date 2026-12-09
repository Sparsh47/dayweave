/** Chromium's one-use install event is retained until the owner opens Settings. */
export interface InstallPromptEvent extends Event {
  readonly platforms?: string[];
  prompt(): Promise<unknown>;
  readonly userChoice: Promise<{
    outcome: "accepted" | "dismissed";
    platform: string;
  }>;
}

declare global {
  interface Window {
    dayweaveInstallPrompt?: InstallPromptEvent | null;
  }
}

let worker: Promise<ServiceWorkerRegistration> | undefined;

export function registerDayweaveWorker(): Promise<ServiceWorkerRegistration> {
  if (
    typeof window === "undefined" ||
    !window.isSecureContext ||
    !("serviceWorker" in navigator)
  ) {
    return Promise.reject(
      new Error(
        "Service workers require a supported browser on HTTPS or localhost.",
      ),
    );
  }
  worker ??= navigator.serviceWorker
    .register("/sw.js", { scope: "/", updateViaCache: "none" })
    .catch((error) => {
      worker = undefined;
      throw error;
    });
  return worker;
}

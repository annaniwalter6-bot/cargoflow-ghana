/**
 * Chrome / Edge fire `beforeinstallprompt` once per page load, often before
 * React has hydrated. A tiny inline script in the root layout (INSTALL_PROMPT_SCRIPT)
 * keeps the event on `window.__cfInstallPrompt` and announces changes with
 * the `cf-install-ready` event, so the install button works on any page,
 * including after in-app navigation.
 */
export const INSTALL_READY_EVENT = "cf-install-ready";

export const INSTALL_PROMPT_SCRIPT = `(function(){var w=window;w.addEventListener("beforeinstallprompt",function(e){e.preventDefault();w.__cfInstallPrompt=e;w.dispatchEvent(new Event("${INSTALL_READY_EVENT}"));});w.addEventListener("appinstalled",function(){w.__cfInstallPrompt=null;w.__cfInstalled=true;w.dispatchEvent(new Event("${INSTALL_READY_EVENT}"));});})();`;

export type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

type InstallWindow = Window & { __cfInstallPrompt?: InstallPromptEvent | null; __cfInstalled?: boolean };

export function subscribeInstallPrompt(onChange: () => void): () => void {
  window.addEventListener(INSTALL_READY_EVENT, onChange);
  return () => window.removeEventListener(INSTALL_READY_EVENT, onChange);
}

export function getInstallPrompt(): InstallPromptEvent | null {
  return (window as InstallWindow).__cfInstallPrompt ?? null;
}

export function wasJustInstalled(): boolean {
  return (window as InstallWindow).__cfInstalled === true;
}

/** Forget the saved prompt (it can only be used once). */
export function clearInstallPrompt(): void {
  (window as InstallWindow).__cfInstallPrompt = null;
  window.dispatchEvent(new Event(INSTALL_READY_EVENT));
}

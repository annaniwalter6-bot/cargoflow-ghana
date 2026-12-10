"use client";

import { useState, useSyncExternalStore } from "react";
import { CheckCircle2, MonitorDown } from "lucide-react";

import { Button } from "@/components/ui/button";

import { clearInstallPrompt, getInstallPrompt, subscribeInstallPrompt, wasJustInstalled } from "./install-prompt";
import { INSTALL_STEPS, detectInstallPlatform, type InstallPlatform } from "./install-steps";

const noSubscribe = () => () => {};
const STANDALONE_QUERY = "(display-mode: standalone)";

function subscribeStandalone(onChange: () => void) {
  const mq = window.matchMedia(STANDALONE_QUERY);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}

function isStandalone(): boolean {
  return window.matchMedia(STANDALONE_QUERY).matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

/**
 * "Install the app" panel: a one-click button where the browser supports it
 * (Chrome / Edge on Windows, Mac, Android), otherwise short steps for Safari
 * on iPhone, iPad and Mac.
 */
export function InstallApp() {
  const platform = useSyncExternalStore<InstallPlatform>(
    noSubscribe,
    () => detectInstallPlatform(navigator.userAgent, navigator.maxTouchPoints),
    () => "other",
  );
  const standalone = useSyncExternalStore(subscribeStandalone, isStandalone, () => false);
  const prompt = useSyncExternalStore(subscribeInstallPrompt, getInstallPrompt, () => null);
  const installedNow = useSyncExternalStore(subscribeInstallPrompt, wasJustInstalled, () => false);
  const [accepted, setAccepted] = useState(false);
  const installed = standalone || installedNow || accepted;

  if (installed) {
    return (
      <p className="flex items-center gap-2 text-sm text-success" data-testid="install-app">
        <CheckCircle2 className="size-4" aria-hidden="true" />
        {standalone
          ? "You are using the installed CargoFlow app."
          : "CargoFlow is installed. Open it from your Dock, Start menu or home screen."}
      </p>
    );
  }

  return (
    <div className="space-y-3" data-testid="install-app">
      {prompt && (
        <Button
          type="button"
          className="h-9"
          onClick={async () => {
            await prompt.prompt();
            const choice = await prompt.userChoice;
            clearInstallPrompt();
            if (choice.outcome === "accepted") setAccepted(true);
          }}
        >
          <MonitorDown className="size-4" aria-hidden="true" />
          Install CargoFlow
        </Button>
      )}
      <ol className="list-decimal space-y-1 pl-5 text-sm text-muted-foreground" aria-label="How to install">
        {INSTALL_STEPS[platform].map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
      <p className="text-xs text-muted-foreground">
        The app opens in its own window with the CargoFlow icon and always shows live data. It needs an internet connection.
      </p>
    </div>
  );
}

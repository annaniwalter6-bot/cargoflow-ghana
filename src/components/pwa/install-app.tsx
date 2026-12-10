"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, MonitorDown } from "lucide-react";

import { Button } from "@/components/ui/button";

import { INSTALL_STEPS, detectInstallPlatform, type InstallPlatform } from "./install-steps";

type InstallPromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

/**
 * "Install the app" panel: a one-click button where the browser supports it
 * (Chrome / Edge on Windows, Mac, Android), otherwise short steps for Safari
 * on iPhone, iPad and Mac.
 */
export function InstallApp() {
  const [platform, setPlatform] = useState<InstallPlatform>("other");
  const [installed, setInstalled] = useState(false);
  const [prompt, setPrompt] = useState<InstallPromptEvent | null>(null);

  useEffect(() => {
    setPlatform(detectInstallPlatform(navigator.userAgent, navigator.maxTouchPoints));
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
    setInstalled(standalone);
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setPrompt(e as InstallPromptEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setPrompt(null);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (installed) {
    return (
      <p className="flex items-center gap-2 text-sm text-success" data-testid="install-app">
        <CheckCircle2 className="size-4" aria-hidden="true" />
        You are using the installed CargoFlow app.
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
            if (choice.outcome === "accepted") setInstalled(true);
            setPrompt(null);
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

/** Which install instructions to show (pure; unit-tested). */
export type InstallPlatform = "ios" | "mac-safari" | "android" | "chromium" | "other";

export function detectInstallPlatform(userAgent: string, maxTouchPoints = 0): InstallPlatform {
  const ua = userAgent;
  const isIPad = /iPad/.test(ua) || (/Macintosh/.test(ua) && maxTouchPoints > 1);
  if (/iPhone|iPod/.test(ua) || isIPad) return "ios";
  if (/Android/.test(ua)) return "android";
  const isChromium = /Chrome\/|Chromium\/|Edg\//.test(ua);
  if (/Macintosh/.test(ua) && /Safari\//.test(ua) && !isChromium) return "mac-safari";
  if (isChromium) return "chromium";
  return "other";
}

export const INSTALL_STEPS: Record<InstallPlatform, string[]> = {
  ios: ["Open CargoFlow in Safari.", "Tap the Share button (the square with an arrow).", "Tap “Add to Home Screen”, then “Add”."],
  "mac-safari": ["In Safari, open the File menu.", "Choose “Add to Dock…”, then “Add”."],
  android: ["Open the browser menu (⋮).", "Tap “Install app” or “Add to Home screen”."],
  chromium: ["Click the install icon at the right of the address bar,", "or open the browser menu (⋮) → “Install CargoFlow Ghana”."],
  other: ["Open CargoFlow in Chrome, Edge or Safari to install it as an app."],
};

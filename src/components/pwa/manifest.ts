import type { MetadataRoute } from "next";

/**
 * Web app manifest: lets people install CargoFlow from Chrome / Edge on
 * Windows, Mac and Android, and from Safari ("Add to Home Screen" / "Add to
 * Dock"). The app opens in its own window and starts at "/", which sends staff
 * to the dashboard and clients to their portal.
 *
 * Served by `src/app/manifest.webmanifest/route.ts` (not Next's `app/manifest.ts`
 * convention) so the root layout can link it with `crossorigin="use-credentials"`:
 * behind a login (Vercel Authentication on staging) the manifest request must
 * carry cookies, or browsers never offer to install the app.
 */
export function webAppManifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "CargoFlow Ghana",
    short_name: "CargoFlow",
    description: "Freight forwarding, shipments, customs, finance and client tracking for Ghanaian forwarders.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "any",
    background_color: "#ffffff",
    theme_color: "#0b1b33",
    categories: ["business", "productivity"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      { src: "/icons/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
    ],
  };
}

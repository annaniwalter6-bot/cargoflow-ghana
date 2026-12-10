# ADR 0018 — Installable web app (Mac, Windows, Android, iPhone)

Date: 2026-12-10 · Status: proposed (awaiting owner approval)

## Context

The owner asked to run CargoFlow "as a set up on mac/windows" and on mobile, and chose the installable web app first ("let's make it installable web app", 2026-12-10). Store apps and desktop installers may come later.

## Decision

1. **Manifest:** `src/components/pwa/manifest.ts`, served at `/manifest.webmanifest` by `src/app/manifest.webmanifest/route.ts` (originally `src/app/manifest.ts`; see the follow-up below).
   - Names: "CargoFlow Ghana" and "CargoFlow".
   - `display: standalone`, `start_url: "/"`. Staff go to the dashboard, clients to their portal.
   - Theme `#0b1b33`.
   - Icons in `public/icons`: 192, 512, a maskable 512 and an SVG, all from the CargoFlow mark. There is also a 180 px Apple touch icon.
   - `appleWebApp` metadata, so iPhones and iPads open it full-screen with the right title.
2. **Service worker (`public/sw.js`):** deliberately minimal. It never caches app pages or data, so shipments, invoices and client records always come from the server and do not linger on shared devices. When a page cannot load because the device is offline, it shows `public/offline.html`.
   - It is registered only in production builds (`ServiceWorkerRegistration` in the root layout).
   - It also lays the groundwork for phone alerts (web push) later.
3. **Access:** the proxy matcher now skips `manifest.webmanifest`, `sw.js` and `offline.html` (icons were already skipped), so browsers can fetch them without a session.
4. **Install help (`InstallApp`):** shown on My profile ("Install the app", also linked from the user menu) and in the client portal footer.
   - Chrome and Edge (Windows, Mac, Android) get a one-click "Install CargoFlow" button.
   - Safari on iPhone, iPad and Mac gets short "Add to Home Screen" / "Add to Dock" steps.
   - An already-installed app says so.
5. **Tests:** Playwright blocks service workers (`serviceWorkers: "block"`) so `page.route()` keeps seeing every request.

## Consequences

- Still needs internet. With no connection, people see a clear "You're offline" page instead of a browser error.
- **Production:** the installed app opens whichever site it was installed from. Staff who install from staging must reinstall once the production address exists.
- **Later:**
  - phone alerts (web push);
  - App Store and Play Store apps, if camera scanning or offline depot entry is needed;
  - desktop installers with code signing.

## Follow-up (2026-12-10): install button did nothing

The owner reported that nothing happened on the install page. Two causes:

1. **Manifest fetched without cookies.** Browsers request the web app manifest without credentials unless the link says otherwise. Staging sits behind Vercel Authentication, so the manifest request got the login page instead of JSON and Chrome treated the site as not installable. Next's `app/manifest.ts` convention inserts its own manifest link without a `crossorigin` attribute (the `crossOrigin` setting in `next.config` does not reach it), so the manifest is now served by a route handler (`src/app/manifest.webmanifest/route.ts`) and the root layout links it itself with `crossOrigin="use-credentials"`, which makes the request send cookies. This is harmless once a public production site exists.
2. **Install offer missed.** Chrome fires `beforeinstallprompt` once per page load, often before React hydrates, and usually on the first page the user opens (the dashboard), not on `/profile`. An inline script in the root layout's `<head>` (`src/components/pwa/install-prompt.ts`) now keeps the offer on `window` and announces it with a `cf-install-ready` event; `InstallApp` reads it through `useSyncExternalStore`, so the offer survives client-side navigation to `/profile#install`.

E2E: the manifest link's `crossorigin` attribute, and an offer dispatched on the dashboard that is still usable after opening "Install the app" from the user menu.

## Follow-up (2026-12-10): vessel logo

The brand mark is now a container vessel (three containers on deck, hull, one wave line), owner request. `BrandMark` takes `motion`; after owner feedback ("I requested an animated logo") it is `always` everywhere the logo appears: the vessel rides the swell (±3°, ~1px rise, 3.6 s) and the wave dashes flow astern (1.8 s); all motion stops with prefers-reduced-motion. `public/icons/*` (192, 512, maskable, apple-touch, svg), `src/app/favicon.ico` and the offline page were regenerated from the same drawing.

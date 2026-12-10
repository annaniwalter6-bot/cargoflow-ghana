import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Sends cookies with the web app manifest request (and same-origin scripts).
  // Without it, a deployment behind a login (e.g. Vercel Authentication on
  // staging) answers the manifest request with a login redirect, and browsers
  // never offer to install the app.
  crossOrigin: "use-credentials",
};

export default nextConfig;

import { webAppManifest } from "@/components/pwa/manifest";

export const dynamic = "force-static";

export function GET() {
  return new Response(JSON.stringify(webAppManifest()), {
    headers: { "content-type": "application/manifest+json; charset=utf-8" },
  });
}

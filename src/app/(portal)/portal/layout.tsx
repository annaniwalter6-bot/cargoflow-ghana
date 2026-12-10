import type { Metadata } from "next";

import { BrandMark } from "@/components/layout/brand";
import { InstallApp } from "@/components/pwa/install-app";
import { Button } from "@/components/ui/button";
import { logoutAction } from "@/features/auth/actions";
import { PortalNav } from "@/features/portal/components/portal-nav";
import { requireClient } from "@/lib/auth/guards";

export const metadata: Metadata = { title: { default: "Client portal", template: "%s · Client portal" } };

/**
 * Client portal shell — deliberately separate from the staff app (no staff
 * navigation, no access to staff routes). Staff are redirected to /dashboard.
 * Pages under this layout also call `requireClient()` themselves.
 */
export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const ctx = await requireClient();

  return (
    <div className="flex min-h-svh flex-col bg-background">
      <header className="border-b bg-navy-900 text-white">
        <div className="mx-auto flex h-14 w-full max-w-5xl items-center gap-3 px-4 sm:px-6">
          <BrandMark motion="always" className="size-7" />
          <div className="min-w-0 leading-tight">
            <p className="truncate text-sm font-semibold">{ctx.company.name}</p>
            <p className="text-[0.625rem] font-medium uppercase tracking-[0.16em] text-white/55">Client portal</p>
          </div>
          <div className="ml-auto flex items-center gap-3">
            <span className="hidden max-w-48 truncate text-sm text-white/75 sm:inline">
              {ctx.profile.fullName || ctx.profile.email}
            </span>
            <form action={logoutAction}>
              <Button
                type="submit"
                variant="outline"
                className="h-8 border-white/20 bg-transparent text-white hover:bg-white/10 hover:text-white"
              >
                Sign out
              </Button>
            </form>
          </div>
        </div>
      </header>
      <PortalNav />
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6">{children}</main>
      <footer className="border-t">
        <details className="mx-auto w-full max-w-5xl px-4 py-4 sm:px-6">
          <summary className="cursor-pointer text-sm font-medium text-primary">Install the CargoFlow app on this device</summary>
          <div className="pt-3">
            <InstallApp />
          </div>
        </details>
      </footer>
    </div>
  );
}

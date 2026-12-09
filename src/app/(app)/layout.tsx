import { cookies } from "next/headers";

import { AppSidebar } from "@/components/layout/app-sidebar";
import { AppTopbar } from "@/components/layout/app-topbar";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { getTopbarAlerts } from "@/features/dashboard/metrics";
import { isPlatformAdmin } from "@/lib/auth/context";
import { requireStaff } from "@/lib/auth/guards";

function environmentLabel(): string | undefined {
  const vercelEnv = process.env.VERCEL_ENV;
  if (vercelEnv === "production") return undefined;
  if (vercelEnv === "preview") return "Preview";
  if (process.env.NODE_ENV !== "production") return "Local development";
  return undefined;
}

/**
 * Staff application shell. `requireStaff()` redirects anonymous users to
 * /login, client portal users to /portal and users without an active
 * membership to /no-access.
 *
 * NOTE: layouts and pages render independently in the App Router, so every
 * page under this layout ALSO calls `requireStaff()` / `checkPermission()`
 * itself (cached per request). RLS remains the final authority on data.
 */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const ctx = await requireStaff();
  const [alerts, platformAdmin] = await Promise.all([getTopbarAlerts(ctx), isPlatformAdmin()]);

  // Persist the collapsed/expanded state across reloads (cookie set by SidebarProvider).
  const cookieStore = await cookies();
  const sidebarCookie = cookieStore.get("sidebar_state")?.value;
  const defaultOpen = sidebarCookie === undefined ? true : sidebarCookie === "true";

  return (
    <SidebarProvider defaultOpen={defaultOpen}>
      <AppSidebar
        permissions={ctx.permissions}
        companyName={ctx.company.name}
        badges={{ bookings: alerts.find((a) => a.id === "booking-requests")?.count ?? 0 }}
      />
      <SidebarInset className="min-w-0 bg-background">
        <AppTopbar
          environmentLabel={environmentLabel()}
          user={{ fullName: ctx.profile.fullName, email: ctx.profile.email, roleName: ctx.role.name, isPlatformAdmin: platformAdmin }}
          alerts={alerts}
        />
        <div className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 sm:px-6 lg:px-8">{children}</div>
      </SidebarInset>
    </SidebarProvider>
  );
}

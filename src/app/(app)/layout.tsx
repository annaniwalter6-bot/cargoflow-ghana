import { cookies } from "next/headers";

import { AppSidebar } from "@/components/layout/app-sidebar";
import { AppTopbar } from "@/components/layout/app-topbar";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";

function environmentLabel(): string | undefined {
  const vercelEnv = process.env.VERCEL_ENV;
  if (vercelEnv === "production") return undefined;
  if (vercelEnv === "preview") return "Preview";
  if (process.env.NODE_ENV !== "production") return "Local development";
  return undefined;
}

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  // Persist the collapsed/expanded state across reloads (cookie set by SidebarProvider).
  const cookieStore = await cookies();
  const sidebarCookie = cookieStore.get("sidebar_state")?.value;
  const defaultOpen = sidebarCookie === undefined ? true : sidebarCookie === "true";

  return (
    <SidebarProvider defaultOpen={defaultOpen}>
      <AppSidebar />
      <SidebarInset className="min-w-0 bg-background">
        <AppTopbar environmentLabel={environmentLabel()} />
        <div className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {children}
        </div>
      </SidebarInset>
    </SidebarProvider>
  );
}

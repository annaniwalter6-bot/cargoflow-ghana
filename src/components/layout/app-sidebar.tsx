"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { BrandMark, BrandWordmark } from "@/components/layout/brand";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from "@/components/ui/sidebar";
import { getVisibleGroups } from "@/config/navigation";

function isActivePath(pathname: string, slug: string) {
  return pathname === `/${slug}` || pathname.startsWith(`/${slug}/`);
}

interface AppSidebarProps {
  /**
   * Permission keys granted to the signed-in member. Only used to hide links the
   * user cannot open; every page re-checks on the server and RLS is the authority.
   * (Plain strings, because icon components cannot cross the server/client boundary.)
   */
  permissions: readonly string[];
  companyName: string;
  /** Counts shown next to a module (e.g. new booking requests). Zero hides the badge. */
  badges?: Record<string, number>;
}

export function AppSidebar({ permissions, companyName, badges = {} }: AppSidebarProps) {
  const pathname = usePathname();
  const { isMobile, setOpenMobile } = useSidebar();
  const groups = getVisibleGroups(permissions);

  return (
    <Sidebar collapsible="icon" aria-label="Primary navigation">
      <SidebarHeader className="h-14 justify-center border-b border-sidebar-border px-3 group-data-[collapsible=icon]:px-2">
        <Link
          href="/dashboard"
          className="flex items-center gap-2.5 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring"
          aria-label="CargoFlow Ghana — go to dashboard"
        >
          <BrandMark motion="always" className="group-data-[collapsible=icon]:size-7" />
          <BrandWordmark className="group-data-[collapsible=icon]:hidden" />
        </Link>
      </SidebarHeader>

      <SidebarContent className="gap-0 py-2">
        {groups.map((group) => (
          <SidebarGroup key={group.label} className="py-1.5">
            <SidebarGroupLabel className="text-[0.6875rem] font-semibold uppercase tracking-[0.12em] text-sidebar-foreground/50">
              {group.label}
            </SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {group.modules.map((mod) => {
                  const active = isActivePath(pathname, mod.slug);
                  const Icon = mod.icon;
                  return (
                    <SidebarMenuItem key={mod.slug}>
                      <SidebarMenuButton
                        asChild
                        isActive={active}
                        tooltip={mod.title}
                        className="h-9 gap-3 text-[0.8125rem] font-medium text-sidebar-foreground transition-colors hover:bg-sidebar-accent hover:text-white data-[active=true]:bg-sidebar-primary data-[active=true]:text-white data-[active=true]:shadow-sm"
                      >
                        <Link
                          href={`/${mod.slug}`}
                          id={`nav-${mod.slug}`}
                          aria-current={active ? "page" : undefined}
                          onClick={() => isMobile && setOpenMobile(false)}
                        >
                          <Icon aria-hidden="true" />
                          <span>{mod.title}</span>
                        </Link>
                      </SidebarMenuButton>
                      {(badges[mod.slug] ?? 0) > 0 && (
                        <SidebarMenuBadge className="rounded-full bg-warning px-1.5 text-[0.6875rem] font-semibold text-white" data-testid={`nav-badge-${mod.slug}`}>
                          {badges[mod.slug]}
                          <span className="sr-only"> new</span>
                        </SidebarMenuBadge>
                      )}
                    </SidebarMenuItem>
                  );
                })}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}
      </SidebarContent>

      <SidebarFooter className="border-t border-sidebar-border px-3 py-3 group-data-[collapsible=icon]:hidden">
        <p className="truncate text-[0.8125rem] font-medium text-sidebar-foreground" title={companyName}>
          {companyName}
        </p>
        <p className="text-[0.6875rem] leading-relaxed text-sidebar-foreground/55">
          Freight forwarding &amp; shipment management
        </p>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}

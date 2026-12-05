"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { Separator } from "@/components/ui/separator";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { getModuleForPath } from "@/config/navigation";

export function AppTopbar({ environmentLabel }: { environmentLabel?: string }) {
  const pathname = usePathname();
  const mod = getModuleForPath(pathname);

  return (
    <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center gap-2 border-b bg-card/90 px-3 backdrop-blur supports-[backdrop-filter]:bg-card/75 sm:px-4">
      <SidebarTrigger id="sidebar-toggle" className="-ml-1 text-muted-foreground hover:text-foreground" />
      <Separator orientation="vertical" className="mr-1 data-[orientation=vertical]:h-5" />

      <Breadcrumb className="min-w-0">
        <BreadcrumbList className="flex-nowrap">
          <BreadcrumbItem className="hidden sm:inline-flex">
            <BreadcrumbLink asChild>
              <Link href="/dashboard">CargoFlow</Link>
            </BreadcrumbLink>
          </BreadcrumbItem>
          {mod && (
            <>
              <BreadcrumbSeparator className="hidden sm:block" />
              <BreadcrumbItem className="min-w-0">
                <BreadcrumbPage className="truncate font-medium">{mod.title}</BreadcrumbPage>
              </BreadcrumbItem>
            </>
          )}
        </BreadcrumbList>
      </Breadcrumb>

      <div className="ml-auto flex items-center gap-2">
        {environmentLabel && (
          <span
            className="hidden items-center gap-1.5 rounded-md border border-warning/20 bg-warning-soft px-2 py-1 text-[0.6875rem] font-medium text-warning md:inline-flex"
            title="This is not a production environment"
          >
            {environmentLabel}
          </span>
        )}
      </div>
    </header>
  );
}

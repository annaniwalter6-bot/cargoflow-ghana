"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Fragment, useRef } from "react";
import { Bell, Building2, LogOut, MonitorDown, UserRound } from "lucide-react";

import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Separator } from "@/components/ui/separator";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { getBreadcrumbs } from "@/config/navigation";
import { logoutAction } from "@/features/auth/actions";
import { initialsFor } from "@/lib/initials";

export interface TopbarUser {
  fullName: string;
  email: string;
  roleName: string;
  /** CargoFlow platform administrator (sees the platform console link). */
  isPlatformAdmin?: boolean;
}

export interface TopbarAlert {
  id: string;
  label: string;
  href: string;
  tone: "danger" | "warning";
}

function NotificationsPopover({ alerts }: { alerts: TopbarAlert[] }) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          id="notifications-trigger"
          variant="ghost"
          size="icon"
          className="relative size-8 text-muted-foreground hover:text-foreground"
          aria-label={alerts.length ? `Notifications (${alerts.length})` : "Notifications"}
        >
          <Bell className="size-4" aria-hidden="true" />
          {alerts.length > 0 && (
            <span className="absolute top-1 right-1 size-2 rounded-full bg-danger ring-2 ring-card" aria-hidden="true" />
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-0">
        <div className="border-b px-4 py-3">
          <p className="text-sm font-semibold">Alerts</p>
        </div>
        {alerts.length === 0 ? (
          <div className="px-4 py-6 text-center">
            <p className="text-sm font-medium">No notifications</p>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
              Overdue tasks, container free-time deadlines and delayed shipments will appear here.
            </p>
          </div>
        ) : (
          <ul className="divide-y" aria-label="Alerts">
            {alerts.map((a) => (
              <li key={a.id}>
                <Link href={a.href} className="flex items-start gap-2.5 px-4 py-3 text-sm hover:bg-muted/50">
                  <span className={`mt-1.5 size-2 shrink-0 rounded-full ${a.tone === "danger" ? "bg-danger" : "bg-warning"}`} aria-hidden="true" />
                  {a.label}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  );
}

function UserMenu({ user }: { user: TopbarUser }) {
  // The sign-out form lives outside the menu so it is still mounted when the
  // menu closes on select; the item submits it programmatically.
  const formRef = useRef<HTMLFormElement>(null);
  const displayName = user.fullName || user.email;

  return (
    <>
      <form ref={formRef} action={logoutAction} className="hidden" aria-hidden="true" />
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            id="user-menu-trigger"
            variant="ghost"
            className="h-9 gap-2 px-1.5 sm:px-2"
            aria-label={`Account menu for ${displayName}`}
          >
            <Avatar size="sm">
              <AvatarFallback className="bg-primary text-[0.625rem] font-semibold text-primary-foreground">
                {initialsFor(user.fullName, user.email)}
              </AvatarFallback>
            </Avatar>
            <span className="hidden max-w-40 truncate text-sm font-medium md:inline">{displayName}</span>
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-60">
          <DropdownMenuLabel className="space-y-0.5 font-normal">
            <p className="truncate text-sm font-medium">{displayName}</p>
            <p className="truncate text-xs text-muted-foreground">{user.email}</p>
            <p className="pt-1 text-xs font-medium text-primary">{user.roleName}</p>
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem asChild>
            <Link href="/profile">
              <UserRound aria-hidden="true" />
              My profile
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <Link href="/profile#install">
              <MonitorDown aria-hidden="true" />
              Install the app
            </Link>
          </DropdownMenuItem>
          {user.isPlatformAdmin && (
            <DropdownMenuItem asChild>
              <Link href="/platform">
                <Building2 aria-hidden="true" />
                Platform console
              </Link>
            </DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => formRef.current?.requestSubmit()}>
            <LogOut aria-hidden="true" />
            Sign out
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
}

export function AppTopbar({ environmentLabel, user, alerts = [] }: { environmentLabel?: string; user: TopbarUser; alerts?: TopbarAlert[] }) {
  const pathname = usePathname();
  const crumbs = getBreadcrumbs(pathname);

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
          {crumbs.map((crumb, i) => {
            const last = i === crumbs.length - 1;
            return (
              <Fragment key={crumb.href}>
                <BreadcrumbSeparator className={i === 0 ? "hidden sm:block" : undefined} />
                <BreadcrumbItem className={last ? "min-w-0" : "hidden sm:inline-flex"}>
                  {last ? (
                    <BreadcrumbPage className="truncate font-medium">{crumb.label}</BreadcrumbPage>
                  ) : (
                    <BreadcrumbLink asChild>
                      <Link href={crumb.href}>{crumb.label}</Link>
                    </BreadcrumbLink>
                  )}
                </BreadcrumbItem>
              </Fragment>
            );
          })}
        </BreadcrumbList>
      </Breadcrumb>

      <div className="ml-auto flex items-center gap-1.5">
        {environmentLabel && (
          <span
            className="mr-1 hidden items-center gap-1.5 rounded-md border border-warning/20 bg-warning-soft px-2 py-1 text-[0.6875rem] font-medium text-warning md:inline-flex"
            title="This is not a production environment"
          >
            {environmentLabel}
          </span>
        )}
        <NotificationsPopover alerts={alerts} />
        <UserMenu user={user} />
      </div>
    </header>
  );
}

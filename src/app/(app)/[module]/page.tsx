import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { EmptyState } from "@/components/data/empty-state";
import { StatusBadge } from "@/components/data/status-badge";
import { AccessDenied } from "@/components/layout/access-denied";
import { PageHeader } from "@/components/layout/page-header";
import { ALL_MODULES, canAccessModule, getModuleBySlug } from "@/config/navigation";
import { requireStaff } from "@/lib/auth/guards";

/**
 * Temporary route for modules that are not implemented yet. Each module gets
 * its own static route as it is delivered (static routes take precedence), and
 * its entry here becomes unused. Unknown slugs return 404.
 */
export const dynamicParams = false;

/** Modules that already have their own route. */
const BUILT_MODULES = new Set(["dashboard", "clients", "admin", "audit", "shipments", "containers", "vessels", "tasks", "invoices", "payments", "bookings", "documents", "compliance"]);

export function generateStaticParams() {
  return ALL_MODULES.filter((m) => !BUILT_MODULES.has(m.slug)).map((m) => ({ module: m.slug }));
}

type Props = { params: Promise<{ module: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { module: slug } = await params;
  const mod = getModuleBySlug(slug);
  return mod ? { title: mod.title, description: mod.description } : {};
}

export default async function ModulePlaceholderPage({ params }: Props) {
  const { module: slug } = await params;
  const mod = getModuleBySlug(slug);
  if (!mod) notFound();

  // Page-level guard (layouts do not protect pages on their own).
  const ctx = await requireStaff();
  if (!canAccessModule(mod.slug, ctx.permissions)) return <AccessDenied />;

  return (
    <div className="space-y-6">
      <PageHeader
        title={mod.title}
        description={mod.description}
        actions={<StatusBadge tone="neutral" label={`Scheduled · Phase ${mod.phase}`} />}
      />
      <EmptyState
        icon={mod.icon}
        title={`${mod.title} is not available yet`}
        description={`This module is planned for Phase ${mod.phase} of the delivery roadmap. No sample or mock data is shown — records will appear here once the module is built and connected to the database.`}
      />
    </div>
  );
}

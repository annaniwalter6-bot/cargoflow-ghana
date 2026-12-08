import type { Metadata } from "next";

import { AccessDenied } from "@/components/layout/access-denied";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { TemplateForm } from "@/features/workflows/components/template-forms";
import { checkPermission } from "@/lib/auth/guards";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Milestone workflows" };

export default async function WorkflowsPage() {
  const guard = await checkPermission("workflows.manage");
  if (!guard.allowed) return <AccessDenied title="Milestone workflows" />;
  const db = await createClient();
  const { data } = await db
    .from("milestone_templates")
    .select("id, direction, name, description, sort_order, is_required, is_active")
    .eq("company_id", guard.ctx.company.id)
    .order("sort_order")
    .order("name");
  const templates = data ?? [];

  return (
    <div className="max-w-5xl space-y-6">
      <PageHeader
        eyebrow="Administration"
        title="Milestone workflows"
        description="Templates copied onto each new shipment. Required milestones must be completed before a shipment can be completed; optional ones can be marked not applicable. Changes apply to shipments booked afterwards."
      />
      {(["import", "export"] as const).map((direction) => {
        const rows = templates.filter((t) => t.direction === direction);
        const nextOrder = (rows.reduce((m, t) => Math.max(m, t.sort_order), 0) || 0) + 10;
        return (
          <Card key={direction} className="shadow-surface">
            <CardHeader>
              <CardTitle className="text-sm">{direction === "import" ? "Import workflow" : "Export workflow"}</CardTitle>
              <CardDescription>
                {rows.filter((t) => t.is_active).length} active milestones · {rows.filter((t) => t.is_active && t.is_required).length} required
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <ol className="space-y-3" aria-label={`${direction} milestone templates`}>
                {rows.map((t) => (
                  <li key={t.id} className={t.is_active ? undefined : "opacity-60"}>
                    <TemplateForm
                      direction={direction}
                      template={{ id: t.id, name: t.name, description: t.description, sortOrder: t.sort_order, isRequired: t.is_required, isActive: t.is_active }}
                    />
                  </li>
                ))}
              </ol>
              <div className="rounded-md border border-dashed p-3">
                <TemplateForm direction={direction} nextOrder={nextOrder} />
              </div>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}

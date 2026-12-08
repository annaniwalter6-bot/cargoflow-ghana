import type { Metadata } from "next";

import { StatusBadge } from "@/components/data/status-badge";
import { AccessDenied } from "@/components/layout/access-denied";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ImportSchedulesForm } from "@/features/vessels/components/vessel-forms";
import { SCHEDULE_CSV_TEMPLATE } from "@/features/vessels/csv";
import { SCHEDULE_PROVIDERS } from "@/features/vessels/providers";
import { checkPermission } from "@/lib/auth/guards";

export const metadata: Metadata = { title: "Import vessel schedules" };

export default async function ImportSchedulesPage() {
  const guard = await checkPermission("vessels.manage");
  if (!guard.allowed) return <AccessDenied title="Import vessel schedules" />;
  const template = `data:text/csv;charset=utf-8,${encodeURIComponent(SCHEDULE_CSV_TEMPLATE)}`;
  return (
    <div className="max-w-4xl space-y-6">
      <PageHeader
        eyebrow="Vessel schedules"
        title="Import vessel schedules"
        description="Rows are matched on vessel + voyage + port: existing schedules are updated, new ones added. If any row is invalid, nothing is imported."
      />
      <Card className="shadow-surface">
        <CardHeader>
          <CardTitle className="text-sm">Upload CSV</CardTitle>
          <CardDescription>
            Times without a time zone are read as GMT. Dates may be YYYY-MM-DD HH:mm or DD/MM/YYYY HH:mm.{" "}
            <a href={template} download="vessel-schedule-template.csv" className="font-medium text-primary hover:underline">
              Download the template
            </a>
            . Excel import is coming later — for now use File → Save As → CSV in Excel.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ImportSchedulesForm />
        </CardContent>
      </Card>
      <Card className="shadow-surface">
        <CardHeader>
          <CardTitle className="text-sm">Schedule sources</CardTitle>
          <CardDescription>Automatic feeds are only switched on once the company has authorised access from the operator.</CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="divide-y rounded-md border text-sm" aria-label="Schedule sources">
            {SCHEDULE_PROVIDERS.map((p) => (
              <li key={p.id} className="flex flex-col gap-1 px-3 py-2 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="font-medium">{p.name}</p>
                  <p className="text-xs text-muted-foreground">{p.description}</p>
                </div>
                <StatusBadge tone={p.status === "available" ? "success" : "neutral"} label={p.status === "available" ? "Available" : "Not configured"} />
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}

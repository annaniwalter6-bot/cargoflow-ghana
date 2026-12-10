import type { Metadata } from "next";

import { PageHeader } from "@/components/layout/page-header";
import { InstallApp } from "@/components/pwa/install-app";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ChangePasswordForm, ProfileForm } from "@/features/auth/components/profile-forms";
import { requireStaff } from "@/lib/auth/guards";

export const metadata: Metadata = { title: "My profile" };

export default async function ProfilePage() {
  const ctx = await requireStaff();

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Account"
        title="My profile"
        description={`${ctx.role.name} at ${ctx.company.name}.`}
      />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="shadow-surface">
          <CardHeader>
            <CardTitle className="text-sm">Personal details</CardTitle>
            <CardDescription>Your name and phone number are visible to colleagues in your company.</CardDescription>
          </CardHeader>
          <CardContent>
            <ProfileForm email={ctx.profile.email} fullName={ctx.profile.fullName} phone={ctx.profile.phone} />
          </CardContent>
        </Card>
        <Card className="shadow-surface">
          <CardHeader>
            <CardTitle className="text-sm">Password</CardTitle>
            <CardDescription>Changing your password signs you out on your other devices.</CardDescription>
          </CardHeader>
          <CardContent>
            <ChangePasswordForm />
          </CardContent>
        </Card>
      </div>
      <Card className="shadow-surface" id="install">
        <CardHeader>
          <CardTitle className="text-sm">Install the app</CardTitle>
          <CardDescription>Use CargoFlow like a normal program on your computer, or from your phone&apos;s home screen.</CardDescription>
        </CardHeader>
        <CardContent>
          <InstallApp />
        </CardContent>
      </Card>
    </div>
  );
}

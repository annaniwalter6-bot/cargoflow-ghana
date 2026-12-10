import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { BrandMark } from "@/components/layout/brand";
import { logoutAction } from "@/features/auth/actions";
import { getAuthContext, isPlatformAdmin } from "@/lib/auth/context";

/**
 * CargoFlow platform console (the owner's own accounts only). Every page
 * re-checks `isPlatformAdmin()`; the RPCs check it again in the database.
 */
export default async function PlatformLayout({ children }: { children: React.ReactNode }) {
  const ctx = await getAuthContext();
  if (ctx.status === "anonymous") redirect("/login?next=%2Fplatform");
  if (!(await isPlatformAdmin())) notFound();

  return (
    <div className="min-h-svh bg-background">
      <header className="bg-navy-900 text-white">
        <div className="mx-auto flex h-14 w-full max-w-[1200px] items-center gap-3 px-4 sm:px-6">
          <BrandMark motion="always" className="size-7" />
          <p className="text-sm font-semibold tracking-tight">CargoFlow Platform</p>
          <nav className="ml-auto flex items-center gap-4 text-sm text-white/75">
            {ctx.status === "staff" && (
              <Link href="/dashboard" className="hover:text-white">
                My workspace
              </Link>
            )}
            <form action={logoutAction}>
              <button type="submit" className="hover:text-white">
                Sign out
              </button>
            </form>
          </nav>
        </div>
      </header>
      <main className="mx-auto w-full max-w-[1200px] px-4 py-6 sm:px-6">{children}</main>
    </div>
  );
}

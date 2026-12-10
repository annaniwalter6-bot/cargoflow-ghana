import { BrandMark } from "@/components/layout/brand";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-svh lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
      <aside className="relative isolate hidden flex-col justify-between overflow-hidden bg-navy-900 p-10 text-white lg:flex">
        <div aria-hidden="true" className="rainbow-ribbon absolute -right-24 top-[18%] -z-10 h-[34rem] w-[16rem]" />
        <div className="flex items-center gap-3">
          <BrandMark motion="always" className="size-9" />
          <div className="leading-none">
            <p className="text-base font-semibold tracking-tight">CargoFlow</p>
            <p className="mt-1 text-[0.625rem] font-medium uppercase tracking-[0.18em] text-white/55">Ghana</p>
          </div>
        </div>
        <div className="max-w-md space-y-4">
          <h2 className="text-[1.75rem] font-semibold leading-tight tracking-tight text-white">
            Every shipment, document and invoice in one controlled workspace.
          </h2>
          <p className="text-sm leading-relaxed text-white/65">
            Import and export operations, customs and port compliance, finance and client tracking for Ghanaian
            freight forwarders.
          </p>
        </div>
        <p className="text-xs text-white/40">Each company works in its own private, access-controlled workspace.</p>
      </aside>

      <main className="flex items-center justify-center bg-background px-4 py-10 sm:px-8">
        <div className="w-full max-w-sm">
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            <BrandMark motion="always" className="size-9" />
            <p className="text-base font-semibold tracking-tight">CargoFlow Ghana</p>
          </div>
          {children}
          <p className="mt-10 text-center text-xs text-muted-foreground">Designed and built by Mr. Ami</p>
        </div>
      </main>
    </div>
  );
}

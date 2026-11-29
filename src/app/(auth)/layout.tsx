import type { ReactNode } from "react";
import { SiteHeader } from "@/app/brand-glyph";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <SiteHeader home />
      <main className="flex flex-1 items-center justify-center px-4 py-10">
        <div className="w-full max-w-sm rounded-sm border border-tinta/15 bg-white p-6 sm:p-8">{children}</div>
      </main>
    </>
  );
}

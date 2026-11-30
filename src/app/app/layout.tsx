import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense, type ReactNode } from "react";
import { SiteHeader } from "@/app/brand-glyph";
import { createClient } from "@/lib/supabase/server";
import { SignOutForm } from "./sign-out-form";
import { TimeZoneCookie } from "./time-zone-cookie";

// The session check lives here so every route under /app gets it.
export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-1 flex-col">
      <SiteHeader>
        <Suspense fallback={<span className="text-sm text-sobre-tinta">Cargando…</span>}>
          <Account />
        </Suspense>
      </SiteHeader>
      {children}
      <TimeZoneCookie />
    </div>
  );
}

// Request-time only (behind <Suspense>): connection() keeps it out of the runtime prefetch,
// where cookies() resolves but Supabase's token-expiry check may not read the current time.
async function Account() {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  return (
    <div className="flex min-w-0 items-center gap-3">
      <span className="truncate text-sm text-sobre-tinta">{user.email}</span>
      <SignOutForm />
    </div>
  );
}

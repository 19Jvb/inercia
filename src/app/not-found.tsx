import type { Metadata } from "next";
import Link from "next/link";
import { SiteHeader } from "@/app/brand-glyph";
import { secondaryButton } from "@/app/ui";

export const metadata: Metadata = { title: "Página no encontrada" };

export default function NotFound() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col items-start gap-4 px-3 py-8 sm:px-4">
        <h1 className="font-display text-3xl font-bold text-tinta">No encontramos esta página.</h1>
        <Link href="/" className={secondaryButton}>
          Ir al inicio
        </Link>
      </main>
    </>
  );
}

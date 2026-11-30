import Link from "next/link";
import { SiteHeader } from "@/app/brand-glyph";
import { secondaryButton } from "@/app/ui";

// The same page for an id that is not a uuid, one that does not exist and someone else's: nothing tells them apart.
export default function HabitNotFound() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col items-start gap-4 px-3 py-8 sm:px-4">
        <h1 className="font-display text-3xl font-bold text-tinta">No encontramos ese hábito.</h1>
        <p className="text-secundario">Puede que se haya borrado o que el enlace no esté bien.</p>
        <Link href="/app" className={secondaryButton}>
          Tus hábitos
        </Link>
      </main>
    </>
  );
}

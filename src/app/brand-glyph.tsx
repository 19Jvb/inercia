import Link from "next/link";
import type { ReactNode } from "react";
import { inkFocusRing } from "@/app/ui";
import { PAINT } from "@/lib/velodrome";

// The brand: its colour (theme-color, manifest and icons), its one-line pitch (every page's description and the manifest) and its mark.
export const BRAND_COLOR = PAINT.tinta;
export const BRAND_DESCRIPTION =
  "Crea tus hábitos diarios, márcalos cada día y deja que la racha te empuje. Prueba la cuenta demo sin registrarte.";

// A ball rolling over three banked track lines (blue band, ink measuring line, red sprinter line) on a 24 grid.
// `ink` paints the ball and the measuring line: the text colour in the page, white on the ink of the icons. The same
// drawing is the favicon (icon.svg, written out by hand) and the app icons (app-icon.tsx).
export const brandDrawing = (ink: string) => (
  <g strokeWidth="2.5" strokeLinecap="round">
    <line x1="3" y1="21" x2="21" y2="16" stroke={PAINT.azul} />
    <line x1="3" y1="17.5" x2="21" y2="12.5" stroke={ink} />
    <line x1="3" y1="14" x2="21" y2="9" stroke={PAINT.esprinter} />
    <circle cx="8.5" cy="7.5" r="3.5" fill={ink} />
  </g>
);

export function BrandGlyph() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="size-[1em] shrink-0">
      {brandDrawing("currentColor")}
    </svg>
  );
}

// The track lines painted under the header plate, from the plate down: blue band, ink line, light blue stayers' line
// and the red sprinter line.
function TrackLines() {
  return (
    <div aria-hidden="true" className="flex flex-col">
      <span className="h-[3px] bg-pista-azul" />
      <span className="h-[3px] bg-tinta" />
      <span className="h-[3px] bg-stayers" />
      <span className="h-[3px] bg-esprinter" />
    </div>
  );
}

// Every page but the landing: the scoreboard plate with the name in tiza and, below, the track lines. On the auth
// pages the name is the way home; `children` is what goes on its right (the account in /app), or below it where both
// do not fit (a phone at 320 px or the text at 200 %).
export function SiteHeader({ home = false, children }: { home?: boolean; children?: ReactNode }) {
  const brand = "inline-flex min-h-11 items-center gap-2 font-display text-2xl font-bold tracking-wide";
  const name = (
    <>
      <BrandGlyph />
      Inercia
    </>
  );

  return (
    <header className="bg-tinta text-tiza">
      <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-x-4 gap-y-1 px-3 py-1.5 sm:px-4">
        {home ? (
          <Link href="/" className={`${brand} rounded-[3px] px-1 focus-visible:outline-2 focus-visible:outline-offset-2 ${inkFocusRing}`}>
            {name}
          </Link>
        ) : (
          <span className={brand}>{name}</span>
        )}
        {children}
      </div>
      <TrackLines />
    </header>
  );
}

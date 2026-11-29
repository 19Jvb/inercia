// Shared Tailwind classes: one focus ring, one button base and one text input for every page.
export const focusRing = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pista-azul";
// On the ink plate of the header the blue ring would not show: the same ring in the slats' colour.
export const inkFocusRing = "focus-visible:outline-lama!";
// Pressing gives way a little (no movement with reduced motion).
export const pressable = "motion-safe:transition-transform motion-safe:duration-150 motion-safe:ease-out motion-safe:active:scale-[0.97]";
export const buttonBase = `inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-[3px] px-4 font-semibold disabled:cursor-not-allowed disabled:opacity-60 ${pressable} ${focusRing}`;
const buttonClass = `${buttonBase} text-sm`;
export const primaryButton = `${buttonClass} bg-pista-azul text-white hover:bg-tinta`;
export const secondaryButton = `${buttonClass} border border-tinta/40 bg-white text-tinta hover:bg-tiza`;
export const inputClass = `min-h-11 w-full rounded-[3px] border border-tinta/40 bg-white px-3 text-base text-tinta aria-invalid:border-red-700 ${focusRing}`;

// What the client needs of a habit, without zod: client components import it from here, and the schemas in
// @/lib/habits (which re-exports all of it) come only when a form is sent.

// The only palette: ids match the DB check constraint, labels are what the user sees. Each color is one tone
// (globals.css, --color-habit-<id>), all of the same lightness: white text on it reaches 4.5:1 and it reads at 3:1 or
// more on white and on the tiza ground. It runs along the habit's track: the swatch, the done heatmap cells, the fill
// of a marked day, the link between two of them and the current streak. Tailwind only generates classes written out
// in full, hence the repetition.
export const HABIT_COLORS = {
  red: {
    label: "Granate",
    swatch: "bg-habit-red",
    done: "border-habit-red bg-habit-red",
    streak: "text-habit-red",
    link: "bg-habit-red",
  },
  orange: {
    label: "Teja",
    swatch: "bg-habit-orange",
    done: "border-habit-orange bg-habit-orange",
    streak: "text-habit-orange",
    link: "bg-habit-orange",
  },
  amber: {
    label: "Mostaza",
    swatch: "bg-habit-amber",
    done: "border-habit-amber bg-habit-amber",
    streak: "text-habit-amber",
    link: "bg-habit-amber",
  },
  green: {
    label: "Pino",
    swatch: "bg-habit-green",
    done: "border-habit-green bg-habit-green",
    streak: "text-habit-green",
    link: "bg-habit-green",
  },
  blue: {
    label: "Azul",
    swatch: "bg-habit-blue",
    done: "border-habit-blue bg-habit-blue",
    streak: "text-habit-blue",
    link: "bg-habit-blue",
  },
  violet: {
    label: "Índigo",
    swatch: "bg-habit-violet",
    done: "border-habit-violet bg-habit-violet",
    streak: "text-habit-violet",
    link: "bg-habit-violet",
  },
} as const;

type HabitColor = keyof typeof HABIT_COLORS;
export const COLOR_IDS = Object.keys(HABIT_COLORS) as [HabitColor, ...HabitColor[]];

// The DB only accepts palette ids; the secondary grey is for anything else, so a bad row still renders.
const UNKNOWN_COLOR = {
  swatch: "bg-secundario",
  done: "border-secundario bg-secundario",
  streak: "text-secundario",
  link: "bg-secundario",
};

export function habitColor(color: string): typeof UNKNOWN_COLOR {
  return Object.hasOwn(HABIT_COLORS, color) ? HABIT_COLORS[color as HabitColor] : UNKNOWN_COLOR;
}

// The page h1: where focus goes when the focused habit disappears.
export const HABITS_HEADING_ID = "habits-heading";

export type ActionResult = { ok: true } | { ok: false; error: string };

export const DESCRIPTION_MAX = 280;
export const DESCRIPTION_TOO_LONG = `La descripción admite ${DESCRIPTION_MAX} caracteres como máximo`;

export const HABIT_GONE = "Ese hábito ya no existe.";

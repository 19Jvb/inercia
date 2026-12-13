import { z } from "zod";
import { GENERIC_ERROR } from "@/lib/auth";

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

export const DUPLICATE_HABIT = "Ya tienes un hábito con ese nombre.";

// The habits_limit trigger (supabase/migrations/*_security_limits.sql) holds the same number.
export const MAX_HABITS = 50;
export const HABIT_LIMIT = `Has llegado al máximo de ${MAX_HABITS} hábitos.`;

// The page h1: where focus goes when the focused habit disappears.
export const HABITS_HEADING_ID = "habits-heading";

export type ActionResult = { ok: true } | { ok: false; error: string };

const EMPTY_NAME = "Escribe un nombre";
// Also the bot's (src/lib/telegram-bot.ts): same rules, same messages.
export const HabitName = z.string(EMPTY_NAME).trim().min(1, EMPTY_NAME).max(60, "Máximo 60 caracteres");
const HabitId = z.uuid(GENERIC_ERROR);

const HabitColorId = z.enum(COLOR_IDS, "Elige un color");

export const DESCRIPTION_MAX = 280;
export const DESCRIPTION_TOO_LONG = `La descripción admite ${DESCRIPTION_MAX} caracteres como máximo`;
// Blank is null: the DB takes no empty description.
export const HabitDescription = z
  .string(GENERIC_ERROR)
  .trim()
  .max(DESCRIPTION_MAX, DESCRIPTION_TOO_LONG)
  .transform((description) => description || null);
const TARGET_ERROR = "Elige un objetivo";
const WeeklyTarget = z.number(TARGET_ERROR).int(TARGET_ERROR).min(1, TARGET_ERROR).max(7, TARGET_ERROR);

// The object-level message covers a body that is not an object (forged request): zod's default is English.
// Description and target are optional: the DB defaults are null and 7.
export const NewHabit = z.object(
  { name: HabitName, color: HabitColorId, description: HabitDescription.optional(), weekly_target: WeeklyTarget.optional() },
  GENERIC_ERROR,
);
// The four columns of the habits update grant.
export const EditHabit = z.object(
  { id: HabitId, name: HabitName, color: HabitColorId, description: HabitDescription, weekly_target: WeeklyTarget },
  GENERIC_ERROR,
);
export const RenameHabit = z.object({ id: HabitId, name: HabitName }, GENERIC_ERROR);
export const HabitRef = z.object({ id: HabitId }, GENERIC_ERROR);
// done is the intent (mark or unmark), not a toggle: a stale screen still ends in the state the user saw.
// The day's range depends on the user's today, so the action checks it with isEditableDay.
export const CheckIn = z.object({ habitId: HabitId, day: z.string(GENERIC_ERROR), done: z.boolean(GENERIC_ERROR) }, GENERIC_ERROR);

// loadSampleData takes nothing from the client: anything sent (a forged request) is rejected.
export const NoInput = z.undefined(GENERIC_ERROR);

export const OUT_OF_RANGE = "Solo puedes marcar días desde el 1 de enero de 2000 hasta hoy.";

export const HABIT_GONE = "Ese hábito ya no existe.";

// Translates by Postgres error code, never by the raw message.
export function habitErrorMessage(code: string | undefined): string {
  return code === "23505" ? DUPLICATE_HABIT : GENERIC_ERROR;
}

// The habits_limit trigger raises check_violation (23514) with this fixed message. The message is only used to tell it
// apart from the table's own checks (name, color), never shown.
const LIMIT_MESSAGE = "Habit limit reached";

export function newHabitErrorMessage(error: { code: string; message: string }): string {
  return error.code === "23514" && error.message === LIMIT_MESSAGE ? HABIT_LIMIT : habitErrorMessage(error.code);
}

// The <id> of /app/habitos/<id> (any segment: the proxy checks it), or null on any other path.
export function historyHabitId(pathname: string): string | null {
  return /^\/app\/habitos\/([^/]+)$/.exec(pathname)?.[1] ?? null;
}

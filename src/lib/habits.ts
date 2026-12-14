import { z } from "zod";
import { GENERIC_ERROR } from "@/lib/auth";
import { COLOR_IDS, DESCRIPTION_MAX, DESCRIPTION_TOO_LONG } from "@/lib/habit-basics";

export {
  COLOR_IDS,
  DESCRIPTION_MAX,
  DESCRIPTION_TOO_LONG,
  HABIT_COLORS,
  HABIT_GONE,
  HABITS_HEADING_ID,
  habitColor,
} from "@/lib/habit-basics";
export type { ActionResult } from "@/lib/habit-basics";

export const DUPLICATE_HABIT = "Ya tienes un hábito con ese nombre.";

// The habits_limit trigger (supabase/migrations/*_security_limits.sql) holds the same number.
export const MAX_HABITS = 50;
export const HABIT_LIMIT = `Has llegado al máximo de ${MAX_HABITS} hábitos.`;

const EMPTY_NAME = "Escribe un nombre";
// Also the bot's (src/lib/telegram-bot.ts): same rules, same messages.
export const HabitName = z.string(EMPTY_NAME).trim().min(1, EMPTY_NAME).max(60, "Máximo 60 caracteres");
const HabitId = z.uuid(GENERIC_ERROR);

const HabitColorId = z.enum(COLOR_IDS, "Elige un color");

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

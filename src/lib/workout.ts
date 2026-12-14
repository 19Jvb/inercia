// Training sets of a habit (workout_sets): the form's validation and the database's errors, with the figures of
// @/lib/workout-figures (re-exported here). Shared by the web and the bot.
import { z } from "zod";
import { GENERIC_ERROR } from "@/lib/auth";

export * from "@/lib/workout-figures";

// The workout_sets_limit trigger holds the same number and raises check_violation (23514) with this fixed message.
export const SET_LIMIT = "Has llegado al máximo de 100 series de este hábito por hoy.";
const SET_LIMIT_MESSAGE = "Set limit reached";

// Translates by Postgres error code, never by the raw message.
export function setsErrorMessage(error: { code: string; message: string }): string {
  return error.code === "23514" && error.message === SET_LIMIT_MESSAGE ? SET_LIMIT : GENERIC_ERROR;
}

const KG_EMPTY = "Escribe los kg; 0 si es peso corporal";
const KG_RANGE = "Los kg van de 0 a 1000";

// «62,5» or «62.5», 0 (bodyweight) to 1000 and 2 decimals at most (the DB column is numeric(6,2), which would round).
export function parseKg(text: string): { ok: true; kg: number } | { ok: false; error: string } {
  const value = text.trim();
  if (!value) return { ok: false, error: KG_EMPTY };
  const match = /^-?\d+(?:[.,](\d+))?$/.exec(value);
  if (!match) return { ok: false, error: "Escribe los kg con un número, como 62,5" };
  const kg = Number(value.replace(",", "."));
  if (kg < 0 || kg > 1000) return { ok: false, error: KG_RANGE };
  if ((match[1]?.length ?? 0) > 2) return { ok: false, error: "Los kg admiten 2 decimales como máximo" };
  return { ok: true, kg };
}

const EXERCISE_EMPTY = "Escribe el ejercicio";
const SETS_RANGE = "Las series van de 1 a 20";
const REPS_RANGE = "Las repeticiones van de 1 a 1000";

// What the form sends, as typed (strings): the same rules on the client and on the server.
export const NewSets = z.object(
  {
    habitId: z.uuid(GENERIC_ERROR),
    exercise: z.string(EXERCISE_EMPTY).trim().min(1, EXERCISE_EMPTY).max(60, "El ejercicio admite 60 caracteres como máximo"),
    sets: z.coerce.number(SETS_RANGE).int(SETS_RANGE).min(1, SETS_RANGE).max(20, SETS_RANGE),
    reps: z.coerce.number(REPS_RANGE).int(REPS_RANGE).min(1, REPS_RANGE).max(1000, REPS_RANGE),
    kg: z.string(KG_EMPTY).transform((text, ctx) => {
      const parsed = parseKg(text);
      if (parsed.ok) return parsed.kg;
      ctx.addIssue({ code: "custom", message: parsed.error });
      return z.NEVER;
    }),
  },
  GENERIC_ERROR,
);

// A line the bot reads as sets, read from the end: the kg (comma or dot, «kg» after it optional, stuck or not), before
// them «SxR» (x, X or ×) or just the reps (1 set), and the rest is the exercise (numbers allowed). The same rules as the
// form (NewSets). null when it is not understood.
const SET_LINE = /^(.+?)\s+(?:(\d+)[x×](\d+)|(\d+))\s+(\S+?)(?:\s*kg)?$/i;
const SetLine = NewSets.omit({ habitId: true });

export function parseSetLine(line: string): { exercise: string; sets: number; reps: number; kg: number } | null {
  const match = SET_LINE.exec(line.trim());
  if (!match) return null;
  const [, exercise, sets, reps, single, kg] = match;
  const parsed = SetLine.safeParse({ exercise, sets: sets ?? "1", reps: reps ?? single, kg });
  return parsed.success ? parsed.data : null;
}

export const SetRef = z.object({ habitId: z.uuid(GENERIC_ERROR), id: z.uuid(GENERIC_ERROR) }, GENERIC_ERROR);

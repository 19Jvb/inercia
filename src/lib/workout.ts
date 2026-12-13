// Training sets of a habit (workout_sets): validation, the day's list, «La última vez», the progression and the records.
// Pure functions shared by the web and the bot. Sets come in the order they were logged (created_at); an exercise is
// grouped case-insensitively and named as its most recent set.
import { z } from "zod";
import { GENERIC_ERROR } from "@/lib/auth";
import { addDays, type Day, longDay } from "@/lib/dates";

export type WorkoutSet = { id: string; day: Day; exercise: string; reps: number; kg: number };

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

const NUMBER = new Intl.NumberFormat("es-ES", { maximumFractionDigits: 2 });
export const formatNumber = (n: number) => NUMBER.format(n);
export const kgText = (kg: number) => (kg === 0 ? "peso corporal" : `${formatNumber(kg)} kg`);
// «8 × 60 kg», «12 × peso corporal».
export const setText = ({ reps, kg }: { reps: number; kg: number }) => `${formatNumber(reps)} × ${kgText(kg)}`;

export const exerciseKey = (exercise: string) => exercise.toLowerCase();

// Consecutive identical sets (same reps and kg) of one exercise, with the last of them: the one a delete removes.
export type SetGroup = { count: number; reps: number; kg: number; last: WorkoutSet };

export function groupRuns(sets: WorkoutSet[]): SetGroup[] {
  const groups: SetGroup[] = [];
  for (const set of sets) {
    const group = groups.at(-1);
    if (group && group.reps === set.reps && group.kg === set.kg) {
      group.count++;
      group.last = set;
    } else {
      groups.push({ count: 1, reps: set.reps, kg: set.kg, last: set });
    }
  }
  return groups;
}

// «3 × 8 · 60 kg».
export const groupText = (group: SetGroup) => `${formatNumber(group.count)} × ${formatNumber(group.reps)} · ${kgText(group.kg)}`;

// «La última vez, el 9 de diciembre de 2026: 3 × 8 · 60 kg, 1 × 6 · 62,5 kg».
export const lastTimeText = ({ day, groups }: { day: Day; groups: SetGroup[] }) =>
  `La última vez, el ${longDay(day)}: ${groups.map(groupText).join(", ")}`;

export type Exercise = { key: string; name: string; sets: WorkoutSet[] };

export function exercises(sets: WorkoutSet[]): Exercise[] {
  const byKey = new Map<string, Exercise>();
  for (const set of sets) {
    const key = exerciseKey(set.exercise);
    const found = byKey.get(key);
    if (found) {
      found.name = set.exercise;
      found.sets.push(set);
    } else {
      byKey.set(key, { key, name: set.exercise, sets: [set] });
    }
  }
  return [...byKey.values()].sort((a, b) => a.name.localeCompare(b.name, "es"));
}

export type TodayExercise = Exercise & { groups: SetGroup[]; lastTime: { day: Day; groups: SetGroup[] } | null };

// The exercises logged today, in the order of their first set today. «La última vez» is the most recent earlier day
// with that exercise.
export function todaysExercises(sets: WorkoutSet[], today: Day): TodayExercise[] {
  const order = [...new Set(sets.filter((set) => set.day === today).map((set) => exerciseKey(set.exercise)))];
  return exercises(sets)
    .filter((exercise) => order.includes(exercise.key))
    .sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key))
    .map((exercise) => {
      const earlier = exercise.sets.filter((set) => set.day < today);
      const last = earlier.reduce<Day | null>((max, set) => (max === null || set.day > max ? set.day : max), null);
      return {
        ...exercise,
        groups: groupRuns(exercise.sets.filter((set) => set.day === today)),
        lastTime: last === null ? null : { day: last, groups: groupRuns(earlier.filter((set) => set.day === last)) },
      };
    });
}

export type Point = { day: Day; kg: number; reps: number };
export type Progression = { byReps: boolean; points: Point[] };

// The best set of a session: more kg; on a tie, more reps.
const better = (a: Point, b: Point) => (b.kg > a.kg || (b.kg === a.kg && b.reps > a.reps) ? b : a);

// The days a progression covers: the last 12 months, as 365 days up to today.
export const progressionStart = (today: Day) => addDays(today, -365);

// One point per session (day) of the last 12 months with its best set, oldest first. Only the sets with weight count;
// an exercise with none in the window goes by the reps of its best set (bodyweight).
export function progression(sets: WorkoutSet[], today: Day): Progression {
  const from = progressionStart(today);
  const shown = sets.filter((set) => from <= set.day && set.day <= today);
  const weighted = shown.filter((set) => set.kg > 0);
  const byReps = weighted.length === 0;
  const best = new Map<Day, Point>();
  for (const { day, kg, reps } of byReps ? shown : weighted) {
    const found = best.get(day);
    best.set(day, found ? better(found, { day, kg, reps }) : { day, kg, reps });
  }
  return { byReps, points: [...best.values()].sort((a, b) => (a.day < b.day ? -1 : 1)) };
}

// The chart's accessible name: from the first session to the last (not the lowest to the highest).
export function progressionSummary(name: string, { byReps, points }: Progression): string {
  const first = points[0];
  const last = points.at(-1);
  const label = `Progresión de ${name}`;
  if (!first || !last) return `${label}: sin sesiones en los últimos 12 meses`;
  if (byReps) {
    if (points.length === 1) return `${label}: ${formatNumber(first.reps)} ${first.reps === 1 ? "repetición" : "repeticiones"} en 1 sesión`;
    return `${label}: de ${formatNumber(first.reps)} a ${formatNumber(last.reps)} repeticiones en ${points.length} sesiones`;
  }
  if (points.length === 1) return `${label}: ${formatNumber(first.kg)} kg en 1 sesión`;
  return `${label}: de ${formatNumber(first.kg)} kg a ${formatNumber(last.kg)} kg en ${points.length} sesiones`;
}

// `kind` is how «Nuevo récord de <kind>» says it; `value` is what is compared (as shown, rounded).
export type RecordRow = { label: string; kind: string; value: number; text: string; day: Day };

// Epley, kg × (1 + reps / 30), only for 1 to 12 reps (1 rep is the weight itself), to the half kilo.
const oneRepMax = ({ kg, reps }: WorkoutSet) => Math.round((reps === 1 ? kg : kg * (1 + reps / 30)) * 2) / 2;
const rounded = (kg: number) => Math.round(kg * 100) / 100;

// The best item: `compare(a, b) > 0` when a beats b. The first one wins a full tie.
function top<T>(items: T[], compare: (a: T, b: T) => number): T | undefined {
  return items.reduce<T | undefined>((best, item) => (best === undefined || compare(item, best) > 0 ? item : best), undefined);
}

// A tie between days goes to the oldest one.
const older = (a: { day: Day }, b: { day: Day }) => (a.day < b.day ? 1 : a.day > b.day ? -1 : 0);

// The records of one exercise over its whole history, in the order they are shown. Weight records come from the sets
// with weight; «Más repeticiones», from every set. Bodyweight only: just «Más repeticiones».
export function records(sets: WorkoutSet[]): RecordRow[] {
  const weighted = sets.filter((set) => set.kg > 0);
  const rows: RecordRow[] = [];
  const heaviest = top(weighted, (a, b) => a.kg - b.kg || older(a, b) || a.reps - b.reps);
  if (heaviest) rows.push({ label: "Peso máximo", kind: "peso máximo", value: heaviest.kg, text: `${formatNumber(heaviest.kg)} kg × ${formatNumber(heaviest.reps)}`, day: heaviest.day });
  const strongest = top(weighted.filter((set) => set.reps <= 12), (a, b) => oneRepMax(a) - oneRepMax(b) || older(a, b));
  if (strongest) rows.push({ label: "1RM estimado", kind: "1RM estimado", value: oneRepMax(strongest), text: kgText(oneRepMax(strongest)), day: strongest.day });
  const volumes = new Map<Day, number>();
  for (const set of weighted) volumes.set(set.day, (volumes.get(set.day) ?? 0) + set.kg * set.reps);
  const volume = top([...volumes].map(([day, kg]) => ({ day, kg: rounded(kg) })), (a, b) => a.kg - b.kg || older(a, b));
  if (volume) rows.push({ label: "Mejor volumen", kind: "volumen", value: volume.kg, text: kgText(volume.kg), day: volume.day });
  const most = top(sets, (a, b) => a.reps - b.reps || older(a, b));
  if (most) rows.push({ label: "Más repeticiones", kind: "repeticiones", value: most.reps, text: formatNumber(most.reps), day: most.day });
  return rows;
}

// «Nuevo récord de peso máximo en Press banca: 62,5 kg × 8» when the new sets beat a record the exercise already had
// (earlier days or earlier today): the first one beaten, in the order of the records. The first set of an exercise,
// or the first of a kind (the first with weight), has nothing to beat.
export function newRecord(previous: WorkoutSet[], added: WorkoutSet[], name: string): string | null {
  const before = records(previous);
  for (const row of records([...previous, ...added])) {
    const old = before.find((r) => r.label === row.label);
    if (old && row.value > old.value) return `Nuevo récord de ${row.kind} en ${name}: ${row.text}`;
  }
  return null;
}

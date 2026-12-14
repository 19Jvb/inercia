// The figures of a habit's training sets: the day's list, «La última vez», the progression and the records. Pure functions
// shared by the web and the bot, without zod so client components can import them. Sets come in the order they were
// logged (created_at); an exercise is grouped case-insensitively and named as its most recent set.
import { addDays, type Day, longDay } from "@/lib/dates";

export type WorkoutSet = { id: string; day: Day; exercise: string; reps: number; kg: number };

// Deleting a set that is no longer there: deleted in another tab, or it became yesterday's.
export const SET_GONE = "Esa serie ya no está.";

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
const better = <T extends Point>(a: T, b: T) => (b.kg > a.kg || (b.kg === a.kg && b.reps > a.reps) ? b : a);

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

// The sets that hold the records of one exercise, and its best day by volume.
function recordHolders(sets: WorkoutSet[]) {
  const weighted = sets.filter((set) => set.kg > 0);
  const volumes = new Map<Day, number>();
  for (const set of weighted) volumes.set(set.day, (volumes.get(set.day) ?? 0) + set.kg * set.reps);
  return {
    heaviest: top(weighted, (a, b) => a.kg - b.kg || older(a, b) || a.reps - b.reps),
    strongest: top(weighted.filter((set) => set.reps <= 12), (a, b) => oneRepMax(a) - oneRepMax(b) || older(a, b)),
    volume: top([...volumes].map(([day, kg]) => ({ day, kg: rounded(kg) })), (a, b) => a.kg - b.kg || older(a, b)),
    most: top(sets, (a, b) => a.reps - b.reps || older(a, b)),
  };
}

// The records of one exercise over its whole history, in the order they are shown. Weight records come from the sets
// with weight; «Más repeticiones», from every set. Bodyweight only: just «Más repeticiones».
export function records(sets: WorkoutSet[]): RecordRow[] {
  const { heaviest, strongest, volume, most } = recordHolders(sets);
  const rows: RecordRow[] = [];
  if (heaviest) rows.push({ label: "Peso máximo", kind: "peso máximo", value: heaviest.kg, text: `${formatNumber(heaviest.kg)} kg × ${formatNumber(heaviest.reps)}`, day: heaviest.day });
  if (strongest) rows.push({ label: "1RM estimado", kind: "1RM estimado", value: oneRepMax(strongest), text: kgText(oneRepMax(strongest)), day: strongest.day });
  if (volume) rows.push({ label: "Mejor volumen", kind: "volumen", value: volume.kg, text: kgText(volume.kg), day: volume.day });
  if (most) rows.push({ label: "Más repeticiones", kind: "repeticiones", value: most.reps, text: formatNumber(most.reps), day: most.day });
  return rows;
}

// The record the new sets beat, of those the exercise already had (earlier days or earlier today): the first one, in
// the order of the records. The first set of an exercise, or the first of a kind (the first with weight), has nothing
// to beat.
export function newRecordRow(previous: WorkoutSet[], added: WorkoutSet[]): RecordRow | null {
  const before = records(previous);
  return records([...previous, ...added]).find((row) => before.some((old) => old.label === row.label && row.value > old.value)) ?? null;
}

// «Nuevo récord de peso máximo en Press banca: 62,5 kg × 8».
export function newRecord(previous: WorkoutSet[], added: WorkoutSet[], name: string): string | null {
  const row = newRecordRow(previous, added);
  return row ? `Nuevo récord de ${row.kind} en ${name}: ${row.text}` : null;
}

// Whether the exercise's sets still reach a record (after a delete, its notice goes if they do not).
export const recordStands = (sets: WorkoutSet[], row: RecordRow) => records(sets).some((r) => r.label === row.label && r.value >= row.value);

export type Doubt = { max: number; name: string };

// A weight that may be a typo: more than 1,5 × the heaviest earlier set with weight of the exercise (any day, today
// too), compared in hundredths so the limit itself never counts. `name` is how its most recent set spells it. Null with
// nothing to compare with. It is only asked about, never refused.
export function doubtfulWeight(previous: WorkoutSet[], exercise: string, kg: number): Doubt | null {
  const same = previous.filter((set) => exerciseKey(set.exercise) === exerciseKey(exercise));
  const max = same.reduce((top, set) => Math.max(top, set.kg), 0);
  if (max === 0 || Math.round(kg * 100) * 2 <= Math.round(max * 100) * 3) return null;
  return { max, name: same[same.length - 1].exercise };
}

// «¿100 kg? Tu máximo en Press banca es 60 kg.»
export const doubtText = (kg: number, { max, name }: Doubt) => `¿${formatNumber(kg)} kg? Tu máximo en ${name} es ${formatNumber(max)} kg.`;

// The sets the history page sends to the browser, in their order: those of today and later whole (the ones it lists,
// deletes and logs on) and, of each exercise's earlier ones, only those that decide a figure: its most recent set (its
// name), its last session whole («La última vez»), its record holders and best day by volume whole (Nuevo récord, the
// doubtful weight), and the best set of each session of the progression's window. Every figure over them is the one
// over the whole history, also after deleting today's sets or logging new ones; a partial earlier day cannot pass the
// best by volume. So the page grows with the sessions of the last year, not with the whole history.
export function historySets(sets: WorkoutSet[], today: Day): WorkoutSet[] {
  const keep = new Set(sets.filter((set) => set.day >= today));
  const from = progressionStart(today);
  for (const exercise of exercises(sets)) {
    const earlier = exercise.sets.filter((set) => set.day < today);
    const last = earlier.reduce<Day>((max, set) => (set.day > max ? set.day : max), "");
    const { heaviest, strongest, volume, most } = recordHolders(earlier);
    const sessions = new Map<Day, WorkoutSet>();
    for (const set of earlier) {
      if (set.day === last || set.day === volume?.day) keep.add(set);
      const found = sessions.get(set.day);
      if (set.day >= from) sessions.set(set.day, found ? better(found, set) : set);
    }
    for (const set of [exercise.sets[exercise.sets.length - 1], heaviest, strongest, most, ...sessions.values()]) if (set) keep.add(set);
  }
  return sets.filter((set) => keep.has(set));
}

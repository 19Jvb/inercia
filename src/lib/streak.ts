// Pure streak statistics. Input days may be duplicated or unordered.
import { addDays, type Day } from "@/lib/dates";

export type HeatmapCell = { day: Day; done: boolean; future: boolean };

export function currentStreak(days: Iterable<Day>, today: Day): number {
  const marked = new Set(days);
  let cursor = marked.has(today) ? today : addDays(today, -1); // an unmarked today does not break the streak
  let count = 0;
  while (marked.has(cursor)) {
    count++;
    cursor = addDays(cursor, -1);
  }
  return count;
}

export function bestStreak(days: Iterable<Day>): number {
  const sorted = [...new Set(days)].sort();
  let best = 0;
  let run = 0;
  sorted.forEach((day, i) => {
    run = i > 0 && addDays(sorted[i - 1], 1) === day ? run + 1 : 1;
    best = Math.max(best, run);
  });
  return best;
}

// Integer percentage of marked days in [today − (windowDays − 1), today].
export function completionRate(days: Iterable<Day>, today: Day, windowDays = 30): number {
  if (!Number.isInteger(windowDays) || windowDays < 1) throw new RangeError("windowDays must be a positive integer");
  const start = addDays(today, -(windowDays - 1));
  const inWindow = [...new Set(days)].filter((day) => start <= day && day <= today);
  return Math.round((inWindow.length * 100) / windowDays);
}

export const dayCount = (n: number) => (n === 1 ? "1 día" : `${n} días`);
export const weekCount = (n: number) => (n === 1 ? "1 semana" : `${n} semanas`);

// A habit's weekly target: 7 (every day) counts the streak in days; 1 to 6, in weeks.
export const EVERY_DAY = 7;

// The habit's stats as the web and the bot show them: [label, value]. A no-break space keeps «27 %» on one line.
export function habitStats(days: Day[], today: Day, target = EVERY_DAY): [string, string][] {
  if (target < EVERY_DAY) {
    const { current, best, thisWeek } = weeklyStreak(days, today, target);
    return [
      ["Racha actual", weekCount(current)],
      ["Mejor racha", weekCount(best)],
      ["Esta semana", `${thisWeek}/${target}`],
    ];
  }
  return [
    ["Racha actual", dayCount(currentStreak(days, today))],
    ["Mejor racha", dayCount(bestStreak(days))],
    ["Últimos 30 días", `${completionRate(days, today)} %`],
  ];
}

// The current streak in the habit's unit (days with 7, weeks below) and how it reads.
export const streakOf = (days: Day[], today: Day, target: number) =>
  target < EVERY_DAY ? weeklyStreak(days, today, target).current : currentStreak(days, today);
export const runCount = (n: number, target: number) => (target < EVERY_DAY ? weekCount(n) : dayCount(n));

// The Monday of the day's week (weeks run Monday to Sunday).
export function weekStart(day: Day): Day {
  return addDays(day, -((new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7));
}

// Marked days per week up to today, keyed by its Monday. A day after today (the database accepts «tomorrow» for UTC+14)
// does not count yet.
function weekCounts(days: Day[], today: Day): Map<Day, number> {
  const counts = new Map<Day, number>();
  for (const day of new Set(days)) if (day <= today) counts.set(weekStart(day), (counts.get(weekStart(day)) ?? 0) + 1);
  return counts;
}

// The weekly target's rule, the one every screen uses (the streak, «Semanas cumplidas», the card and the board), so
// their figures agree: weeks run Monday to Sunday and a week is done with `target` marked days up to today. `met` of
// `total` are the weeks from the one of `since` to last week, plus this one once it is done: like an unmarked today, a
// week still under way is not missed yet.
export function weeklyGoal(days: Day[], since: Day, today: Day, target: number) {
  const counts = weekCounts(days, today);
  const now = weekStart(today);
  const thisWeek = counts.get(now) ?? 0;
  const done = thisWeek >= target;
  let met = done ? 1 : 0;
  let total = met;
  for (let monday = weekStart(since); monday < now; monday = addDays(monday, 7)) {
    total++;
    if ((counts.get(monday) ?? 0) >= target) met++;
  }
  return { met, total, thisWeek, done };
}

// The expected days of the same rule: `counted` days expect target × counted / 7 marked ones. The % of those that were
// marked, up to 100 (with 7, the share of marked days). In integers, so a half rounds the same on every screen.
export const goalRate = (done: number, counted: number, target: number) =>
  Math.min(100, Math.round((done * 700) / (target * counted)));

// With a target of M days a week, a week is done with M marked days. The current streak counts the done weeks up to
// last week, plus this one once it is done: like an unmarked today, a week still under way does not break it.
export function weeklyStreak(days: Day[], today: Day, target: number) {
  const counts = weekCounts(days, today);
  const done = (monday: Day) => (counts.get(monday) ?? 0) >= target;
  const now = weekStart(today);
  let current = done(now) ? 1 : 0;
  for (let monday = addDays(now, -7); done(monday); monday = addDays(monday, -7)) current++;
  return { current, best: longestWeeklyRun(days, today, target)?.length ?? 0, thisWeek: counts.get(now) ?? 0 };
}

export type Run = { length: number; from: Day; to: Day };

// The longest run in sorted unique items where each one is `next` of the one before (the first one on a tie).
function longestRun(sorted: Day[], next: (item: Day) => Day): Run | null {
  let best: Run | null = null;
  let start = 0;
  sorted.forEach((item, i) => {
    if (i > 0 && next(sorted[i - 1]) !== item) start = i;
    if (!best || i - start + 1 > best.length) best = { length: i - start + 1, from: sorted[start], to: item };
  });
  return best;
}

// The best daily streak with its first and last day.
export function longestDailyRun(days: Iterable<Day>): Run | null {
  return longestRun([...new Set(days)].sort(), (day) => addDays(day, 1));
}

// The best run of done weeks: from the Monday of its first week to the Sunday of its last, or today if it is this one.
export function longestWeeklyRun(days: Day[], today: Day, target: number): Run | null {
  const doneWeeks = [...weekCounts(days, today)].filter(([, count]) => count >= target).map(([monday]) => monday).sort();
  const run = longestRun(doneWeeks, (monday) => addDays(monday, 7));
  if (!run) return null;
  const sunday = addDays(run.to, 6);
  return { ...run, to: sunday < today ? sunday : today };
}

// `weeks` columns of 7 cells, Monday to Sunday; the last column is the current week.
export function heatmapWeeks(days: Iterable<Day>, today: Day, weeks = 12): HeatmapCell[][] {
  const marked = new Set(days);
  const weekday = (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7; // Monday = 0
  const start = addDays(today, -weekday - 7 * (weeks - 1));
  return Array.from({ length: weeks }, (_, w) =>
    Array.from({ length: 7 }, (_, d) => {
      const day = addDays(start, w * 7 + d);
      const future = day > today;
      return { day, done: !future && marked.has(day), future };
    }),
  );
}

// The nudge under the stats while today is still unmarked: what marking it would do to the streak.
export function todayNudge(streak: number, todayDone: boolean): string | null {
  if (todayDone) return null;
  return streak === 0 ? "Marca hoy y coge impulso" : `Marca hoy para llegar a ${streak + 1} días`;
}

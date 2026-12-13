// Pure figures of a habit's history page: its record card («Ficha») and its consistency («Constancia»).
// Input days may be duplicated or unordered.
import { addDays, addMonths, type Day, dayRange, daysBetween, monthName } from "@/lib/dates";
import { EVERY_DAY, goalRate, longestDailyRun, longestWeeklyRun, type Run, runCount } from "@/lib/streak";

export const WEEKDAY_NAMES = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"];

// A no-break space keeps «27 %» on one line.
export const percent = (n: number) => `${n}\u00a0%`;

// «Desde» is the oldest of the creation day and the first marked day (the sample data marks days before it); never
// after today, even if the user's zone moved since. The rate is the share of marked days from «Desde» to today. Only
// days up to today count: the database accepts «tomorrow» for UTC+14.
export function habitFacts(days: Day[], created: Day, today: Day, target: number) {
  const marked = [...new Set(days)].filter((day) => day <= today).sort();
  const first = marked[0] !== undefined && marked[0] < created ? marked[0] : created;
  const since = first < today ? first : today;
  return {
    since,
    total: marked.length,
    rate: Math.round((marked.length * 100) / (daysBetween(since, today) + 1)),
    best: target < EVERY_DAY ? longestWeeklyRun(marked, today, target) : longestDailyRun(marked),
  };
}

// «14 días · del 3 al 16 de octubre de 2026», in weeks below 7, or «Aún ninguna».
export function bestRunText(run: Run | null, target: number): string {
  return run ? `${runCount(run.length, target)} · ${dayRange(run.from, run.to)}` : "Aún ninguna";
}

type Tally = { done: number; all: number };

// The months from the one of «Desde» to this one (12 at most: from the 1st of the month 11 months ago), each with the %
// of its days from «Desde» to today that were marked, and the weekdays (Monday first) over the same days. Below 7 a
// month is measured against the target (goalRate) and a weekday is its share of the marked days, where the habit is
// done; a weekday with nothing to count has no rate (null).
export function consistency(days: Day[], since: Day, today: Day, target = EVERY_DAY) {
  const marked = new Set(days);
  const oldest = addMonths(today.slice(0, 7), -11);
  const first = since.slice(0, 7) > oldest ? since.slice(0, 7) : oldest;
  const months = Array.from({ length: monthsApart(first, today) + 1 }, (_, i) => ({ month: addMonths(first, i), done: 0, all: 0 }));
  const weekdays: Tally[] = Array.from({ length: 7 }, () => ({ done: 0, all: 0 }));
  const start = since > `${first}-01` ? since : `${first}-01`;
  for (let day = start; day <= today; day = addDays(day, 1)) {
    const done = marked.has(day) ? 1 : 0;
    for (const tally of [months[monthsApart(first, day)], weekdays[(new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7]]) {
      tally.all++;
      tally.done += done;
    }
  }
  const markedDays = weekdays.reduce((sum, { done }) => sum + done, 0);
  return {
    months: months.map(({ month, done, all }) => ({ month, rate: goalRate(done, all, target) })),
    weekdays: weekdays.map(({ done, all }) =>
      target < EVERY_DAY ? (markedDays ? Math.round((done * 100) / markedDays) : null) : all ? Math.round((done * 100) / all) : null,
    ),
  };
}

function monthsApart(month: string, day: Day): number {
  const [y1, m1] = month.split("-").map(Number);
  const [y2, m2] = day.split("-").map(Number);
  return (y2 - y1) * 12 + (m2 - m1);
}

type Rated = { label: string; rate: number | null };
const rated = (items: Rated[]) => items.filter((item): item is { label: string; rate: number } => item.rate !== null);

// «mejor <x> con 93 %» over the items with a rate (the first one on a tie).
function bestOnly(items: Rated[], noun: string): string {
  const shown = rated(items);
  if (shown.length === 0) return "sin datos";
  const best = shown.reduce((a, b) => (b.rate > a.rate ? b : a));
  return `mejor ${noun} ${best.label} con ${percent(best.rate)}`;
}

// «mejor <x> con 93 %, peor <y> con 10 %»; only the best if there is just one item with a rate.
function bestAndWorst(items: Rated[], noun: string): string {
  const shown = rated(items);
  if (shown.length < 2) return bestOnly(items, noun);
  const worst = shown.reduce((a, b) => (b.rate < a.rate ? b : a));
  return `${bestOnly(items, noun)}, peor ${noun} ${worst.label} con ${percent(worst.rate)}`;
}

// The accessible names of the two charts: what a sighted user reads at a glance. Below 7 nothing is called the worst:
// a rest day is part of the plan.
export function monthlySummary(months: { month: string; rate: number | null }[], target = EVERY_DAY): string {
  const items = months.map((m) => ({ label: monthName(m.month), rate: m.rate }));
  return `Por meses: ${target < EVERY_DAY ? bestOnly(items, "mes") : bestAndWorst(items, "mes")}`;
}

export function weekdaySummary(weekdays: (number | null)[], target = EVERY_DAY): string {
  if (target < EVERY_DAY) {
    const shares = weekdays.flatMap((rate, i) => (rate === null ? [] : [`${WEEKDAY_NAMES[i]} ${percent(rate)}`]));
    return `Por día de la semana: dónde cumples: ${shares.length ? shares.join(", ") : "sin datos"}`;
  }
  return `Por día de la semana: ${bestAndWorst(weekdays.map((rate, i) => ({ label: WEEKDAY_NAMES[i], rate })), "día")}`;
}

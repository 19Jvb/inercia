// Pure figures of a habit's history page: its record card («Ficha») and its consistency («Constancia»).
// Input days may be duplicated or unordered.
import { addDays, addMonths, type Day, dayRange, daysBetween, monthName } from "@/lib/dates";
import { EVERY_DAY, longestDailyRun, longestWeeklyRun, type Run, runCount } from "@/lib/streak";

export const WEEKDAY_NAMES = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"];

// A no-break space keeps «27 %» on one line.
export const percent = (n: number) => `${n}\u00a0%`;

// «Desde» is the oldest of the creation day and the first marked day (the sample data marks days before it); never
// after today, even if the user's zone moved since. The rate is the share of marked days from «Desde» to today.
export function habitFacts(days: Day[], created: Day, today: Day, target: number) {
  const marked = [...new Set(days)].sort();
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
const rate = ({ done, all }: Tally) => (all ? Math.round((done * 100) / all) : null);

// The % of marked days of each of the last 12 months (this one included, up to today) and of each weekday (Monday
// first), over the same window: from the 1st of the month 11 months ago, or from «Desde» if later. A month or weekday
// with no day in the window has no rate (null).
export function consistency(days: Day[], since: Day, today: Day) {
  const marked = new Set(days);
  const first = addMonths(today.slice(0, 7), -11);
  const months = Array.from({ length: 12 }, (_, i) => ({ month: addMonths(first, i), done: 0, all: 0 }));
  const weekdays: Tally[] = Array.from({ length: 7 }, () => ({ done: 0, all: 0 }));
  const start = since > `${first}-01` ? since : `${first}-01`;
  for (let day = start; day <= today; day = addDays(day, 1)) {
    const done = marked.has(day) ? 1 : 0;
    for (const tally of [months[monthsApart(first, day)], weekdays[(new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7]]) {
      tally.all++;
      tally.done += done;
    }
  }
  return { months: months.map((m) => ({ month: m.month, rate: rate(m) })), weekdays: weekdays.map(rate) };
}

function monthsApart(month: string, day: Day): number {
  const [y1, m1] = month.split("-").map(Number);
  const [y2, m2] = day.split("-").map(Number);
  return (y2 - y1) * 12 + (m2 - m1);
}

// «mejor <x> con 93 %, peor <y> con 10 %» over the items with a rate (the first one on a tie); only the best if there
// is just one.
function bestAndWorst(items: { label: string; rate: number | null }[], noun: string): string {
  const rated = items.filter((item): item is { label: string; rate: number } => item.rate !== null);
  if (rated.length === 0) return "sin datos";
  const best = rated.reduce((a, b) => (b.rate > a.rate ? b : a));
  const worst = rated.reduce((a, b) => (b.rate < a.rate ? b : a));
  const text = `mejor ${noun} ${best.label} con ${percent(best.rate)}`;
  return rated.length > 1 ? `${text}, peor ${noun} ${worst.label} con ${percent(worst.rate)}` : text;
}

// The accessible names of the two charts: what a sighted user reads at a glance.
export function monthlySummary(months: { month: string; rate: number | null }[]): string {
  return `Por meses: ${bestAndWorst(months.map((m) => ({ label: monthName(m.month), rate: m.rate })), "mes")}`;
}

export function weekdaySummary(weekdays: (number | null)[]): string {
  return `Por día de la semana: ${bestAndWorst(weekdays.map((rate, i) => ({ label: WEEKDAY_NAMES[i], rate })), "día")}`;
}

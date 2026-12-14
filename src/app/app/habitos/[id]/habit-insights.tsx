import type { ReactNode } from "react";
import { focusRing } from "@/app/ui";
import { type Day, longDay, monthName, WEEKDAY_LETTERS } from "@/lib/dates";
import { bestRunText, consistency, habitFacts, monthlySummary, percent, WEEKDAY_NAMES, weekdaySummary } from "@/lib/habit-facts";
import { EVERY_DAY, weeklyGoal } from "@/lib/streak";
import { habitColor } from "@/lib/habit-basics";

// Below the calendar: the habit's figures («Ficha») and its consistency («Constancia»). Rendered on the server from
// the stored days; marking a day revalidates the page and brings them up to date.

export const sectionClass = "flex flex-col gap-4 rounded-sm border border-tinta/15 bg-white p-4 sm:p-6";
export const headingClass = "font-display text-2xl font-bold text-tinta";
const MONTH_INITIALS = "EFMAMJJASOND";

type Props = { days: Day[]; created: Day; today: Day; target: number; color: string };

export function HabitInsights({ days, created, today, target, color }: Props) {
  const facts = habitFacts(days, created, today, target);
  const { months, weekdays } = consistency(days, facts.since, today, target);
  const weekly = target < EVERY_DAY;
  const goal = weeklyGoal(days, facts.since, today, target);
  const figures = [
    ["Desde", longDay(facts.since)],
    ["Días cumplidos", String(facts.total)],
    weekly
      ? ["Semanas cumplidas", goal.total ? `${goal.met} de ${goal.total}` : "Primera semana en curso"]
      : ["Desde el inicio", percent(facts.rate)],
  ];

  // Not a <dl>: the stats board above is the page's only one.
  return (
    <>
      <section aria-labelledby="ficha-heading" className={sectionClass}>
        <h2 id="ficha-heading" className={headingClass}>
          Ficha
        </h2>
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,9rem),1fr))] gap-3 sm:grid-cols-3">
          {figures.map(([label, value]) => (
            <li key={label} className="flex min-w-0 flex-col">
              <span className="text-xs text-secundario">{label}</span>
              <span className="font-display text-xl font-semibold break-words text-tinta tabular-nums">{value}</span>
            </li>
          ))}
          <li className="col-span-full flex min-w-0 flex-col">
            <span className="text-xs text-secundario">Mejor racha</span>
            <span className="font-display text-xl font-semibold break-words text-tinta tabular-nums">{bestRunText(facts.best, target)}</span>
          </li>
        </ul>
      </section>
      <section aria-labelledby="constancia-heading" className={sectionClass}>
        <h2 id="constancia-heading" className={headingClass}>
          Constancia
        </h2>
        <div className="grid gap-6 md:grid-cols-2">
          <Chart
            title="Por meses"
            summary={monthlySummary(months, target)}
            color={color}
            header="Mes"
            bars={months.map(({ month, rate }) => ({
              key: month,
              short: MONTH_INITIALS[Number(month.slice(5)) - 1],
              long: monthName(month),
              rate,
            }))}
          />
          <Chart
            title="Por día de la semana"
            summary={weekdaySummary(weekdays, target)}
            color={color}
            header="Día"
            bars={weekdays.map((rate, i) => ({ key: WEEKDAY_NAMES[i], short: WEEKDAY_LETTERS[i], long: WEEKDAY_NAMES[i], rate }))}
          />
        </div>
      </section>
    </>
  );
}

type Bar = { key: string; short: string; long: string; rate: number | null };

// Vertical slats on a slat-coloured track (bg-lama), filled from the bottom in the habit's tone up to their %. A bar with
// nothing to count (a weekday with no day yet) has no track: a gap. The role="img" name says what to read in it; «Ver
// datos» opens every figure as a table.
function Chart({ title, summary, color, header, bars }: { title: string; summary: string; color: string; header: string; bars: Bar[] }) {
  return (
    <div className="flex flex-col gap-2">
      <h3 className="font-semibold text-tinta">{title}</h3>
      <div role="img" aria-label={summary} className="flex flex-col gap-1">
        <div className="flex h-28 gap-1 sm:gap-1.5">
          {bars.map((bar) => (
            <div key={bar.key} className={`relative flex-1 overflow-hidden rounded-[3px] ${bar.rate === null ? "" : "bg-lama"}`}>
              {bar.rate !== null && (
                <div className={`absolute inset-x-0 bottom-0 ${habitColor(color).link}`} style={{ height: `${bar.rate}%` }} />
              )}
            </div>
          ))}
        </div>
        <div className="flex gap-1 text-center text-xs text-secundario sm:gap-1.5">
          {bars.map((bar) => (
            <span key={bar.key} className="flex-1">
              {bar.short}
            </span>
          ))}
        </div>
      </div>
      <DataDetails label={`Datos ${title.toLowerCase()}`}>
        <table className="invisible mt-2 w-full text-sm group-open:visible">
          <thead>
            <tr className="border-b border-tinta/15 text-left">
              <th scope="col" className="py-1 font-semibold">
                {header}
              </th>
              <th scope="col" className="py-1 text-right font-semibold">
                %
              </th>
            </tr>
          </thead>
          <tbody>
            {bars.map((bar) => (
              <tr key={bar.key} className="border-b border-tinta/10">
                <th scope="row" className="py-1 text-left font-normal">
                  {bar.long}
                </th>
                <td className="py-1 text-right tabular-nums">{bar.rate === null ? "—" : percent(bar.rate)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </DataDetails>
    </div>
  );
}

// «Ver datos» under a chart: a native <details> with the chart's table. Closed, the table is not painted, but Chrome
// still lays it out: the table carries `invisible group-open:visible` to keep it out of any check of what is on screen
// (contrast, hit testing) until it opens. A table wider than the screen (the text at 200 %) scrolls in its own region,
// which takes focus so the keyboard can scroll it too.
export function DataDetails({ label, children }: { label: string; children: ReactNode }) {
  return (
    <details className="group">
      <summary
        className={`inline-flex min-h-11 min-w-11 cursor-pointer list-none items-center gap-2 rounded-[3px] border border-tinta/40 bg-white px-4 text-sm font-semibold text-tinta hover:bg-tiza [&::-webkit-details-marker]:hidden ${focusRing}`}
      >
        Ver datos
        <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4 group-open:rotate-180" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="m6 9 6 6 6-6" />
        </svg>
      </summary>
      <div role="region" aria-label={label} tabIndex={0} className={`overflow-x-auto rounded-[3px] ${focusRing}`}>
        {children}
      </div>
    </details>
  );
}

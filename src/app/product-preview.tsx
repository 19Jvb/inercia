import { Fragment } from "react";
import { cellClass, StretchLink, HabitStats, HeatmapRowLabels, joinedCorners, SprinterLine } from "@/app/habit-look";
import { addDays } from "@/lib/dates";
import { habitColor } from "@/lib/habits";

// A fixed 12-week pattern (weeks are columns, Monday on top). Today is a Sunday, so the last week is the day row,
// still unmarked today. The landing is static, so no real dates are shown: the stats are computed from the same
// pattern laid out as days before a fixed Sunday.
const WEEKS = [
  "1001010",
  "1101100",
  "0111011",
  "1110110",
  "1011111",
  "1111101",
  "0111111",
  "1101111",
  "1111111",
  "1110111",
  "1111111",
  "1101110",
];
const DAYS = ["L", "M", "X", "J", "V", "Ayer", "Hoy"];
const THIS_WEEK = WEEKS[WEEKS.length - 1];
const TODAY = "2026-01-11";
const MARKED = WEEKS.flatMap((week, w) =>
  [...week].flatMap((day, d) => (day === "1" ? [addDays(TODAY, (w - WEEKS.length + 1) * 7 + d - 6)] : [])),
);
const COLOR = "blue";
const { swatch, link } = habitColor(COLOR);
const NAME = "Leer 20 minutos";

// The same sample habit for the Telegram chat of the landing.
export const SAMPLE = { name: NAME, color: COLOR, marked: MARKED, today: TODAY };

// A picture of a habit card as /app draws it, hidden from assistive tech: the text around it already says
// what the app does.
export function ProductPreview({ className = "" }: { className?: string }) {
  return (
    <div aria-hidden="true" className={className}>
      <div className="flex flex-col gap-4 rounded-sm border border-tinta/15 bg-white p-3 sm:mx-auto sm:w-fit sm:p-5">
        <p className="flex items-center gap-3 font-medium text-tinta">
          <span className={`size-4 rounded-full ${swatch}`} />
          {NAME}
        </p>
        <div className="flex flex-col gap-3">
          <div className="flex items-center">
            {DAYS.map((label, i) => {
              const done = THIS_WEEK[i] === "1";
              const today = i === DAYS.length - 1;
              const linked = done && THIS_WEEK[i - 1] === "1";
              // As the day buttons: marked in the habit's tone, the rest pine slats (drawn behind, so the day itself
              // only carries a colour when it is marked) and today with its sprinter line.
              const look = done ? `${link} text-white` : "text-tinta/80 before:absolute before:inset-0 before:-z-10 before:rounded-[inherit] before:bg-lama";
              return (
                <Fragment key={label}>
                  {i > 0 && <StretchLink linked={linked} color={COLOR} />}
                  <span
                    className={`relative isolate flex size-11 shrink-0 items-center justify-center rounded-[3px] text-xs font-semibold ${joinedCorners(linked, done && THIS_WEEK[i + 1] === "1")} ${look}`}
                  >
                    {label}
                    {today && <SprinterLine />}
                  </span>
                </Fragment>
              );
            })}
          </div>
          <HabitStats marked={MARKED} today={TODAY} color={COLOR} />
        </div>
        <div className="flex w-fit gap-[3px]">
          <HeatmapRowLabels />
          <div className="grid grid-flow-col grid-rows-7 gap-[3px]">
            {WEEKS.flatMap((week, w) =>
              [...week].map((day, d) => (
                <span
                  key={`${w}-${d}`}
                  className={`${cellClass(day === "1", false, COLOR)} ${
                    w === WEEKS.length - 1 && d === 6 ? "outline-2 outline-offset-1 outline-tinta" : ""
                  }`}
                />
              )),
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

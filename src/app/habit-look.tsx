import type { Ref } from "react";
import { focusRing } from "@/app/ui";
import { habitColor } from "@/lib/habit-basics";
import { currentStreak, EVERY_DAY, habitStats, todayNudge, weeklyGoal } from "@/lib/streak";

// The look of a habit card, shared by /app and the landing preview so both draw the same track, stats and heatmap.

// Empty and future cells are outlined in 60% ink: 3:1 or more on white (WCAG 1.4.11). In px: a picture, it keeps its
// size when the text grows, so the map still fits a phone with the text at 200 %.
export const cellClass = (done: boolean, future: boolean, color: string) =>
  `size-[12px] rounded-[2px] border ${future ? "border-dashed border-tinta/60" : done ? habitColor(color).done : "border-tinta/60"}`;

// The gap between two days. Between two marked ones it is the stretch of impulse: filled in their tone at their full
// height, and with the corners they share squared (joinedCorners) both days read as one band, even with the 3 px
// gaps of a phone. The gaps grow to fill a phone and stay at 8 px above. The band grows out of the day that was
// already marked (`from`) and shrinks back into it.
export function StretchLink({ linked, color, from = "left" }: { linked: boolean; color: string; from?: "left" | "right" }) {
  return (
    <span
      aria-hidden="true"
      data-link
      className={`flex-1 self-stretch sm:w-2 sm:flex-none ${habitColor(color).link} ${linked ? "scale-x-100" : "scale-x-0"} ${from === "left" ? "origin-left" : "origin-right"} motion-safe:transition-[scale] motion-safe:duration-180 motion-safe:ease-out`}
    />
  );
}

// The corners a day shares with a linked neighbour on its left or right.
export const joinedCorners = (left: boolean, right: boolean) =>
  `${left ? "rounded-l-none" : ""} ${right ? "rounded-r-none" : ""}`;

// A day of the track (the card's week and the history calendar): a pine slat with short corners, squared where it
// joins a neighbour. Its content sits above the fill (DayFill).
export const dayButtonClass = (left: boolean, right: boolean) =>
  `group/day relative flex size-11 shrink-0 flex-col items-center justify-center rounded-[3px] bg-lama text-tinta/80 hover:bg-veta aria-pressed:text-white motion-safe:transition-[color,background-color,scale] motion-safe:duration-150 motion-safe:ease-out motion-safe:active:scale-[0.97] ${joinedCorners(left, right)} ${focusRing}`;

// Inside a day button: the habit's colour, wiped in from the left when the day is marked, and, on today, the red
// sprinter line, marked or not (its ref lets marking today run it again). While unmarked the fill is also transparent,
// once it has wiped out, so nothing reads it as the slat's colour (axe does not apply clip-path). It overhangs the slat
// by 1 px on each side, so no seam of pine shows where it meets the band of a stretch.
export function DayFill({ color, today, lineRef }: { color: string; today: boolean; lineRef?: Ref<HTMLSpanElement> }) {
  return (
    <>
      <span
        aria-hidden="true"
        className={`absolute inset-y-0 -inset-x-px rounded-[inherit] ${habitColor(color).link} opacity-0 [clip-path:inset(0_100%_0_0)] group-aria-pressed/day:opacity-100 group-aria-pressed/day:[clip-path:inset(0)] motion-safe:[transition:clip-path_200ms_var(--ease-out),opacity_0s_200ms] motion-safe:group-aria-pressed/day:[transition:clip-path_200ms_var(--ease-out),opacity_0s]`}
      />
      {today && <SprinterLine lineRef={lineRef} />}
    </>
  );
}

// Painted just under the slat, on the card's white: it reads the same whatever the habit's colour, marked or not.
export function SprinterLine({ lineRef }: { lineRef?: Ref<HTMLSpanElement> }) {
  return <span ref={lineRef} aria-hidden="true" className="absolute inset-x-1 -bottom-1.5 h-[3px] origin-left bg-esprinter" />;
}

const WEEK_DONE = "Semana cumplida";

// The stats as a lap board and, while today is unmarked, the nudge below them: outside the <dl>, so its values stay
// as they are. The current streak leads, large and in the habit's tone, its figure large and its unit smaller; the best
// streak and the last 30 days are small slates in ink, from 5.5 to 8rem wide. The three figures share one baseline, and
// a slate that does not fit goes down a row (a phone at 320 px or the text at 200 %) instead of overlapping the streak.
// With a weekly target (below 7) the streaks count weeks and the third slate is «Esta semana» N/M; the card says
// «N de M esta semana» below the two streaks instead, where the daily nudge goes. Both add «Semana cumplida» once the
// week is done.
export function HabitStats({
  marked,
  today,
  color,
  target = EVERY_DAY,
  card = false,
  streakRef,
}: {
  marked: string[];
  today: string;
  color: string;
  target?: number;
  card?: boolean;
  streakRef?: Ref<HTMLElement>;
}) {
  const weekly = target < EVERY_DAY;
  const goal = weeklyGoal(marked, today, today, target);
  const nudge = weekly
    ? card && `${goal.thisWeek} de ${target} esta semana${goal.done ? ` · ${WEEK_DONE}` : ""}`
    : todayNudge(currentStreak(marked, today), marked.includes(today));
  const stats = habitStats(marked, today, target).slice(0, weekly && card ? 2 : 3);

  return (
    <>
      <dl className="flex flex-wrap items-baseline-last gap-2 sm:gap-3">
        {stats.map(([term, value], i) => {
          if (i === 0) {
            const [figure, ...unit] = value.split(" ");
            return (
              <div key={term} className="flex min-w-0 flex-col">
                <dt className="text-xs text-secundario">{term}</dt>
                <dd ref={streakRef} className={`font-display text-4xl leading-none font-bold tabular-nums ${habitColor(color).streak}`}>
                  {figure}
                  <span className="text-xl"> {unit.join(" ")}</span>
                </dd>
              </div>
            );
          }
          return (
            <div key={term} className="flex max-w-32 min-w-0 grow basis-22 flex-col rounded-[3px] bg-tinta px-2.5 py-1.5">
              <dt className="text-xs leading-tight text-sobre-tinta">{term}</dt>
              <dd className="font-display text-xl leading-tight font-semibold break-words text-tiza tabular-nums">
                {value}
                {weekly && i === 2 && goal.done && <span className="block font-sans text-xs font-normal text-sobre-tinta"> {WEEK_DONE}</span>}
              </dd>
            </div>
          );
        })}
      </dl>
      {nudge && <p className="text-sm text-secundario">{nudge}</p>}
    </>
  );
}

// Monday, Wednesday and Friday name the heatmap rows, as in a calendar.
const rowLabels = ["L", "", "X", "", "V", "", ""];

export function HeatmapRowLabels() {
  return (
    <div aria-hidden="true" className="grid grid-rows-[repeat(7,12px)] gap-[3px] text-xs leading-[12px] text-secundario">
      {rowLabels.map((label, i) => (
        <span key={i}>{label}</span>
      ))}
    </div>
  );
}

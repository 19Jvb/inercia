import type { Ref } from "react";
import { focusRing } from "@/app/ui";
import { habitColor } from "@/lib/habits";
import { currentStreak, EVERY_DAY, habitStats, todayNudge, weeklyStreak } from "@/lib/streak";

// The look of a habit card, shared by /app and the landing preview so both draw the same track, stats and heatmap.

// Empty and future cells are outlined in 60% ink: 3:1 or more on white (WCAG 1.4.11).
export const cellClass = (done: boolean, future: boolean, color: string) =>
  `size-3 rounded-[2px] border ${future ? "border-dashed border-tinta/60" : done ? habitColor(color).done : "border-tinta/60"}`;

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

// The stats as a lap board and, while today is unmarked, the nudge below them: outside the <dl>, so its values stay
// as they are. The current streak leads, large and in the habit's tone; the best streak and the last 30 days are
// small slates in ink, no wider than 8rem wherever the board sits. The three figures share one baseline.
// With a weekly target (below 7) the streaks count weeks and the third slate is «Esta semana» N/M; the card says
// «N de M esta semana» below the two streaks instead, where the daily nudge goes.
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
  const nudge = weekly
    ? card && `${weeklyStreak(marked, today, target).thisWeek} de ${target} esta semana`
    : todayNudge(currentStreak(marked, today), marked.includes(today));
  const stats = habitStats(marked, today, target).slice(0, weekly && card ? 2 : 3);

  return (
    <>
      <dl className="grid grid-cols-[auto_minmax(0,8rem)_minmax(0,8rem)] items-baseline-last justify-start gap-2 sm:gap-3">
        {stats.map(([term, value], i) =>
          i === 0 ? (
            <div key={term} className="flex min-w-0 flex-col">
              <dt className="text-xs text-secundario">{term}</dt>
              <dd ref={streakRef} className={`font-display text-4xl leading-none font-bold tabular-nums ${habitColor(color).streak}`}>
                {value}
              </dd>
            </div>
          ) : (
            <div key={term} className="flex min-w-0 flex-col rounded-[3px] bg-tinta px-2.5 py-1.5">
              <dt className="text-[11px] leading-tight text-sobre-tinta">{term}</dt>
              <dd className="font-display text-xl leading-tight font-semibold text-tiza tabular-nums">{value}</dd>
            </div>
          ),
        )}
      </dl>
      {nudge && <p className="text-sm text-secundario">{nudge}</p>}
    </>
  );
}

// Monday, Wednesday and Friday name the heatmap rows, as in a calendar.
const rowLabels = ["L", "", "X", "", "V", "", ""];

export function HeatmapRowLabels() {
  return (
    <div aria-hidden="true" className="grid grid-rows-7 gap-[3px] text-[10px] leading-3 text-secundario">
      {rowLabels.map((label, i) => (
        <span key={i}>{label}</span>
      ))}
    </div>
  );
}

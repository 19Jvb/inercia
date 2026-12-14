import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { cache } from "react";
import { focusRing, secondaryButton } from "@/app/ui";
import { addMonths, dayIn, EARLIEST_MONTH, monthTitle, monthWeeks, shownMonth } from "@/lib/dates";
import { fetchAll, PAGE_SIZE } from "@/lib/fetch-all";
import { HabitRef, HABITS_HEADING_ID } from "@/lib/habits";
import { createClient } from "@/lib/supabase/server";
import { userTimeZone, userToday } from "@/lib/user-today";
import { historySets, type WorkoutSet } from "@/lib/workout-figures";
import { HabitListNotice } from "../../habit-forms";
import { HabitGone, HabitHistory } from "./habit-history";
import { HabitInsights } from "./habit-insights";
import { SetsShortcut, WorkoutSets } from "./workout-sets";

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

// As in /app: rendered before the HTML is sent, not streamed behind <Suspense>.
export const instant = false;

// One query per request, shared by the title and the page. RLS hides other users' habits: theirs come back as null,
// like a missing one. The proxy has already answered 404 for those; null here is one deleted in between, usually
// seen when marking a day re-renders this page (setCheckIn revalidates it).
const loadHabit = cache(async (id: string) => {
  await connection();
  if (!HabitRef.safeParse({ id }).success) return { habit: null, failed: false };
  const supabase = await createClient();
  const { data, error } = await supabase.from("habits").select("id, name, color, description, weekly_target, created_at").eq("id", id).maybeSingle();
  return { habit: data, failed: error !== null };
});

// Every day of the habit, not only the month shown: the stats need the whole history.
async function loadDays(id: string) {
  const supabase = await createClient();
  const rows = await fetchAll<{ day: string }>((after) => {
    const query = supabase.from("check_ins").select("day", { count: "exact" }).eq("habit_id", id);
    return (after ? query.gt("day", after.day) : query).order("day").limit(PAGE_SIZE);
  });
  return rows?.map((row) => row.day) ?? null;
}

// Every set of the habit (the records cover its whole history), in the order they were logged. Paged by id; the sets of
// one insert share their created_at and are identical, so their order among themselves does not matter.
async function loadSets(habitId: string): Promise<WorkoutSet[] | null> {
  const supabase = await createClient();
  const rows = await fetchAll<WorkoutSet & { created_at: string }>((after) => {
    const query = supabase.from("workout_sets").select("id, day, exercise, reps, kg, created_at", { count: "exact" }).eq("habit_id", habitId);
    return (after ? query.gt("id", after.id) : query).order("id").limit(PAGE_SIZE);
  });
  return rows?.sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at)).map(({ id, day, exercise, reps, kg }) => ({ id, day, exercise, reps, kg })) ?? null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { habit } = await loadHabit((await params).id);
  return { title: habit ? `Historial de ${habit.name}` : "Historial" };
}

export default async function HistoryPage({ params, searchParams }: Props) {
  const { id } = await params;
  const { mes } = await searchParams;
  const [{ habit, failed }, today, timeZone] = await Promise.all([loadHabit(id), userToday(), userTimeZone()]);
  const [days, allSets] = habit ? await Promise.all([loadDays(habit.id), loadSets(habit.id)]) : [null, null];
  // The browser gets today's sets and only the earlier ones that decide a figure, not the whole history; those go
  // without their id, which only a delete uses (and only today's sets can be deleted).
  const sets = allSets && historySets(allSets, today).map((set) => (set.day < today ? { ...set, id: "" } : set));
  const month = shownMonth(typeof mes === "string" ? mes : undefined, today);

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-3 py-8 sm:px-4">
      <Link href="/app" className={`${secondaryButton} self-start`}>
        <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M19 12H5m7 7-7-7 7-7" />
        </svg>
        Volver a tus hábitos
      </Link>
      {habit && days ? (
        <HabitListNotice>
          <HabitHistory
            habit={habit}
            marked={days}
            today={today}
            weeks={monthWeeks(month)}
            heading={
              <h1
                id={HABITS_HEADING_ID}
                tabIndex={-1}
                className={`rounded-[3px] font-display text-3xl font-bold break-words text-tinta sm:text-4xl ${focusRing}`}
              >
                {habit.name}
              </h1>
            }
            shortcut={sets?.length ? <SetsShortcut /> : null}
          >
            <MonthNav id={habit.id} month={month} today={today} />
          </HabitHistory>
          {/* With sets they go right below the calendar; without, their fold goes at the end. Keyed, so logging the
              first set moves the same form up instead of mounting a new one. */}
          {[
            sets === null ? (
              <p key="sets-error" role="alert" className="font-medium text-aviso">
                No se pudieron cargar las series. Recarga la página para intentarlo de nuevo.
              </p>
            ) : sets.length ? (
              <WorkoutSets key="sets" habitId={habit.id} sets={sets} today={today} color={habit.color} />
            ) : null,
            <HabitInsights
              key="insights"
              days={days}
              created={dayIn(habit.created_at, timeZone)}
              today={today}
              target={habit.weekly_target}
              color={habit.color}
            />,
            sets?.length === 0 ? <WorkoutSets key="sets" habitId={habit.id} sets={sets} today={today} color={habit.color} /> : null,
          ]}
        </HabitListNotice>
      ) : habit === null && !failed ? (
        <HabitGone />
      ) : (
        <p role="alert" className="font-medium text-aviso">
          No se pudo cargar el historial. Recarga la página para intentarlo de nuevo.
        </p>
      )}
    </main>
  );
}

// No «Mes anterior» before January 2000 (the first day that can be marked) and no «Mes siguiente» after today's month.
function MonthNav({ id, month, today }: { id: string; month: string; today: string }) {
  const previous = month > EARLIEST_MONTH ? addMonths(month, -1) : null;
  const next = month < today.slice(0, 7) ? addMonths(month, 1) : null;
  const href = (to: string) => `/app/habitos/${id}?mes=${to}`;

  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="font-display text-2xl font-bold text-tinta">{monthTitle(month)}</h2>
      <nav aria-label="Meses" className="flex gap-2">
        {previous && (
          <Link href={href(previous)} className={secondaryButton}>
            Mes anterior
          </Link>
        )}
        {next && (
          <Link href={href(next)} className={secondaryButton}>
            Mes siguiente
          </Link>
        )}
      </nav>
    </div>
  );
}

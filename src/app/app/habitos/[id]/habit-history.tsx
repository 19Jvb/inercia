"use client";

import Link from "next/link";
import { Fragment, type ReactNode, startTransition, useActionState, useId, useRef, useState } from "react";
import { StretchLink, dayButtonClass, DayFill, HabitStats } from "@/app/habit-look";
import { Spinner } from "@/app/spinner";
import { primaryButton, secondaryButton } from "@/app/ui";
import { GENERIC_ERROR } from "@/lib/errors";
import { type Day, dayInMonthName, WEEKDAY_LETTERS } from "@/lib/dates";
import { HABIT_GONE } from "@/lib/habit-basics";
import { withFallback } from "@/lib/with-fallback";
import { updateHabit } from "../../actions";
import { ErrorMessage, type Habit, HabitFields, type HabitFormState, habitInput, habitSchemas, useCheckIns } from "../../habit-forms";

const updateAction = withFallback(updateHabit, { ok: false, error: GENERIC_ERROR });

// The history's header under the h1: the description in full and «Editar», which swaps them for the edit form, with
// `children` beside it. Closing the form (saved, «Cancelar» or Escape) sends focus back to «Editar».
function HabitEditor({ habit, children }: { habit: Habit; children: ReactNode }) {
  const [editing, setEditing] = useState(false);
  const focusEdit = useRef(false);

  function stopEditing() {
    focusEdit.current = true;
    setEditing(false);
  }

  if (editing) return <EditHabitForm habit={habit} onDone={stopEditing} />;
  return (
    <>
      {habit.description && <p className="max-w-prose break-words whitespace-pre-line text-secundario">{habit.description}</p>}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          ref={(button) => {
            if (button && focusEdit.current) {
              focusEdit.current = false;
              button.focus();
            }
          }}
          onClick={() => setEditing(true)}
          className={secondaryButton}
        >
          Editar
        </button>
        {children}
      </div>
    </>
  );
}

// The same rules as the server (EditHabit) before sending: the server checks them again. Saved, the revalidated page
// brings the new name, description and stats. Escape cancels, except from «Objetivo»: closing its list with Escape
// reaches the form too, and must not throw away what was typed.
function EditHabitForm({ habit, onDone }: { habit: Habit; onDone: () => void }) {
  const [state, save, saving] = useActionState(
    async (prev: HabitFormState, formData: FormData): Promise<HabitFormState> => {
      const input = habitInput(formData);
      const checked = (await habitSchemas())?.EditHabit.safeParse({ id: habit.id, ...input });
      const result = !checked
        ? { ok: false as const, error: GENERIC_ERROR }
        : checked.success
          ? await updateAction({ id: habit.id, ...input })
          : { ok: false as const, error: checked.error.issues[0].message };
      if (result.ok) startTransition(onDone);
      return { ...input, error: result.ok ? null : result.error, attempt: prev.attempt + 1 };
    },
    {
      error: null,
      name: habit.name,
      color: habit.color,
      description: habit.description ?? "",
      weekly_target: habit.weekly_target,
      attempt: 0,
    },
  );

  return (
    <form
      action={save}
      aria-label={`Editar ${habit.name}`}
      onKeyDown={(event) => {
        if (event.key === "Escape" && !(event.target instanceof HTMLSelectElement)) onDone();
      }}
      className="flex flex-col gap-4 rounded-sm border border-tinta/15 bg-white p-4 sm:p-6"
    >
      <HabitFields state={state} autoFocus />
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={saving} className={primaryButton}>
          {saving && <Spinner />}
          Guardar cambios
        </button>
        <button type="button" onClick={onDone} className={secondaryButton}>
          Cancelar
        </button>
      </div>
    </form>
  );
}

// The habit's stats and its month, Monday to Sunday: each day up to today is a slat that toggles, like the card's
// week, and marked days of the same week join into one stretch of impulse. The headers row has the same gaps as the weeks, so each letter
// sits over its column.
export function HabitHistory({
  habit,
  marked,
  today,
  weeks,
  heading,
  shortcut,
  children,
}: {
  habit: Habit;
  marked: Day[];
  today: Day;
  weeks: (Day | null)[][];
  heading: ReactNode;
  shortcut?: ReactNode;
  children: ReactNode;
}) {
  const { shown, toggle, error, announcement, streakRef, lineRef, last } = useCheckIns(habit, marked, today);
  const id = useId();
  const isOn = (day: Day | null) => day !== null && day <= today && shown.includes(day);

  return (
    <>
      <div className="flex flex-col gap-3">
        {heading}
        <HabitEditor habit={habit}>{shortcut}</HabitEditor>
        <HabitStats marked={shown} today={today} color={habit.color} target={habit.weekly_target} streakRef={streakRef} />
      </div>
      <div className="flex flex-col gap-4 rounded-sm border border-tinta/15 bg-white p-3 sm:p-4">
        {children}
        {/* A week keeps its 7 slats of 44 px: where they do not fit (a phone at 320 px or the text at 200 %), the month
            scrolls sideways inside its box, never the page. The padding keeps focus rings and the sprinter line in view. */}
        <div className="-m-2 overflow-x-auto p-2">
          <div className="flex w-max min-w-full flex-col gap-2 sm:min-w-0">
            <div aria-hidden="true" className="flex">
              {WEEKDAY_LETTERS.map((letter, i) => (
                <Fragment key={letter}>
                  {i > 0 && <StretchLink linked={false} color={habit.color} />}
                  <span className="w-11 shrink-0 text-center text-xs font-semibold text-secundario">{letter}</span>
                </Fragment>
              ))}
            </div>
            {weeks.map((week) => (
              <div key={week.find((day) => day !== null)} className="flex items-center">
                {week.map((day, i) => {
                  const left = i > 0 && isOn(day) && isOn(week[i - 1]);
                  const right = i < week.length - 1 && isOn(day) && isOn(week[i + 1]);
                  return (
                    <Fragment key={i}>
                      {i > 0 && <StretchLink linked={left} color={habit.color} from={last === week[i - 1] ? "right" : "left"} />}
                      {day === null ? (
                        <span className="size-11 shrink-0" />
                      ) : day > today ? (
                        <span
                          aria-hidden="true"
                          className="flex size-11 shrink-0 items-center justify-center rounded-[3px] border border-dashed border-tinta/40 text-sm text-secundario tabular-nums"
                        >
                          {Number(day.slice(8))}
                        </span>
                      ) : (
                        <button
                          type="button"
                          aria-pressed={shown.includes(day)}
                          aria-label={`${dayInMonthName(day)}${day === today ? ", hoy" : ""}`}
                          onClick={() => toggle(day)}
                          className={`${dayButtonClass(left, right)} text-sm font-semibold tabular-nums`}
                        >
                          <DayFill color={habit.color} today={day === today} lineRef={lineRef} />
                          <span className="relative">{Number(day.slice(8))}</span>
                        </button>
                      )}
                    </Fragment>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
        <ErrorMessage id={`${id}-error`} error={error} />
      </div>
      <p aria-live="polite" className="sr-only">
        {announcement}
      </p>
    </>
  );
}

const focusOnMount = (link: HTMLAnchorElement | null) => link?.focus();

// The habit deleted while its history is open (marking a day re-renders the page without it): the focused day goes
// away with the calendar, so focus goes to the way back, not to the start of the page.
export function HabitGone() {
  return (
    <div className="flex flex-col items-start gap-4">
      <p role="alert" className="font-medium text-aviso">
        {HABIT_GONE}
      </p>
      <Link href="/app" ref={focusOnMount} className={secondaryButton}>
        Tus hábitos
      </Link>
    </div>
  );
}

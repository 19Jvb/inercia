"use client";

import { type ReactNode, type RefObject, startTransition, useActionState, useEffect, useId, useOptimistic, useRef, useState, useTransition } from "react";
import { Spinner } from "@/app/spinner";
import { inputClass, primaryButton, secondaryButton } from "@/app/ui";
import { GENERIC_ERROR } from "@/lib/errors";
import { type Day, daysBetween, longDay } from "@/lib/dates";
import { type ActionResult, habitColor } from "@/lib/habit-basics";
import { withFallback } from "@/lib/with-fallback";
import {
  doubtfulWeight,
  doubtText,
  exerciseKey,
  exercises,
  formatNumber,
  groupText,
  newRecord,
  newRecordRow,
  type Point,
  type Progression,
  progression,
  progressionStart,
  progressionSummary,
  type RecordRow,
  recordStands,
  records,
  SET_GONE,
  setText,
  todaysExercises,
  type WorkoutSet,
} from "@/lib/workout-figures";
import { addSets, deleteSet } from "../../actions";
import { ErrorMessage, iconButton, TrashIcon } from "../../habit-forms";
import { DataDetails, headingClass, sectionClass } from "./habit-insights";

const failed: ActionResult = { ok: false, error: GENERIC_ERROR };
const addAction = withFallback(addSets, failed);
const deleteAction = withFallback(deleteSet, failed);
// The sets schema, and zod with it (≈ 30 KB), comes when a set is first logged, not with the page. If it cannot come
// (offline), null: the form says what a failed action says.
const setsSchema = () => import("@/lib/workout").then(({ NewSets }) => NewSets, () => null);

// The form's fields as typed. They travel in the state: React resets the form after each submission, back to these.
type Fields = { exercise: string; sets: string; reps: string; kg: string };
// `field` is the one the client-side error is about (its message goes under it); `saved` counts the sets logged;
// `doubt` asks about a weight that may be a typo, before saving it.
type FormState = Fields & { error: string | null; field: string | null; doubt: string | null; saved: number };
type LogResult = { ok: true } | { ok: false; error: string; field?: string };
// The «Nuevo récord …» notice, with the record it names: it goes when a delete leaves that record unreached.
type RecordNotice = { text: string; key: string; row: RecordRow };
const FIELDS: (string | null)[] = ["exercise", "sets", "reps", "kg"];

// The section «Series de hoy», the target of «Apuntar series» in the header.
const SETS_ID = "series-de-hoy";

const fieldsOf = (formData: FormData): Fields => ({
  exercise: String(formData.get("exercise") ?? ""),
  sets: String(formData.get("sets") ?? ""),
  reps: String(formData.get("reps") ?? ""),
  kg: String(formData.get("kg") ?? ""),
});

// In the header of a habit with sets: straight to «Series de hoy», with focus on «Ejercicio». The browser scrolls to
// the section and leaves focus on no element (the section is not focusable): the field takes it on the next frame,
// without scrolling again.
export function SetsShortcut() {
  return (
    <a
      href={`#${SETS_ID}`}
      onClick={() =>
        requestAnimationFrame(() => document.querySelector<HTMLInputElement>(`#${SETS_ID} input[name="exercise"]`)?.focus({ preventScroll: true }))
      }
      className={secondaryButton}
    >
      Apuntar series
    </a>
  );
}

// Below the calendar: today's sets of the habit, and for the exercise of the chart its progression and its records.
// Folded into «Apuntar series» while the habit has no sets at all. Logging and deleting revalidate the page, which
// brings the sets back from the server; a delete hides its set at once and comes back if it fails.
export function WorkoutSets({ habitId, sets, today, color }: { habitId: string; sets: WorkoutSet[]; today: Day; color: string }) {
  const [shown, hideSet] = useOptimistic(sets, (current, id: string) => current.filter((set) => set.id !== id));
  const [record, setRecord] = useState<RecordNotice | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const [repeating, startRepeat] = useTransition();
  const [deleting, startDelete] = useTransition();
  const [chosen, setChosen] = useState<string | null>(null);
  // The state whose doubt «Corregir» closed.
  const [corrected, setCorrected] = useState<FormState | null>(null);
  const repsRef = useRef<HTMLInputElement>(null);
  const kgRef = useRef<HTMLInputElement>(null);
  const correctRef = useRef<HTMLButtonElement>(null);
  const id = useId();

  // The same rules as the server (NewSets) before sending. A logged set is checked against the records its exercise
  // already had; the notice is replaced on every submission, and the chart and «Récords» move to that exercise. They
  // change when the submission ends (in its transition): earlier, the form could still be reset under whatever is
  // typed next.
  async function log(fields: Fields): Promise<LogResult> {
    setRecord(null);
    const checked = (await setsSchema())?.safeParse({ habitId, ...fields });
    if (!checked) return failed;
    if (!checked.success) {
      const [issue] = checked.error.issues;
      return { ok: false, error: issue.message, field: String(issue.path[0]) };
    }
    const result = await addAction({ habitId, ...fields });
    if (result.ok) {
      const { exercise, sets: count, reps, kg } = checked.data;
      const key = exerciseKey(exercise);
      const previous = shown.filter((set) => exerciseKey(set.exercise) === key);
      const added = Array.from({ length: count }, (_, i) => ({ id: `new-${i}`, day: today, exercise, reps, kg }));
      const row = newRecordRow(previous, added);
      const text = newRecord(previous, added, exercise);
      startTransition(() => {
        setRecord(row && text ? { text, key, row } : null);
        setChosen(key);
      });
    }
    return result;
  }

  // A weight over 1,5 × the exercise's best is asked about before saving: «Apuntar igualmente» sends the same
  // submission again with confirm=1, which saves it if nothing changed since the question.
  async function doubtOf(fields: Fields): Promise<string | null> {
    const checked = (await setsSchema())?.safeParse({ habitId, ...fields });
    if (!checked?.success) return null;
    const doubt = doubtfulWeight(shown, checked.data.exercise, checked.data.kg);
    return doubt && doubtText(checked.data.kg, doubt);
  }

  const [state, submit, saving] = useActionState(
    async (prev: FormState, formData: FormData): Promise<FormState> => {
      const fields = fieldsOf(formData);
      const doubt = await doubtOf(fields);
      if (doubt && !(formData.get("confirm") === "1" && doubt === prev.doubt)) {
        return { ...fields, error: null, field: null, doubt, saved: prev.saved };
      }
      const result = await log(fields);
      // Logged: the next set is usually the same exercise and weight, so only «Series» goes back to 1.
      if (result.ok) return { ...fields, sets: "1", error: null, field: null, doubt: null, saved: prev.saved + 1 };
      return { ...fields, error: result.error, field: result.field ?? null, doubt: null, saved: prev.saved };
    },
    // «Ejercicio» starts with the exercise of the last set logged today: usually the next one too.
    {
      exercise: sets.filter((set) => set.day === today).at(-1)?.exercise ?? "",
      sets: "1",
      reps: "",
      kg: "",
      error: null,
      field: null,
      doubt: null,
      saved: 0,
    },
  );

  const hasSets = shown.length > 0;
  const doubt = corrected === state ? null : state.doubt;
  // A question takes focus to «Corregir». After logging, focus goes back to «Repeticiones», also when the first set
  // unfolds the section (a new form).
  useEffect(() => {
    if (state.doubt) correctRef.current?.focus();
    else if (state.saved > 0 && state.error === null) repsRef.current?.focus();
  }, [state, hasSets]);

  function repeat(set: WorkoutSet) {
    setListError(null);
    startRepeat(async () => {
      const result = await log({ exercise: set.exercise, sets: "1", reps: String(set.reps), kg: String(set.kg) });
      if (!result.ok) setListError(result.error);
    });
  }

  // Once the set is gone (deleted now, or already), the record notice goes if what is left no longer reaches it.
  function remove(target: WorkoutSet) {
    setListError(null);
    startDelete(async () => {
      hideSet(target.id);
      const result = await deleteAction({ habitId, id: target.id });
      if (!result.ok) setListError(result.error);
      if (result.ok || result.error === SET_GONE) {
        const rest = (key: string) => shown.filter((set) => set.id !== target.id && exerciseKey(set.exercise) === key);
        setRecord((current) => (current && !recordStands(rest(current.key), current.row) ? null : current));
      }
    });
  }

  const all = exercises(shown);
  const last = shown.filter((set) => set.day === today).at(-1);
  const form = (
    <SetForm
      state={state}
      submit={submit}
      saving={saving}
      names={all.map((e) => e.name)}
      repsRef={repsRef}
      kgRef={kgRef}
      doubt={
        doubt && (
          <div className="flex flex-col gap-3 rounded-[3px] border border-tinta/40 bg-tiza p-3">
            <p role="alert" className="font-medium break-words text-tinta">
              {doubt}
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                ref={correctRef}
                onClick={() => {
                  setCorrected(state);
                  kgRef.current?.focus();
                }}
                className={secondaryButton}
              >
                Corregir
              </button>
              <button type="submit" name="confirm" value="1" disabled={saving} className={primaryButton}>
                {saving && <Spinner />}
                Apuntar igualmente
              </button>
            </div>
          </div>
        )
      }
    >
      {last && (
        <button type="button" onClick={() => repeat(last)} disabled={repeating} className={secondaryButton}>
          {repeating && <Spinner />}
          Repetir la última
        </button>
      )}
    </SetForm>
  );

  // No sets yet: a discreet fold at the end of the page (the page puts it after «Constancia»).
  if (!hasSets) {
    return (
      <details className="group">
        <summary className={`${secondaryButton} cursor-pointer list-none [&::-webkit-details-marker]:hidden`}>
          Apuntar series
          <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4 shrink-0 group-open:rotate-180" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="m6 9 6 6 6-6" />
          </svg>
        </summary>
        {/* Closed, Chrome still lays the form out: invisible keeps it out of any check of what is on screen. */}
        <div className={`invisible mt-4 group-open:visible ${sectionClass}`}>{form}</div>
      </details>
    );
  }

  const todays = todaysExercises(shown, today);
  const latest = exerciseKey(shown[shown.length - 1].exercise);
  const selected = all.find((e) => e.key === chosen) ?? all.find((e) => e.key === latest) ?? all[0];
  const shownProgression = progression(selected.sets, today);

  return (
    <>
      <section id={SETS_ID} aria-labelledby={`${id}-sets`} className={sectionClass}>
        <h2 id={`${id}-sets`} className={headingClass}>
          Series de hoy
        </h2>
        {form}
        <p role="status" className="break-words">
          {record && <span className="inline-block rounded-[3px] bg-tinta px-3 py-1.5 text-sm font-semibold text-tiza">{record.text}</span>}
        </p>
        <ErrorMessage id={`${id}-list-error`} error={listError} />
        {todays.length === 0 ? (
          <p className="text-secundario">Hoy aún no has apuntado series.</p>
        ) : (
          <ul className="flex flex-col gap-5">
            {todays.map((exercise) => (
              <li key={exercise.key} className="flex flex-col gap-2">
                <h3 className="font-display text-xl font-bold break-words text-tinta">{exercise.name}</h3>
                <ul className="flex flex-col gap-2">
                  {exercise.groups.map((group) => {
                    const label = `Borrar una serie de ${setText(group)} de ${exercise.name}`;
                    return (
                      <li key={group.last.id} className="flex items-center justify-between gap-3 border-b border-tinta/10 pb-2">
                        <span className="min-w-0 break-words text-tinta tabular-nums">{groupText(group)}</span>
                        <button
                          type="button"
                          aria-label={label}
                          title={label}
                          onClick={() => remove(group.last)}
                          disabled={deleting}
                          className={`${iconButton} disabled:cursor-not-allowed disabled:opacity-60`}
                        >
                          <TrashIcon />
                        </button>
                      </li>
                    );
                  })}
                </ul>
                {exercise.lastTime && (
                  <p className="text-sm break-words text-secundario">
                    {`La última vez, el ${longDay(exercise.lastTime.day)}: ${exercise.lastTime.groups.map(groupText).join(", ")}`}
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
      <section aria-labelledby={`${id}-progression`} className={sectionClass}>
        <h2 id={`${id}-progression`} className={headingClass}>
          Progresión
        </h2>
        <div className="flex flex-col gap-1">
          <label htmlFor={`${id}-exercise`} className="font-medium">
            Ejercicio de la gráfica
          </label>
          <select
            id={`${id}-exercise`}
            value={selected.key}
            onChange={(event) => setChosen(event.target.value)}
            className={`${inputClass} sm:w-auto sm:max-w-full sm:self-start`}
          >
            {all.map((e) => (
              <option key={e.key} value={e.key}>
                {e.name}
              </option>
            ))}
          </select>
        </div>
        {shownProgression.points.length > 0 ? (
          <ProgressionChart summary={progressionSummary(selected.name, shownProgression)} progression={shownProgression} today={today} color={color} />
        ) : (
          <p className="text-secundario">Sin sesiones en los últimos 12 meses.</p>
        )}
      </section>
      <section aria-labelledby={`${id}-records`} className={sectionClass}>
        <h2 id={`${id}-records`} className={headingClass}>
          Récords
        </h2>
        <p className="break-words text-secundario">{selected.name}</p>
        {/* Not a <dl>: the stats board above is the page's only one. */}
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,9rem),1fr))] gap-3 sm:grid-cols-4">
          {records(selected.sets).map((row) => (
            <li key={row.label} className="flex min-w-0 flex-col gap-1 rounded-[3px] bg-tinta px-3 py-2">
              <span className="text-xs text-sobre-tinta">{row.label}</span>
              <span className="font-display text-xl font-semibold break-words text-tiza tabular-nums">{row.text}</span>
              <span className="text-xs text-sobre-tinta">{longDay(row.day)}</span>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

function SetForm({
  state,
  submit,
  saving,
  names,
  repsRef,
  kgRef,
  doubt,
  children,
}: {
  state: FormState;
  submit: (formData: FormData) => void;
  saving: boolean;
  names: string[];
  repsRef: RefObject<HTMLInputElement | null>;
  kgRef: RefObject<HTMLInputElement | null>;
  doubt: ReactNode;
  children: ReactNode;
}) {
  const id = useId();
  const fieldError = (field: keyof Fields) => (state.field === field ? state.error : null);
  const general = FIELDS.includes(state.field) ? null : state.error;
  const field = (name: keyof Fields) => ({
    id: `${id}-${name}`,
    name,
    defaultValue: state[name],
    "aria-invalid": state.field === name ? true : undefined,
    "aria-describedby": state.field === name ? `${id}-${name}-error` : undefined,
    className: inputClass,
  });
  const label = (name: keyof Fields, text: string) => (
    <label htmlFor={`${id}-${name}`} className="font-medium">
      {text}
    </label>
  );

  // noValidate: the browser's own bubbles would stop the submission before the Spanish errors.
  return (
    <form action={submit} noValidate className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        {label("exercise", "Ejercicio")}
        <input {...field("exercise")} type="text" autoComplete="off" list={`${id}-exercises`} />
        <datalist id={`${id}-exercises`}>
          {names.map((name) => (
            <option key={name} value={name} />
          ))}
        </datalist>
        <ErrorMessage id={`${id}-exercise-error`} error={fieldError("exercise")} />
      </div>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,6rem),1fr))] items-start gap-3">
        <div className="flex flex-col gap-1">
          {label("sets", "Series")}
          <input {...field("sets")} type="number" inputMode="numeric" min={1} max={20} />
          <ErrorMessage id={`${id}-sets-error`} error={fieldError("sets")} />
        </div>
        <div className="flex flex-col gap-1">
          {label("reps", "Repeticiones")}
          <input {...field("reps")} ref={repsRef} type="number" inputMode="numeric" min={1} max={1000} />
          <ErrorMessage id={`${id}-reps-error`} error={fieldError("reps")} />
        </div>
        <div className="flex flex-col gap-1">
          {label("kg", "Kg")}
          <input {...field("kg")} ref={kgRef} type="text" inputMode="decimal" autoComplete="off" />
          <ErrorMessage id={`${id}-kg-error`} error={fieldError("kg")} />
        </div>
      </div>
      <ErrorMessage id={`${id}-error`} error={general} />
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={saving} className={primaryButton}>
          {saving && <Spinner />}
          Apuntar
        </button>
        {children}
      </div>
      {doubt}
    </form>
  );
}

// The best set of each session of the last 12 months on a slat of pine: a 2px line in the habit's tone through square
// points with the slat's corners. Time runs left to right over the whole year; one session is a point with no line.
// No viewBox: positions are percentages, so the line and the points keep their size at any width.
function ProgressionChart({ summary, progression, today, color }: { summary: string; progression: Progression; today: Day; color: string }) {
  const { byReps, points } = progression;
  const value = (point: Point) => (byReps ? point.reps : point.kg);
  const low = Math.min(...points.map(value));
  const high = Math.max(...points.map(value));
  const from = progressionStart(today);
  const x = (point: Point) => `${4 + (92 * daysBetween(from, point.day)) / daysBetween(from, today)}%`;
  const y = (point: Point) => `${high === low ? 50 : 88 - (76 * (value(point) - low)) / (high - low)}%`;

  return (
    <div className="flex flex-col gap-2">
      <p aria-hidden="true" className="text-sm break-words text-secundario">
        {summary}
      </p>
      <svg role="img" aria-label={summary} className={`block h-40 w-full rounded-[3px] bg-lama ${habitColor(color).streak}`}>
        {points.slice(1).map((point, i) => (
          <line key={point.day} x1={x(points[i])} y1={y(points[i])} x2={x(point)} y2={y(point)} stroke="currentColor" strokeWidth={2} />
        ))}
        {points.map((point) => (
          <rect key={point.day} x={x(point)} y={y(point)} width={8} height={8} rx={2} transform="translate(-4 -4)" fill="currentColor" />
        ))}
      </svg>
      <DataDetails label="Datos de la progresión">
        <table className="invisible mt-2 w-full text-sm group-open:visible">
          <thead>
            <tr className="border-b border-tinta/15 text-left">
              <th scope="col" className="py-1 font-semibold">
                Fecha
              </th>
              <th scope="col" className="py-1 text-right font-semibold">
                Kg
              </th>
              <th scope="col" className="py-1 text-right font-semibold">
                Repeticiones
              </th>
            </tr>
          </thead>
          <tbody>
            {points.map((point) => (
              <tr key={point.day} className="border-b border-tinta/10">
                <th scope="row" className="py-1 text-left font-normal">
                  {longDay(point.day)}
                </th>
                <td className="py-1 text-right tabular-nums">{byReps ? "peso corporal" : formatNumber(point.kg)}</td>
                <td className="py-1 text-right tabular-nums">{formatNumber(point.reps)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </DataDetails>
    </div>
  );
}

import { describe, expect, it } from "vitest";
import { addDays } from "@/lib/dates";
import {
  doubtfulWeight,
  exerciseKey,
  exercises,
  historySets,
  newRecordRow,
  progression,
  progressionStart,
  records,
  recordStands,
  todaysExercises,
  type WorkoutSet,
} from "@/lib/workout-figures";

const TODAY = "2026-12-13";

let next = 0;
// A set of `exercise` on `day`; the array order is the order they were logged in (created_at).
const set = (day: string, exercise: string, reps: number, kg: number): WorkoutSet => ({ id: `s${next++}`, day, exercise, reps, kg });

// Everything the history page shows or works out from the sets, for the full list and for the one it sends.
function figures(sets: WorkoutSet[], today: string) {
  return {
    exercises: exercises(sets).map(({ key, name }) => ({ key, name })),
    latest: sets.length ? exerciseKey(sets[sets.length - 1].exercise) : null,
    todays: todaysExercises(sets, today).map(({ key, name, groups, lastTime }) => ({ key, name, groups, lastTime })),
    byExercise: exercises(sets).map((e) => ({
      key: e.key,
      records: records(e.sets),
      progression: progression(e.sets, today),
      doubts: [0, 1, 50, 80, 90.01, 150, 1000].map((kg) => doubtfulWeight(sets, e.name, kg)),
    })),
  };
}

// The same, after the client hides (deletes) some of today's sets and logs new ones: the record notice and its fate.
function afterChanges(sets: WorkoutSet[], today: string, hide: (set: WorkoutSet, i: number) => boolean, added: WorkoutSet[]) {
  const rest = sets.filter((s, i) => s.day !== today || !hide(s, i));
  return exercises(sets).map((e) => {
    const previous = rest.filter((s) => exerciseKey(s.exercise) === e.key);
    const mine = added.map((s) => ({ ...s, exercise: e.name }));
    const row = newRecordRow(previous, mine);
    return { records: records(previous), row, stands: row ? recordStands(previous, row) : null };
  });
}

// A seeded pseudo-random history: so a failure can be replayed.
function randomHistory(seed: number, count: number, today: string): WorkoutSet[] {
  let state = seed;
  const random = () => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return state / 2147483648;
  };
  const pick = <T>(items: T[]) => items[Math.floor(random() * items.length)];
  const names = ["Sentadilla", "sentadilla", "Press banca", "Dominadas", "Peso muerto"];
  return Array.from({ length: count }, () => {
    const day = random() < 0.15 ? pick([today, today, addDays(today, 1)]) : addDays(today, -Math.floor(random() * 420));
    const exercise = pick(names);
    const kg = exercise === "Dominadas" ? pick([0, 0, 0, 10]) : pick([0, 40, 50, 52.5, 60, 60, 80, 100]);
    return set(day, exercise, 1 + Math.floor(random() * 15), kg);
  });
}

describe("historySets", () => {
  it("keeps the order and only drops sets: a subsequence of the input", () => {
    const sets = randomHistory(7, 300, TODAY);
    const kept = historySets(sets, TODAY);
    let at = 0;
    for (const s of kept) {
      at = sets.indexOf(s, at);
      expect(at).toBeGreaterThanOrEqual(0);
      at++;
    }
  });

  it("keeps every set of today and of later days (the ones the page lists, deletes and logs on)", () => {
    const sets = randomHistory(11, 300, TODAY);
    const kept = new Set(historySets(sets, TODAY));
    expect(sets.filter((s) => s.day >= TODAY && !kept.has(s))).toEqual([]);
  });

  it("gives the same figures as the full history: names, latest, today's list, «La última vez», records, progression and doubts", () => {
    for (const seed of [1, 2, 3, 4, 5, 6, 42, 99]) {
      const sets = randomHistory(seed, 250, TODAY);
      expect(figures(historySets(sets, TODAY), TODAY), `seed ${seed}`).toEqual(figures(sets, TODAY));
    }
  });

  it("and the same after deleting some of today's sets and logging new ones (record notices and whether they stand)", () => {
    for (const seed of [8, 9, 10, 12]) {
      const sets = randomHistory(seed, 250, TODAY);
      const kept = historySets(sets, TODAY);
      for (const added of [[set(TODAY, "x", 8, 60)], [set(TODAY, "x", 1, 100), set(TODAY, "x", 1, 100)], [set(TODAY, "x", 20, 0)], [set(TODAY, "x", 12, 500)]]) {
        for (const hide of [() => false, (_: WorkoutSet, i: number) => i % 2 === 0, () => true]) {
          const hideById = (s: WorkoutSet) => hide(s, sets.indexOf(s));
          expect(afterChanges(kept, TODAY, hideById, added), `seed ${seed}`).toEqual(afterChanges(sets, TODAY, hideById, added));
        }
      }
    }
  });

  it("keeps all of the best earlier day by volume, and partial days cannot pass it (an older day wins a tie)", () => {
    // 5 Jan: 3 × 10 × 50 = 1500 kg in three sets; 1 Feb: 1 × 1 × 120 = 120 kg (the heaviest); 2 Feb: 1500 kg too, but newer.
    const sets = [
      set("2026-01-05", "Press", 10, 50),
      set("2026-01-05", "Press", 10, 50),
      set("2026-01-05", "Press", 10, 50),
      set("2026-02-01", "Press", 1, 120),
      set("2026-02-02", "Press", 10, 75),
      set("2026-02-02", "Press", 10, 75),
    ];
    const volume = (list: WorkoutSet[]) => records(list).find((r) => r.label === "Mejor volumen");
    expect(volume(historySets(sets, TODAY))).toEqual(volume(sets));
    expect(volume(sets)).toMatchObject({ value: 1500, day: "2026-01-05" });
  });

  it("keeps the holder of each record out of the progression's window, the 1RM one too when it is not the heaviest", () => {
    const sets = [
      set(addDays(TODAY, -400), "Press", 1, 100),
      set(addDays(TODAY, -400), "Press", 10, 90),
      ...Array.from({ length: 3 }, () => set(addDays(TODAY, -380), "Press", 12, 50)),
      set(addDays(TODAY, -380), "Press", 20, 20),
    ];
    expect(records(historySets(sets, TODAY))).toEqual(records(sets));
    expect(records(sets).find((r) => r.label === "1RM estimado")).toMatchObject({ value: 120, day: addDays(TODAY, -400) });
  });

  it("an empty history stays empty; one set stays", () => {
    expect(historySets([], TODAY)).toEqual([]);
    const one = [set("2025-06-01", "Press", 8, 60)];
    expect(historySets(one, TODAY)).toEqual(one);
  });

  it("covers the progression's window to its first day (365 days back), across a leap day and the turn of the year", () => {
    for (const today of ["2028-03-01", "2027-01-01", "2026-12-31"]) {
      const from = progressionStart(today);
      const sets = [
        set(addDays(from, -1), "Press", 8, 90),
        set(from, "Press", 8, 60),
        set(from, "Press", 6, 62.5),
        set("2028-02-29", "Press", 5, 70),
        set(addDays(today, -1), "Press", 8, 65),
        set(addDays(today, -1), "Press", 9, 65),
      ];
      expect(progression(historySets(sets, today), today), today).toEqual(progression(sets, today));
    }
  });

  it("a bodyweight-only exercise keeps its best reps per session, and its last session whole", () => {
    const sets = [
      set("2026-11-02", "Dominadas", 8, 0),
      set("2026-11-02", "Dominadas", 10, 0),
      set("2026-11-04", "Dominadas", 7, 0),
      set("2026-11-04", "Dominadas", 9, 0),
      set("2026-11-06", "Dominadas", 6, 0),
      set("2026-11-06", "Dominadas", 5, 0),
    ];
    expect(historySets(sets, TODAY)).toEqual([sets[1], sets[3], sets[4], sets[5]]);
  });

  it("drops the sets that decide nothing: a year of three sessions a week sends about one set per exercise and session", () => {
    const sets: WorkoutSet[] = [];
    for (let week = 52; week >= 1; week--) {
      for (const offset of [0, 2, 4]) {
        const day = addDays(TODAY, -week * 7 + offset);
        for (const [exercise, kg] of [["Sentadilla", 60], ["Press banca", 45], ["Peso muerto", 80]] as const) {
          for (let s = 0; s < 3; s++) sets.push(set(day, exercise, 8 - (s === 2 ? 1 : 0), kg + Math.floor((52 - week) / 4) * 2.5));
        }
      }
    }
    expect(sets).toHaveLength(1404);
    // 156 sessions × 3 exercises, plus the whole last session (La última vez) and the best days by volume.
    expect(historySets(sets, TODAY).length).toBeLessThanOrEqual(156 * 3 + 3 * 9 * 2);
    expect(figures(historySets(sets, TODAY), TODAY)).toEqual(figures(sets, TODAY));
  });
});

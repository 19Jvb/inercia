import { describe, expect, it } from "vitest";
import { GENERIC_ERROR } from "@/lib/auth";
import {
  doubtfulWeight,
  doubtText,
  exercises,
  groupRuns,
  groupText,
  lastTimeText,
  NewSets,
  newRecord,
  newRecordRow,
  parseKg,
  parseSetLine,
  progression,
  progressionStart,
  progressionSummary,
  recordStands,
  records,
  SET_LIMIT,
  setsErrorMessage,
  todaysExercises,
  type WorkoutSet,
} from "@/lib/workout";

const TODAY = "2026-12-13";
const HABIT = "6f1c2e2a-5d3b-4c4e-9a7f-1b2c3d4e5f60";

let next = 0;
// A set of `exercise` on `day`; the array order is the order they were logged in (created_at).
const set = (day: string, exercise: string, reps: number, kg: number): WorkoutSet => ({ id: `s${next++}`, day, exercise, reps, kg });
const times = (n: number, day: string, exercise: string, reps: number, kg: number) => Array.from({ length: n }, () => set(day, exercise, reps, kg));

describe("parseKg", () => {
  it("accepts a comma or a dot, up to 2 decimals, 0 (bodyweight) and 1000, with spaces around", () => {
    expect(parseKg("62,5")).toEqual({ ok: true, kg: 62.5 });
    expect(parseKg("62.75")).toEqual({ ok: true, kg: 62.75 });
    expect(parseKg(" 61,3 ")).toEqual({ ok: true, kg: 61.3 });
    expect(parseKg("0")).toEqual({ ok: true, kg: 0 });
    expect(parseKg("1000")).toEqual({ ok: true, kg: 1000 });
    expect(parseKg("1000,00")).toEqual({ ok: true, kg: 1000 });
  });

  it("rejects blank, not a number, negative, over 1000 and 3 decimals, each with its message", () => {
    expect(parseKg("")).toEqual({ ok: false, error: "Escribe los kg; 0 si es peso corporal" });
    expect(parseKg("   ")).toEqual({ ok: false, error: "Escribe los kg; 0 si es peso corporal" });
    for (const text of ["abc", "6O", "1,2,3", "62,", ",5", "1e2", "60 kg"]) expect(parseKg(text)).toMatchObject({ ok: false, error: expect.stringMatching(/número/) });
    expect(parseKg("-5")).toEqual({ ok: false, error: "Los kg van de 0 a 1000" });
    expect(parseKg("1000,5")).toEqual({ ok: false, error: "Los kg van de 0 a 1000" });
    expect(parseKg("62,555")).toEqual({ ok: false, error: "Los kg admiten 2 decimales como máximo" });
  });
});

describe("NewSets", () => {
  const base = { habitId: HABIT, exercise: "Press banca", sets: "1", reps: "8", kg: "60" };
  const error = (change: object) => {
    const parsed = NewSets.safeParse({ ...base, ...change });
    return parsed.success ? null : parsed.error.issues[0].message;
  };

  it("trims the exercise and turns the strings into numbers", () => {
    expect(NewSets.parse({ ...base, exercise: "  Sentadilla  ", sets: "3", kg: "62,5" })).toEqual({ habitId: HABIT, exercise: "Sentadilla", sets: 3, reps: 8, kg: 62.5 });
  });

  it("accepts the limits: 60 characters, 20 sets, 1000 reps, 1000 kg", () => {
    expect(error({ exercise: "x".repeat(60), sets: "20", reps: "1000", kg: "1000" })).toBeNull();
  });

  it("rejects each value out of range with a Spanish message that names the field or its limit", () => {
    expect(error({ exercise: "" })).toBe("Escribe el ejercicio");
    expect(error({ exercise: "   " })).toBe("Escribe el ejercicio");
    expect(error({ exercise: "x".repeat(61) })).toBe("El ejercicio admite 60 caracteres como máximo");
    for (const sets of ["0", "21", "", "2,5", "abc"]) expect(error({ sets })).toBe("Las series van de 1 a 20");
    for (const reps of ["0", "1001", "", "7.5"]) expect(error({ reps })).toBe("Las repeticiones van de 1 a 1000");
    expect(error({ kg: "62,555" })).toBe("Los kg admiten 2 decimales como máximo");
    expect(error({ kg: "-37.5" })).toBe("Los kg van de 0 a 1000");
  });

  it("rejects a forged body (not an object, a bad id, numbers where strings go) without throwing", () => {
    for (const body of [null, "x", [], { ...base, habitId: "x" }, { ...base, kg: 60 }, { ...base, exercise: 5 }]) {
      expect(NewSets.safeParse(body).success).toBe(false);
    }
    expect(NewSets.safeParse("x").error?.issues[0].message).toBe(GENERIC_ERROR);
  });
});

describe("setsErrorMessage", () => {
  it("translates the limit trigger by code and message; anything else is the generic error", () => {
    expect(setsErrorMessage({ code: "23514", message: "Set limit reached" })).toBe(SET_LIMIT);
    expect(SET_LIMIT).toBe("Has llegado al máximo de 100 series de este hábito por hoy.");
    expect(setsErrorMessage({ code: "23514", message: "new row violates check constraint" })).toBe(GENERIC_ERROR);
    expect(setsErrorMessage({ code: "42501", message: "Set limit reached" })).toBe(GENERIC_ERROR);
  });
});

describe("groupRuns and groupText", () => {
  it("joins consecutive identical sets only, whatever the case of the exercise", () => {
    const groups = groupRuns([
      set(TODAY, "press banca", 8, 60),
      ...times(2, TODAY, "Press Banca", 8, 60),
      set(TODAY, "Press Banca", 6, 62.5),
      set(TODAY, "Press Banca", 8, 60),
    ]);
    expect(groups.map(groupText)).toEqual(["3 × 8 · 60 kg", "1 × 6 · 62,5 kg", "1 × 8 · 60 kg"]);
  });

  it("each group knows its last set (the one a delete removes)", () => {
    const sets = times(3, TODAY, "Remo", 10, 40);
    expect(groupRuns(sets)[0].last).toBe(sets[2]);
  });

  it("writes 0 kg as bodyweight, decimals with a comma and nothing for no sets", () => {
    expect(groupRuns(times(3, TODAY, "Dominadas", 12, 0)).map(groupText)).toEqual(["3 × 12 · peso corporal"]);
    expect(groupRuns([set(TODAY, "Remo", 1000, 999.75)]).map(groupText)).toEqual(["1 × 1000 · 999,75 kg"]);
    expect(groupRuns([])).toEqual([]);
  });
});

describe("exercises", () => {
  it("one per exercise, case-insensitively, named as its most recent set, in alphabetical order", () => {
    const list = exercises([set("2026-12-01", "press banca", 8, 60), set("2026-12-05", "Remo", 10, 40), set("2026-12-11", "Press banca", 8, 62.5)]);
    expect(list.map((e) => [e.key, e.name, e.sets.length])).toEqual([
      ["press banca", "Press banca", 2],
      ["remo", "Remo", 1],
    ]);
    expect(exercises([])).toEqual([]);
  });
});

describe("todaysExercises", () => {
  it("only the exercises of today, in the order they were first logged, with the latest spelling", () => {
    const blocks = todaysExercises(
      [set("2026-12-12", "Sentadilla", 5, 90), set(TODAY, "Remo", 10, 40), set(TODAY, "press banca", 8, 60), set(TODAY, "Remo", 10, 40), set(TODAY, "Press Banca", 8, 60)],
      TODAY,
    );
    expect(blocks.map((b) => [b.name, b.groups.map(groupText)])).toEqual([
      ["Remo", ["2 × 10 · 40 kg"]],
      ["Press Banca", ["2 × 8 · 60 kg"]],
    ]);
  });

  it("«La última vez»: the sets of the most recent earlier day with that exercise, grouped and in order; none without one", () => {
    const [press, remo] = todaysExercises(
      [
        ...times(2, "2026-12-04", "Press banca", 8, 55),
        ...times(3, "2026-12-09", "press banca", 8, 60),
        set("2026-12-09", "press banca", 6, 62.5),
        set("2026-12-11", "Sentadilla", 5, 90),
        set(TODAY, "Press banca", 8, 62.5),
        set(TODAY, "Remo", 10, 40),
      ],
      TODAY,
    );
    expect(press.lastTime?.day).toBe("2026-12-09");
    expect(press.lastTime?.groups.map(groupText)).toEqual(["3 × 8 · 60 kg", "1 × 6 · 62,5 kg"]);
    expect(remo.lastTime).toBeNull();
  });

  it("finds the earlier day across a year end, whatever the order of the input days", () => {
    const [block] = todaysExercises([set("2026-12-30", "Remo", 10, 45), set("2027-01-01", "Remo", 10, 50), set("2026-12-31", "Remo", 10, 40)], "2027-01-01");
    expect(block.lastTime?.day).toBe("2026-12-31");
  });

  it("with no sets today there is nothing to show", () => {
    expect(todaysExercises([set("2026-12-12", "Remo", 10, 40)], TODAY)).toEqual([]);
    expect(todaysExercises([], TODAY)).toEqual([]);
  });
});

describe("progression", () => {
  it("one point per day of the last 12 months with its best set (more kg; on a tie, more reps), oldest first", () => {
    const result = progression(
      [
        set("2025-12-12", "Press", 5, 100), // 366 days ago: out
        set("2025-12-13", "Press", 8, 50), // 365 days ago: in
        set("2026-06-01", "Press", 8, 55),
        set("2026-06-01", "Press", 10, 55),
        set("2026-06-01", "Press", 12, 52.5),
        set("2026-03-01", "Press", 9, 52.5), // unordered input
      ],
      TODAY,
    );
    expect(result).toEqual({
      byReps: false,
      points: [
        { day: "2025-12-13", kg: 50, reps: 8 },
        { day: "2026-03-01", kg: 52.5, reps: 9 },
        { day: "2026-06-01", kg: 55, reps: 10 },
      ],
    });
  });

  it("a bodyweight-only exercise uses the reps of its best set", () => {
    const result = progression([set("2026-11-01", "Dominadas", 10, 0), set("2026-11-01", "Dominadas", 8, 0), set("2026-12-01", "Dominadas", 15, 0)], TODAY);
    expect(result).toEqual({ byReps: true, points: [{ day: "2026-11-01", kg: 0, reps: 10 }, { day: "2026-12-01", kg: 0, reps: 15 }] });
  });

  it("mixing bodyweight and weight: only the sets with weight, and days with none are left out", () => {
    const result = progression([set("2026-11-01", "Fondos", 20, 0), set("2026-11-08", "Fondos", 25, 0), set("2026-11-08", "Fondos", 8, 10)], TODAY);
    expect(result).toEqual({ byReps: false, points: [{ day: "2026-11-08", kg: 10, reps: 8 }] });
  });

  it("covers 29 February and leaves out days after today (a zone change)", () => {
    const result = progression([set("2028-02-29", "Remo", 10, 40), set("2028-03-02", "Remo", 10, 42)], "2028-03-01");
    expect(result.points.map((p) => p.day)).toEqual(["2028-02-29"]);
  });

  it("the window is the 365 days up to today, across a year end, a month end and a leap year", () => {
    expect(progressionStart("2027-01-01")).toBe("2026-01-01");
    expect(progressionStart("2026-03-31")).toBe("2025-03-31");
    expect(progressionStart("2028-03-01")).toBe("2027-03-02");
  });

  it("nothing in the window, or no sets: no points", () => {
    expect(progression([set("2020-01-01", "Remo", 10, 40)], TODAY).points).toEqual([]);
    expect(progression([], TODAY)).toEqual({ byReps: true, points: [] });
  });
});

describe("progressionSummary", () => {
  const point = (day: string, kg: number, reps: number) => ({ day, kg, reps });

  it("from the first session to the last, with the count", () => {
    expect(progressionSummary("Remo", { byReps: false, points: [point("2026-11-13", 40, 12), point("2026-12-03", 45, 10)] })).toBe(
      "Progresión de Remo: de 40 kg a 45 kg en 2 sesiones",
    );
    expect(progressionSummary("Press", { byReps: false, points: [point("2026-11-13", 62.5, 8), point("2026-12-03", 61.25, 3)] })).toBe(
      "Progresión de Press: de 62,5 kg a 61,25 kg en 2 sesiones",
    );
  });

  it("one session, in repetitions, and none", () => {
    expect(progressionSummary("Curl", { byReps: false, points: [point("2026-12-08", 20, 10)] })).toBe("Progresión de Curl: 20 kg en 1 sesión");
    expect(progressionSummary("Dominadas", { byReps: true, points: [point("2026-11-01", 0, 10), point("2026-11-20", 0, 12), point("2026-12-01", 0, 15)] })).toBe(
      "Progresión de Dominadas: de 10 a 15 repeticiones en 3 sesiones",
    );
    expect(progressionSummary("Dominadas", { byReps: true, points: [point("2026-12-01", 0, 1)] })).toBe("Progresión de Dominadas: 1 repetición en 1 sesión");
    expect(progressionSummary("Remo", { byReps: false, points: [] })).toBe("Progresión de Remo: sin sesiones en los últimos 12 meses");
  });
});

describe("records", () => {
  const texts = (sets: WorkoutSet[]) => records(sets).map((r) => [r.label, r.text, r.day]);

  it("the four records in order, each with its day", () => {
    expect(
      texts([
        ...times(4, "2026-08-15", "Press", 8, 60), // volume 1920
        set("2026-09-04", "Press", 10, 62), // 1RM 82.67 → 82.5
        set("2026-06-16", "Press", 20, 55), // most reps; 1RM not counted (> 12 reps)
        set("2026-11-23", "Press", 1, 81), // heaviest; 1RM 81
        set("2026-11-23", "Press", 3, 70),
      ]),
    ).toEqual([
      ["Peso máximo", "81 kg × 1", "2026-11-23"],
      ["1RM estimado", "82,5 kg", "2026-09-04"],
      ["Mejor volumen", "1920 kg", "2026-08-15"],
      ["Más repeticiones", "20", "2026-06-16"],
    ]);
  });

  it("1 rep is the weight itself and only sets of 1 to 12 reps count for the 1RM", () => {
    expect(records([set(TODAY, "Press", 1, 100), set(TODAY, "Press", 13, 90)]).find((r) => r.label === "1RM estimado")?.text).toBe("100 kg");
    expect(records([set(TODAY, "Press", 13, 90)]).map((r) => r.label)).toEqual(["Peso máximo", "Mejor volumen", "Más repeticiones"]);
  });

  it("on a tie between days, the oldest day (also with the input out of order)", () => {
    expect(texts([set("2026-12-10", "Remo", 10, 45), set("2026-12-01", "Remo", 10, 45), set("2026-12-05", "Remo", 9, 45)])).toEqual([
      ["Peso máximo", "45 kg × 10", "2026-12-01"],
      ["1RM estimado", "60 kg", "2026-12-01"],
      ["Mejor volumen", "450 kg", "2026-12-01"],
      ["Más repeticiones", "10", "2026-12-01"],
    ]);
  });

  it("the volume adds a day's sets without float noise", () => {
    expect(records([set(TODAY, "Remo", 3, 0.1), set(TODAY, "Remo", 3, 0.2)]).find((r) => r.label === "Mejor volumen")?.text).toBe("0,9 kg");
  });

  it("bodyweight only: just «Más repeticiones»; mixed: weight records from the weighted sets, reps from all", () => {
    expect(texts([set("2026-11-01", "Dominadas", 10, 0), set("2026-12-01", "Dominadas", 15, 0)])).toEqual([["Más repeticiones", "15", "2026-12-01"]]);
    expect(texts([set("2026-11-01", "Fondos", 25, 0), set("2026-12-01", "Fondos", 8, 10)])).toEqual([
      ["Peso máximo", "10 kg × 8", "2026-12-01"],
      ["1RM estimado", "12,5 kg", "2026-12-01"],
      ["Mejor volumen", "80 kg", "2026-12-01"],
      ["Más repeticiones", "25", "2026-11-01"],
    ]);
  });

  it("no sets, no records", () => {
    expect(records([])).toEqual([]);
  });
});

describe("newRecord", () => {
  const before = [set("2026-12-06", "Press banca", 8, 60)];

  it("names the first record beaten in the order of «Récords»", () => {
    expect(newRecord(before, [set(TODAY, "Press banca", 8, 62.5)], "Press banca")).toBe("Nuevo récord de peso máximo en Press banca: 62,5 kg × 8");
    const today = [...before, set(TODAY, "Press banca", 8, 62.5)];
    expect(newRecord(today, [set(TODAY, "Press banca", 10, 60)], "Press banca")).toBe("Nuevo récord de 1RM estimado en Press banca: 80 kg");
    const later = [...today, set(TODAY, "Press banca", 10, 60)];
    expect(newRecord(later, [set(TODAY, "Press banca", 12, 50)], "Press banca")).toBe("Nuevo récord de volumen en Press banca: 1700 kg");
  });

  it("several sets at once count together for the volume", () => {
    expect(newRecord(before, times(2, TODAY, "Press banca", 5, 50), "Press banca")).toBe("Nuevo récord de volumen en Press banca: 500 kg");
  });

  it("bodyweight: only the repetitions", () => {
    expect(newRecord([set("2026-12-06", "Dominadas", 10, 0)], [set(TODAY, "Dominadas", 12, 0)], "Dominadas")).toBe("Nuevo récord de repeticiones en Dominadas: 12");
  });

  it("nothing for the first set of an exercise, a tie, a lower set or the first set with weight", () => {
    expect(newRecord([], [set(TODAY, "Remo", 10, 40)], "Remo")).toBeNull();
    expect(newRecord(before, [set(TODAY, "Press banca", 8, 60)], "Press banca")).toBeNull();
    expect(newRecord(before, [set(TODAY, "Press banca", 5, 50)], "Press banca")).toBeNull();
    expect(newRecord([set("2026-12-06", "Fondos", 20, 0)], [set(TODAY, "Fondos", 8, 10)], "Fondos")).toBeNull();
  });

  it("an estimated 1RM that rounds to the same half kilo is not a new record", () => {
    // 62.5 × 8 = 79.17 → 79; 59.5 × 10 = 79.33 → 79.5 is; 59.25 × 10 = 79 is not. The other sets keep the volume
    // (1240) and the reps (12) out of reach.
    const press = [...times(2, "2026-12-06", "Press", 8, 62.5), set("2026-12-06", "Press", 12, 20)];
    expect(newRecord(press, [set(TODAY, "Press", 10, 59.25)], "Press")).toBeNull();
    expect(newRecord(press, [set(TODAY, "Press", 10, 59.5)], "Press")).toBe("Nuevo récord de 1RM estimado en Press: 79,5 kg");
  });
});

describe("parseSetLine (the bot's lines)", () => {
  it.each([
    ["press banca 4x8 60", "press banca", 4, 8, 60],
    ["press banca 4X8 60", "press banca", 4, 8, 60],
    ["press banca 4×8 60", "press banca", 4, 8, 60],
    ["press banca 8 60", "press banca", 1, 8, 60],
    ["press banca 4x8 62,5", "press banca", 4, 8, 62.5],
    ["press banca 4x8 62.5", "press banca", 4, 8, 62.5],
    ["press banca 4x8 60kg", "press banca", 4, 8, 60],
    ["press banca 4x8 62,5kg", "press banca", 4, 8, 62.5],
    ["press banca 4x8 60 kg", "press banca", 4, 8, 60],
    ["press banca 4x8 62,5 KG", "press banca", 4, 8, 62.5],
    ["press banca 4x8 60 Kg", "press banca", 4, 8, 60],
    ["press inclinado 45 3x10 20", "press inclinado 45", 3, 10, 20],
    ["remo 10 8 60", "remo 10", 1, 8, 60],
    ["dominadas 3x10 0", "dominadas", 3, 10, 0],
    ["  Press  banca\t4x8 60  ", "Press  banca", 4, 8, 60],
    ["Peso muerto 20x1000 1000", "Peso muerto", 20, 1000, 1000],
    ["Curl 1x1 0,01", "Curl", 1, 1, 0.01],
    [`E${"x".repeat(59)} 1x1 0`, `E${"x".repeat(59)}`, 1, 1, 0],
  ])("«%s» → %s, %i × %i · %s kg", (line, exercise, sets, reps, kg) => {
    expect(parseSetLine(line)).toEqual({ exercise, sets, reps, kg });
  });

  it.each([
    "",
    "Press banca",
    "Press banca 60",
    "4x8 60",
    "Press banca 4x8",
    "Press banca 4x8 -60",
    "Press banca 4x8 62,555",
    "Press banca 4x8 62.555",
    "Press banca 21x8 60",
    "Press banca 0x8 60",
    "Press banca 4x0 60",
    "Press banca 0 60",
    "Press banca 4x1001 60",
    "Press banca 4x8 1000,01",
    "Press banca 4x8 1001",
    "Press banca 4x8 kg",
    "Press banca 4x8 60 kgs",
    "Press banca 4x8 60kgkg",
    "Press banca 4x8 1e2",
    "Press banca 4*8 60",
    "Press banca 4,5x8 60",
    `E${"x".repeat(60)} 4x8 60`,
  ])("«%s» → null", (line) => {
    expect(parseSetLine(line)).toBeNull();
  });
});

describe("lastTimeText", () => {
  it("«La última vez, el <fecha larga con año>: <grupos>»", () => {
    const sets = [...times(3, "2026-02-28", "Remo", 8, 60), set("2026-02-28", "Remo", 6, 62.5)];
    expect(lastTimeText({ day: "2026-02-28", groups: groupRuns(sets) })).toBe(
      "La última vez, el 28 de febrero de 2026: 3 × 8 · 60 kg, 1 × 6 · 62,5 kg",
    );
    expect(lastTimeText({ day: "2025-12-31", groups: groupRuns([set("2025-12-31", "Fondos", 12, 0)]) })).toBe(
      "La última vez, el 31 de diciembre de 2025: 1 × 12 · peso corporal",
    );
  });
});

describe("newRecordRow and recordStands", () => {
  const before = [set("2026-12-06", "Press banca", 8, 60)];

  it("the record beaten, as a row; null when nothing is beaten", () => {
    expect(newRecordRow(before, [set(TODAY, "Press banca", 8, 62.5)])).toMatchObject({ label: "Peso máximo", value: 62.5 });
    expect(newRecordRow(before, [set(TODAY, "Press banca", 8, 60)])).toBeNull();
  });

  it("a record stands while some set still reaches it", () => {
    const row = newRecordRow(before, [set(TODAY, "Press banca", 8, 65)])!;
    expect(recordStands([...before, set(TODAY, "Press banca", 8, 62.5)], row)).toBe(false);
    expect(recordStands([...before, set(TODAY, "Press banca", 8, 65)], row)).toBe(true);
    expect(recordStands([...before, set(TODAY, "Press banca", 8, 70)], row)).toBe(true);
    expect(recordStands([], row)).toBe(false);
  });
});

describe("doubtfulWeight and doubtText", () => {
  const press = [set("2026-12-08", "Press banca", 8, 62.5)];

  it("more than 1,5 × the heaviest earlier set is doubtful; the limit itself is not", () => {
    expect(doubtfulWeight(press, "Press banca", 93.75)).toBeNull();
    expect(doubtfulWeight(press, "Press banca", 93.76)).toEqual({ max: 62.5, name: "Press banca" });
    expect(doubtfulWeight([set(TODAY, "Curl", 10, 0.1)], "Curl", 0.15)).toBeNull();
    expect(doubtfulWeight([set(TODAY, "Curl", 10, 0.1)], "Curl", 0.16)).toEqual({ max: 0.1, name: "Curl" });
  });

  it("any earlier day counts, today too, and the heaviest is not always the last", () => {
    const sets = [set("2026-12-01", "Remo", 10, 50), set(TODAY, "Remo", 10, 40)];
    expect(doubtfulWeight(sets, "Remo", 75)).toBeNull();
    expect(doubtfulWeight(sets, "Remo", 76)).toEqual({ max: 50, name: "Remo" });
  });

  it("the exercise without case; named as its most recent set; other exercises do not count", () => {
    const sets = [set("2026-12-08", "press banca", 8, 60), set("2026-12-10", "Remo", 10, 200), set("2026-12-11", "Press Banca", 8, 50)];
    expect(doubtfulWeight(sets, "PRESS BANCA", 100)).toEqual({ max: 60, name: "Press Banca" });
  });

  it("nothing to compare with: no earlier sets, or only bodyweight ones; bodyweight is never doubtful", () => {
    expect(doubtfulWeight([], "Peso muerto", 300)).toBeNull();
    expect(doubtfulWeight(times(3, "2026-12-11", "Dominadas", 10, 0), "Dominadas", 20)).toBeNull();
    expect(doubtfulWeight(press, "Press banca", 0)).toBeNull();
  });

  it("the question, with Spanish numbers", () => {
    expect(doubtText(100, { max: 60, name: "Press banca" })).toBe("¿100 kg? Tu máximo en Press banca es 60 kg.");
    expect(doubtText(93.76, { max: 62.5, name: "Press banca" })).toBe("¿93,76 kg? Tu máximo en Press banca es 62,5 kg.");
  });
});

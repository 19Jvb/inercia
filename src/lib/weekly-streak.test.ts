import { describe, expect, it } from "vitest";
import { goalRate, habitStats, longestDailyRun, longestWeeklyRun, runCount, streakOf, weekCount, weeklyGoal, weeklyStreak, weekStart } from "@/lib/streak";

// T41: the weekly target. Weeks run Monday to Sunday; 2026-12-13 is a Sunday and 2026-12-14 a Monday.

describe("weekStart", () => {
  it("el lunes de la semana, también al cruzar mes, año y el cambio de horario", () => {
    expect(weekStart("2026-12-14")).toBe("2026-12-14");
    expect(weekStart("2026-12-13")).toBe("2026-12-07");
    expect(weekStart("2026-10-04")).toBe("2026-09-28");
    expect(weekStart("2026-01-02")).toBe("2025-12-29");
    expect(weekStart("2026-03-29")).toBe("2026-03-23");
    expect(weekStart("2026-10-25")).toBe("2026-10-19");
    expect(weekStart("2028-03-01")).toBe("2028-02-28");
  });
});

describe("weeklyStreak", () => {
  // Weeks of 2026-11-02, 09 and 16 done (3 days), 23 with 2, 30 and 12-07 done, and the current week (12-14) with 1.
  const example = [
    "2026-11-02", "2026-11-03", "2026-11-04",
    "2026-11-09", "2026-11-10", "2026-11-11",
    "2026-11-16", "2026-11-17", "2026-11-18",
    "2026-11-23", "2026-11-24",
    "2026-11-30", "2026-12-01", "2026-12-02",
    "2026-12-07", "2026-12-08", "2026-12-09",
    "2026-12-15",
  ];

  it("vale 0 con el conjunto vacío", () => {
    expect(weeklyStreak([], "2026-12-15", 3)).toEqual({ current: 0, best: 0, thisWeek: 0 });
  });

  it("el ejemplo: la semana en curso sin cumplir no rompe la racha de las dos anteriores; la mejor es de 3", () => {
    expect(weeklyStreak(example, "2026-12-15", 3)).toEqual({ current: 2, best: 3, thisWeek: 1 });
  });

  it("la semana en curso suma en cuanto se cumple", () => {
    expect(weeklyStreak([...example, "2026-12-14", "2026-12-16"], "2026-12-16", 3)).toEqual({ current: 3, best: 3, thisWeek: 3 });
  });

  it("una semana pasada sin cumplir rompe la racha", () => {
    expect(weeklyStreak(["2026-11-30", "2026-12-01", "2026-12-07"], "2026-12-15", 2)).toEqual({ current: 0, best: 1, thisWeek: 0 });
  });

  it("domingo y lunes seguidos son de semanas distintas", () => {
    expect(weeklyStreak(["2026-12-13", "2026-12-14"], "2026-12-14", 2)).toEqual({ current: 0, best: 0, thisWeek: 1 });
  });

  it("la semana que cruza el año cuenta como una (del lunes 29 de diciembre al domingo 4 de enero)", () => {
    expect(weeklyStreak(["2025-12-30", "2026-01-02"], "2026-01-04", 2)).toEqual({ current: 1, best: 1, thisWeek: 2 });
    expect(weeklyStreak(["2025-12-30", "2026-01-02"], "2026-01-05", 2)).toEqual({ current: 1, best: 1, thisWeek: 0 });
  });

  it("las semanas del cambio de horario en Madrid (marzo y octubre de 2026) cuentan sus 7 días", () => {
    const march = ["2026-03-23", "2026-03-29", "2026-03-30", "2026-04-05"];
    expect(weeklyStreak(march, "2026-04-06", 2)).toEqual({ current: 2, best: 2, thisWeek: 0 });
    const october = ["2026-10-19", "2026-10-25", "2026-10-26", "2026-11-01"];
    expect(weeklyStreak(october, "2026-11-01", 2)).toEqual({ current: 2, best: 2, thisWeek: 2 });
  });

  it("los días duplicados o desordenados no cuentan dos veces", () => {
    expect(weeklyStreak(["2026-12-09", "2026-12-08", "2026-12-08", "2026-12-09"], "2026-12-15", 3)).toEqual({ current: 0, best: 0, thisWeek: 0 });
    expect(weeklyStreak(["2026-12-09", "2026-12-07", "2026-12-08", "2026-12-08"], "2026-12-15", 3)).toEqual({ current: 1, best: 1, thisWeek: 0 });
  });

  it("con objetivo 1 basta un día por semana", () => {
    expect(weeklyStreak(["2026-11-30", "2026-12-13", "2026-12-14"], "2026-12-14", 1)).toEqual({ current: 3, best: 3, thisWeek: 1 });
  });
});

describe("longestDailyRun y longestWeeklyRun", () => {
  it("sin días no hay racha", () => {
    expect(longestDailyRun([])).toBeNull();
    expect(longestWeeklyRun([], "2026-12-15", 3)).toBeNull();
    expect(longestWeeklyRun(["2026-12-14"], "2026-12-15", 3)).toBeNull();
  });

  it("la racha diaria más larga con sus fechas, aunque cruce meses, años o febrero bisiesto", () => {
    expect(longestDailyRun(["2026-10-05", "2026-10-03", "2026-10-04", "2026-10-04", "2026-10-10"])).toEqual({
      length: 3,
      from: "2026-10-03",
      to: "2026-10-05",
    });
    expect(longestDailyRun(["2025-12-31", "2026-01-01", "2026-03-01"])).toEqual({ length: 2, from: "2025-12-31", to: "2026-01-01" });
    expect(longestDailyRun(["2028-02-28", "2028-02-29", "2028-03-01"])).toEqual({ length: 3, from: "2028-02-28", to: "2028-03-01" });
  });

  it("en un empate se queda la primera", () => {
    expect(longestDailyRun(["2026-10-01", "2026-10-02", "2026-10-05", "2026-10-06"])).toEqual({ length: 2, from: "2026-10-01", to: "2026-10-02" });
  });

  it("la racha semanal va del lunes de la primera semana al domingo de la última", () => {
    const days = ["2026-11-30", "2026-12-01", "2026-12-07", "2026-12-08", "2026-12-21", "2026-12-22"];
    expect(longestWeeklyRun(days, "2026-12-31", 2)).toEqual({ length: 2, from: "2026-11-30", to: "2026-12-13" });
  });

  it("si incluye la semana en curso, acaba hoy", () => {
    const days = ["2026-12-07", "2026-12-08", "2026-12-14", "2026-12-15"];
    expect(longestWeeklyRun(days, "2026-12-16", 2)).toEqual({ length: 2, from: "2026-12-07", to: "2026-12-16" });
  });
});

describe("streakOf, runCount, weekCount y habitStats con objetivo", () => {
  it("weekCount en singular y plural", () => {
    expect(weekCount(0)).toBe("0 semanas");
    expect(weekCount(1)).toBe("1 semana");
    expect(weekCount(3)).toBe("3 semanas");
  });

  it("con 7, la racha diaria de siempre; con menos, la semanal", () => {
    const days = ["2026-12-14", "2026-12-15"];
    expect(streakOf(days, "2026-12-15", 7)).toBe(2);
    expect(streakOf(days, "2026-12-15", 2)).toBe(1);
    expect(runCount(2, 7)).toBe("2 días");
    expect(runCount(1, 3)).toBe("1 semana");
  });

  it("habitStats sin objetivo (o con 7) no cambia: días y «Últimos 30 días»", () => {
    const days = ["2026-12-14", "2026-12-15"];
    expect(habitStats(days, "2026-12-15", 7)).toEqual(habitStats(days, "2026-12-15"));
    expect(habitStats(days, "2026-12-15").map(([label]) => label)).toEqual(["Racha actual", "Mejor racha", "Últimos 30 días"]);
  });

  it("habitStats con objetivo < 7: semanas y «Esta semana» N/M", () => {
    const days = ["2026-11-30", "2026-12-01", "2026-12-02", "2026-12-07", "2026-12-08", "2026-12-09", "2026-12-15"];
    expect(habitStats(days, "2026-12-15", 3)).toEqual([
      ["Racha actual", "2 semanas"],
      ["Mejor racha", "2 semanas"],
      ["Esta semana", "1/3"],
    ]);
  });
});

// T44: the one weekly rule behind «Semanas cumplidas», «Constancia», the card and the board.
describe("weeklyGoal", () => {
  // «Desde» on Thursday 2026-11-05 (week of 11-02); today Wednesday 2026-12-16 (week of 12-14). Target 3: weeks 11-02 (3),
  // 11-09 (3), 11-16 (1), 11-23 (0), 11-30 (4) and 12-07 (2); this week, 1 so far.
  const example = [
    "2026-11-05", "2026-11-06", "2026-11-07",
    "2026-11-09", "2026-11-10", "2026-11-11",
    "2026-11-16",
    "2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03",
    "2026-12-07", "2026-12-08",
    "2026-12-14",
  ];

  it("cuenta las semanas desde la de «Desde» (a mitad de semana) hasta la pasada; la en curso sin cumplir no cuenta", () => {
    expect(weeklyGoal(example, "2026-11-05", "2026-12-16", 3)).toEqual({ met: 3, total: 6, thisWeek: 1, done: false });
  });

  it("la semana en curso suma a las dos cifras en cuanto se cumple", () => {
    expect(weeklyGoal([...example, "2026-12-15", "2026-12-16"], "2026-11-05", "2026-12-16", 3)).toEqual({ met: 4, total: 7, thisWeek: 3, done: true });
  });

  it("un día marcado «mañana» (el margen de UTC+14) no cuenta", () => {
    expect(weeklyGoal([...example, "2026-12-15", "2026-12-17"], "2026-11-05", "2026-12-16", 3)).toEqual({ met: 3, total: 6, thisWeek: 2, done: false });
    expect(weeklyGoal(["2026-12-14"], "2026-12-13", "2026-12-13", 1)).toEqual({ met: 0, total: 0, thisWeek: 0, done: false });
  });

  it("domingo y lunes son de semanas distintas: «Desde» un domingo cuenta esa semana entera", () => {
    expect(weeklyGoal(["2026-12-13"], "2026-12-13", "2026-12-14", 1)).toEqual({ met: 1, total: 1, thisWeek: 0, done: false });
    expect(weeklyGoal(["2026-12-13", "2026-12-14"], "2026-12-13", "2026-12-14", 1)).toEqual({ met: 2, total: 2, thisWeek: 1, done: true });
  });

  it("la semana que cruza el año cuenta como una", () => {
    const days = ["2025-12-30", "2026-01-02", "2026-01-05", "2026-01-12"];
    expect(weeklyGoal(days, "2025-12-31", "2026-01-12", 2)).toEqual({ met: 1, total: 2, thisWeek: 1, done: false });
  });

  it("las semanas del cambio de horario en Madrid cuentan sus 7 días", () => {
    expect(weeklyGoal(["2026-03-23", "2026-03-29", "2026-03-30", "2026-04-01"], "2026-03-23", "2026-04-01", 2)).toEqual({ met: 2, total: 2, thisWeek: 2, done: true });
    expect(weeklyGoal(["2026-10-19", "2026-10-25"], "2026-10-19", "2026-10-28", 2)).toEqual({ met: 1, total: 1, thisWeek: 0, done: false });
  });

  it("la primera semana en curso: nada que contar hasta que se cumple", () => {
    expect(weeklyGoal([], "2026-12-16", "2026-12-16", 3)).toEqual({ met: 0, total: 0, thisWeek: 0, done: false });
    expect(weeklyGoal(["2026-12-16"], "2026-12-16", "2026-12-16", 1)).toEqual({ met: 1, total: 1, thisWeek: 1, done: true });
  });

  it("vacío, duplicados y desordenados", () => {
    expect(weeklyGoal([], "2026-12-01", "2026-12-16", 3)).toEqual({ met: 0, total: 2, thisWeek: 0, done: false });
    expect(weeklyGoal(["2026-12-09", "2026-12-08", "2026-12-08"], "2026-12-07", "2026-12-16", 2)).toEqual({ met: 1, total: 1, thisWeek: 0, done: false });
    expect(weeklyGoal(["2026-12-09", "2026-12-09"], "2026-12-07", "2026-12-16", 2)).toEqual({ met: 0, total: 1, thisWeek: 0, done: false });
  });

  it("weeklyStreak tampoco cuenta los días de «mañana»", () => {
    expect(weeklyStreak(["2026-12-14", "2026-12-17"], "2026-12-16", 2)).toEqual({ current: 0, best: 0, thisWeek: 1 });
    expect(longestWeeklyRun(["2026-12-14", "2026-12-17"], "2026-12-16", 2)).toBeNull();
  });
});

describe("goalRate", () => {
  it("el % de los días esperados (objetivo × días / 7) que se cumplieron, hasta 100", () => {
    expect(goalRate(3, 7, 3)).toBe(100);
    expect(goalRate(2, 7, 3)).toBe(67);
    expect(goalRate(5, 7, 3)).toBe(100);
    expect(goalRate(13, 31, 3)).toBe(98);
    expect(goalRate(6, 30, 3)).toBe(47);
    expect(goalRate(0, 30, 1)).toBe(0);
  });

  it("con objetivo 7 es la parte de los días marcados", () => {
    expect(goalRate(2, 3, 7)).toBe(67);
    expect(goalRate(1, 31, 7)).toBe(3);
    expect(goalRate(1, 2, 7)).toBe(50);
    expect(goalRate(29, 29, 7)).toBe(100);
  });
});

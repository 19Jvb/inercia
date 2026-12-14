import { describe, expect, it } from "vitest";
import { bestRunText, consistency, habitFacts, monthlySummary, weekdaySummary } from "@/lib/habit-facts";

describe("habitFacts", () => {
  it("«Desde» es el primer día marcado si es anterior a la creación (los datos de ejemplo)", () => {
    const facts = habitFacts(["2026-10-05", "2026-10-03", "2026-10-04", "2026-10-04"], "2026-10-10", "2026-10-12", 7);
    expect(facts).toEqual({ since: "2026-10-03", total: 3, rate: 30, best: { length: 3, from: "2026-10-03", to: "2026-10-05" } });
  });

  it("«Desde» es la creación si es anterior al primer día marcado", () => {
    const facts = habitFacts(["2026-12-08", "2026-12-09"], "2026-11-13", "2026-12-13", 7);
    expect(facts.since).toBe("2026-11-13");
    expect(facts.total).toBe(2);
    expect(facts.rate).toBe(6); // 2 of 31 days
  });

  it("sin días marcados: 0, 0 % y sin mejor racha", () => {
    expect(habitFacts([], "2026-12-13", "2026-12-13", 7)).toEqual({ since: "2026-12-13", total: 0, rate: 0, best: null });
  });

  it("una creación posterior a hoy (el usuario cambió de zona) cuenta desde hoy", () => {
    expect(habitFacts([], "2026-12-14", "2026-12-13", 7)).toEqual({ since: "2026-12-13", total: 0, rate: 0, best: null });
  });

  it("solo cuenta hasta hoy: un día marcado «mañana» (margen de UTC+14) ni suma ni pasa el % de 100", () => {
    expect(habitFacts(["2026-12-10", "2026-12-14"], "2026-12-10", "2026-12-13", 7)).toMatchObject({ total: 1, rate: 25 });
    expect(habitFacts(["2026-12-13", "2026-12-14"], "2026-12-13", "2026-12-13", 7)).toMatchObject({ since: "2026-12-13", total: 1, rate: 100 });
  });

  it("con objetivo < 7, la mejor racha en semanas", () => {
    const facts = habitFacts(["2026-11-30", "2026-12-01", "2026-12-07", "2026-12-08"], "2026-11-30", "2026-12-15", 2);
    expect(facts.best).toEqual({ length: 2, from: "2026-11-30", to: "2026-12-13" });
    expect(facts.rate).toBe(25); // 4 of 16 days
  });
});

describe("bestRunText", () => {
  it("en días, en semanas, de un solo día y sin racha", () => {
    expect(bestRunText({ length: 14, from: "2026-10-03", to: "2026-10-16" }, 7)).toBe("14 días · del 3 al 16 de octubre de 2026");
    expect(bestRunText({ length: 1, from: "2026-10-03", to: "2026-10-03" }, 7)).toBe("1 día · el 3 de octubre de 2026");
    expect(bestRunText({ length: 3, from: "2025-12-15", to: "2026-01-04" }, 3)).toBe(
      "3 semanas · del 15 de diciembre de 2025 al 4 de enero de 2026",
    );
    expect(bestRunText(null, 7)).toBe("Aún ninguna");
  });
});

describe("consistency", () => {
  it("los meses desde el de «Desde» hasta el actual; el primero y el actual, solo sus días de «Desde» a hoy", () => {
    // Desde el 2026-11-29 (domingo); hoy, el 2026-12-03 (jueves). Noviembre: 1 de 2 días; diciembre: 2 de 3.
    const { months, weekdays } = consistency(["2026-11-29", "2026-12-01", "2026-12-03"], "2026-11-29", "2026-12-03");
    expect(months).toEqual([
      { month: "2026-11", rate: 50 },
      { month: "2026-12", rate: 67 },
    ]);
    // L M X J V S D: lunes 30 (no), martes 1 (sí), miércoles 2 (no), jueves 3 (sí), domingo 29 (sí); viernes y sábado sin días.
    expect(weekdays).toEqual([0, 100, 0, 100, null, null, 100]);
  });

  it("creado este mes: un solo mes", () => {
    expect(consistency(["2026-12-03"], "2026-12-02", "2026-12-03").months).toEqual([{ month: "2026-12", rate: 50 }]);
  });

  it("como mucho 12 meses: la ventana cruza el año y se corta en el día 1 del mes de hace 11 meses", () => {
    const { months, weekdays } = consistency(["2025-03-31", "2026-02-02"], "2025-01-01", "2026-02-02");
    expect(months.map((m) => m.month)).toEqual([
      "2025-03", "2025-04", "2025-05", "2025-06", "2025-07", "2025-08",
      "2025-09", "2025-10", "2025-11", "2025-12", "2026-01", "2026-02",
    ]);
    expect(months[0]).toEqual({ month: "2025-03", rate: 3 }); // 1 of 31
    expect(months[11]).toEqual({ month: "2026-02", rate: 50 }); // 1 of 2
    // From 2025-03-01 to 2026-02-02: 49 Mondays, 2 of them marked.
    expect(weekdays[0]).toBe(4);
  });

  it("febrero bisiesto cuenta 29 días y los duplicados no cuentan dos veces", () => {
    const feb = Array.from({ length: 29 }, (_, i) => `2028-02-${String(i + 1).padStart(2, "0")}`);
    const { months } = consistency([...feb, "2028-02-01"], "2027-01-01", "2028-03-05");
    expect(months[10]).toEqual({ month: "2028-02", rate: 100 });
    expect(months[11]).toEqual({ month: "2028-03", rate: 0 });
  });

  it("un día marcado «mañana» no cuenta", () => {
    expect(consistency(["2026-12-03", "2026-12-04"], "2026-12-03", "2026-12-03").months).toEqual([{ month: "2026-12", rate: 100 }]);
  });

  // Desde el jueves 2026-10-15; hoy, el jueves 2026-12-03. Martes: 20 y 27 oct, 10, 17 y 24 nov, 1 dic.
  const weekly = ["2026-10-15", "2026-10-20", "2026-10-27", "2026-11-02", "2026-11-04", "2026-11-10", "2026-11-17", "2026-11-24", "2026-11-29", "2026-12-01"];

  it("con objetivo < 7, cada mes contra los días esperados (objetivo × días contados / 7), hasta 100", () => {
    const { months } = consistency(weekly, "2026-10-15", "2026-12-03", 3);
    expect(months).toEqual([
      { month: "2026-10", rate: 41 }, // 3 of 3 × 17 / 7
      { month: "2026-11", rate: 47 }, // 6 of 3 × 30 / 7
      { month: "2026-12", rate: 78 }, // 1 of 3 × 3 / 7
    ]);
    expect(consistency(["2026-12-01", "2026-12-02", "2026-12-03"], "2026-12-01", "2026-12-03", 2).months).toEqual([{ month: "2026-12", rate: 100 }]);
  });

  it("con objetivo < 7, los días de la semana son el reparto de los días marcados (suman 100)", () => {
    expect(consistency(weekly, "2026-10-15", "2026-12-03", 3).weekdays).toEqual([10, 60, 10, 10, 0, 0, 10]);
  });

  it("con objetivo < 7 y sin días marcados, los días de la semana no tienen dato", () => {
    expect(consistency([], "2026-12-01", "2026-12-03", 3).weekdays).toEqual([null, null, null, null, null, null, null]);
  });
});

describe("monthlySummary y weekdaySummary", () => {
  it("el mejor y el peor, sin los meses sin dato", () => {
    const months = [
      { month: "2026-09", rate: null },
      { month: "2026-10", rate: 93 },
      { month: "2026-11", rate: 40 },
      { month: "2026-12", rate: 60 },
    ];
    expect(monthlySummary(months)).toBe("Por meses: mejor mes octubre de 2026 con 93\u00a0%, peor mes noviembre de 2026 con 40\u00a0%");
  });

  it("con un solo mes con dato, solo el mejor", () => {
    expect(monthlySummary([{ month: "2026-11", rate: null }, { month: "2026-12", rate: 0 }])).toBe(
      "Por meses: mejor mes diciembre de 2026 con 0\u00a0%",
    );
  });

  it("con objetivo < 7, «Por meses» solo dice el mejor y «Por día de la semana» dice dónde cumples, sin «peor»", () => {
    const months = [
      { month: "2026-10", rate: 41 },
      { month: "2026-11", rate: 47 },
    ];
    expect(monthlySummary(months, 3)).toBe("Por meses: mejor mes noviembre de 2026 con 47\u00a0%");
    expect(weekdaySummary([10, 60, 10, 10, 0, 0, 10], 3)).toBe(
      "Por día de la semana: dónde cumples: lunes 10\u00a0%, martes 60\u00a0%, miércoles 10\u00a0%, jueves 10\u00a0%, viernes 0\u00a0%, sábado 0\u00a0%, domingo 10\u00a0%",
    );
    expect(weekdaySummary([null, null, null, null, null, null, null], 3)).toBe("Por día de la semana: dónde cumples: sin datos");
  });

  it("por día de la semana, con los nombres completos", () => {
    expect(weekdaySummary([80, 50, 50, 50, 50, null, 20])).toBe("Por día de la semana: mejor día lunes con 80\u00a0%, peor día domingo con 20\u00a0%");
  });
});

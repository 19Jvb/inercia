import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test as base, expect, type BrowserContext, type Locator, type Page } from "@playwright/test";
import { type SupabaseClient } from "@supabase/supabase-js";
import { addDays } from "../src/lib/dates";
import {
  GENERIC,
  HABIT_NAMES,
  MADRID,
  PALETTE,
  alert,
  announced,
  apiClient,
  button,
  dayAt,
  dayButton,
  expectFitsMobile,
  expectNoSeriousA11yViolations,
  expectedStats,
  failServerActions,
  field,
  item,
  login,
  marked,
  moving,
  near,
  openApp,
  prefix,
  readStats,
  rectOf,
  regions,
  sendRewrittenAction,
  shownToday,
  slowSubmits,
  statsIn,
  tooLong,
  type Color,
} from "./helpers";

// T41: el hábito en la web con descripción, objetivo semanal, ficha y constancia. Aceptación escrita antes de la
// implementación, a partir de los criterios (sin leer src/).
//
// Cuenta propia: se registra por la API una cuenta e2e+t41-…@example.com por ejecución (nunca la demo, la de evaluación
// ni la del humano). Un solo login en el navegador por ejecución, guardado en test-results/ (como el fixture de helpers).
// Todo lo que se crea se borra tras cada test (wipeAll sobre esa cuenta); la cuenta se queda y la borra el Orquestador
// con las demás e2e+ (T46). El navegador va en Madrid.
//
// Contrato de marcado que se asume (además de los nombres de los criterios):
// - las pizarras siguen siendo la <dl> de dt/dd de hoy (la que leen card.spec e history.spec). Con objetivo < 7, sus pares
//   son «Racha actual» → «N semana(s)», «Mejor racha» → «N semana(s)» y, en el historial, «Esta semana» → «N/M»;
// - la ficha NO es una <dl>: history.spec exige una sola <dl> en la página del historial (se lee por su texto, entre los
//   encabezados «Ficha» y «Constancia»);
// - el contador de la descripción es la descripción accesible del área de texto (aria-describedby);
// - «Ver datos» es un <summary> dentro de un <details>, uno por gráfica y en el orden de las gráficas.

const DESCRIPTION = "Descripción (opcional)";
const TARGET = "Objetivo";
const EVERY_DAY = "Todos los días";
const TARGET_OPTIONS = [EVERY_DAY, "1 día por semana", ...[2, 3, 4, 5, 6].map((n) => `${n} días por semana`)];
const targetLabel = (n: number) => (n === 7 ? EVERY_DAY : `${n} ${n === 1 ? "día" : "días"} por semana`);
const DUPLICATE = "Ya tienes un hábito con ese nombre.";
const LONG_DESCRIPTION = `${"Sentadilla, press y remo antes del trabajo, sin prisa y con buena técnica. ".repeat(4)}`.slice(0, 279).trimEnd().padEnd(279, "x") + ".";

// ---------------------------------------------------------------- Cuenta propia

type Session = { storageState: Awaited<ReturnType<BrowserContext["storageState"]>>; accessToken: string };

const test = base.extend<{ api: SupabaseClient }, { owner: Session }>({
  owner: [
    async ({ browser }, provide, workerInfo) => {
      const file = join(workerInfo.project.outputDir, ".auth", "t41-user.json");
      if (!existsSync(file)) {
        const email = `e2e+t41-${Date.now()}@example.com`;
        const password = `e2e-${crypto.randomUUID()}`;
        const { data, error } = await apiClient().auth.signUp({ email, password });
        if (error || !data.session) throw new Error(`No se pudo registrar la cuenta de T41: ${error?.message ?? "sin sesión"}`);
        const context = await browser.newContext({ baseURL: workerInfo.project.use.baseURL, timezoneId: MADRID });
        await login(await context.newPage(), email, password);
        mkdirSync(dirname(file), { recursive: true });
        const session: Session = { storageState: await context.storageState(), accessToken: data.session.access_token };
        writeFileSync(file, JSON.stringify(session));
        await context.close();
      }
      await provide(JSON.parse(readFileSync(file, "utf8")));
    },
    { scope: "worker" },
  ],
  storageState: ({ owner }, provide) => provide(owner.storageState),
  api: ({ owner }, provide) => provide(apiClient(owner.accessToken)),
});

test.use({ timezoneId: MADRID });

test.afterEach(async ({ api }) => {
  const { error } = await api.from("habits").delete().not("id", "is", null);
  if (error) throw new Error(`No se pudieron borrar los hábitos de la cuenta de T41: ${error.message}`);
});

// ---------------------------------------------------------------- Datos

type HabitRow = { name: string; color?: Color; description?: string | null; weekly_target?: number; created_at?: string };

/** Inserta el hábito (y sus días) por la API, como su dueño. Devuelve el id y el día de creación en Madrid. */
async function insertHabit(api: SupabaseClient, row: HabitRow, days: string[] = []) {
  const { data, error } = await api.from("habits").insert({ color: "blue", ...row }).select("id, created_at").single();
  if (error) throw new Error(`No se pudo sembrar «${row.name}»: ${error.message}`);
  if (days.length) {
    const { error: e } = await api.from("check_ins").insert([...new Set(days)].map((day) => ({ habit_id: data.id, day })));
    if (e) throw new Error(`No se pudieron sembrar los días de «${row.name}»: ${e.message}`);
  }
  return { id: data.id as string, created: dayAt(MADRID, new Date(data.created_at)) };
}

async function stored(api: SupabaseClient, id: string) {
  const { data, error } = await api.from("habits").select("name, color, description, weekly_target").eq("id", id).single();
  if (error) throw new Error(error.message);
  return data;
}

const todayMadrid = () => dayAt(MADRID, new Date());
/** 0 = lunes … 6 = domingo. */
const weekday = (day: string) => (new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7;
const mondayOf = (day: string) => addDays(day, -weekday(day));
/** Los `n` primeros días (desde el lunes) de la semana `k` respecto a la de hoy (0 = esta, −1 = la pasada…), sin futuros. */
const weekDays = (today: string, k: number, n: number) =>
  Array.from({ length: n }, (_, i) => addDays(mondayOf(today), 7 * k + i)).filter((d) => d <= today);
const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1;
const shiftMonth = (month: string, n: number) => {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
};
const lastDayOf = (month: string) => {
  const [y, m] = month.split("-").map(Number);
  return `${month}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, "0")}`;
};
const monthName = (month: string) =>
  new Intl.DateTimeFormat("es-ES", { month: "long", timeZone: "UTC" }).format(new Date(`${month}-01T00:00:00Z`));
const monthTitle = (month: string) => {
  const name = monthName(month);
  return `${name[0].toUpperCase()}${name.slice(1)} de ${month.slice(0, 4)}`;
};
/** «3 de octubre de 2026». */
const longDate = (day: string) =>
  new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${day}T00:00:00Z`));
const weeks = (n: number) => `${n} ${n === 1 ? "semana" : "semanas"}`;
const rx = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** Un porcentaje entero redondeado: si el valor exacto acaba en ,5, vale hacia arriba o hacia abajo. */
const percents = (num: number, den: number) => {
  const exact = (100 * num) / den;
  return Math.abs(exact - Math.floor(exact) - 0.5) < 1e-9 ? [Math.floor(exact), Math.ceil(exact)] : [Math.round(exact)];
};

/** Oráculo de la regla semanal del criterio 4 (semanas de lunes a domingo; la semana en curso solo suma). */
function weekly(marks: string[], today: string, target: number) {
  const counts = new Map<string, number>();
  for (const d of new Set(marks)) counts.set(mondayOf(d), (counts.get(mondayOf(d)) ?? 0) + 1);
  const done = (monday: string) => (counts.get(monday) ?? 0) >= target;
  const now = mondayOf(today);
  let current = done(now) ? 1 : 0;
  for (let m = addDays(now, -7); done(m); m = addDays(m, -7)) current++;
  let best = 0;
  let run = 0;
  const first = [...counts.keys()].sort()[0];
  if (first) {
    for (let m = first; m <= now; m = addDays(m, 7)) {
      run = done(m) ? run + 1 : 0;
      best = Math.max(best, run);
    }
  }
  return { current, best, thisWeek: counts.get(now) ?? 0 };
}

/** El ejemplo del criterio 4 ampliado: objetivo 3; semanas −6, −5 y −4 cumplidas, la −3 con 2 días, la −2 y la −1 con 3, y hoy. */
function exampleWeeks(today: string) {
  return [
    ...[-6, -5, -4, -2, -1].flatMap((k) => weekDays(today, k, 3)),
    ...weekDays(today, -3, 2),
    today,
  ];
}

// ---------------------------------------------------------------- Lectura de la UI

const historyUrl = (id: string) => `/app/habitos/${id}`;
const h1 = (page: Page, name: string) => page.getByRole("heading", { level: 1, name, exact: true });
const h2 = (page: Page, name: string) => page.getByRole("heading", { level: 2, name, exact: true });
const colorGroup = (page: Page) =>
  page.getByRole("radiogroup", { name: "Color" }).or(page.getByRole("group", { name: "Color" })).first();
const radio = (page: Page, color: string) => colorGroup(page).getByRole("radio", { name: color, exact: true });
const select = (page: Page) => field(page, TARGET);
const selectedLabel = (page: Page) => select(page).evaluate((s) => ((s as HTMLSelectElement).selectedOptions[0]?.textContent ?? "").trim());
const summaries = (page: Page) => page.locator("summary").filter({ hasText: /^\s*Ver datos\s*$/ });
const byMonth = (page: Page) => page.getByRole("img", { name: /^Por meses:/ });
const byWeekday = (page: Page) => page.getByRole("img", { name: /^Por día de la semana:/ });
const clean = (s: string) => s.replace(/\s+/g, " ").trim();
const slash = (s: string) => s.replace(/\s*\/\s*/g, "/");

async function openHistory(page: Page, id: string, name: string) {
  await page.goto(historyUrl(id));
  await expect(h1(page, name), `h1 «${name}»`).toBeVisible();
}

/** Los pares dt/dd de la <dl> que lleva «Racha actual» (las pizarras), con la barra de «N/M» sin espacios. */
async function boards(scope: Locator) {
  const dls = await statsIn(scope);
  const found = dls.find((pairs) => pairs.some(([dt]) => dt === "Racha actual"));
  return found?.map(([dt, dd]) => [dt, slash(dd)]) ?? null;
}

/** El texto de la sección «Ficha» (h2), hasta «Constancia». */
async function readFicha(page: Page) {
  await expect(h2(page, "Ficha"), "la sección «Ficha» (h2)").toBeVisible();
  await expect(h2(page, "Constancia"), "la sección «Constancia» (h2), que cierra la ficha").toBeVisible();
  const text = await textBetween(page, "Ficha", "Constancia");
  expect(text, "texto entre «Ficha» y «Constancia»").not.toBeNull();
  return text!;
}

/** El texto visible de la tarjeta, con los espacios normalizados. */
const cardText = async (page: Page, name: string) => clean(await item(page, name).innerText());

/**
 * El texto que se pinta entre el h2 `from` y el h2 `to` (o el final), nodo a nodo y separado por espacios. Así la ficha
 * se lee igual sea una lista, una rejilla o párrafos.
 */
function textBetween(page: Page, from: string, to: string | null) {
  return page.evaluate(
    ({ from, to }) => {
      const heading = (text: string) => [...document.querySelectorAll("h2")].find((h) => (h.textContent ?? "").trim() === text) ?? null;
      const start = heading(from);
      const end = to ? heading(to) : null;
      if (!start) return null;
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      const parts: string[] = [];
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const parent = n.parentElement;
        if (!parent || start.contains(n) || parent.closest("script, style, template")) continue;
        if (!(start.compareDocumentPosition(n) & Node.DOCUMENT_POSITION_FOLLOWING)) continue;
        if (end && (end.contains(n) || !(end.compareDocumentPosition(n) & Node.DOCUMENT_POSITION_PRECEDING))) continue;
        if (parent.getClientRects().length === 0) continue;
        const t = (n.textContent ?? "").trim();
        if (t) parts.push(t);
      }
      return parts.join(" ").replace(/\s+/g, " ");
    },
    { from, to },
  );
}

/** Las filas de datos de la tabla con esa cabecera (sin la fila de cabeceras), celda a celda. */
async function tableRows(page: Page, header: string) {
  const table = page.getByRole("table").filter({ has: page.getByRole("columnheader", { name: header, exact: true }) });
  await expect(table, `una tabla con la cabecera «${header}»`).toHaveCount(1);
  await expect(table.getByRole("columnheader", { name: "%", exact: true }), `la tabla de «${header}» tiene la cabecera «%»`).toHaveCount(1);
  return table.evaluate((t, header) =>
    [...t.querySelectorAll("tr")]
      .map((tr) => [...tr.children].map((c) => (c.textContent ?? "").replace(/\s+/g, " ").trim()))
      .filter((cells) => cells.length > 0 && cells[0] !== header),
  header);
}

/** Abre los dos «Ver datos» (con clic) y devuelve las filas de las dos tablas. */
async function openData(page: Page) {
  await expect(summaries(page), "dos «Ver datos», uno por gráfica").toHaveCount(2);
  for (let i = 0; i < 2; i++) {
    await summaries(page).nth(i).click();
    await expect(summaries(page).nth(i).locator("xpath=..")).toHaveAttribute("open", "");
  }
  return { months: await tableRows(page, "Mes"), weekdays: await tableRows(page, "Día") };
}

/** Llega al elemento solo con Tab (hasta 250 pulsaciones: el calendario tiene un botón por día) y comprueba el foco visible. */
async function tabUntil(page: Page, target: Locator) {
  await expect(target).toBeVisible();
  // Si ya tiene el foco (p. ej., la edición lo lleva al primer campo al abrirse), no se pulsa Tab.
  for (let i = 0; i <= 250; i++) {
    if (i > 0) await page.keyboard.press("Tab");
    if (await target.evaluate((el) => el === document.activeElement)) {
      const ring = await target.evaluate((el) => {
        const s = getComputedStyle(el);
        return (s.outlineStyle !== "none" && parseFloat(s.outlineWidth) > 0) || s.boxShadow !== "none";
      });
      expect(ring, "el foco no se ve (ni outline ni ring)").toBe(true);
      return;
    }
  }
  throw new Error("No se llega al elemento con Tab");
}

async function expectBig(target: Locator, what: string) {
  await target.scrollIntoViewIfNeeded();
  const box = await target.boundingBox();
  expect(box, `«${what}» visible`).not.toBeNull();
  expect(box!.width, `ancho de «${what}»`).toBeGreaterThanOrEqual(44);
  expect(box!.height, `alto de «${what}»`).toBeGreaterThanOrEqual(44);
}

// ================================================================ 1. Crear

test.describe("crear con descripción y objetivo (criterio 1)", () => {
  test("«Nuevo hábito»: «Nombre», grupo «Color», «Descripción (opcional)» (área de texto con el contador «0/280» como descripción accesible, que cuenta lo escrito) y «Objetivo» (select con «Todos los días» por defecto y de «1 día por semana» a «6 días por semana»)", async ({ page }) => {
    await openApp(page);
    await expect(page.getByRole("heading", { name: "Nuevo hábito" })).toBeVisible();
    await expect(field(page, "Nombre")).toBeVisible();
    await expect(colorGroup(page)).toBeVisible();

    const description = field(page, DESCRIPTION);
    await expect(description).toBeVisible();
    expect(await description.evaluate((el) => el.tagName), "«Descripción (opcional)» es un <textarea>").toBe("TEXTAREA");
    await expect(description, "el contador «0/280», asociado al campo").toHaveAccessibleDescription(/(^|\D)0\s?\/\s?280(\D|$)/);
    await expect(page.getByText(/^\s*0\s?\/\s?280\s*$/), "el contador se ve").toBeVisible();
    await description.fill("Antes del desayuno");
    await expect(description, "el contador cuenta lo escrito").toHaveAccessibleDescription(/(^|\D)18\s?\/\s?280(\D|$)/);
    await expect(page.getByText(/^\s*18\s?\/\s?280\s*$/)).toBeVisible();

    await expect(select(page)).toBeVisible();
    expect(await select(page).evaluate((el) => el.tagName), "«Objetivo» es un <select>").toBe("SELECT");
    const options = (await select(page).locator("option").allTextContents()).map((t) => t.trim());
    expect([...options].sort(), "las 7 opciones de «Objetivo»").toEqual([...TARGET_OPTIONS].sort());
    expect(await selectedLabel(page), "por defecto, «Todos los días»").toBe(EVERY_DAY);
  });

  test("crear con descripción con espacios alrededor y «3 días por semana»: se guarda sin los espacios y con objetivo 3, y la tarjeta muestra la descripción, «0 de 3 esta semana» y la racha en semanas", async ({ page, api }) => {
    const name = `${prefix()}-crear`;
    await openApp(page);
    await field(page, "Nombre").fill(name);
    await field(page, DESCRIPTION).fill("   Antes del desayuno, 20 minutos   ");
    await select(page).selectOption({ label: "3 días por semana" });
    await button(page, "Crear").click();
    await expect(item(page, name)).toBeVisible();
    const { data } = await api.from("habits").select("id, description, weekly_target").eq("name", name).single();
    expect(data, "lo guardado").toMatchObject({ description: "Antes del desayuno, 20 minutos", weekly_target: 3 });
    await expect(item(page, name).getByText("Antes del desayuno, 20 minutos", { exact: true })).toBeVisible();
    await expect.poll(() => cardText(page, name)).toMatch(/0 de 3 esta semana/i);
    const pairs = (await readStats(page, name)).flat();
    expect(pairs, "racha en semanas").toContainEqual(["Racha actual", "0 semanas"]);
    expect(pairs, "mejor racha en semanas").toContainEqual(["Mejor racha", "0 semanas"]);
  });

  test("una descripción solo con espacios se guarda vacía (null) y, sin tocar «Objetivo», el hábito queda con 7: la tarjeta es la de siempre (días y «Últimos 30 días»)", async ({ page, api }) => {
    const name = `${prefix()}-blanco`;
    await openApp(page);
    await field(page, "Nombre").fill(name);
    await field(page, DESCRIPTION).fill("     ");
    await button(page, "Crear").click();
    await expect(item(page, name)).toBeVisible();
    const { data } = await api.from("habits").select("id, description, weekly_target").eq("name", name).single();
    expect(data, "lo guardado").toMatchObject({ description: null, weekly_target: 7 });
    const today = await shownToday(page, name, MADRID);
    await expect.poll(() => readStats(page, name)).toEqual([Object.entries(expectedStats([], today))]);
    expect(await cardText(page, name)).not.toMatch(/esta semana/i);
  });

  test("cliente: 281 caracteres en la descripción → error en español en role=alert que menciona 280 y no se crea nada", async ({ page, api }) => {
    const name = `${prefix()}-larga`;
    await openApp(page);
    await field(page, "Nombre").fill(name);
    await field(page, DESCRIPTION).fill(`${LONG_DESCRIPTION}y`);
    await button(page, "Crear").click();
    await expect(page.getByRole("alert").filter({ hasText: /280/ })).toBeVisible();
    await expect(item(page, name)).toHaveCount(0);
    const { data } = await api.from("habits").select("id").eq("name", name);
    expect(data, "no se crea").toEqual([]);
  });

  test("servidor: con la petición reescrita para mandar 281 caracteres de descripción → error en role=alert que menciona 280 y no se crea nada; 280 exactos sí se aceptan", async ({ page, api }) => {
    const name = `${prefix()}-servidor`;
    const marker = "e2emarcadordescripcion";
    await openApp(page);
    await field(page, "Nombre").fill(name);
    await field(page, DESCRIPTION).fill(marker);
    const { original } = await sendRewrittenAction(
      page,
      () => button(page, "Crear").click(),
      (body) => body.replace(marker, "x".repeat(281)),
    );
    expect(original, "el cuerpo de la acción lleva la descripción escrita").toContain(marker);
    await expect(page.getByRole("alert").filter({ hasText: /280/ })).toBeVisible();
    const { data } = await api.from("habits").select("id").eq("name", name);
    expect(data, "el servidor no crea el hábito").toEqual([]);

    await page.reload();
    await field(page, "Nombre").fill(name);
    await field(page, DESCRIPTION).fill(LONG_DESCRIPTION);
    await button(page, "Crear").click();
    await expect(item(page, name)).toBeVisible();
    const { data: saved } = await api.from("habits").select("description").eq("name", name).single();
    expect(saved?.description, "280 caracteres exactos").toBe(LONG_DESCRIPTION);
  });
});

// ================================================================ 2. Editar en el historial

test.describe("editar en el historial (criterio 2)", () => {
  test("«Editar» abre la edición con «Nombre», «Color», «Descripción (opcional)» y «Objetivo» rellenos; «Guardar cambios» aplica los cuatro sin recargar (h1, descripción y pizarras en semanas) y persiste", async ({ page, api }) => {
    const p = prefix();
    const [name, renamed] = [`${p}-antes`, `${p}-despues`];
    const { id } = await insertHabit(api, { name, color: "red", description: "Diez minutos", weekly_target: 5 });
    await openHistory(page, id, name);
    await button(page, "Editar").click();
    await expect(field(page, "Nombre")).toHaveValue(name);
    await expect(radio(page, HABIT_NAMES.red), "el color actual, marcado").toBeChecked();
    await expect(field(page, DESCRIPTION)).toHaveValue("Diez minutos");
    expect(await selectedLabel(page), "el objetivo actual").toBe(targetLabel(5));
    await expect(button(page, "Guardar cambios")).toBeVisible();
    await expect(button(page, "Cancelar")).toBeVisible();

    await field(page, "Nombre").fill(renamed);
    await radio(page, HABIT_NAMES.violet).check();
    await field(page, DESCRIPTION).fill("  Veinte minutos al despertar  ");
    await select(page).selectOption({ label: targetLabel(4) });
    await button(page, "Guardar cambios").click();

    await expect(h1(page, renamed), "el h1 cambia sin recargar").toBeVisible();
    await expect(page.getByText("Veinte minutos al despertar", { exact: true })).toBeVisible();
    await expect(field(page, DESCRIPTION), "la edición se cierra").toBeHidden();
    await expect.poll(() => boards(page.locator("body"))).toEqual([
      ["Racha actual", "0 semanas"],
      ["Mejor racha", "0 semanas"],
      ["Esta semana", "0/4"],
    ]);
    expect(await stored(api, id)).toEqual({ name: renamed, color: "violet", description: "Veinte minutos al despertar", weekly_target: 4 });
    await page.reload();
    await expect(h1(page, renamed)).toBeVisible();
    await expect(page.getByText("Veinte minutos al despertar", { exact: true })).toBeVisible();
  });

  test("volver a «Todos los días» y vaciar la descripción: se guarda null y 7, la descripción desaparece y las pizarras vuelven a días y «Últimos 30 días»", async ({ page, api }) => {
    const name = `${prefix()}-vuelta`;
    const today = todayMadrid();
    const days = [today, addDays(today, -1)];
    const { id } = await insertHabit(api, { name, description: "Se irá", weekly_target: 2 }, days);
    await openHistory(page, id, name);
    await button(page, "Editar").click();
    await field(page, DESCRIPTION).fill("   ");
    await select(page).selectOption({ label: EVERY_DAY });
    await button(page, "Guardar cambios").click();
    await expect(field(page, DESCRIPTION)).toBeHidden();
    await expect(page.getByText("Se irá", { exact: true })).toHaveCount(0);
    await expect.poll(() => boards(page.locator("body"))).toEqual(Object.entries(expectedStats(days, today)));
    expect(await stored(api, id)).toMatchObject({ description: null, weekly_target: 7 });
  });

  test("Escape y «Cancelar» cierran la edición sin cambiar nada", async ({ page, api }) => {
    const name = `${prefix()}-quieto`;
    const { id } = await insertHabit(api, { name, description: "Igual", weekly_target: 3 });
    const before = await stored(api, id);
    await openHistory(page, id, name);
    for (const close of ["Escape", "Cancelar"]) {
      await button(page, "Editar").click();
      await field(page, "Nombre").fill(`${name}-descartado`);
      await field(page, DESCRIPTION).fill("Descartada");
      await select(page).selectOption({ label: targetLabel(6) });
      if (close === "Escape") await page.keyboard.press("Escape");
      else await button(page, "Cancelar").click();
      await expect(field(page, DESCRIPTION), `${close} cierra la edición`).toBeHidden();
      await expect(h1(page, name)).toBeVisible();
      await expect(page.getByText("Igual", { exact: true })).toBeVisible();
      expect(await stored(api, id), `${close} no guarda`).toEqual(before);
    }
    await button(page, "Editar").click();
    await expect(field(page, "Nombre"), "al reabrir, los valores guardados").toHaveValue(name);
    await expect(field(page, DESCRIPTION)).toHaveValue("Igual");
    expect(await selectedLabel(page)).toBe(targetLabel(3));
  });

  test("errores en español en role=alert: «Escribe un nombre», «Máximo 60 caracteres», «Ya tienes un hábito con ese nombre.» y la descripción de 281 (menciona 280); nada se guarda", async ({ page, api }) => {
    const p = prefix();
    const [name, other] = [`${p}-uno`, `${p}-otro`];
    const { id } = await insertHabit(api, { name, description: "Original", weekly_target: 4 });
    await insertHabit(api, { name: other });
    const before = await stored(api, id);
    await openHistory(page, id, name);
    await button(page, "Editar").click();
    for (const [value, message] of [
      ["", "Escribe un nombre"],
      ["   ", "Escribe un nombre"],
      [tooLong(p), "Máximo 60 caracteres"],
      [other.toUpperCase(), DUPLICATE],
    ]) {
      await field(page, "Nombre").fill(value);
      await button(page, "Guardar cambios").click();
      await expect(alert(page, message), `«${value}» → «${message}»`).toBeVisible();
    }
    await field(page, "Nombre").fill(name);
    await field(page, DESCRIPTION).fill(`${LONG_DESCRIPTION}y`);
    await button(page, "Guardar cambios").click();
    await expect(page.getByRole("alert").filter({ hasText: /280/ }), "descripción de 281").toBeVisible();
    expect(await stored(api, id)).toEqual(before);
  });

  test("D-10: doble clic en «Guardar cambios» → un solo envío y el botón deshabilitado mientras envía; con 500 → genérico anunciado y el h1 y la BD siguen como antes", async ({ page, api }) => {
    const p = prefix();
    const name = `${p}-doble`;
    const { id } = await insertHabit(api, { name });
    await openHistory(page, id, name);
    const sent = await slowSubmits(page);
    await button(page, "Editar").click();
    await field(page, DESCRIPTION).fill("Una vez");
    await button(page, "Guardar cambios").dblclick();
    await expect(button(page, "Guardar cambios")).toBeDisabled();
    await expect(page.getByText("Una vez", { exact: true })).toBeVisible();
    await expect.poll(() => stored(api, id)).toMatchObject({ description: "Una vez" });
    expect(sent, "un solo envío").toHaveLength(1);

    await page.unrouteAll({ behavior: "wait" });
    await openHistory(page, id, name);
    await failServerActions(page);
    await button(page, "Editar").click();
    await field(page, "Nombre").fill(`${p}-fantasma`);
    await button(page, "Guardar cambios").click();
    await expect(announced(page, GENERIC)).toBeVisible();
    await expect(h1(page, `${p}-fantasma`)).toHaveCount(0);
    if (await field(page, DESCRIPTION).isVisible()) await button(page, "Cancelar").click();
    await expect(h1(page, name)).toBeVisible();
    expect(await stored(api, id)).toMatchObject({ name, description: "Una vez" });
  });

  test("el renombrado rápido de la tarjeta sigue igual («Renombrar <nombre>» → «Nuevo nombre» → «Guardar») y no toca la descripción ni el objetivo", async ({ page, api }) => {
    const p = prefix();
    const [name, renamed] = [`${p}-rapido`, `${p}-renombrado`];
    const { id } = await insertHabit(api, { name, color: "amber", description: "Se conserva", weekly_target: 3 });
    await openApp(page);
    await button(page, `Renombrar ${name}`).click();
    await expect(field(page, "Nuevo nombre")).toHaveValue(name);
    await field(page, "Nuevo nombre").fill(renamed);
    await button(page, "Guardar").click();
    await expect(item(page, renamed)).toBeVisible();
    expect(await stored(api, id)).toEqual({ name: renamed, color: "amber", description: "Se conserva", weekly_target: 3 });
  });
});

// ================================================================ 3 y 4. La tarjeta y la racha semanal

test.describe("la tarjeta con objetivo semanal (criterios 3 y 4)", () => {
  test("ejemplo del criterio 4 con objetivo 3: las dos semanas pasadas cumplidas y la actual con 1 → «1 de 3 esta semana», «Racha actual» «2 semanas» y «Mejor racha» «3 semanas» (sin «Últimos 30 días»); las lamas de 7 días siguen", async ({ page, api }) => {
    const name = `${prefix()}-ejemplo`;
    const today = todayMadrid();
    const marks = exampleWeeks(today);
    const expected = weekly(marks, today, 3);
    expect(expected, "el oráculo coincide con el ejemplo").toEqual({ current: 2, best: 3, thisWeek: 1 });
    await insertHabit(api, { name, weekly_target: 3 }, marks);
    await openApp(page);
    await shownToday(page, name, MADRID);
    await expect.poll(() => cardText(page, name)).toMatch(/1 de 3 esta semana/i);
    const pairs = (await readStats(page, name)).flat();
    expect(pairs).toContainEqual(["Racha actual", "2 semanas"]);
    expect(pairs).toContainEqual(["Mejor racha", "3 semanas"]);
    expect(pairs.map(([dt]) => dt), "con objetivo < 7 no hay «Últimos 30 días»").not.toContain("Últimos 30 días");
    for (const tag of ["Hoy", "Ayer"]) await expect(dayButton(page, tag, name), `sigue la lama «${tag}»`).toBeVisible();
    await expect(dayButton(page, "Hoy", name)).toHaveAttribute("aria-pressed", "true");
  });

  test("marcar desde la tarjeta completa la semana: con objetivo T = mín(3, día de la semana + 1) y T−1 días esta semana, «T−1 de T» y «2 semanas»; al marcar «Hoy», «T de T» y «3 semanas», también al recargar", async ({ page, api }) => {
    const name = `${prefix()}-completa`;
    const today = todayMadrid();
    const target = Math.min(3, weekday(today) + 1);
    const marks = [...weekDays(today, -2, target), ...weekDays(today, -1, target), ...weekDays(today, 0, target - 1)];
    expect(marks, "hoy no está sembrado").not.toContain(today);
    const { id } = await insertHabit(api, { name, weekly_target: target }, marks);
    await openApp(page);
    await shownToday(page, name, MADRID);
    await expect.poll(() => cardText(page, name)).toMatch(new RegExp(`${target - 1} de ${target} esta semana`, "i"));
    expect((await readStats(page, name)).flat()).toContainEqual(["Racha actual", "2 semanas"]);

    await dayButton(page, "Hoy", name).click();
    await expect.poll(() => marked(api, id)).toContain(today);
    await expect.poll(() => cardText(page, name)).toMatch(new RegExp(`${target} de ${target} esta semana`, "i"));
    await expect.poll(async () => (await readStats(page, name)).flat()).toContainEqual(["Racha actual", "3 semanas"]);
    expect((await readStats(page, name)).flat()).toContainEqual(["Mejor racha", "3 semanas"]);
    await page.reload();
    await expect.poll(() => cardText(page, name)).toMatch(new RegExp(`${target} de ${target} esta semana`, "i"));
    expect((await readStats(page, name)).flat()).toContainEqual(["Racha actual", "3 semanas"]);
  });

  test("la semana en curso sin cumplir no rompe la racha; una semana pasada sin cumplir sí; las semanas van de lunes a domingo; con objetivo 7, la tarjeta de siempre", async ({ page, api }) => {
    const p = prefix();
    const today = todayMadrid();
    const sunday = addDays(mondayOf(today), -1);
    const cases = [
      // Semana pasada cumplida (5) y esta sin nada, aunque ya no se pueda cumplir: la racha sigue en 1.
      { name: `${p}-viva`, target: 5, marks: weekDays(today, -1, 5), card: "0 de 5 esta semana", current: 1, best: 1 },
      // Semana −2 cumplida y la −1 no: la racha se rompió; la mejor fue de 1.
      { name: `${p}-rota`, target: 2, marks: [...weekDays(today, -2, 2), ...weekDays(today, -1, 1)], card: "0 de 2 esta semana", current: 0, best: 1 },
      // Domingo de la semana pasada + lunes de esta: dos días seguidos pero en semanas distintas (1 y 1 de 2).
      { name: `${p}-lunes`, target: 2, marks: [sunday, mondayOf(today)], card: "1 de 2 esta semana", current: 0, best: 0 },
    ];
    for (const c of cases) {
      expect(weekly(c.marks, today, c.target), `oráculo de «${c.name}»`).toEqual({ current: c.current, best: c.best, thisWeek: Number(c.card[0]) });
      await insertHabit(api, { name: c.name, weekly_target: c.target }, c.marks);
    }
    const daily = `${p}-diario`;
    const dailyMarks = [addDays(today, -1), addDays(today, -2)];
    await insertHabit(api, { name: daily }, dailyMarks);

    await openApp(page);
    for (const c of cases) {
      await expect.poll(() => cardText(page, c.name), { message: c.name }).toMatch(new RegExp(rx(c.card), "i"));
      const pairs = (await readStats(page, c.name)).flat();
      expect(pairs, `«${c.name}»: racha actual`).toContainEqual(["Racha actual", weeks(c.current)]);
      expect(pairs, `«${c.name}»: mejor racha`).toContainEqual(["Mejor racha", weeks(c.best)]);
    }
    const shown = await shownToday(page, daily, MADRID);
    await expect.poll(() => readStats(page, daily), { message: "objetivo 7: igual que hoy" }).toEqual([Object.entries(expectedStats(dailyMarks, shown))]);
    expect(await cardText(page, daily)).not.toMatch(/esta semana/i);
  });

  test("descripción de 280 caracteres en la tarjeta a 375 px: bajo el nombre, como mucho 2 líneas y truncada a la vista, con el texto completo en el DOM (accesible)", async ({ page, api }) => {
    const name = `${prefix()}-desc`;
    await insertHabit(api, { name, description: LONG_DESCRIPTION });
    await page.setViewportSize({ width: 375, height: 812 });
    await openApp(page);
    const desc = item(page, name).getByText(LONG_DESCRIPTION, { exact: true });
    await expect(desc, "el texto completo, una vez").toHaveCount(1);
    await expect(desc).toBeVisible();
    const info = await desc.evaluate((el) => {
      const s = getComputedStyle(el);
      const lh = parseFloat(s.lineHeight) || parseFloat(s.fontSize) * 1.2;
      return { height: el.getBoundingClientRect().height, lh, clipped: el.scrollHeight > el.clientHeight + 1, hidden: el.closest('[aria-hidden="true"]') !== null };
    });
    expect(info.hidden, "la descripción no es aria-hidden").toBe(false);
    expect(info.height, `como mucho 2 líneas (alto ${info.height}, línea ${info.lh})`).toBeLessThanOrEqual(2 * info.lh + 2);
    expect(info.clipped, "el resto se trunca (hay texto que no cabe)").toBe(true);
    const nameBox = await rectOf(item(page, name).getByText(name, { exact: true }).first());
    const descBox = await rectOf(desc);
    expect(descBox.top, "la descripción va bajo el nombre").toBeGreaterThanOrEqual(nameBox.bottom - 1);
    await expectFitsMobile(page, []);
  });
});

// ================================================================ 5. El historial

test.describe("el historial con descripción, objetivo, ficha y constancia (criterio 5)", () => {
  test("cabecera con la descripción completa (sin truncar) y «Editar»; pizarras con objetivo 3: «Racha actual» «2 semanas», «Mejor racha» «3 semanas» y «Esta semana» «1/3»; orden: cabecera → pizarras → calendario → «Ficha» → «Constancia»", async ({ page, api }) => {
    const name = `${prefix()}-orden`;
    const today = todayMadrid();
    const { id } = await insertHabit(api, { name, description: LONG_DESCRIPTION, weekly_target: 3 }, exampleWeeks(today));
    await openHistory(page, id, name);
    const desc = page.getByText(LONG_DESCRIPTION, { exact: true });
    await expect(desc).toBeVisible();
    expect(await desc.evaluate((el) => el.scrollHeight <= el.clientHeight + 1), "la descripción completa, sin truncar").toBe(true);
    await expect(button(page, "Editar")).toBeVisible();
    await expect.poll(() => boards(page.locator("body"))).toEqual([
      ["Racha actual", "2 semanas"],
      ["Mejor racha", "3 semanas"],
      ["Esta semana", "1/3"],
    ]);

    const parts: [string, Locator][] = [
      ["h1", h1(page, name)],
      ["descripción", desc],
      ["pizarras", page.locator("dl").filter({ hasText: "Racha actual" })],
      ["calendario", h2(page, monthTitle(today.slice(0, 7)))],
      ["Ficha", h2(page, "Ficha")],
      ["Constancia", h2(page, "Constancia")],
    ];
    for (const [what, part] of parts) await expect(part, what).toHaveCount(1);
    const editar = await rectOf(button(page, "Editar"));
    const pizarras = await rectOf(parts[2][1]);
    expect(editar.bottom, "«Editar» va en la cabecera, antes de las pizarras").toBeLessThanOrEqual(pizarras.top + 1);
    for (let i = 1; i < parts.length; i++) {
      const [prevWhat, prev] = parts[i - 1];
      const [what, part] = parts[i];
      const follows = await prev.evaluate((a, b) => (a.compareDocumentPosition(b as Node) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0, await part.elementHandle());
      expect(follows, `«${what}» va después de «${prevWhat}» en el DOM`).toBe(true);
      expect((await rectOf(part)).top, `«${what}» está más abajo que «${prevWhat}»`).toBeGreaterThan((await rectOf(prev)).top);
    }
  });

  test("«Ficha» con objetivo 7: «Desde» (el primer día marcado, anterior a la creación, en formato largo), «Días cumplidos», «Desde el inicio» (%) y «Mejor racha» «14 días · del 3 al 16 de <mes> de <año>»", async ({ page, api }) => {
    const name = `${prefix()}-ficha`;
    const today = todayMadrid();
    const previous = shiftMonth(today.slice(0, 7), -1);
    const run = Array.from({ length: 14 }, (_, i) => `${previous}-${String(3 + i).padStart(2, "0")}`);
    const first = addDays(today, -100);
    const marks = [first, ...run, addDays(today, -1), today];
    const { id, created } = await insertHabit(api, { name }, marks);
    expect(created, "creado hoy").toBe(today);
    await openHistory(page, id, name);
    await expect(h2(page, "Ficha")).toBeVisible();
    const total = new Set(marks).size;
    const span = daysBetween(first, today);
    const ficha = await readFicha(page);
    expect(ficha).toMatch(new RegExp(`Desde\\s*${rx(longDate(first))}`));
    expect(ficha).toMatch(new RegExp(`Días cumplidos\\s*${total}(?!\\d)`));
    expect(ficha).toMatch(new RegExp(`Desde el inicio\\s*(${percents(total, span).join("|")})\\s*%`));
    expect(ficha).toMatch(new RegExp(`Mejor racha\\s*14 días\\s*·\\s*del 3 al 16 de ${monthName(previous)} de ${previous.slice(0, 4)}`));
  });

  test("«Ficha»: si la creación es anterior al primer día marcado, «Desde» es la creación; sin días marcados, 0 días, 0 % y «Mejor racha» «Aún ninguna», y la constancia se pinta igual (dos gráficas con nombre)", async ({ page, api }) => {
    const p = prefix();
    const today = todayMadrid();
    const createdDay = addDays(today, -30);
    const marks = [addDays(today, -5), addDays(today, -4)];
    const old = await insertHabit(api, { name: `${p}-creado`, created_at: `${createdDay}T12:00:00Z` }, marks);
    expect(old.created, "created_at sembrado").toBe(createdDay);
    await openHistory(page, old.id, `${p}-creado`);
    const ficha = await readFicha(page);
    expect(ficha).toMatch(new RegExp(`Desde\\s*${rx(longDate(createdDay))}`));
    expect(ficha).toMatch(/Días cumplidos\s*2(?!\d)/);
    expect(ficha).toMatch(new RegExp(`Desde el inicio\\s*(${percents(2, 31).join("|")})\\s*%`));
    expect(ficha).toMatch(/Mejor racha\s*2 días/);

    const empty = await insertHabit(api, { name: `${p}-vacio` });
    await openHistory(page, empty.id, `${p}-vacio`);
    const none = await readFicha(page);
    expect(none).toMatch(new RegExp(`Desde\\s*${rx(longDate(empty.created))}`));
    expect(none).toMatch(/Días cumplidos\s*0(?!\d)/);
    expect(none).toMatch(/Desde el inicio\s*0\s*%/);
    expect(none).toMatch(/Mejor racha\s*Aún ninguna/);
    await expect(h2(page, "Constancia")).toBeVisible();
    await expect(byMonth(page)).toHaveCount(1);
    await expect(byWeekday(page)).toHaveCount(1);
  });

  test("«Ficha» con objetivo 3: la mejor racha en semanas («3 semanas · …»)", async ({ page, api }) => {
    const name = `${prefix()}-ficha-semanas`;
    const today = todayMadrid();
    const { id } = await insertHabit(api, { name, weekly_target: 3 }, exampleWeeks(today));
    await openHistory(page, id, name);
    const ficha = await readFicha(page);
    expect(ficha).toMatch(/Mejor racha\s*3 semanas\s*·/);
  });

  // T44 (cambio de criterio, criterio 8): «Por meses» ya no tabula 12 meses con «—» antes de «Desde», sino solo los meses
  // desde el de «Desde» (como mucho 12), todos con dato.
  test("«Constancia»: «Por meses» (los meses desde el de «Desde» hasta el actual, % desde «Desde» y hasta hoy) y «Por día de la semana» (L-D), cada una role=img con su resumen y «Ver datos» con la tabla («Mes»/«%», «Día»/«%»)", async ({ page, api }) => {
    const name = `${prefix()}-constancia`;
    const today = todayMadrid();
    // 75 días con un patrón irregular; el primero (hace 74 días) es «Desde», a mitad de un mes.
    const marks = Array.from({ length: 75 }, (_, i) => i)
      .filter((i) => i === 74 || (i * 7) % 11 < 6 || (i > 20 && i < 30))
      .map((i) => addDays(today, -i));
    const desde = addDays(today, -74);
    const { id } = await insertHabit(api, { name, color: "blue" }, marks);
    const on = new Set(marks);
    await openHistory(page, id, name);
    await expect(h2(page, "Constancia")).toBeVisible();

    // Lo esperado por mes: los meses que tocan [Desde, hoy] (T44: solo esos se tabulan).
    const current = today.slice(0, 7);
    const months = Array.from({ length: 12 }, (_, i) => shiftMonth(current, i - 11)).filter((m) => m >= desde.slice(0, 7));
    const expectedMonths = new Map<string, number[]>();
    for (const month of months) {
      const from = `${month}-01` < desde ? desde : `${month}-01`;
      const to = lastDayOf(month) > today ? today : lastDayOf(month);
      if (from > to) continue;
      let done = 0;
      for (let d = from; d <= to; d = addDays(d, 1)) if (on.has(d)) done++;
      expectedMonths.set(month, percents(done, daysBetween(from, to)));
    }
    const top = Math.max(...[...expectedMonths.values()].map((v) => v[0]));
    const best = [...expectedMonths.entries()].filter(([, v]) => v[0] === top).map(([m]) => `${monthName(m)} de ${m.slice(0, 4)}`);
    await expect(byMonth(page)).toHaveAccessibleName(new RegExp(`^Por meses: mejor mes (${best.map(rx).join("|")}) con ${top}\\s?%`, "i"));
    await expect(byWeekday(page)).toHaveAccessibleName(/^Por día de la semana: .*\d\s?%/);

    const { months: monthRows, weekdays: weekdayRows } = await openData(page);
    expect(monthRows, `una fila por mes desde el de «Desde» (${months.join(", ")})`).toHaveLength(months.length);
    for (const month of months) {
      const label = new RegExp(`^${monthName(month)}( de)? ${month.slice(0, 4)}$`, "i");
      const row = monthRows.find(([m]) => label.test(m));
      expect(row, `la fila de ${monthName(month)} de ${month.slice(0, 4)} (filas: ${JSON.stringify(monthRows)})`).toBeDefined();
      const want = expectedMonths.get(month)!;
      expect(row![1], `% de ${month}`).toMatch(new RegExp(`^(${want.join("|")})\\s?%?$`));
    }

    // Por día de la semana, de «Desde» a hoy (Desde cae dentro de los últimos 12 meses con cualquier definición).
    const names = [["L", "lunes"], ["M", "martes"], ["X", "miércoles"], ["J", "jueves"], ["V", "viernes"], ["S", "sábado"], ["D", "domingo"]];
    const totals = names.map(() => ({ done: 0, all: 0 }));
    for (let d = desde; d <= today; d = addDays(d, 1)) {
      totals[weekday(d)].all++;
      if (on.has(d)) totals[weekday(d)].done++;
    }
    expect(weekdayRows, "7 filas, de lunes a domingo").toHaveLength(7);
    for (const [i, [letter, full]] of names.entries()) {
      const row = weekdayRows.find(([d]) => new RegExp(`^(${letter}|${full})$`, "i").test(d));
      expect(row, `la fila de ${full} (filas: ${JSON.stringify(weekdayRows)})`).toBeDefined();
      expect(row![1], `% de ${full}`).toMatch(new RegExp(`^(${percents(totals[i].done, totals[i].all).join("|")})\\s?%?$`));
    }
    const summaryBoxes = await Promise.all([0, 1].map((i) => rectOf(summaries(page).nth(i))));
    expect(summaryBoxes[0].top, "«Ver datos» va debajo de «Por meses»").toBeGreaterThan((await rectOf(byMonth(page))).bottom - 1);
    expect(summaryBoxes[1].top, "«Ver datos» va debajo de «Por día de la semana»").toBeGreaterThan((await rectOf(byWeekday(page))).bottom - 1);
  });

  test("el rojo de esprínter (#C2452E) no aparece en las gráficas de constancia", async ({ page, api }) => {
    const name = `${prefix()}-sin-rojo`;
    const today = todayMadrid();
    const marks = Array.from({ length: 60 }, (_, i) => addDays(today, -i)).filter((_, i) => i % 3 !== 2);
    const { id } = await insertHabit(api, { name, color: "orange" }, marks);
    await openHistory(page, id, name);
    for (const chart of [byMonth(page), byWeekday(page)]) {
      await chart.scrollIntoViewIfNeeded();
      const [rows] = await regions(page, [await rectOf(chart)]);
      const red = rows.flat().filter((px) => near(px, PALETTE.esprinter, 12)).length;
      expect(red, `píxeles de esprínter en ${await chart.getAttribute("aria-label") ?? "la gráfica"}`).toBe(0);
    }
  });
});

// ================================================================ 6. Calidad

test.describe("calidad (criterio 6)", () => {
  async function seedRich(api: SupabaseClient) {
    const p = prefix();
    const today = todayMadrid();
    const weeklyName = `${p}-semanal`;
    const { id } = await insertHabit(api, { name: weeklyName, color: "violet", description: LONG_DESCRIPTION, weekly_target: 3 }, exampleWeeks(today));
    await insertHabit(api, { name: `${p}-diario`, color: "green", description: "Leer 20 páginas" }, [today, addDays(today, -1), addDays(today, -3)]);
    return { id, name: weeklyName };
  }

  test("D-11: axe sin serious ni critical en /app (descripción y objetivo < 7) y en el historial (con datos), con la edición abierta y con «Ver datos» abiertos", async ({ page, api }) => {
    const { id, name } = await seedRich(api);
    await openApp(page);
    await expect(item(page, name)).toBeVisible();
    await test.step("/app", () => expectNoSeriousA11yViolations(page));
    await openHistory(page, id, name);
    await expect(h2(page, "Constancia")).toBeVisible();
    await test.step("historial", () => expectNoSeriousA11yViolations(page));
    await openData(page);
    await test.step("historial con «Ver datos» abiertos", () => expectNoSeriousA11yViolations(page));
    await button(page, "Editar").click();
    await expect(field(page, DESCRIPTION)).toBeVisible();
    await test.step("historial con la edición abierta", () => expectNoSeriousA11yViolations(page));
  });

  test("D-11: solo con teclado: «Editar» con Enter, cambiar el nombre y «Guardar cambios» con Enter; reabrir y cerrar con Escape; abrir «Ver datos» con Enter y con Espacio (foco visible)", async ({ page, api }) => {
    const { id, name } = await seedRich(api);
    const renamed = `${name}-teclado`;
    await openHistory(page, id, name);
    await tabUntil(page, button(page, "Editar"));
    await page.keyboard.press("Enter");
    await expect(field(page, "Nombre")).toBeVisible();
    await tabUntil(page, field(page, "Nombre"));
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type(renamed);
    await tabUntil(page, button(page, "Guardar cambios"));
    await page.keyboard.press("Enter");
    await expect(h1(page, renamed)).toBeVisible();
    await expect(field(page, "Nombre")).toBeHidden();
    expect(await stored(api, id)).toMatchObject({ name: renamed });

    await page.reload();
    await expect(h1(page, renamed)).toBeVisible();
    await tabUntil(page, button(page, "Editar"));
    await page.keyboard.press("Enter");
    await expect(field(page, DESCRIPTION)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(field(page, DESCRIPTION)).toBeHidden();

    await page.reload();
    await expect(summaries(page)).toHaveCount(2);
    await tabUntil(page, summaries(page).nth(0));
    await page.keyboard.press("Enter");
    await expect(page.getByRole("columnheader", { name: "Mes", exact: true })).toBeVisible();
    await tabUntil(page, summaries(page).nth(1));
    await page.keyboard.press("Space");
    await expect(page.getByRole("columnheader", { name: "Día", exact: true })).toBeVisible();
  });

  test("D-12: a 375×812, sin scroll horizontal en /app (con el formulario) y en el historial (con la edición y «Ver datos» abiertos); «Objetivo», «Editar», «Guardar cambios», «Cancelar» y cada «Ver datos» ≥ 44×44", async ({ page, api }) => {
    const { id, name } = await seedRich(api);
    await page.setViewportSize({ width: 375, height: 812 });
    await openApp(page);
    await expect(item(page, name)).toBeVisible();
    await expectFitsMobile(page, []);
    await expectBig(select(page), "Objetivo (crear)");

    await openHistory(page, id, name);
    await expectFitsMobile(page, ["Editar"]);
    await openData(page);
    await expectFitsMobile(page, []);
    for (let i = 0; i < 2; i++) await expectBig(summaries(page).nth(i), `Ver datos ${i + 1}`);
    await button(page, "Editar").click();
    await expect(field(page, DESCRIPTION)).toBeVisible();
    await expectFitsMobile(page, ["Guardar cambios", "Cancelar"]);
    await expectBig(select(page), "Objetivo (editar)");
  });

  test("con prefers-reduced-motion nada se mueve salvo fundidos: /app y el historial en reposo, con la edición y «Ver datos» abiertos", async ({ page, api }) => {
    const { id, name } = await seedRich(api);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await openApp(page);
    await expect(item(page, name)).toBeVisible();
    expect(await moving(page, ""), "/app con reduce").toEqual([]);
    await openHistory(page, id, name);
    expect(await moving(page, ""), "historial con reduce").toEqual([]);
    await openData(page);
    await button(page, "Editar").click();
    await expect(field(page, DESCRIPTION)).toBeVisible();
    expect(await moving(page, ""), "historial con reduce, con la edición y «Ver datos» abiertos").toEqual([]);
  });

  test("ningún texto nuevo en inglés: /app con el formulario y las tarjetas nuevas, y el historial con la edición y «Ver datos» abiertos", async ({ page, api }) => {
    const { id, name } = await seedRich(api);
    const english = /\b(Edit|Save|Saving|Cancel|Description|Optional|Goal|Target|Weekly|Week|Weeks|Month|Months|Since|Streak|Best|Show|Data|Day|Days|per week|this week|Every day|None yet|January|February|March|April|May|June|July|August|September|October|November|December|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|Mon|Tue|Wed|Thu|Fri|Sat|Sun)\b/;
    await openApp(page);
    await expect(item(page, name)).toBeVisible();
    expect(clean(await page.locator("main").innerText())).not.toMatch(english);
    await openHistory(page, id, name);
    await openData(page);
    await button(page, "Editar").click();
    await expect(field(page, DESCRIPTION)).toBeVisible();
    expect(clean(await page.locator("body").innerText())).not.toMatch(english);
    const names = await page.getByRole("img").evaluateAll((els) => els.map((e) => e.getAttribute("aria-label") ?? "").join(" | "));
    expect(names, "los nombres accesibles de las gráficas").not.toMatch(english);
  });
});

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test as base, expect, type BrowserContext, type Locator, type Page } from "@playwright/test";
import { type SupabaseClient } from "@supabase/supabase-js";
import { addDays } from "../src/lib/dates";
import {
  GENERIC,
  HABIT_TONES,
  MADRID,
  PALETTE,
  announced,
  apiClient,
  button,
  dayAt,
  expectFitsMobile,
  expectNoSeriousA11yViolations,
  failServerActions,
  field,
  login,
  marked,
  moving,
  near,
  prefix,
  rectOf,
  regions,
  sendRewrittenAction,
  slowSubmits,
  trackActions,
  type Color,
} from "./helpers";

// T42: series, progresión y récords en el historial del hábito. Aceptación escrita antes de la implementación, a partir
// de los criterios (sin leer src/).
//
// Cuenta propia: se registra por la API una cuenta e2e+t42-…@example.com por ejecución (nunca la demo, la de evaluación
// ni la del humano), con un solo login en el navegador guardado en test-results/. Tras cada test se borran todos sus
// hábitos (las series caen en cascada); la cuenta se queda y la borra el Orquestador con las demás e2e+ (T46).
// Las series se siembran por la API con created_at explícito (distinto por fila) para que «la más reciente» y «seguidas»
// no dependan del azar; las de hoy, unos segundos antes de ahora. El navegador va en Madrid salvo en el test de zonas.
//
// Contrato que se asume (además de los nombres de los criterios):
// - sin ninguna serie, la sección es un <details> cerrado cuyo <summary> dice exactamente «Apuntar series»;
// - el orden de las series es el de created_at; «seguidas» se mira dentro del ejercicio;
// - las líneas «3 × 8 · 60 kg» y las fechas («12 de diciembre», con « de 2026» opcional) se leen del texto que se pinta
//   entre el h2 «Series de hoy» y el h2 siguiente, repartido por los h3 de cada ejercicio;
// - el valor de cada récord se lee del texto entre el h2 «Récords» y el h2 «Ficha», etiqueta a etiqueta;
// - «Kg» no es un input type=number (acepta coma); los mensajes de error nombran el campo o su límite (ver CLIENT_CASES);
// - «Ver datos» de la progresión es el primer <summary> «Ver datos» de la página (va antes que los de «Constancia»);
// - la gráfica dibuja la línea y los puntos en el tono del hábito (diseño aprobado): con una sola sesión, pocos píxeles
//   de ese tono; con dos sesiones separadas, una línea entre ellas.

const SETS = "Series de hoy";
const FOLD = "Apuntar series";
const PROGRESSION = "Progresión";
const RECORDS = "Récords";
const CHART_SELECT = "Ejercicio de la gráfica";
const LIMIT = "Has llegado al máximo de 100 series de este hábito por hoy.";
const RECORD_LABELS = ["Peso máximo", "1RM estimado", "Mejor volumen", "Más repeticiones"];

// ---------------------------------------------------------------- Cuenta propia

type Session = { storageState: Awaited<ReturnType<BrowserContext["storageState"]>>; accessToken: string };

const test = base.extend<{ api: SupabaseClient }, { owner: Session }>({
  owner: [
    async ({ browser }, provide, workerInfo) => {
      const file = join(workerInfo.project.outputDir, ".auth", "t42-user.json");
      if (!existsSync(file)) {
        const email = `e2e+t42-${Date.now()}@example.com`;
        const password = `e2e-${crypto.randomUUID()}`;
        const { data, error } = await apiClient().auth.signUp({ email, password });
        if (error || !data.session) throw new Error(`No se pudo registrar la cuenta de T42: ${error?.message ?? "sin sesión"}`);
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
  if (error) throw new Error(`No se pudieron borrar los hábitos de la cuenta de T42: ${error.message}`);
});

// ---------------------------------------------------------------- Datos

type SetRow = { day: string; exercise: string; reps: number; kg: number; n?: number };
type Stored = { exercise: string; reps: number; kg: number; day: string };

const todayMadrid = () => dayAt(MADRID, new Date());
const ago = (today: string, n: number) => addDays(today, -n);

async function insertHabit(api: SupabaseClient, name: string, color: Color = "blue") {
  const { data, error } = await api.from("habits").insert({ name, color }).select("id").single();
  if (error) throw new Error(`No se pudo sembrar «${name}»: ${error.message}`);
  return data.id as string;
}

/** Inserta las series en orden (n copias de cada fila), con created_at creciente: las de hoy, justo antes de ahora. */
async function seedSets(api: SupabaseClient, habitId: string, rows: SetRow[], today = todayMadrid()) {
  const flat = rows.flatMap((r) => Array.from({ length: r.n ?? 1 }, () => r));
  const now = Date.now();
  const payload = flat.map((r, i) => ({
    habit_id: habitId,
    day: r.day,
    exercise: r.exercise,
    reps: r.reps,
    kg: r.kg,
    created_at: new Date(r.day === today ? now - (flat.length - i) * 1000 : Date.parse(`${r.day}T10:00:00Z`) + i * 1000).toISOString(),
  }));
  const { error } = await api.from("workout_sets").insert(payload);
  if (error) throw new Error(`No se pudieron sembrar las series: ${error.message}`);
}

async function setsOf(api: SupabaseClient, habitId: string): Promise<Stored[]> {
  const { data, error } = await api.from("workout_sets").select("exercise, reps, kg, day").eq("habit_id", habitId).order("created_at");
  if (error) throw new Error(error.message);
  return data.map((r) => ({ exercise: r.exercise, reps: r.reps, kg: Number(r.kg), day: r.day }));
}

/** El gimnasio de referencia: Press banca (14 sesiones en 12 meses + una de hace 400 días), Remo (la más reciente) y Dominadas (0 kg). */
function gym(today: string): SetRow[] {
  const at = (n: number) => ago(today, n);
  const press = (n: number, reps: number, kg: number, times = 1, exercise = "Press banca"): SetRow => ({ day: at(n), exercise, reps, kg, n: times });
  return [
    press(400, 5, 40),
    press(280, 8, 50, 2, "press banca"),
    press(280, 10, 45, 1, "press banca"),
    press(260, 8, 50),
    press(260, 10, 50),
    press(240, 8, 52.5, 3),
    press(220, 9, 52.5),
    press(200, 8, 55, 3),
    press(180, 20, 55),
    press(160, 6, 55),
    press(160, 5, 57.5),
    press(140, 8, 57.5, 4),
    press(120, 8, 60, 4),
    press(100, 10, 62),
    press(80, 5, 60, 2),
    { day: at(50), exercise: "Dominadas", reps: 10, kg: 0 },
    { day: at(50), exercise: "Dominadas", reps: 8, kg: 0 },
    press(60, 6, 62.5),
    press(40, 3, 61.25),
    { day: at(35), exercise: "Dominadas", reps: 12, kg: 0 },
    { day: at(30), exercise: "Remo", reps: 12, kg: 40 },
    press(20, 1, 81),
    press(20, 3, 70),
    { day: at(15), exercise: "Dominadas", reps: 15, kg: 0 },
    { day: at(10), exercise: "Remo", reps: 10, kg: 45 },
  ].sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0));
}

/** La mejor serie (más kg; empate → más repeticiones) de cada sesión de Press banca en los últimos 12 meses. */
const PRESS_BEST: [number, number][] = [
  [50, 8], [50, 10], [52.5, 8], [52.5, 9], [55, 8], [55, 20], [57.5, 5], [57.5, 8], [60, 8], [62, 10], [60, 5], [62.5, 6], [61.25, 3], [81, 1],
];

// ---------------------------------------------------------------- Formato

const rx = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const clean = (s: string) => s.replace(/\s+/g, " ").trim();
const fmt = (n: number) => new Intl.NumberFormat("es-ES", { maximumFractionDigits: 2, useGrouping: false }).format(n);
/** Una cifra en español («62,5»), con el punto de millares opcional («1.000»), sin pegarse a otras cifras. */
const N = (n: number) => {
  const [int, dec] = fmt(n).split(",");
  const intRx = int.length > 3 ? `${int.slice(0, -3)}\\.?${int.slice(-3)}` : int;
  return `(?<![\\d.,])${intRx}${dec ? `,${dec}` : ""}(?![\\d]|[.,]\\d)`;
};
const kgRx = (kg: number) => (kg === 0 ? "peso corporal" : `${N(kg)}\\s*kg`);
/** «3 × 8 · 60 kg» / «3 × 12 · peso corporal». */
const lineRx = (sets: number, reps: number, kg: number) => `${N(sets)}\\s*×\\s*${N(reps)}\\s*·\\s*${kgRx(kg)}`;
const deleteName = (reps: number, kg: number, exercise: string) =>
  new RegExp(`^Borrar una serie de ${N(reps)}\\s*×\\s*${kgRx(kg)} de ${rx(exercise)}$`);
const deleteButtons = (page: Page, reps: number, kg: number, exercise: string) => page.getByRole("button", { name: deleteName(reps, kg, exercise) });
const anyDelete = (page: Page) => page.getByRole("button", { name: /^Borrar una serie de / });
const monthOf = (day: string) =>
  new Intl.DateTimeFormat("es-ES", { month: "long", timeZone: "UTC" }).format(new Date(`${day}T00:00:00Z`));
/** «3 de octubre», con « de 2026» opcional. */
const dateRx = (day: string) => {
  const [y, , d] = day.split("-").map(Number);
  return `${d} de ${monthOf(day)}(?: de ${y})?`;
};

// ---------------------------------------------------------------- Lectura de la UI

const historyUrl = (id: string) => `/app/habitos/${id}`;
const h1 = (page: Page, name: string) => page.getByRole("heading", { level: 1, name, exact: true });
const h2 = (page: Page, name: string) => page.getByRole("heading", { level: 2, name, exact: true });
const h3 = (page: Page, name: string) => page.getByRole("heading", { level: 3, name, exact: true });
const foldSummary = (page: Page) => page.locator("summary").filter({ hasText: /^\s*Apuntar series\s*$/ });
const dataSummaries = (page: Page) => page.locator("summary").filter({ hasText: /^\s*Ver datos\s*$/ });
const chart = (page: Page) => page.getByRole("img", { name: /^Progresión de / });
const chartSelect = (page: Page) => field(page, CHART_SELECT);
const apuntar = (page: Page) => button(page, "Apuntar");
const repeatLast = (page: Page) => button(page, "Repetir la última");
const recordStatus = (page: Page, text: RegExp) => page.getByRole("status").filter({ hasText: text });
const anyAlert = (page: Page) => page.getByRole("alert").filter({ hasText: /[a-záéíóúñ]{3}/i });

async function openHistory(page: Page, id: string, name: string) {
  await page.goto(historyUrl(id));
  await expect(h1(page, name), `h1 «${name}»`).toBeVisible();
}

/** Abre el historial con series (desplegado): espera el h2 «Series de hoy». */
async function openSets(page: Page, id: string, name: string) {
  await openHistory(page, id, name);
  await expect(h2(page, SETS), "h2 «Series de hoy» (el hábito ya tiene series)").toBeVisible();
}

/** Abre el historial sin series y despliega «Apuntar series». */
async function openFolded(page: Page, id: string, name: string) {
  await openHistory(page, id, name);
  await expect(foldSummary(page), "<summary> «Apuntar series»").toBeVisible();
  await foldSummary(page).click();
  await expect(field(page, "Ejercicio")).toBeVisible();
}

type Form = { exercise?: string; sets?: string; reps?: string; kg?: string };
async function fillForm(page: Page, form: Form) {
  if (form.exercise !== undefined) await field(page, "Ejercicio").fill(form.exercise);
  if (form.sets !== undefined) await field(page, "Series").fill(form.sets);
  if (form.reps !== undefined) await field(page, "Repeticiones").fill(form.reps);
  if (form.kg !== undefined) await field(page, "Kg").fill(form.kg);
}

/**
 * El texto que se pinta entre el h2 «Series de hoy» y el h2 siguiente, repartido por h3: { «Press banca»: «3 × 8 · 60 kg
 * … La última vez, el …» }. Lo anterior al primer h3 va en «».
 */
function todayBlocks(page: Page) {
  return page.evaluate((title) => {
    const h2s = [...document.querySelectorAll("h2")];
    const start = h2s.find((h) => (h.textContent ?? "").trim() === title);
    if (!start) return null;
    const end = h2s.find((h) => start.compareDocumentPosition(h) & Node.DOCUMENT_POSITION_FOLLOWING) ?? null;
    const blocks: Record<string, string> = {};
    let current = "";
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const parent = n.parentElement;
      if (!parent || start.contains(n) || parent.closest("script, style, template, datalist, option")) continue;
      if (!(start.compareDocumentPosition(n) & Node.DOCUMENT_POSITION_FOLLOWING)) continue;
      if (end && !(end.compareDocumentPosition(n) & Node.DOCUMENT_POSITION_PRECEDING)) continue;
      if (parent.getClientRects().length === 0) continue;
      const h3 = parent.closest("h3");
      if (h3) {
        current = (h3.textContent ?? "").replace(/\s+/g, " ").trim();
        continue;
      }
      const t = (n.textContent ?? "").trim();
      if (t) blocks[current] = `${blocks[current] ?? ""} ${t}`.replace(/\s+/g, " ").trim();
    }
    return blocks;
  }, SETS);
}

async function block(page: Page, exercise: string) {
  await expect(h3(page, exercise), `h3 «${exercise}» en «Series de hoy»`).toBeVisible();
  const blocks = await todayBlocks(page);
  expect(blocks, "la sección «Series de hoy»").not.toBeNull();
  return blocks![exercise] ?? "";
}

/** El texto visible entre el h2 `from` y el h2 `to`. */
function textBetween(page: Page, from: string, to: string) {
  return page.evaluate(
    ({ from, to }) => {
      const heading = (text: string) => [...document.querySelectorAll("h2")].find((h) => (h.textContent ?? "").trim() === text) ?? null;
      const start = heading(from);
      const end = heading(to);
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

/** Los récords por etiqueta, en el orden en que se pintan: [[«Peso máximo», «81 kg × 1 20 de …»], …]. */
async function readRecords(page: Page) {
  await expect(h2(page, RECORDS), "h2 «Récords»").toBeVisible();
  const text = await textBetween(page, RECORDS, "Ficha");
  expect(text, "texto entre «Récords» y «Ficha»").not.toBeNull();
  const found = RECORD_LABELS.map((label) => ({ label, at: text!.indexOf(label) }))
    .filter((r) => r.at >= 0)
    .sort((a, b) => a.at - b.at);
  return found.map((r, i) => [r.label, text!.slice(r.at + r.label.length, found[i + 1]?.at ?? text!.length).trim()] as [string, string]);
}

/** Filas de datos (sin cabeceras) de la tabla que tiene esas tres cabeceras. */
async function progressionRows(page: Page) {
  const table = page
    .getByRole("table")
    .filter({ has: page.getByRole("columnheader", { name: "Fecha", exact: true }) })
    .filter({ has: page.getByRole("columnheader", { name: "Kg", exact: true }) })
    .filter({ has: page.getByRole("columnheader", { name: "Repeticiones", exact: true }) });
  await expect(table, "una tabla con «Fecha», «Kg» y «Repeticiones»").toHaveCount(1);
  await expect(table).toBeVisible();
  const headers = (await table.getByRole("columnheader").allTextContents()).map(clean);
  const rows = await table.evaluate((t) =>
    [...t.querySelectorAll("tr")]
      .map((tr) => [...tr.children].map((c) => (c.textContent ?? "").replace(/\s+/g, " ").trim()))
      .filter((cells) => cells.length > 0 && !cells.includes("Fecha")),
  );
  const col = (h: string) => headers.indexOf(h);
  return rows.map((r) => ({ date: r[col("Fecha")], kg: r[col("Kg")], reps: r[col("Repeticiones")] }));
}

const parseNum = (s: string) => Number(s.replace(/[^\d,.-]/g, "").replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", "."));

async function openProgressionData(page: Page) {
  await expect(dataSummaries(page).first()).toBeVisible();
  await dataSummaries(page).first().click();
  await expect(dataSummaries(page).first().locator("xpath=..")).toHaveAttribute("open", "");
}

const selectedLabel = (page: Page) => chartSelect(page).evaluate((s) => ((s as HTMLSelectElement).selectedOptions[0]?.textContent ?? "").trim());

/** Llega al elemento solo con Tab (hasta 250 pulsaciones) y comprueba el foco visible. */
async function tabUntil(page: Page, target: Locator) {
  await expect(target).toBeVisible();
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

const isFocused = (target: Locator) => target.evaluate((el) => el === document.activeElement);

/** Orden en el DOM y en vertical de una lista de partes. */
async function expectOrder(parts: [string, Locator][]) {
  for (const [what, part] of parts) await expect(part, what).toHaveCount(1);
  for (let i = 1; i < parts.length; i++) {
    const [prevWhat, prev] = parts[i - 1];
    const [what, part] = parts[i];
    const follows = await prev.evaluate((a, b) => (a.compareDocumentPosition(b as Node) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0, await part.elementHandle());
    expect(follows, `«${what}» va después de «${prevWhat}» en el DOM`).toBe(true);
    expect((await rectOf(part)).top, `«${what}» está más abajo que «${prevWhat}»`).toBeGreaterThan((await rectOf(prev)).top);
  }
}

const monthTitle = (day: string) => {
  const name = monthOf(day);
  return `${name[0].toUpperCase()}${name.slice(1)} de ${day.slice(0, 4)}`;
};

/** Píxeles de la gráfica cercanos al tono del hábito. */
async function tonePixels(page: Page, color: Color) {
  const img = chart(page);
  await img.scrollIntoViewIfNeeded();
  const [rows] = await regions(page, [await rectOf(img)]);
  return rows.flat().filter((px) => near(px, HABIT_TONES[color], 30)).length;
}

// ================================================================ 1. Dónde y cuándo

test.describe("dónde aparece (criterio 1)", () => {
  // T44 (cambio de criterio, criterio 8): el plegado «Apuntar series» deja de ir entre el calendario y «Ficha» y pasa AL
  // FINAL de la página, después de «Constancia», sin h2.
  test("sin ninguna serie: <details> cerrado con <summary> «Apuntar series» al final, después de «Constancia» (y de sus «Ver datos»), sin h2 y sin «Series de hoy», «Progresión» ni «Récords»; al abrirlo, el formulario", async ({ page, api }) => {
    const name = `${prefix()}-vacio`;
    const id = await insertHabit(api, name);
    const today = todayMadrid();
    await openHistory(page, id, name);
    await expect(foldSummary(page), "<summary> «Apuntar series»").toHaveCount(1);
    const details = foldSummary(page).locator("xpath=..");
    expect(await details.evaluate((el) => el.tagName), "«Apuntar series» es el <summary> de un <details>").toBe("DETAILS");
    await expect(details, "plegado").not.toHaveAttribute("open", "");
    await expect(field(page, "Ejercicio"), "el formulario no se ve plegado").toBeHidden();
    await expect(h2(page, SETS), "sin series, sin el h2 «Series de hoy»").toHaveCount(0);
    await expect(details.locator("h2"), "el plegado no lleva h2").toHaveCount(0);
    await expect(h2(page, PROGRESSION)).toHaveCount(0);
    await expect(h2(page, RECORDS)).toHaveCount(0);
    await expect(chart(page)).toHaveCount(0);
    await expect(dataSummaries(page), "los dos «Ver datos» de «Constancia»").toHaveCount(2);
    await expectOrder([
      ["calendario", h2(page, monthTitle(today))],
      ["Ficha", h2(page, "Ficha")],
      ["Constancia", h2(page, "Constancia")],
      ["el último «Ver datos» de «Constancia»", dataSummaries(page).last()],
      ["Apuntar series", foldSummary(page)],
    ]);
    const headingAfter = await foldSummary(page).evaluate((el) =>
      [...document.querySelectorAll("h1, h2, h3")].some((h) => !el.parentElement!.contains(h) && el.compareDocumentPosition(h) & Node.DOCUMENT_POSITION_FOLLOWING),
    );
    expect(headingAfter, "nada con encabezado después del plegado: va al final").toBe(false);
    await foldSummary(page).click();
    await expect(details).toHaveAttribute("open", "");
    for (const label of ["Ejercicio", "Series", "Repeticiones", "Kg"]) await expect(field(page, label), label).toBeVisible();
    await expect(apuntar(page)).toBeVisible();
  });

  test("con series: orden cabecera → pizarras → calendario → «Series de hoy» → «Progresión» → «Récords» → «Ficha» → «Constancia», desplegado y con una sola <dl> en la página", async ({ page, api }) => {
    const name = `${prefix()}-orden`;
    const today = todayMadrid();
    const id = await insertHabit(api, name);
    await seedSets(api, id, [...gym(today), { day: today, exercise: "Press banca", reps: 8, kg: 60, n: 2 }], today);
    await openSets(page, id, name);
    await expect(foldSummary(page), "con series no hay «Apuntar series» plegado").toHaveCount(0);
    await expect(field(page, "Ejercicio"), "formulario desplegado").toBeVisible();
    await expectOrder([
      ["h1", h1(page, name)],
      ["pizarras", page.locator("dl").filter({ hasText: "Racha actual" })],
      ["calendario", h2(page, monthTitle(today))],
      [SETS, h2(page, SETS)],
      [PROGRESSION, h2(page, PROGRESSION)],
      [RECORDS, h2(page, RECORDS)],
      ["Ficha", h2(page, "Ficha")],
      ["Constancia", h2(page, "Constancia")],
    ]);
    await expect(page.locator("dl"), "una sola <dl> (la de las pizarras): los récords no son otra <dl>").toHaveCount(1);
  });

  test("solo con series de días anteriores: «Series de hoy» desplegada con el formulario, sin «Repetir la última» ni «Borrar una serie…»; «Progresión» y «Récords» aparecen", async ({ page, api }) => {
    const name = `${prefix()}-pasadas`;
    const today = todayMadrid();
    const id = await insertHabit(api, name);
    await seedSets(api, id, [{ day: ago(today, 3), exercise: "Sentadilla", reps: 5, kg: 80, n: 3 }], today);
    await openSets(page, id, name);
    await expect(foldSummary(page)).toHaveCount(0);
    await expect(field(page, "Ejercicio")).toBeVisible();
    await expect(repeatLast(page), "sin series hoy no hay «Repetir la última»").toHaveCount(0);
    await expect(anyDelete(page)).toHaveCount(0);
    await expect(h2(page, PROGRESSION)).toBeVisible();
    await expect(h2(page, RECORDS)).toBeVisible();
  });

  test("apuntar la primera serie desde «Apuntar series»: sin recargar, aparecen «Series de hoy» con la línea, «Progresión» y «Récords»; se guarda en el hoy de Madrid y no marca el día", async ({ page, api }) => {
    const name = `${prefix()}-primera`;
    const id = await insertHabit(api, name);
    await openFolded(page, id, name);
    await fillForm(page, { exercise: "Sentadilla", reps: "10", kg: "40" });
    await apuntar(page).click();
    await expect.poll(() => setsOf(api, id)).toEqual([{ exercise: "Sentadilla", reps: 10, kg: 40, day: todayMadrid() }]);
    await expect(h2(page, SETS)).toBeVisible();
    await expect.poll(() => block(page, "Sentadilla")).toMatch(new RegExp(lineRx(1, 10, 40)));
    await expect(h2(page, PROGRESSION)).toBeVisible();
    await expect(h2(page, RECORDS)).toBeVisible();
    expect(await marked(api, id), "apuntar no marca el día").toEqual([]);
  });
});

// ================================================================ 2. Formulario

const BASE: Required<Form> = { exercise: "Press banca", sets: "1", reps: "8", kg: "60" };

/** [qué, lo que cambia respecto a BASE, lo que tiene que decir el role=alert]. */
const CLIENT_CASES: [string, Form, RegExp][] = [
  ["ejercicio vacío", { exercise: "" }, /ejercicio/i],
  ["ejercicio solo con espacios", { exercise: "    " }, /ejercicio/i],
  ["ejercicio de 61 caracteres", { exercise: `Press${"e".repeat(56)}` }, /60/],
  ["0 series", { sets: "0" }, /serie|20/i],
  ["21 series", { sets: "21" }, /20/],
  ["sin repeticiones", { reps: "" }, /repetici|1000|1\.000/i],
  ["0 repeticiones", { reps: "0" }, /repetici|1000|1\.000/i],
  ["1001 repeticiones", { reps: "1001" }, /1000|1\.000/],
  ["kg no numérico", { kg: "abc" }, /kg|peso|número/i],
  ["kg negativo", { kg: "-5" }, /kg|peso|negativ/i],
  ["kg mayor que 1000", { kg: "1000,5" }, /1000|1\.000/],
  ["kg con 3 decimales", { kg: "62,555" }, /decimal/i],
];

test.describe("formulario (criterio 2)", () => {
  test("campos: «Ejercicio» con <datalist> de los ejercicios de ESE hábito (sin repetir por mayúsculas ni traer los de otro hábito), «Series» con 1 por defecto, «Repeticiones», «Kg» (no type=number: acepta coma) y «Apuntar»", async ({ page, api }) => {
    const p = prefix();
    const today = todayMadrid();
    const name = `${p}-campos`;
    const id = await insertHabit(api, name);
    const other = await insertHabit(api, `${p}-otro`);
    await seedSets(api, id, [
      { day: ago(today, 9), exercise: "press banca", reps: 8, kg: 60 },
      { day: ago(today, 5), exercise: "Remo", reps: 10, kg: 40 },
      { day: ago(today, 2), exercise: "Press banca", reps: 8, kg: 62.5 },
    ], today);
    await seedSets(api, other, [{ day: ago(today, 2), exercise: "Peso muerto", reps: 5, kg: 100 }], today);
    await openSets(page, id, name);

    const exercise = field(page, "Ejercicio");
    expect(await exercise.evaluate((el) => (el as HTMLInputElement).type), "«Ejercicio» es de texto").toBe("text");
    const options = await exercise.evaluate((el) => [...((el as HTMLInputElement).list?.options ?? [])].map((o) => o.value.trim()));
    expect(options.map((o) => o.toLowerCase()).sort(), "<datalist> enlazado (atributo list) con los ejercicios de este hábito, uno por ejercicio").toEqual(["press banca", "remo"]);
    await expect(field(page, "Series")).toHaveValue("1");
    await expect(field(page, "Repeticiones")).toBeVisible();
    const kgType = await field(page, "Kg").evaluate((el) => (el as HTMLInputElement).type);
    expect(kgType, "«Kg» acepta «62,5»: no puede ser type=number").not.toBe("number");
    await expect(apuntar(page)).toBeVisible();
  });

  test("apuntar 3 series con espacios alrededor del ejercicio y coma decimal: 3 filas (sin espacios, 62.5, hoy), línea «3 × 5 · 62,5 kg»; el formulario conserva ejercicio, repeticiones y kg y el foco vuelve a «Repeticiones»; con punto («62.75») también; no marca el día", async ({ page, api }) => {
    const name = `${prefix()}-apuntar`;
    const today = todayMadrid();
    const id = await insertHabit(api, name);
    await seedSets(api, id, [{ day: ago(today, 4), exercise: "Remo", reps: 10, kg: 40 }], today);
    await openSets(page, id, name);
    await fillForm(page, { exercise: "  Sentadilla  ", sets: "3", reps: "5", kg: "62,5" });
    await apuntar(page).click();
    await expect.poll(() => setsOf(api, id)).toEqual([
      { exercise: "Remo", reps: 10, kg: 40, day: ago(today, 4) },
      ...Array.from({ length: 3 }, () => ({ exercise: "Sentadilla", reps: 5, kg: 62.5, day: today })),
    ]);
    await expect.poll(() => block(page, "Sentadilla")).toMatch(new RegExp(lineRx(3, 5, 62.5)));
    await expect.poll(() => isFocused(field(page, "Repeticiones")), { message: "el foco vuelve a «Repeticiones»" }).toBe(true);
    expect((await field(page, "Ejercicio").inputValue()).trim(), "conserva el ejercicio").toBe("Sentadilla");
    await expect(field(page, "Repeticiones"), "conserva las repeticiones").toHaveValue("5");
    await expect(field(page, "Kg"), "conserva los kg").toHaveValue(/^62[,.]5$/);

    await fillForm(page, { sets: "1", reps: "4", kg: "62.75" });
    await apuntar(page).click();
    await expect.poll(async () => (await setsOf(api, id)).at(-1)).toEqual({ exercise: "Sentadilla", reps: 4, kg: 62.75, day: today });
    await expect.poll(() => block(page, "Sentadilla")).toMatch(new RegExp(`${lineRx(3, 5, 62.5)}.*${lineRx(1, 4, 62.75)}`));
    expect(await marked(api, id), "apuntar no marca el día").toEqual([]);
  });

  test("límites aceptados: ejercicio de 60 caracteres, 20 series, 1000 repeticiones y 1000 kg; 1 repetición con 0 kg → «1 × 1 · peso corporal»", async ({ page, api }) => {
    const name = `${prefix()}-limites`;
    const today = todayMadrid();
    const id = await insertHabit(api, name);
    const long = `Extensión de tríceps en polea alta con cuerda`.padEnd(60, "x");
    await openFolded(page, id, name);
    await fillForm(page, { exercise: long, sets: "20", reps: "1000", kg: "1000" });
    await apuntar(page).click();
    await expect.poll(async () => (await setsOf(api, id)).length).toBe(20);
    expect((await setsOf(api, id)).every((s) => s.exercise === long && s.reps === 1000 && s.kg === 1000 && s.day === today)).toBe(true);
    await expect.poll(() => block(page, long)).toMatch(new RegExp(lineRx(20, 1000, 1000)));

    await fillForm(page, { exercise: "Dominadas", sets: "1", reps: "1", kg: "0" });
    await apuntar(page).click();
    await expect.poll(async () => (await setsOf(api, id)).at(-1)).toEqual({ exercise: "Dominadas", reps: 1, kg: 0, day: today });
    await expect.poll(() => block(page, "Dominadas")).toMatch(new RegExp(lineRx(1, 1, 0)));
  });

  test("cliente: cada valor fuera de rango → error en español en role=alert que nombra el campo o su límite, y no se guarda nada", async ({ page, api }) => {
    const name = `${prefix()}-cliente`;
    const today = todayMadrid();
    const id = await insertHabit(api, name);
    await seedSets(api, id, [{ day: ago(today, 3), exercise: "Remo", reps: 10, kg: 40 }], today);
    for (const [what, change, message] of CLIENT_CASES) {
      await openSets(page, id, name);
      await fillForm(page, { ...BASE, ...change });
      await apuntar(page).click();
      await expect(page.getByRole("alert").filter({ hasText: message }), `${what} → role=alert con ${message}`).toBeVisible();
      expect(await setsOf(api, id), `${what}: no se guarda`).toHaveLength(1);
    }
  });

  test("servidor: con la petición reescrita (ejercicio de 61, 21 series, 1001 repeticiones, kg con 3 decimales, kg negativo) → error en role=alert y no se guarda nada", async ({ page, api }) => {
    const name = `${prefix()}-servidor`;
    const today = todayMadrid();
    const id = await insertHabit(api, name);
    await seedSets(api, id, [{ day: ago(today, 3), exercise: "Remo", reps: 10, kg: 40 }], today);
    const num = (from: string) => new RegExp(`(?<![0-9A-Za-z_.,-])${rx(from)}(?![0-9A-Za-z_]|[.,][0-9])`, "g");
    const marker = "Emarcadorservidor";
    const cases: [string, Form, RegExp, string][] = [
      ["ejercicio de 61", { exercise: marker }, new RegExp(marker, "g"), `E${"x".repeat(60)}`],
      ["21 series", { sets: "19" }, num("19"), "21"],
      ["1001 repeticiones", { reps: "913" }, num("913"), "1001"],
      ["kg con 3 decimales", { kg: "41,5" }, /(?<![0-9A-Za-z_.,-])41[.,]5(?![0-9])/g, "41.125"],
      ["kg negativo", { kg: "37,5" }, /(?<![0-9A-Za-z_.,-])37[.,]5(?![0-9])/g, "-37.5"],
    ];
    for (const [what, change, find, replacement] of cases) {
      await openSets(page, id, name);
      await fillForm(page, { ...BASE, ...change });
      const { original } = await sendRewrittenAction(page, () => apuntar(page).click(), (body) => body.replace(find, replacement));
      expect(find.test(original), `${what}: el cuerpo de la acción lleva el valor escrito (${original.slice(0, 300)})`).toBe(true);
      find.lastIndex = 0;
      await expect(anyAlert(page), `${what}: error en role=alert`).toBeVisible();
      expect(await setsOf(api, id), `${what}: el servidor no guarda nada`).toHaveLength(1);
    }
  });

  test("límite: con 100 series hoy, «Apuntar» → «Has llegado al máximo de 100 series de este hábito por hoy.» en role=alert y siguen 100", async ({ page, api }) => {
    const name = `${prefix()}-limite`;
    const today = todayMadrid();
    const id = await insertHabit(api, name);
    await seedSets(api, id, [{ day: today, exercise: "Remo", reps: 10, kg: 40, n: 100 }], today);
    await openSets(page, id, name);
    await fillForm(page, { ...BASE });
    await apuntar(page).click();
    await expect(page.getByRole("alert").filter({ hasText: LIMIT })).toBeVisible();
    expect(await setsOf(api, id)).toHaveLength(100);
  });

  for (const zone of ["Pacific/Kiritimati", "Pacific/Honolulu"]) {
    test.describe(`navegador en ${zone}`, () => {
      test.use({ timezoneId: zone });
      test(`la serie va al «hoy» de ${zone} (Kiritimati y Honolulu siempre están en días distintos)`, async ({ page, api, context }) => {
        const name = `${prefix()}-zona`;
        const id = await insertHabit(api, name);
        await context.clearCookies({ name: "tz" });
        const today = dayAt(zone, new Date());
        await openHistory(page, id, name);
        await expect(page.getByRole("button", { name: `${Number(today.slice(8))} de ${monthOf(today)}, hoy`, exact: true }), "el calendario ya va en la zona").toBeVisible();
        await foldSummary(page).click();
        await fillForm(page, { exercise: "Remo", reps: "10", kg: "40" });
        await apuntar(page).click();
        await expect.poll(async () => (await setsOf(api, id)).map((s) => s.day)).toEqual([dayAt(zone, new Date())]);
      });
    });
  }

  test("D-10: doble clic en «Apuntar» → un solo envío y una sola serie, con el botón deshabilitado mientras envía; con 500 → genérico anunciado, la línea no se queda y no se guarda nada", async ({ page, api }) => {
    const name = `${prefix()}-doble`;
    const today = todayMadrid();
    const id = await insertHabit(api, name);
    await seedSets(api, id, [{ day: ago(today, 2), exercise: "Remo", reps: 10, kg: 40 }], today);
    await openSets(page, id, name);
    const settle = trackActions(page);
    const sent = await slowSubmits(page);
    await fillForm(page, { exercise: "Sentadilla", sets: "1", reps: "5", kg: "70" });
    await apuntar(page).dblclick();
    await expect(apuntar(page), "deshabilitado mientras envía").toBeDisabled();
    await expect.poll(async () => (await setsOf(api, id)).length).toBe(2);
    await settle();
    expect(await setsOf(api, id), "una sola serie nueva").toHaveLength(2);
    expect(sent, "un solo envío").toHaveLength(1);

    await page.unrouteAll({ behavior: "wait" });
    await openSets(page, id, name);
    await failServerActions(page);
    await fillForm(page, { exercise: "Zancadas", sets: "1", reps: "12", kg: "20" });
    await apuntar(page).click();
    await expect(announced(page, GENERIC)).toBeVisible();
    await expect(h3(page, "Zancadas"), "la UI optimista vuelve atrás").toHaveCount(0);
    await expect(deleteButtons(page, 12, 20, "Zancadas")).toHaveCount(0);
    expect(await setsOf(api, id)).toHaveLength(2);
  });
});

// ================================================================ 3. La lista de hoy

test.describe("lista de hoy (criterio 3)", () => {
  test("un h3 por ejercicio (mayúsculas indistintas, grafía más reciente) y una línea por grupo de series seguidas idénticas, con «Borrar una serie de …» por línea; peso corporal y decimales; las de otros días no son líneas de hoy", async ({ page, api }) => {
    const name = `${prefix()}-lista`;
    const today = todayMadrid();
    const id = await insertHabit(api, name);
    await seedSets(api, id, [
      { day: ago(today, 1), exercise: "Press banca", reps: 8, kg: 100 },
      { day: today, exercise: "press banca", reps: 8, kg: 60 },
      { day: today, exercise: "Press Banca", reps: 8, kg: 60, n: 2 },
      { day: today, exercise: "Press Banca", reps: 6, kg: 62.5 },
      { day: today, exercise: "Press Banca", reps: 8, kg: 60 },
      { day: today, exercise: "Dominadas", reps: 12, kg: 0, n: 3 },
      { day: today, exercise: "Remo", reps: 10, kg: 40.5, n: 2 },
    ], today);
    await openSets(page, id, name);
    await expect(page.getByRole("heading", { level: 3, name: /^press banca$/i }), "un solo h3 para «press banca» y «Press Banca»").toHaveCount(1);
    await expect(h3(page, "Press Banca"), "con la grafía más reciente").toBeVisible();
    expect(await block(page, "Press Banca")).toMatch(new RegExp(`${lineRx(3, 8, 60)}.*${lineRx(1, 6, 62.5)}.*${lineRx(1, 8, 60)}`));
    expect(await block(page, "Dominadas")).toMatch(new RegExp(lineRx(3, 12, 0)));
    expect(await block(page, "Remo")).toMatch(new RegExp(lineRx(2, 10, 40.5)));

    await expect(deleteButtons(page, 8, 60, "Press Banca"), "dos grupos de 8 × 60 kg (no seguidos)").toHaveCount(2);
    await expect(deleteButtons(page, 6, 62.5, "Press Banca")).toHaveCount(1);
    await expect(deleteButtons(page, 12, 0, "Dominadas"), "«Borrar una serie de 12 × peso corporal de Dominadas»").toHaveCount(1);
    await expect(deleteButtons(page, 10, 40.5, "Remo")).toHaveCount(1);
    await expect(deleteButtons(page, 8, 100, "Press Banca"), "las series de ayer no se borran desde hoy").toHaveCount(0);
    await expect(anyDelete(page), "una por línea").toHaveCount(5);
  });

  test("«Borrar una serie de 8 × 60 kg de Press banca» borra UNA sola del grupo («3 × 8» → «2 × 8»); borrar la única de un grupo quita la línea", async ({ page, api }) => {
    const name = `${prefix()}-borrar`;
    const today = todayMadrid();
    const id = await insertHabit(api, name);
    await seedSets(api, id, [
      { day: today, exercise: "Press banca", reps: 8, kg: 60, n: 3 },
      { day: today, exercise: "Press banca", reps: 6, kg: 62.5 },
    ], today);
    await openSets(page, id, name);
    await deleteButtons(page, 8, 60, "Press banca").click();
    await expect.poll(async () => (await setsOf(api, id)).filter((s) => s.kg === 60).length).toBe(2);
    expect((await setsOf(api, id)).filter((s) => s.kg === 62.5), "el otro grupo sigue").toHaveLength(1);
    await expect.poll(() => block(page, "Press banca")).toMatch(new RegExp(`${lineRx(2, 8, 60)}.*${lineRx(1, 6, 62.5)}`));

    await deleteButtons(page, 6, 62.5, "Press banca").click();
    await expect.poll(async () => (await setsOf(api, id)).length).toBe(2);
    await expect(deleteButtons(page, 6, 62.5, "Press banca")).toHaveCount(0);
    await expect.poll(() => block(page, "Press banca")).not.toMatch(new RegExp(lineRx(1, 6, 62.5)));
  });

  test("«Repetir la última» apunta otra igual a la última de hoy (la más reciente, aunque su ejercicio no sea el primero); sin series hoy no aparece", async ({ page, api }) => {
    const p = prefix();
    const today = todayMadrid();
    const name = `${p}-repetir`;
    const id = await insertHabit(api, name);
    await seedSets(api, id, [
      { day: today, exercise: "Press banca", reps: 8, kg: 60 },
      { day: today, exercise: "Remo", reps: 10, kg: 42.5 },
    ], today);
    await openSets(page, id, name);
    await repeatLast(page).click();
    // T42-r1: se espera primero a la tercera fila; el seed ya acaba en Remo 10 × 42,5 y mirar .at(-1) antes daba carrera.
    await expect.poll(async () => (await setsOf(api, id)).length, { message: "una serie más" }).toBe(3);
    expect((await setsOf(api, id)).at(-1), "igual a la última de hoy (Remo, no Press banca)").toEqual({ exercise: "Remo", reps: 10, kg: 42.5, day: today });
    await expect.poll(() => block(page, "Remo")).toMatch(new RegExp(lineRx(2, 10, 42.5)));
    expect(await marked(api, id), "no marca el día").toEqual([]);

    const pastName = `${p}-ayer`;
    const past = await insertHabit(api, pastName);
    await seedSets(api, past, [{ day: ago(today, 1), exercise: "Remo", reps: 10, kg: 40 }], today);
    await openSets(page, past, pastName);
    await expect(repeatLast(page)).toHaveCount(0);
  });

  test("independiente del día marcado: desmarcar «hoy» en el calendario no borra las series, y apuntar no vuelve a marcarlo", async ({ page, api }) => {
    const name = `${prefix()}-independiente`;
    const today = todayMadrid();
    const id = await insertHabit(api, name);
    const { error } = await api.from("check_ins").insert({ habit_id: id, day: today });
    if (error) throw new Error(error.message);
    await seedSets(api, id, [{ day: today, exercise: "Remo", reps: 10, kg: 40, n: 2 }], today);
    await openSets(page, id, name);
    const hoy = page.getByRole("button", { name: `${Number(today.slice(8))} de ${monthOf(today)}, hoy`, exact: true });
    await expect(hoy).toHaveAttribute("aria-pressed", "true");
    await hoy.click();
    await expect.poll(() => marked(api, id)).toEqual([]);
    expect(await setsOf(api, id), "desmarcar no borra series").toHaveLength(2);
    await page.reload();
    await expect.poll(() => block(page, "Remo")).toMatch(new RegExp(lineRx(2, 10, 40)));

    await fillForm(page, { exercise: "Remo", sets: "1", reps: "10", kg: "40" });
    await apuntar(page).click();
    await expect.poll(async () => (await setsOf(api, id)).length).toBe(3);
    expect(await marked(api, id), "apuntar no marca").toEqual([]);
    await expect(hoy).toHaveAttribute("aria-pressed", "false");
  });

  test("D-10: doble clic en «Borrar una serie…» borra una sola y en «Repetir la última» apunta una sola; con 500 al borrar → genérico anunciado y la línea vuelve («3 × 8 · 60 kg»)", async ({ page, api }) => {
    const name = `${prefix()}-d10`;
    const today = todayMadrid();
    const id = await insertHabit(api, name);
    await seedSets(api, id, [{ day: today, exercise: "Press banca", reps: 8, kg: 60, n: 3 }], today);
    await openSets(page, id, name);
    const settle = trackActions(page);
    const sent = await slowSubmits(page);
    await deleteButtons(page, 8, 60, "Press banca").dblclick();
    await expect.poll(async () => (await setsOf(api, id)).length).toBe(2);
    await settle();
    expect(await setsOf(api, id), "doble clic en borrar: una sola menos").toHaveLength(2);
    expect(sent, "un solo envío al borrar").toHaveLength(1);

    await repeatLast(page).dblclick();
    await expect(repeatLast(page), "deshabilitado mientras envía").toBeDisabled();
    await expect.poll(async () => (await setsOf(api, id)).length).toBe(3);
    await settle();
    expect(await setsOf(api, id), "doble clic en repetir: una sola más").toHaveLength(3);
    expect(sent, "un solo envío al repetir").toHaveLength(2);

    await page.unrouteAll({ behavior: "wait" });
    await openSets(page, id, name);
    await failServerActions(page);
    await deleteButtons(page, 8, 60, "Press banca").click();
    await expect(announced(page, GENERIC)).toBeVisible();
    await expect.poll(() => block(page, "Press banca"), { message: "la UI vuelve a «3 × 8 · 60 kg»" }).toMatch(new RegExp(lineRx(3, 8, 60)));
    expect(await setsOf(api, id)).toHaveLength(3);
  });
});

// ================================================================ 4. La última vez

test.describe("«La última vez» (criterio 4)", () => {
  test("bajo cada ejercicio de hoy, las series del día anterior más reciente con ese ejercicio (mayúsculas indistintas), en orden y agrupadas; sin días anteriores no aparece; los ejercicios que no son de hoy no tienen bloque", async ({ page, api }) => {
    const name = `${prefix()}-ultima`;
    const today = todayMadrid();
    const id = await insertHabit(api, name);
    const last = ago(today, 4);
    await seedSets(api, id, [
      { day: ago(today, 9), exercise: "Press banca", reps: 8, kg: 55, n: 2 },
      { day: last, exercise: "press banca", reps: 8, kg: 60, n: 3 },
      { day: last, exercise: "press banca", reps: 6, kg: 62.5 },
      { day: ago(today, 2), exercise: "Sentadilla", reps: 5, kg: 90 },
      { day: today, exercise: "Press banca", reps: 8, kg: 62.5 },
      { day: today, exercise: "Remo", reps: 10, kg: 40 },
    ], today);
    await openSets(page, id, name);
    const press = await block(page, "Press banca");
    expect(press).toMatch(new RegExp(`La última vez, el ${dateRx(last)}:\\s*${lineRx(3, 8, 60)},\\s*${lineRx(1, 6, 62.5)}(?!,)`));
    expect(press, "no mezcla el día anterior a ese").not.toMatch(new RegExp(kgRx(55)));
    expect(await block(page, "Remo"), "sin días anteriores, no hay «La última vez»").not.toMatch(/La última vez/);
    await expect(h3(page, "Sentadilla"), "Sentadilla no es de hoy").toHaveCount(0);
  });
});

// ================================================================ 5. Progresión

test.describe("«Progresión» (criterio 5)", () => {
  test("«Ejercicio de la gráfica» con los ejercicios del hábito (por defecto el de la serie más reciente); Press banca: role=img «Progresión de Press banca: de 50 kg a 81 kg en 14 sesiones» (sin la de hace 400 días) y «Ver datos» con «Fecha», «Kg» y «Repeticiones», una fila por sesión con la mejor serie (más kg; empate → más repeticiones)", async ({ page, api }) => {
    const name = `${prefix()}-progresion`;
    const today = todayMadrid();
    const id = await insertHabit(api, name);
    await seedSets(api, id, gym(today), today);
    await openSets(page, id, name);
    await expect(h2(page, PROGRESSION)).toBeVisible();
    const select = chartSelect(page);
    expect(await select.evaluate((el) => el.tagName), "«Ejercicio de la gráfica» es un <select>").toBe("SELECT");
    const options = (await select.locator("option").allTextContents()).map(clean);
    expect(options.map((o) => o.toLowerCase()).sort(), "un option por ejercicio").toEqual(["dominadas", "press banca", "remo"]);
    expect(options, "con la grafía más reciente").toContain("Press banca");
    expect(await selectedLabel(page), "por defecto, el de la serie más reciente").toBe("Remo");
    await expect(chart(page)).toHaveAccessibleName("Progresión de Remo: de 40 kg a 45 kg en 2 sesiones");

    await select.selectOption({ label: "Press banca" });
    await expect(chart(page)).toHaveAccessibleName("Progresión de Press banca: de 50 kg a 81 kg en 14 sesiones");
    await openProgressionData(page);
    const rows = await progressionRows(page);
    expect(rows, "una fila por sesión de los últimos 12 meses").toHaveLength(14);
    for (const r of rows) expect(r.date, "cada fila con su fecha").toMatch(/\d/);
    const pairs = rows.map((r) => [parseNum(r.kg), parseNum(r.reps)]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    expect(pairs, "la mejor serie de cada sesión").toEqual([...PRESS_BEST].sort((a, b) => a[0] - b[0] || a[1] - b[1]));
    expect(rows.map((r) => r.kg), "kg en español (coma decimal)").toContainEqual(expect.stringMatching(/^61,25(\s*kg)?$/));
    const box = await rectOf(dataSummaries(page).first());
    expect(box.top, "«Ver datos» va debajo de la gráfica").toBeGreaterThan((await rectOf(chart(page))).bottom - 1);
  });

  test("una sola sesión: «Progresión de Curl: 20 kg en 1 sesión» y un punto sin línea (pocos píxeles del tono del hábito); con dos sesiones separadas, la línea", async ({ page, api }) => {
    const name = `${prefix()}-punto`;
    const today = todayMadrid();
    const id = await insertHabit(api, name, "violet");
    await seedSets(api, id, [
      { day: ago(today, 300), exercise: "Prensa", reps: 10, kg: 100 },
      { day: ago(today, 5), exercise: "Curl", reps: 10, kg: 20 },
      { day: ago(today, 3), exercise: "Prensa", reps: 10, kg: 120 },
    ], today);
    await openSets(page, id, name);
    await expect(chart(page)).toHaveAccessibleName("Progresión de Prensa: de 100 kg a 120 kg en 2 sesiones");
    const two = await tonePixels(page, "violet");
    await chartSelect(page).selectOption({ label: "Curl" });
    await expect(chart(page)).toHaveAccessibleName("Progresión de Curl: 20 kg en 1 sesión");
    const one = await tonePixels(page, "violet");
    expect(one, "el punto se ve").toBeGreaterThan(0);
    expect(two, `con dos sesiones hay una línea entre ellas (${two} px frente a ${one} px de una sola)`).toBeGreaterThan(one + 150);
  });

  test("ejercicio solo con 0 kg: la gráfica usa las repeticiones de la mejor serie: «Progresión de Dominadas: de 10 a 15 repeticiones en 3 sesiones», y la tabla, 10, 12 y 15", async ({ page, api }) => {
    const name = `${prefix()}-corporal`;
    const today = todayMadrid();
    const id = await insertHabit(api, name);
    await seedSets(api, id, gym(today), today);
    await openSets(page, id, name);
    await chartSelect(page).selectOption({ label: "Dominadas" });
    await expect(chart(page)).toHaveAccessibleName("Progresión de Dominadas: de 10 a 15 repeticiones en 3 sesiones");
    await openProgressionData(page);
    const rows = await progressionRows(page);
    expect(rows.map((r) => parseNum(r.reps)).sort((a, b) => a - b)).toEqual([10, 12, 15]);
  });
});

// ================================================================ 6. Récords

test.describe("«Récords» (criterio 6)", () => {
  test("Press banca: «Peso máximo» 81 kg × 1, «1RM estimado» 82,5 kg (62 × 10; sin series de más de 12 reps; con 1 rep = kg), «Mejor volumen» 1920 kg y «Más repeticiones» 20, en ese orden y con su fecha; Remo al cambiar el selector; una sola <dl>", async ({ page, api }) => {
    const name = `${prefix()}-records`;
    const today = todayMadrid();
    const id = await insertHabit(api, name);
    await seedSets(api, id, gym(today), today);
    await openSets(page, id, name);
    await chartSelect(page).selectOption({ label: "Press banca" });
    await expect(chart(page)).toHaveAccessibleName(/^Progresión de Press banca:/);
    const expectRecords = async (expected: [string, string, string][]) => {
      await expect.poll(async () => (await readRecords(page)).map(([label]) => label), { message: "las etiquetas, en orden" }).toEqual(expected.map(([l]) => l));
      const records = await readRecords(page);
      for (const [i, [label, value, day]] of expected.entries()) {
        expect(records[i][1], `«${label}»: ${value} y ${day}`).toMatch(new RegExp(`${value}.*${dateRx(day)}|${dateRx(day)}.*${value}`));
      }
    };
    await expectRecords([
      ["Peso máximo", `${N(81)}\\s*kg\\s*×\\s*${N(1)}`, ago(today, 20)],
      ["1RM estimado", `${N(82.5)}\\s*kg`, ago(today, 100)],
      ["Mejor volumen", `${N(1920)}\\s*kg`, ago(today, 120)],
      ["Más repeticiones", N(20), ago(today, 180)],
    ]);
    await chartSelect(page).selectOption({ label: "Remo" });
    await expectRecords([
      ["Peso máximo", `${N(45)}\\s*kg\\s*×\\s*${N(10)}`, ago(today, 10)],
      ["1RM estimado", `${N(60)}\\s*kg`, ago(today, 10)],
      ["Mejor volumen", `${N(480)}\\s*kg`, ago(today, 30)],
      ["Más repeticiones", N(12), ago(today, 30)],
    ]);
    await expect(page.locator("dl"), "una sola <dl> en la página").toHaveCount(1);
  });

  test("ejercicio solo con 0 kg (Dominadas): solo «Más repeticiones» 15 con su fecha", async ({ page, api }) => {
    const name = `${prefix()}-records-corporal`;
    const today = todayMadrid();
    const id = await insertHabit(api, name);
    await seedSets(api, id, gym(today), today);
    await openSets(page, id, name);
    await chartSelect(page).selectOption({ label: "Dominadas" });
    await expect(chart(page)).toHaveAccessibleName(/^Progresión de Dominadas:/);
    await expect.poll(async () => (await readRecords(page)).map(([label]) => label)).toEqual(["Más repeticiones"]);
    expect((await readRecords(page))[0][1]).toMatch(new RegExp(`${N(15)}.*${dateRx(ago(today, 15))}|${dateRx(ago(today, 15))}.*${N(15)}`));
  });
});

// ================================================================ 7. Nuevo récord

/** Lo que se mueve en el aviso (y dentro): solo opacidad y como mucho 200 ms. */
const statusMotion = (target: Locator) =>
  target.evaluate((root) => {
    const list = (v: string) => v.split(/,(?![^(]*\))/).map((x) => x.trim());
    const ms = (v: string) => parseFloat(v) * (v.endsWith("ms") ? 1 : 1000);
    const out: string[] = [];
    for (const el of [root, ...root.querySelectorAll("*")]) {
      const s = getComputedStyle(el);
      const td = list(s.transitionDuration).map(ms);
      list(s.transitionProperty).forEach((p, i) => {
        const d = td[i % td.length];
        if (p !== "none" && d > 0 && (p !== "opacity" || d >= 200)) out.push(`transition ${p} ${d}ms`);
      });
      const ad = list(s.animationDuration).map(ms);
      list(s.animationName).forEach((n, i) => {
        const d = ad[i % ad.length];
        if (n !== "none" && d >= 200) out.push(`animation ${n} ${d}ms`);
      });
    }
    return out;
  });

test.describe("«Nuevo récord» (criterio 7)", () => {
  test("al batir un récord anterior (de otros días o de antes hoy), role=status «Nuevo récord de <el de más arriba> en <ejercicio>: <valor>»; la primera serie de un ejercicio nuevo no anuncia; fundido < 200 ms como mucho", async ({ page, api }) => {
    const name = `${prefix()}-nuevo`;
    const today = todayMadrid();
    const id = await insertHabit(api, name);
    await seedSets(api, id, [
      { day: ago(today, 7), exercise: "Press banca", reps: 8, kg: 60 },
      { day: ago(today, 7), exercise: "Dominadas", reps: 10, kg: 0 },
    ], today);
    await openSets(page, id, name);
    const log = async (form: Form, count: number) => {
      await fillForm(page, { sets: "1", ...form });
      await apuntar(page).click();
      await expect.poll(async () => (await setsOf(api, id)).length).toBe(count);
    };

    // 62,5 × 8 bate el peso máximo (60), el 1RM y el volumen: se anuncia el de más arriba.
    await log({ exercise: "Press banca", reps: "8", kg: "62,5" }, 3);
    const peso = recordStatus(page, new RegExp(`Nuevo récord de peso máximo en Press banca: ${N(62.5)}\\s*kg`));
    await expect(peso).toBeVisible();
    expect(await statusMotion(peso), "sin ceremonia: como mucho un fundido < 200 ms").toEqual([]);
    await expect.poll(async () => (await readRecords(page))[0]?.[1] ?? "", { message: "«Peso máximo» ya es el de hoy" }).toMatch(new RegExp(`${N(62.5)}\\s*kg\\s*×\\s*${N(8)}.*${dateRx(today)}|${dateRx(today)}.*${N(62.5)}`));

    // 60 × 10: 1RM 80 > 79,2 (el de hace un momento, hoy); no bate el peso máximo.
    await log({ reps: "10", kg: "60" }, 4);
    await expect(recordStatus(page, new RegExp(`Nuevo récord de 1RM estimado en Press banca: ${N(80)}\\s*kg`))).toBeVisible();

    // 50 × 12: ni peso ni 1RM (70); el volumen de hoy sube a 500 + 600 + 600 = 1700.
    await log({ reps: "12", kg: "50" }, 5);
    await expect(recordStatus(page, new RegExp(`Nuevo récord de volumen en Press banca: ${N(1700)}\\s*kg`))).toBeVisible();

    // Primera serie de Remo: nada que batir.
    await log({ exercise: "Remo", reps: "10", kg: "40" }, 6);
    await expect.poll(() => block(page, "Remo")).toMatch(new RegExp(lineRx(1, 10, 40)));
    await page.waitForTimeout(500);
    await expect(recordStatus(page, /en Remo/), "la primera serie de un ejercicio no anuncia récord").toHaveCount(0);

    // Dominadas a 0 kg: solo cuentan las repeticiones (12 > 10).
    await log({ exercise: "Dominadas", reps: "12", kg: "0" }, 7);
    await expect(recordStatus(page, new RegExp(`Nuevo récord de repeticiones en Dominadas: ${N(12)}`))).toBeVisible();
  });
});

// ================================================================ 8. Borrar el hábito

test("borrar el hábito borra sus series (criterio 8, por la API)", async ({ api }) => {
  const today = todayMadrid();
  const id = await insertHabit(api, `${prefix()}-cascada`);
  await seedSets(api, id, [{ day: today, exercise: "Remo", reps: 10, kg: 40, n: 3 }, { day: ago(today, 5), exercise: "Remo", reps: 10, kg: 40 }], today);
  expect(await setsOf(api, id)).toHaveLength(4);
  const { error } = await api.from("habits").delete().eq("id", id);
  expect(error).toBeNull();
  expect(await setsOf(api, id), "no queda ninguna serie del hábito").toEqual([]);
});

// ================================================================ 9. Calidad

test.describe("calidad (criterio 9)", () => {
  async function seedRich(api: SupabaseClient, color: Color = "blue") {
    const p = prefix();
    const today = todayMadrid();
    const name = `${p}-rico`;
    const id = await insertHabit(api, name, color);
    await seedSets(api, id, [...gym(today), { day: today, exercise: "Press banca", reps: 8, kg: 60, n: 2 }, { day: today, exercise: "Dominadas", reps: 12, kg: 0 }], today);
    const emptyName = `${p}-sin-series`;
    const empty = await insertHabit(api, emptyName, "green");
    return { id, name, empty, emptyName, today };
  }

  test("D-11: axe sin serious ni critical con series, con «Ver datos» de la progresión abierto, tras un «Nuevo récord», y sin series con «Apuntar series» plegado y desplegado", async ({ page, api }) => {
    const { id, name, empty, emptyName } = await seedRich(api);
    await openSets(page, id, name);
    await expect(h2(page, RECORDS)).toBeVisible();
    await test.step("con series", () => expectNoSeriousA11yViolations(page));
    await openProgressionData(page);
    await test.step("con «Ver datos» abierto", () => expectNoSeriousA11yViolations(page));
    await fillForm(page, { exercise: "Press banca", sets: "1", reps: "1", kg: "100" });
    await apuntar(page).click();
    await expect(recordStatus(page, /Nuevo récord/)).toBeVisible();
    await test.step("con el aviso de récord", () => expectNoSeriousA11yViolations(page));
    await openHistory(page, empty, emptyName);
    await expect(foldSummary(page)).toBeVisible();
    await test.step("«Apuntar series» plegado", () => expectNoSeriousA11yViolations(page));
    await foldSummary(page).click();
    await expect(field(page, "Ejercicio")).toBeVisible();
    await test.step("«Apuntar series» desplegado", () => expectNoSeriousA11yViolations(page));
    await fillForm(page, { exercise: "", reps: "", kg: "" });
    await apuntar(page).click();
    await expect(anyAlert(page)).toBeVisible();
    await test.step("con el error", () => expectNoSeriousA11yViolations(page));
  });

  test("D-11: solo con teclado (foco visible): abrir «Apuntar series» con Enter; escribir y «Apuntar» con Enter (el foco vuelve a «Repeticiones»); «Repetir la última» con Enter; «Borrar una serie…» con Espacio; «Ejercicio de la gráfica» con flechas; «Ver datos» con Enter", async ({ page, api }) => {
    const { empty, emptyName } = await seedRich(api);
    await openHistory(page, empty, emptyName);
    await tabUntil(page, foldSummary(page));
    await page.keyboard.press("Enter");
    await expect(field(page, "Ejercicio")).toBeVisible();
    await tabUntil(page, field(page, "Ejercicio"));
    await page.keyboard.type("Sentadilla");
    await tabUntil(page, field(page, "Repeticiones"));
    await page.keyboard.type("5");
    await tabUntil(page, field(page, "Kg"));
    await page.keyboard.type("80");
    await tabUntil(page, apuntar(page));
    await page.keyboard.press("Enter");
    await expect.poll(async () => (await setsOf(api, empty)).length).toBe(1);
    await expect.poll(() => isFocused(field(page, "Repeticiones")), { message: "el foco vuelve a «Repeticiones»" }).toBe(true);

    await tabUntil(page, repeatLast(page));
    await page.keyboard.press("Enter");
    await expect.poll(async () => (await setsOf(api, empty)).length).toBe(2);
    await expect.poll(() => block(page, "Sentadilla")).toMatch(new RegExp(lineRx(2, 5, 80)));

    await tabUntil(page, deleteButtons(page, 5, 80, "Sentadilla"));
    await page.keyboard.press("Space");
    await expect.poll(async () => (await setsOf(api, empty)).length).toBe(1);

    await fillForm(page, { exercise: "Remo", sets: "1", reps: "10", kg: "40" });
    await apuntar(page).click();
    await expect.poll(async () => (await setsOf(api, empty)).length).toBe(2);
    await page.reload();
    await expect(chart(page)).toBeVisible();
    await tabUntil(page, chartSelect(page));
    const before = await chartSelect(page).inputValue();
    await page.keyboard.press("ArrowDown");
    if ((await chartSelect(page).inputValue()) === before) await page.keyboard.press("ArrowUp");
    expect(await chartSelect(page).inputValue(), "las flechas cambian el ejercicio").not.toBe(before);
    await expect(chart(page)).toHaveAccessibleName(/^Progresión de Sentadilla:/);

    await tabUntil(page, dataSummaries(page).first());
    await page.keyboard.press("Enter");
    await expect(page.getByRole("columnheader", { name: "Fecha", exact: true })).toBeVisible();
  });

  test("D-12: a 375×812 con 10 ejercicios de 60 caracteres (con y sin espacios), sin scroll horizontal (también con «Ver datos» abiertos y en «Apuntar series»); «Apuntar», «Repetir la última», cada «Borrar una serie…», «Ejercicio de la gráfica», cada «Ver datos» y «Apuntar series» ≥ 44×44", async ({ page, api }) => {
    const p = prefix();
    const today = todayMadrid();
    const name = `${p}-movil`;
    const id = await insertHabit(api, name, "amber");
    const names = Array.from({ length: 10 }, (_, i) =>
      (i % 2 ? `Press inclinado con mancuernas en banco ${i}` : `Extensióndetrícepsenpoleaaltaconcuerda${i}`).padEnd(60, "x"),
    );
    for (const n of names) expect(n).toHaveLength(60);
    await seedSets(api, id, [
      ...names.map((exercise) => ({ day: ago(today, 1), exercise, reps: 1000, kg: 999.75 })),
      ...names.map((exercise) => ({ day: today, exercise, reps: 1000, kg: 999.75, n: 2 })),
    ], today);
    const emptyName = `${p}-movil-vacio`;
    const empty = await insertHabit(api, emptyName);

    await page.setViewportSize({ width: 375, height: 812 });
    await openSets(page, id, name);
    await expect(chart(page)).toBeVisible();
    await expectFitsMobile(page, ["Apuntar", "Repetir la última"]);
    await expect(anyDelete(page)).toHaveCount(10);
    for (let i = 0; i < 10; i++) await expectBig(anyDelete(page).nth(i), `Borrar una serie (${i + 1})`);
    await expectBig(chartSelect(page), CHART_SELECT);
    const count = await dataSummaries(page).count();
    expect(count, "«Ver datos» de la progresión y los dos de «Constancia»").toBe(3);
    for (let i = 0; i < count; i++) {
      await dataSummaries(page).nth(i).click();
      await expectBig(dataSummaries(page).nth(i), `Ver datos ${i + 1}`);
    }
    await expectFitsMobile(page, []);

    await openHistory(page, empty, emptyName);
    await expectBig(foldSummary(page), FOLD);
    await foldSummary(page).click();
    await expect(field(page, "Ejercicio")).toBeVisible();
    await expectFitsMobile(page, ["Apuntar"]);
  });

  test("con prefers-reduced-motion nada se mueve salvo fundidos: con series, tras un «Nuevo récord», con «Ver datos» abierto y con «Apuntar series» desplegado", async ({ page, api }) => {
    const { id, name, empty, emptyName } = await seedRich(api);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await openSets(page, id, name);
    expect(await moving(page, ""), "con series").toEqual([]);
    await fillForm(page, { exercise: "Press banca", sets: "1", reps: "1", kg: "100" });
    await apuntar(page).click();
    await expect(recordStatus(page, /Nuevo récord/)).toBeVisible();
    expect(await moving(page, ""), "con el aviso de récord").toEqual([]);
    await openProgressionData(page);
    expect(await moving(page, ""), "con «Ver datos» abierto").toEqual([]);
    await openHistory(page, empty, emptyName);
    await foldSummary(page).click();
    await expect(field(page, "Ejercicio")).toBeVisible();
    expect(await moving(page, ""), "con «Apuntar series» desplegado").toEqual([]);
  });

  test("ningún texto en inglés: con series, «Ver datos» abierto, un error y un «Nuevo récord» (texto y nombres accesibles)", async ({ page, api }) => {
    const { id, name } = await seedRich(api);
    const english = /\b(Sets?|Reps?|Repetitions?|Exercises?|Weight|Progress(ion)?|Records?|Best|Volume|Delete|Remove|Repeat|Last time|Add|Log|Bodyweight|New|View|Show|Data|Date|Sessions?|Estimated|Max(imum)?|Today|Limit|reached)\b/i;
    await openSets(page, id, name);
    await openProgressionData(page);
    await fillForm(page, { exercise: "Press banca", sets: "1", reps: "1", kg: "100" });
    await apuntar(page).click();
    await expect(recordStatus(page, /Nuevo récord/)).toBeVisible();
    await fillForm(page, { reps: "0" });
    await apuntar(page).click();
    await expect(anyAlert(page)).toBeVisible();
    expect(clean(await page.locator("main").innerText())).not.toMatch(english);
    const labels = await page.locator("[aria-label], [title], [placeholder]").evaluateAll((els) =>
      els.map((e) => [e.getAttribute("aria-label"), e.getAttribute("title"), e.getAttribute("placeholder")].filter(Boolean).join(" ")).join(" | "),
    );
    expect(labels, "aria-label, title y placeholder").not.toMatch(english);
  });

  test("el rojo de esprínter (#C2452E) no aparece en la gráfica de progresión ni en los récords (hábito Teja)", async ({ page, api }) => {
    const { id, name } = await seedRich(api, "orange");
    await openSets(page, id, name);
    await chartSelect(page).selectOption({ label: "Press banca" });
    await expect(chart(page)).toHaveAccessibleName(/^Progresión de Press banca:/);
    const img = chart(page);
    await img.scrollIntoViewIfNeeded();
    const records = await page.evaluate(() => {
      const hs = [...document.querySelectorAll("h2")];
      const top = hs.find((h) => (h.textContent ?? "").trim() === "Récords")!.getBoundingClientRect().top;
      const bottom = hs.find((h) => (h.textContent ?? "").trim() === "Ficha")!.getBoundingClientRect().top;
      return { left: 0, right: document.documentElement.clientWidth, top, bottom };
    });
    const [chartPx, recordPx] = await regions(page, [await rectOf(img), records]);
    for (const [what, rows] of [["la gráfica", chartPx], ["los récords", recordPx]] as const) {
      const red = rows.flat().filter((px) => near(px, PALETTE.esprinter, 12)).length;
      expect(red, `píxeles de esprínter en ${what}`).toBe(0);
    }
  });
});

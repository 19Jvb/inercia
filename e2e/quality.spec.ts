import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test as base, expect, type BrowserContext, type Locator, type Page } from "@playwright/test";
import { type SupabaseClient } from "@supabase/supabase-js";
import { addDays } from "../src/lib/dates";
import {
  MADRID,
  PALETTE,
  apiClient,
  button,
  dayAt,
  expectNoSeriousA11yViolations,
  field,
  item,
  login,
  marked,
  moving,
  near,
  prefix,
  rectOf,
  regions,
  statsIn,
  trackActions,
  type Color,
} from "./helpers";

// T44: más profesional, accesible y usable. Aceptación escrita antes de la implementación, a partir de los criterios
// (sin leer src/). Los cambios de criterio sobre T41 y T42 están en habit-detail.spec y workout-sets.spec (marcados «T44»).
//
// Cuenta propia: se registra por la API una cuenta e2e+t44-…@example.com por ejecución (nunca la demo, la de evaluación ni
// la del humano), con un solo login en el navegador guardado en test-results/. Tras cada test se borran todos sus hábitos
// (los días y las series caen en cascada); la cuenta se queda y la borra el Orquestador con las demás e2e+ (T46).
// El navegador va en Madrid salvo en los tests de zonas.
//
// Contrato que se asume (además de los nombres de los criterios):
// - la ficha se lee por su texto entre los h2 «Ficha» y «Constancia» (como en T41): «Semanas cumplidas» seguido de «N de T»;
// - «Semana cumplida» va dentro de la <dl> de las pizarras del historial (la de «Esta semana») y en la tarjeta tras
//   «N de M esta semana · »;
// - el aviso de peso dudoso es un role="alert" con el texto del criterio; «Apuntar igualmente» y «Corregir» son botones
//   (dentro o fuera del alert);
// - el atajo es un <a> (role link) «Apuntar series» con href «#<id>», cuyo destino existe y es o contiene la sección
//   «Series de hoy» (su h2 o el campo «Ejercicio»);
// - «200 % de texto» = `html { font-size: 200% !important }` inyectado en cada carga (equivale a subir el tamaño de letra
//   del navegador: escala todo lo que va en rem).

const SETS = "Series de hoy";
const RECORDS = "Récords";
const CHART_SELECT = "Ejercicio de la gráfica";
const RECORD_LABELS = ["Peso máximo", "1RM estimado", "Mejor volumen", "Más repeticiones"];
const DONE = "Semana cumplida";

// ---------------------------------------------------------------- Cuenta propia

type Session = { storageState: Awaited<ReturnType<BrowserContext["storageState"]>>; accessToken: string };

const test = base.extend<{ api: SupabaseClient }, { owner: Session }>({
  owner: [
    async ({ browser }, provide, workerInfo) => {
      const file = join(workerInfo.project.outputDir, ".auth", "t44-user.json");
      if (!existsSync(file)) {
        const email = `e2e+t44-${Date.now()}@example.com`;
        const password = `e2e-${crypto.randomUUID()}`;
        const { data, error } = await apiClient().auth.signUp({ email, password });
        if (error || !data.session) throw new Error(`No se pudo registrar la cuenta de T44: ${error?.message ?? "sin sesión"}`);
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
  if (error) throw new Error(`No se pudieron borrar los hábitos de la cuenta de T44: ${error.message}`);
});

// ---------------------------------------------------------------- Datos

type HabitRow = { name: string; color?: Color; description?: string | null; weekly_target?: number; created_at?: string };
type SetRow = { day: string; exercise: string; reps: number; kg: number; n?: number };
type Stored = { exercise: string; reps: number; kg: number; day: string };

const todayMadrid = () => dayAt(MADRID, new Date());
const ago = (today: string, n: number) => addDays(today, -n);

async function insertHabit(api: SupabaseClient, row: HabitRow, days: string[] = []) {
  const { data, error } = await api.from("habits").insert({ color: "blue", ...row }).select("id").single();
  if (error) throw new Error(`No se pudo sembrar «${row.name}»: ${error.message}`);
  if (days.length) {
    const { error: e } = await api.from("check_ins").insert([...new Set(days)].map((day) => ({ habit_id: data.id, day })));
    if (e) throw new Error(`No se pudieron sembrar los días de «${row.name}»: ${e.message}`);
  }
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

// ---------------------------------------------------------------- Fechas y la regla semanal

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
/** Los meses de la constancia: del mes de «Desde» al actual, como mucho los 12 últimos (criterio 8). */
const constancyMonths = (desde: string, today: string) => {
  const months: string[] = [];
  for (let m = today.slice(0, 7); m >= desde.slice(0, 7) && months.length < 12; m = shiftMonth(m, -1)) months.unshift(m);
  return months;
};

/**
 * Oráculo del criterio 1: T = semanas (lunes a domingo) desde la de «Desde» hasta la pasada, más la en curso si ya está
 * cumplida; N = las cumplidas de esas (≥ M días marcados).
 */
function weeksMet(marks: string[], desde: string, today: string, target: number) {
  const counts = new Map<string, number>();
  for (const d of new Set(marks)) counts.set(mondayOf(d), (counts.get(mondayOf(d)) ?? 0) + 1);
  const done = (monday: string) => (counts.get(monday) ?? 0) >= target;
  const now = mondayOf(today);
  let total = 0;
  let met = 0;
  for (let m = mondayOf(desde); m < now; m = addDays(m, 7)) {
    total++;
    if (done(m)) met++;
  }
  if (done(now)) [total, met] = [total + 1, met + 1];
  return { met, total };
}

/** Los redondeos válidos de un porcentaje (si acaba en ,5 vale hacia arriba o hacia abajo), con tope en 100. */
const rounded = (exact: number) => {
  if (exact >= 100) return [100];
  return Math.abs(exact - Math.floor(exact) - 0.5) < 1e-9 ? [Math.floor(exact), Math.ceil(exact)] : [Math.round(exact)];
};

// ---------------------------------------------------------------- Formato

const rx = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const clean = (s: string) => s.replace(/\s+/g, " ").trim();
const fmt = (n: number) => new Intl.NumberFormat("es-ES", { maximumFractionDigits: 2, useGrouping: false }).format(n);
/** Una cifra en español («62,5»), con el punto de millares opcional, sin pegarse a otras cifras. */
const N = (n: number) => {
  const [int, dec] = fmt(n).split(",");
  const intRx = int.length > 3 ? `${int.slice(0, -3)}\\.?${int.slice(-3)}` : int;
  return `(?<![\\d.,])${intRx}${dec ? `,${dec}` : ""}(?![\\d]|[.,]\\d)`;
};
const monthOf = (day: string) => new Intl.DateTimeFormat("es-ES", { month: "long", timeZone: "UTC" }).format(new Date(`${day}T00:00:00Z`));
/** «3 de octubre», con « de 2026» opcional. */
const dateRx = (day: string) => {
  const [y, , d] = day.split("-").map(Number);
  return `${d} de ${monthOf(day)}(?: de ${y})?`;
};
/** «¿100 kg? Tu máximo en Press banca es 60 kg.» */
const doubtRx = (kg: number, exercise: string, max: number) =>
  new RegExp(`¿${N(kg)}\\s?kg\\? Tu máximo en ${rx(exercise)} es ${N(max)}\\s?kg\\.`);
const deleteSet = (page: Page, reps: number, kg: number, exercise: string) =>
  page.getByRole("button", { name: new RegExp(`^Borrar una serie de ${N(reps)}\\s*×\\s*${N(kg)}\\s*kg de ${rx(exercise)}$`) });

// ---------------------------------------------------------------- Lectura de la UI

const historyUrl = (id: string) => `/app/habitos/${id}`;
const h1 = (page: Page, name: string) => page.getByRole("heading", { level: 1, name, exact: true });
const h2 = (page: Page, name: string) => page.getByRole("heading", { level: 2, name, exact: true });
const summaries = (page: Page) => page.locator("summary").filter({ hasText: /^\s*Ver datos\s*$/ });
const byMonth = (page: Page) => page.getByRole("img", { name: /^Por meses:/ });
const byWeekday = (page: Page) => page.getByRole("img", { name: /^Por día de la semana:/ });
const chart = (page: Page) => page.getByRole("img", { name: /^Progresión de / });
const chartSelect = (page: Page) => field(page, CHART_SELECT);
const apuntar = (page: Page) => button(page, "Apuntar");
const shortcut = (page: Page) => page.getByRole("link", { name: "Apuntar series", exact: true });
const anyway = (page: Page) => button(page, "Apuntar igualmente");
const correct = (page: Page) => button(page, "Corregir");
const doubt = (page: Page) => page.getByRole("alert").filter({ hasText: /Tu máximo en/ });
const recordStatus = (page: Page, text: RegExp) => page.getByRole("status").filter({ hasText: text });
const boardsDl = (page: Page) => page.locator("dl").filter({ hasText: "Racha actual" });
const cardText = async (page: Page, name: string) => clean(await item(page, name).innerText());
const isFocused = (target: Locator) => target.evaluate((el) => el === document.activeElement);
const selectedLabel = (page: Page) => chartSelect(page).evaluate((s) => ((s as HTMLSelectElement).selectedOptions[0]?.textContent ?? "").trim());

async function openApp(page: Page) {
  await page.goto("/app");
  await expect(page.getByRole("heading", { level: 1, name: "Tus hábitos" })).toBeVisible();
}

async function openHistory(page: Page, id: string, name: string) {
  await page.goto(historyUrl(id));
  await expect(h1(page, name), `h1 «${name}»`).toBeVisible();
}

/** Abre el historial con series: espera el h2 «Series de hoy» y el campo «Ejercicio». */
async function openSets(page: Page, id: string, name: string) {
  await openHistory(page, id, name);
  await expect(h2(page, SETS), "h2 «Series de hoy» (el hábito ya tiene series)").toBeVisible();
  await expect(field(page, "Ejercicio")).toBeVisible();
}

type Form = { exercise?: string; sets?: string; reps?: string; kg?: string };
async function fillForm(page: Page, form: Form) {
  if (form.exercise !== undefined) await field(page, "Ejercicio").fill(form.exercise);
  if (form.sets !== undefined) await field(page, "Series").fill(form.sets);
  if (form.reps !== undefined) await field(page, "Repeticiones").fill(form.reps);
  if (form.kg !== undefined) await field(page, "Kg").fill(form.kg);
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

async function readFicha(page: Page) {
  await expect(h2(page, "Ficha")).toBeVisible();
  await expect(h2(page, "Constancia")).toBeVisible();
  const text = await textBetween(page, "Ficha", "Constancia");
  expect(text, "texto entre «Ficha» y «Constancia»").not.toBeNull();
  return text!;
}

/** Los récords por etiqueta, en el orden en que se pintan: [[«Peso máximo», «81 kg × 1 20 de …»], …]. */
async function readRecords(page: Page) {
  await expect(h2(page, RECORDS), "h2 «Récords»").toBeVisible();
  const text = (await textBetween(page, RECORDS, "Ficha")) ?? "";
  const found = RECORD_LABELS.map((label) => ({ label, at: text.indexOf(label) }))
    .filter((r) => r.at >= 0)
    .sort((a, b) => a.at - b.at);
  return found.map((r, i) => [r.label, text.slice(r.at + r.label.length, found[i + 1]?.at ?? text.length).trim()] as [string, string]);
}
const recordValue = async (page: Page, label: string) => (await readRecords(page)).find(([l]) => l === label)?.[1] ?? "";

/** Filas de datos de la tabla con esa cabecera (sin la fila de cabeceras), celda a celda. */
async function tableRows(page: Page, header: string) {
  const table = page.getByRole("table").filter({ has: page.getByRole("columnheader", { name: header, exact: true }) });
  await expect(table, `una tabla con la cabecera «${header}»`).toHaveCount(1);
  return table.evaluate(
    (t, header) =>
      [...t.querySelectorAll("tr")]
        .map((tr) => [...tr.children].map((c) => (c.textContent ?? "").replace(/\s+/g, " ").trim()))
        .filter((cells) => cells.length > 0 && cells[0] !== header),
    header,
  );
}

/** Abre todos los «Ver datos» de la página. */
async function openAllData(page: Page) {
  const count = await summaries(page).count();
  for (let i = 0; i < count; i++) {
    const s = summaries(page).nth(i);
    if ((await s.locator("xpath=..").getAttribute("open")) === null) await s.click();
    await expect(s.locator("xpath=..")).toHaveAttribute("open", "");
  }
  return count;
}

/** Llega al elemento solo con Tab (hasta 250 pulsaciones) y comprueba el foco visible. */
async function tabUntil(page: Page, target: Locator) {
  await expect(target).toBeVisible();
  for (let i = 0; i <= 250; i++) {
    if (i > 0) await page.keyboard.press("Tab");
    if (await isFocused(target)) {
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

/**
 * Tras guardar: espera a que la BD tenga `count` series y a que terminen las Server Actions en vuelo (el formulario
 * recupera sus valores al acabar la acción; escribir antes se pisa). `settle` sale de trackActions(page).
 */
async function saved(api: SupabaseClient, id: string, count: number, settle: () => Promise<void>, message?: string) {
  await expect.poll(async () => (await setsOf(api, id)).length, { message }).toBe(count);
  await settle();
}

/** Espera un momento y comprueba que no se ha guardado nada (el aviso de peso dudoso no guarda «todavía»). */
async function expectStill(api: SupabaseClient, id: string, count: number, what: string) {
  await new Promise((resolve) => setTimeout(resolve, 1200));
  expect(await setsOf(api, id), what).toHaveLength(count);
}

// ---------------------------------------------------------------- Medidas (reflow, solapes y tamaños)

/** 200 % de texto en cada carga de la página (también tras navegar). */
async function doubleText(page: Page) {
  await page.addInitScript(() => {
    const add = () => {
      const s = document.createElement("style");
      s.dataset.e2e = "texto-200";
      s.textContent = "html { font-size: 200% !important; }";
      document.head.appendChild(s);
    };
    if (document.head) add();
    else document.addEventListener("DOMContentLoaded", add);
  });
}

/**
 * Sin scroll horizontal y sin texto que se salga por los lados. Vale que un texto se salga si lo recorta un contenedor más
 * estrecho que la página (truncado) o una tabla con su propio scroll; no vale esconderlo con overflow en la página entera.
 */
async function expectReflow(page: Page, where: string) {
  const r = await page.evaluate(() => {
    const W = document.documentElement.clientWidth;
    const out: string[] = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const el = n.parentElement;
      const t = (n.textContent ?? "").trim();
      if (!el || !t || el.closest("script, style, template, noscript, nextjs-portal")) continue;
      const box = el.getBoundingClientRect();
      if (box.width <= 1 || box.height <= 1) continue;
      const range = document.createRange();
      range.selectNodeContents(n);
      const tr = range.getBoundingClientRect();
      if (tr.width === 0 || tr.right <= 0) continue; // fuera de pantalla a propósito (p. ej., un «saltar al contenido»)
      if (tr.left >= -1 && tr.right <= W + 1) continue;
      let contained = false;
      for (let a: Element | null = el; a && a !== document.body; a = a.parentElement) {
        const ox = getComputedStyle(a).overflowX;
        if (ox === "visible") continue;
        const ar = a.getBoundingClientRect();
        const scrollsTable = (ox === "auto" || ox === "scroll") && a.querySelector("table") !== null;
        if ((scrollsTable || ar.width < 0.95 * W) && ar.left >= -1 && ar.right <= W + 1) {
          contained = true;
          break;
        }
      }
      if (!contained) out.push(`«${t.slice(0, 40)}» de ${tr.left.toFixed(0)} a ${tr.right.toFixed(0)} px`);
    }
    return {
      W,
      doc: document.documentElement.scrollWidth,
      body: document.body.scrollWidth,
      root: getComputedStyle(document.documentElement).fontSize,
      out,
    };
  });
  expect(r.doc, `${where}: scroll horizontal (scrollWidth ${r.doc} > ${r.W})`).toBeLessThanOrEqual(r.W);
  expect(r.body, `${where}: scroll horizontal en <body> (${r.body} > ${r.W})`).toBeLessThanOrEqual(r.W);
  expect(r.out, `${where}: texto fuera de la pantalla (ancho ${r.W}, raíz ${r.root})`).toEqual([]);
  return r;
}

/** La cifra de «Racha actual» (el texto de su <dd>) frente a las cajas de las otras pizarras de la misma <dl>. */
function streakOverlaps(dl: Locator) {
  return dl.evaluate((dl) => {
    const dds = [...dl.querySelectorAll("dd")];
    const range = document.createRange();
    range.selectNodeContents(dds[0]);
    const fig = range.getBoundingClientRect();
    const out: string[] = [];
    for (const dd of dds.slice(1)) {
      const boxes: Element[] = [dd];
      if (dd.previousElementSibling?.tagName === "DT") boxes.push(dd.previousElementSibling);
      if (dd.parentElement && dd.parentElement !== dl) boxes.push(dd.parentElement);
      for (const b of boxes) {
        const r = b.getBoundingClientRect();
        const ix = Math.min(fig.right, r.right) - Math.max(fig.left, r.left);
        const iy = Math.min(fig.bottom, r.bottom) - Math.max(fig.top, r.top);
        if (ix > 0.5 && iy > 0.5) out.push(`«${(dds[0].textContent ?? "").trim()}» se cruza con «${(b.textContent ?? "").trim().slice(0, 30)}» (${ix.toFixed(1)}×${iy.toFixed(1)} px)`);
      }
    }
    return { text: (dds[0].textContent ?? "").replace(/\s+/g, " ").trim(), right: fig.right, W: document.documentElement.clientWidth, out };
  });
}

/** Textos visibles (y campos) de menos de 12 px, con el tamaño que se pinta (en SVG, con la escala del viewBox). */
const smallTexts = (page: Page) =>
  page.evaluate(() => {
    const out: string[] = [];
    const sizeOf = (el: Element) => {
      let size = parseFloat(getComputedStyle(el).fontSize);
      if (el instanceof SVGGraphicsElement) {
        const m = el.getScreenCTM();
        if (m) size *= Math.hypot(m.a, m.b);
      }
      return size;
    };
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const el = n.parentElement;
      const t = (n.textContent ?? "").trim();
      if (!el || !t || el.closest("script, style, template, noscript, option, datalist, nextjs-portal")) continue;
      const box = el.getBoundingClientRect();
      if (box.width <= 1 || box.height <= 1 || el.getClientRects().length === 0) continue;
      if (getComputedStyle(el).visibility !== "visible") continue;
      const size = sizeOf(el);
      if (size < 11.95) out.push(`${size.toFixed(1)} px «${t.slice(0, 40)}»`);
    }
    for (const el of document.querySelectorAll("input:not([type=hidden]), select, textarea")) {
      const box = el.getBoundingClientRect();
      if (box.width <= 1 || box.height <= 1) continue;
      const size = sizeOf(el);
      if (size < 11.95) out.push(`${size.toFixed(1)} px campo «${el.getAttribute("aria-label") ?? el.id}»`);
    }
    return [...new Set(out)];
  });

// ---------------------------------------------------------------- Escenarios compartidos

/** Un hábito semanal (objetivo 1) con 12 semanas seguidas cumplidas (la en curso, con hoy) y nombre y descripción largos. */
async function seedTwelveWeeks(api: SupabaseClient, p: string, today: string) {
  const name = `${p}-`.padEnd(60, "x");
  const marks = Array.from({ length: 12 }, (_, k) => (k === 11 ? today : weekDays(today, k - 11, 1)[0]));
  const id = await insertHabit(api, { name, color: "violet", weekly_target: 1, description: "Una sesión larga a la semana, sin prisa, con calentamiento y estiramientos al final." }, marks);
  return { id, name };
}

/** Un hábito con series (ejercicios de 60 caracteres sin espacios, de hoy y de antes) y otro diario con días. */
async function seedRich(api: SupabaseClient, today = todayMadrid()) {
  const p = prefix();
  const twelve = await seedTwelveWeeks(api, p, today);
  const gymName = `${p}-gimnasio`;
  const gym = await insertHabit(api, { name: gymName, color: "orange", weekly_target: 3 }, [today, ago(today, 1), ago(today, 3)]);
  const long = `Extensióndetrícepsenpoleaaltaconcuerda`.padEnd(60, "x");
  await seedSets(api, gym, [
    { day: ago(today, 30), exercise: "Press banca", reps: 8, kg: 60, n: 3 },
    { day: ago(today, 10), exercise: long, reps: 1000, kg: 999.75 },
    { day: ago(today, 2), exercise: "Press banca", reps: 8, kg: 62.5, n: 2 },
    { day: today, exercise: long, reps: 1000, kg: 999.75, n: 2 },
    { day: today, exercise: "Press banca", reps: 8, kg: 62.5 },
  ], today);
  const dailyName = `${p}-diario`;
  await insertHabit(api, { name: dailyName, color: "green", description: "Leer 20 páginas" }, [today, ago(today, 1), ago(today, 2)]);
  return { p, twelve, gym: { id: gym, name: gymName }, dailyName };
}

// ================================================================ 1. Ficha: «Semanas cumplidas»

test.describe("«Semanas cumplidas» en la ficha (criterio 1)", () => {
  test("objetivo 3 con «Desde» a mitad de semana hace 6 semanas y la en curso sin cumplir: «Semanas cumplidas» «N de T» (T = semanas desde la de «Desde» hasta la pasada) y sin «Desde el inicio»", async ({ page, api }) => {
    const name = `${prefix()}-semanas`;
    const today = todayMadrid();
    const desde = addDays(mondayOf(today), -6 * 7 + 3); // jueves de la semana −6
    // Semana −6: jueves a sábado (3, cumplida); −5: 3; −4: 1; −3: 0; −2: 4; −1: 2. Esta semana: nada.
    const marks = [
      ...[0, 1, 2].map((i) => addDays(desde, i)),
      ...weekDays(today, -5, 3),
      ...weekDays(today, -4, 1),
      ...weekDays(today, -2, 4),
      ...weekDays(today, -1, 2),
    ];
    const expected = weeksMet(marks, desde, today, 3);
    expect(expected, "el oráculo: 3 cumplidas de las 6 semanas pasadas").toEqual({ met: 3, total: 6 });
    const id = await insertHabit(api, { name, weekly_target: 3 }, marks);
    await openHistory(page, id, name);
    const ficha = await readFicha(page);
    expect(ficha).toMatch(/Semanas cumplidas\s*3 de 6(?!\d)/);
    expect(ficha, "con objetivo < 7 no hay «Desde el inicio»").not.toMatch(/Desde el inicio/);
  });

  test("la semana en curso cuenta solo si ya está cumplida: con objetivo M = mín(3, día de la semana + 1) y M días esta semana, T suma 1 y N también; creado hace 3 semanas sin días antes", async ({ page, api }) => {
    const p = prefix();
    const today = todayMadrid();
    const target = Math.min(3, weekday(today) + 1);
    const created = addDays(mondayOf(today), -21); // lunes de la semana −3
    const past = [...weekDays(today, -3, target), ...weekDays(today, -1, target)];
    const doneNow = [...past, ...weekDays(today, 0, target)];
    const notYet = [...past, ...weekDays(today, 0, target - 1)];
    const a = weeksMet(doneNow, created, today, target);
    const b = weeksMet(notYet, created, today, target);
    expect([a, b], "oráculo: 3 de 4 con la en curso cumplida; 2 de 3 sin cumplir").toEqual([{ met: 3, total: 4 }, { met: 2, total: 3 }]);
    const ida = await insertHabit(api, { name: `${p}-cumplida`, weekly_target: target, created_at: `${created}T12:00:00Z` }, doneNow);
    const idb = await insertHabit(api, { name: `${p}-encurso`, weekly_target: target, created_at: `${created}T12:00:00Z` }, notYet);
    await openHistory(page, ida, `${p}-cumplida`);
    expect(await readFicha(page)).toMatch(/Semanas cumplidas\s*3 de 4(?!\d)/);
    await openHistory(page, idb, `${p}-encurso`);
    expect(await readFicha(page)).toMatch(/Semanas cumplidas\s*2 de 3(?!\d)/);
  });

  test("con objetivo 7, «Desde el inicio» (%) como hasta ahora y sin «Semanas cumplidas»", async ({ page, api }) => {
    const name = `${prefix()}-diario`;
    const today = todayMadrid();
    const id = await insertHabit(api, { name }, [ago(today, 9), ago(today, 1), today]);
    await openHistory(page, id, name);
    const ficha = await readFicha(page);
    expect(ficha).toMatch(new RegExp(`Desde el inicio\\s*(${rounded((3 / 10) * 100).join("|")})\\s*%`));
    expect(ficha).not.toMatch(/Semanas cumplidas/);
  });
});

// ================================================================ 2. Constancia contra el objetivo

test.describe("«Constancia» con objetivo semanal (criterio 2)", () => {
  test("objetivo 3: «Por meses» = mín(100, días del mes / (3 × días contados / 7)), solo desde «Desde» y hasta hoy; «Por día de la semana» = reparto de los días marcados (suma ~100) con «dónde cumples»; ningún resumen dice «peor»", async ({ page, api }) => {
    const name = `${prefix()}-objetivo`;
    const today = todayMadrid();
    const desde = ago(today, 50);
    // Las 3 últimas semanas, 5 de cada 7 días (por encima del objetivo: el mes topa en 100); antes, 1 de cada 4.
    const marks = Array.from({ length: 51 }, (_, i) => i)
      .filter((i) => (i < 21 ? i % 7 < 5 : i % 4 === 0))
      .map((i) => ago(today, i));
    const id = await insertHabit(api, { name, weekly_target: 3, created_at: `${desde}T12:00:00Z` }, marks);
    const on = new Set(marks);
    await openHistory(page, id, name);
    await expect(h2(page, "Constancia")).toBeVisible();

    await expect(byMonth(page)).toHaveAccessibleName(/^Por meses: .*\d\s?%/);
    await expect(byMonth(page), "el resumen de «Por meses» no dice «peor» con objetivo < 7").not.toHaveAccessibleName(/peor/i);
    await expect(byWeekday(page)).toHaveAccessibleName(/^Por día de la semana: dónde cumples: .*\d\s?%/);
    await expect(byWeekday(page), "«Por día de la semana» no dice «peor»").not.toHaveAccessibleName(/peor/i);

    await expect(summaries(page)).toHaveCount(2);
    await openAllData(page);
    const months = constancyMonths(desde, today);
    const monthRows = await tableRows(page, "Mes");
    expect(monthRows, `una fila por mes desde el de «Desde» (${months.join(", ")})`).toHaveLength(months.length);
    for (const month of months) {
      const from = `${month}-01` < desde ? desde : `${month}-01`;
      const to = lastDayOf(month) > today ? today : lastDayOf(month);
      let done = 0;
      for (let d = from; d <= to; d = addDays(d, 1)) if (on.has(d)) done++;
      const want = rounded((done * 700) / (3 * daysBetween(from, to)));
      const row = monthRows.find(([m]) => new RegExp(`^${monthName(month)}( de)? ${month.slice(0, 4)}$`, "i").test(m));
      expect(row, `la fila de ${monthName(month)} (filas: ${JSON.stringify(monthRows)})`).toBeDefined();
      expect(row![1], `% de ${month}: ${done} días en ${daysBetween(from, to)} contados`).toMatch(new RegExp(`^(${want.join("|")})\\s?%?$`));
    }

    const names = [["L", "lunes"], ["M", "martes"], ["X", "miércoles"], ["J", "jueves"], ["V", "viernes"], ["S", "sábado"], ["D", "domingo"]];
    const counts = names.map(() => 0);
    for (const d of on) if (d >= desde && d <= today) counts[weekday(d)]++;
    const total = counts.reduce((a, b) => a + b, 0);
    const weekdayRows = await tableRows(page, "Día");
    expect(weekdayRows, "7 filas, de lunes a domingo").toHaveLength(7);
    let sum = 0;
    for (const [i, [letter, full]] of names.entries()) {
      const row = weekdayRows.find(([d]) => new RegExp(`^(${letter}|${full})$`, "i").test(d));
      expect(row, `la fila de ${full} (filas: ${JSON.stringify(weekdayRows)})`).toBeDefined();
      expect(row![1], `${full}: ${counts[i]} de ${total} días marcados`).toMatch(new RegExp(`^(${rounded((100 * counts[i]) / total).join("|")})\\s?%?$`));
      sum += parseInt(row![1], 10);
    }
    expect(sum, "los 7 suman ~100").toBeGreaterThanOrEqual(97);
    expect(sum, "los 7 suman ~100").toBeLessThanOrEqual(103);
  });

  test("con objetivo 7 los resúmenes siguen como hasta ahora: «Por meses: mejor mes …» y «Por día de la semana» sin «dónde cumples»", async ({ page, api }) => {
    const name = `${prefix()}-siete`;
    const today = todayMadrid();
    const id = await insertHabit(api, { name }, [today, ago(today, 1), ago(today, 3)]);
    await openHistory(page, id, name);
    await expect(byMonth(page)).toHaveAccessibleName(/^Por meses: mejor mes /i);
    await expect(byWeekday(page)).not.toHaveAccessibleName(/dónde cumples/);
  });
});

// ================================================================ 3. «Semana cumplida»

test.describe("«Semana cumplida» (criterio 3)", () => {
  test("objetivo M < 7 con la semana en curso cumplida: la tarjeta dice «M de M esta semana · Semana cumplida» y la pizarra «Esta semana» del historial añade «Semana cumplida»; sin cumplir y con objetivo 7, nada", async ({ page, api }) => {
    const p = prefix();
    const today = todayMadrid();
    const target = Math.min(3, weekday(today) + 1);
    const done = `${p}-cumplida`;
    const doneId = await insertHabit(api, { name: done, weekly_target: target }, weekDays(today, 0, target));
    const open = `${p}-abierta`;
    const openMarks = weekDays(today, 0, 5);
    const openId = await insertHabit(api, { name: open, weekly_target: 6 }, openMarks);
    const daily = `${p}-diario`;
    await insertHabit(api, { name: daily }, weekDays(today, 0, 7));

    await openApp(page);
    await expect.poll(() => cardText(page, done)).toMatch(new RegExp(`${target} de ${target} esta semana\\s*·\\s*${DONE}`));
    await expect.poll(() => cardText(page, open)).toMatch(new RegExp(`${openMarks.length} de 6 esta semana`));
    expect(await cardText(page, open), "sin cumplir, sin «Semana cumplida»").not.toContain(DONE);
    expect(await cardText(page, daily), "objetivo 7, sin «Semana cumplida»").not.toContain(DONE);

    await openHistory(page, doneId, done);
    await expect(boardsDl(page).getByText(DONE), "«Semana cumplida» visible en la pizarra «Esta semana»").toBeVisible();
    const pairs = (await statsIn(page.locator("body"))).find((dl) => dl.some(([dt]) => dt === "Racha actual")) ?? [];
    const week = pairs.find(([dt]) => dt === "Esta semana");
    expect(week?.[1].replace(/\s*\/\s*/g, "/"), "«Esta semana» sigue con «M/M»").toMatch(new RegExp(`^${target}/${target}`));

    await openHistory(page, openId, open);
    await expect(page.getByText(DONE), "sin cumplir, el historial no dice «Semana cumplida»").toHaveCount(0);
  });
});

// ================================================================ 4. «Nuevo récord» al borrar

test.describe("«Nuevo récord» al borrar (criterio 4)", () => {
  test("borrar la serie del aviso lo quita y «Récords» vuelve a la anterior (primero la de hoy, luego la de hace 7 días)", async ({ page, api }) => {
    const name = `${prefix()}-borrar-record`;
    const today = todayMadrid();
    const id = await insertHabit(api, { name });
    await seedSets(api, id, [{ day: ago(today, 7), exercise: "Press banca", reps: 8, kg: 60 }], today);
    await openSets(page, id, name);
    const settle = trackActions(page);
    const peso = () => recordValue(page, "Peso máximo");

    await fillForm(page, { exercise: "Press banca", sets: "1", reps: "8", kg: "62,5" });
    await apuntar(page).click();
    await expect(recordStatus(page, new RegExp(`Nuevo récord de peso máximo en Press banca: ${N(62.5)}\\s*kg`))).toBeVisible();
    await saved(api, id, 2, settle);
    await fillForm(page, { reps: "8", kg: "65" });
    await apuntar(page).click();
    await expect(recordStatus(page, new RegExp(`Nuevo récord de peso máximo en Press banca: ${N(65)}\\s*kg`))).toBeVisible();
    await expect.poll(peso).toMatch(new RegExp(`${N(65)}\\s*kg\\s*×\\s*${N(8)}`));

    await deleteSet(page, 8, 65, "Press banca").click();
    await expect.poll(async () => (await setsOf(api, id)).length).toBe(2);
    await expect(page.getByText(/Nuevo récord/), "el aviso desaparece").toHaveCount(0);
    await expect.poll(peso, { message: "vuelve el récord de 62,5 (hoy)" }).toMatch(new RegExp(`${N(62.5)}\\s*kg\\s*×\\s*${N(8)}.*${dateRx(today)}|${dateRx(today)}.*${N(62.5)}`));

    await deleteSet(page, 8, 62.5, "Press banca").click();
    await expect.poll(async () => (await setsOf(api, id)).length).toBe(1);
    await expect.poll(peso, { message: "vuelve el récord de hace 7 días" }).toMatch(new RegExp(`${N(60)}\\s*kg\\s*×\\s*${N(8)}.*${dateRx(ago(today, 7))}|${dateRx(ago(today, 7))}.*${N(60)}`));
    expect(await recordValue(page, "1RM estimado"), "1RM de 60 × 8 (Epley: 76)").toMatch(new RegExp(`${N(76)}\\s*kg`));
    expect(await recordValue(page, "Mejor volumen")).toMatch(new RegExp(`${N(480)}\\s*kg`));
    expect(await recordValue(page, "Más repeticiones")).toMatch(new RegExp(N(8)));
    await expect(page.getByText(/Nuevo récord/)).toHaveCount(0);
  });
});

// ================================================================ 5. Peso dudoso

test.describe("peso dudoso (criterio 5)", () => {
  test("más de 1,5 × el máximo anterior: no se guarda y role=alert «¿<kg> kg? Tu máximo en <ejercicio> es <máx> kg.»; «Corregir» cierra, no guarda y lleva el foco a «Kg»; «Apuntar igualmente» guarda todas las series (una sola vez) con su aviso de récord y sin marcar el día", async ({ page, api }) => {
    const name = `${prefix()}-dudoso`;
    const today = todayMadrid();
    const id = await insertHabit(api, { name });
    await seedSets(api, id, [{ day: ago(today, 5), exercise: "Press banca", reps: 8, kg: 60, n: 2 }], today);
    await openSets(page, id, name);

    await fillForm(page, { exercise: "Press banca", sets: "2", reps: "5", kg: "100" });
    await apuntar(page).click();
    await expect(doubt(page)).toBeVisible();
    await expect(doubt(page)).toHaveText(doubtRx(100, "Press banca", 60));
    await expect(anyway(page)).toBeVisible();
    await expect(correct(page)).toBeVisible();
    await expectStill(api, id, 2, "el aviso no guarda todavía");

    await correct(page).click();
    await expect(doubt(page), "«Corregir» cierra el aviso").toHaveCount(0);
    await expect.poll(() => isFocused(field(page, "Kg")), { message: "«Corregir» lleva el foco a «Kg»" }).toBe(true);
    await expectStill(api, id, 2, "«Corregir» no guarda");

    await fillForm(page, { kg: "100" });
    await apuntar(page).click();
    await expect(doubt(page)).toBeVisible();
    const settle = trackActions(page);
    await anyway(page).click();
    await expect.poll(async () => (await setsOf(api, id)).length).toBe(4);
    await settle();
    expect(await setsOf(api, id), "una sola vez").toHaveLength(4);
    expect((await setsOf(api, id)).slice(2), "las 2 series de 100 kg, hoy").toEqual(Array.from({ length: 2 }, () => ({ exercise: "Press banca", reps: 5, kg: 100, day: today })));
    await expect(doubt(page)).toHaveCount(0);
    await expect(recordStatus(page, new RegExp(`Nuevo récord de peso máximo en Press banca: ${N(100)}\\s*kg`)), "sigue el flujo normal: aviso de récord").toBeVisible();
    expect(await marked(api, id), "apuntar no marca el día").toEqual([]);
  });

  test("el límite es estricto y cuenta las series de hoy: con máximo 62,5, 93,75 kg se guarda sin aviso y 93,76 avisa «¿93,76 kg? … es 62,5 kg.»; tras apuntar 40 en un ejercicio nuevo (sin aviso), 70 avisa con «es 40 kg»", async ({ page, api }) => {
    const name = `${prefix()}-limite`;
    const today = todayMadrid();
    const id = await insertHabit(api, { name });
    await seedSets(api, id, [{ day: ago(today, 3), exercise: "Press banca", reps: 8, kg: 62.5 }], today);
    await openSets(page, id, name);
    const settle = trackActions(page);

    await fillForm(page, { exercise: "Press banca", sets: "1", reps: "1", kg: "93,75" });
    await apuntar(page).click();
    await saved(api, id, 2, settle, "1,5 × 62,5 justo: se guarda");
    await expect(doubt(page)).toHaveCount(0);

    // Ahora el máximo es 93,75: 1,5× = 140,625. Otro ejercicio para el caso límite.
    await fillForm(page, { exercise: "Remo", sets: "1", reps: "10", kg: "40" });
    await apuntar(page).click();
    await saved(api, id, 3, settle, "primera serie de Remo: sin aviso");
    await expect(doubt(page)).toHaveCount(0);
    await fillForm(page, { exercise: "Remo", reps: "10", kg: "70" });
    await apuntar(page).click();
    await expect(doubt(page)).toHaveText(doubtRx(70, "Remo", 40));
    await expectStill(api, id, 3, "70 > 1,5 × 40: no se guarda todavía");
    await correct(page).click();

    const second = `${prefix()}-limite-decimales`;
    const id2 = await insertHabit(api, { name: second });
    await seedSets(api, id2, [{ day: ago(today, 3), exercise: "Press banca", reps: 8, kg: 62.5 }], today);
    await openSets(page, id2, second);
    await fillForm(page, { exercise: "Press banca", sets: "1", reps: "1", kg: "93,76" });
    await apuntar(page).click();
    await expect(doubt(page)).toHaveText(doubtRx(93.76, "Press banca", 62.5));
    await expectStill(api, id2, 1, "93,76 > 93,75: no se guarda todavía");
  });

  test("sin series anteriores con peso no hay aviso: un ejercicio solo a peso corporal (0 kg) acepta 20 kg y uno nuevo acepta 300 kg", async ({ page, api }) => {
    const name = `${prefix()}-sin-peso`;
    const today = todayMadrid();
    const id = await insertHabit(api, { name });
    await seedSets(api, id, [{ day: ago(today, 2), exercise: "Dominadas", reps: 10, kg: 0, n: 3 }], today);
    await openSets(page, id, name);
    const settle = trackActions(page);
    await fillForm(page, { exercise: "Dominadas", sets: "1", reps: "6", kg: "20" });
    await apuntar(page).click();
    await saved(api, id, 4, settle);
    await expect(doubt(page)).toHaveCount(0);
    await fillForm(page, { exercise: "Peso muerto", sets: "1", reps: "3", kg: "300" });
    await apuntar(page).click();
    await expect.poll(async () => (await setsOf(api, id)).length).toBe(5);
    await expect(doubt(page)).toHaveCount(0);
  });
});

// ================================================================ 6. Reflow

test.describe("reflow (criterio 6)", () => {
  for (const mode of [
    { what: "320×640", width: 320, height: 640, big: false },
    { what: "375×812 con el texto al 200 %", width: 375, height: 812, big: true },
  ]) {
    test(`${mode.what}: sin scroll horizontal ni texto fuera en /app, el historial (con series, con «Ver datos» y «Editar» abiertos), /login y /registro`, async ({ page, api, browser, baseURL }) => {
      const { twelve, gym } = await seedRich(api);
      await page.setViewportSize({ width: mode.width, height: mode.height });
      if (mode.big) await doubleText(page);
      const check = async (where: string) => {
        const r = await expectReflow(page, `${mode.what} · ${where}`);
        if (mode.big) expect(r.root, "el texto está al 200 % (raíz de 32 px)").toBe("32px");
      };

      await openApp(page);
      await expect(item(page, twelve.name)).toBeVisible();
      await check("/app");

      await openHistory(page, gym.id, gym.name);
      await expect(h2(page, SETS)).toBeVisible();
      await check("historial");
      expect(await openAllData(page), "«Ver datos» de la progresión y de la constancia").toBe(3);
      await check("historial con «Ver datos» abiertos");
      await button(page, "Editar").click();
      await expect(field(page, "Descripción (opcional)")).toBeVisible();
      await check("historial con «Ver datos» y «Editar» abiertos");

      await openHistory(page, twelve.id, twelve.name);
      await check("historial sin series");

      // T44-r1 (corrección de un test propio, DISCREPANCIA 1 de Develop): sin storageState vacío el contexto heredaba la
      // sesión de la cuenta de T44 por el fixture, y el proxy mandaba /login y /registro a /app.
      const guest = await browser.newContext({
        baseURL,
        timezoneId: MADRID,
        viewport: { width: mode.width, height: mode.height },
        storageState: { cookies: [], origins: [] },
      });
      const anon = await guest.newPage();
      if (mode.big) await doubleText(anon);
      for (const path of ["/login", "/registro"]) {
        await anon.goto(path);
        await expect(anon.getByLabel("Email", { exact: true })).toBeVisible();
        const r = await expectReflow(anon, `${mode.what} · ${path}`);
        if (mode.big) expect(r.root).toBe("32px");
      }
      await guest.close();
    });
  }

  for (const width of [320, 375]) {
    test(`a ${width} px la cifra «12 semanas» de «Racha actual» no se cruza con las otras pizarras, en la tarjeta y en el historial`, async ({ page, api }) => {
      const today = todayMadrid();
      const { id, name } = await seedTwelveWeeks(api, prefix(), today);
      await page.setViewportSize({ width, height: 812 });
      await openApp(page);
      for (const [where, dl] of [["tarjeta", item(page, name).locator("dl")], ["historial", boardsDl(page)]] as const) {
        if (where === "historial") await openHistory(page, id, name);
        await expect(dl).toHaveCount(1);
        await dl.scrollIntoViewIfNeeded();
        const r = await streakOverlaps(dl);
        expect(r.text, `${where}: la racha`).toMatch(/^12\s*semanas$/);
        expect(r.out, `${where} a ${width} px`).toEqual([]);
        expect(r.right, `${where}: la cifra cabe en la pantalla`).toBeLessThanOrEqual(r.W + 1);
      }
    });
  }
});

// ================================================================ 7. Atajo y precarga

test.describe("atajo «Apuntar series» y precarga (criterio 7)", () => {
  test("con series, la cabecera (antes de las pizarras) tiene el enlace «Apuntar series» (≥ 44 px) a un ancla de «Series de hoy»; al pulsarlo, la sección se ve y el foco queda en «Ejercicio»", async ({ page, api }) => {
    const name = `${prefix()}-atajo`;
    const today = todayMadrid();
    const id = await insertHabit(api, { name });
    await seedSets(api, id, [{ day: ago(today, 4), exercise: "Remo", reps: 10, kg: 40 }], today);
    await openSets(page, id, name);
    const link = shortcut(page);
    await expect(link).toHaveCount(1);
    expect((await rectOf(link)).bottom, "el enlace va en la cabecera, antes de las pizarras").toBeLessThanOrEqual((await rectOf(boardsDl(page))).top + 1);
    const href = (await link.getAttribute("href")) ?? "";
    expect(href, "un ancla").toMatch(/^#.+/);
    const target = await page.evaluate(
      ({ id, title }) => {
        const el = document.getElementById(decodeURIComponent(id));
        if (!el) return "no existe";
        const h = [...document.querySelectorAll("h2")].find((x) => (x.textContent ?? "").trim() === title);
        const input = [...document.querySelectorAll("label")].find((l) => (l.textContent ?? "").trim() === "Ejercicio")?.control;
        return (h && (el === h || el.contains(h))) || (input && (el === input || el.contains(input))) ? "ok" : "no es la sección";
      },
      { id: href.slice(1), title: SETS },
    );
    expect(target, `el destino de ${href}`).toBe("ok");
    await expectBig(link, "Apuntar series (enlace)");

    await page.evaluate(() => window.scrollTo(0, 0));
    await link.click();
    await expect.poll(() => isFocused(field(page, "Ejercicio")), { message: "el foco queda en «Ejercicio»" }).toBe(true);
    await expect(h2(page, SETS)).toBeInViewport();
  });

  test("«Ejercicio» precargado con el de la última serie de HOY (vacío sin series hoy); al apuntar, «Ejercicio de la gráfica» y «Récords» pasan a ese ejercicio, y al recargar se precarga el último apuntado", async ({ page, api }) => {
    const p = prefix();
    const today = todayMadrid();
    const todayName = `${p}-hoy`;
    const withToday = await insertHabit(api, { name: todayName });
    await seedSets(api, withToday, [
      { day: ago(today, 2), exercise: "Sentadilla", reps: 5, kg: 80 },
      { day: today, exercise: "Press banca", reps: 8, kg: 60 },
      { day: today, exercise: "Remo", reps: 10, kg: 40 },
    ], today);
    await openSets(page, withToday, todayName);
    await expect(field(page, "Ejercicio"), "la última serie de hoy es de Remo").toHaveValue("Remo");

    const pastName = `${p}-ayer`;
    const past = await insertHabit(api, { name: pastName });
    await seedSets(api, past, [
      { day: ago(today, 9), exercise: "Press banca", reps: 8, kg: 60 },
      { day: ago(today, 1), exercise: "Remo", reps: 10, kg: 45 },
    ], today);
    await openSets(page, past, pastName);
    const settle = trackActions(page);
    await expect(field(page, "Ejercicio"), "sin series hoy, vacío").toHaveValue("");
    expect(await selectedLabel(page), "la gráfica empieza en el de la serie más reciente").toBe("Remo");

    await fillForm(page, { exercise: "Press banca", sets: "1", reps: "6", kg: "62,5" });
    await apuntar(page).click();
    await expect.poll(() => selectedLabel(page), { message: "«Ejercicio de la gráfica» pasa a Press banca" }).toBe("Press banca");
    await expect(chart(page)).toHaveAccessibleName(/^Progresión de Press banca:/);
    await expect.poll(() => recordValue(page, "Peso máximo"), { message: "«Récords» de Press banca" }).toMatch(new RegExp(`${N(62.5)}\\s*kg\\s*×\\s*${N(6)}`));
    await saved(api, past, 3, settle);

    await fillForm(page, { exercise: "Zancadas", sets: "1", reps: "12", kg: "20" });
    await apuntar(page).click();
    await expect.poll(() => selectedLabel(page), { message: "y a un ejercicio nuevo" }).toBe("Zancadas");
    await expect(chart(page)).toHaveAccessibleName(/^Progresión de Zancadas:/);
    await expect.poll(() => recordValue(page, "Peso máximo")).toMatch(new RegExp(`${N(20)}\\s*kg\\s*×\\s*${N(12)}`));

    await page.reload();
    await expect(field(page, "Ejercicio"), "al recargar, el último apuntado hoy").toHaveValue("Zancadas");
  });
});

// ================================================================ 8. Constancia desde «Desde»

test.describe("constancia desde «Desde» (criterio 8)", () => {
  test("«Por meses» solo tabula los meses desde el de «Desde» (sin «—»): 1 fila si se creó este mes, las que tocan si se creó hace 40 días y 12 si hace 400", async ({ page, api }) => {
    const p = prefix();
    const today = todayMadrid();
    for (const [n, created] of [["nuevo", null], ["40", ago(today, 40)], ["400", ago(today, 400)]] as const) {
      const name = `${p}-${n}`;
      const id = await insertHabit(api, { name, ...(created ? { created_at: `${created}T12:00:00Z` } : {}) }, [today]);
      const months = constancyMonths(created ?? today, today);
      await openHistory(page, id, name);
      await expect(summaries(page)).toHaveCount(2);
      await summaries(page).first().click();
      const rows = await tableRows(page, "Mes");
      expect(rows, `«${n}»: ${months.length} meses (${months.join(", ")})`).toHaveLength(months.length);
      for (const [month, value] of rows) expect(value, `«${n}» ${month}: con dato`).toMatch(/\d/);
    }
  });
});

// ================================================================ 9. Tamaños

test.describe("tamaños (criterio 9)", () => {
  for (const width of [1280, 375]) {
    test(`a ${width} px ningún texto visible de /app ni del historial (con y sin series, «Ver datos» y «Editar» abiertos, «Semana cumplida») mide menos de 12 px`, async ({ page, api }) => {
      const { twelve, gym } = await seedRich(api);
      await page.setViewportSize({ width, height: 900 });
      await openApp(page);
      await expect(item(page, twelve.name)).toBeVisible();
      expect(await smallTexts(page), "/app").toEqual([]);

      await openHistory(page, gym.id, gym.name);
      await expect(h2(page, SETS)).toBeVisible();
      await openAllData(page);
      expect(await smallTexts(page), "historial con series y «Ver datos»").toEqual([]);
      await button(page, "Editar").click();
      await expect(field(page, "Descripción (opcional)")).toBeVisible();
      expect(await smallTexts(page), "historial con «Editar»").toEqual([]);

      await openHistory(page, twelve.id, twelve.name);
      await openAllData(page);
      expect(await smallTexts(page), "historial sin series, con «Semana cumplida»").toEqual([]);
    });
  }
});

// ================================================================ 10. Calidad y fronteras

test.describe("calidad (criterio 10)", () => {
  async function seedDoubt(api: SupabaseClient) {
    const name = `${prefix()}-calidad`;
    const today = todayMadrid();
    const id = await insertHabit(api, { name, color: "orange" });
    await seedSets(api, id, [{ day: ago(today, 5), exercise: "Press banca", reps: 8, kg: 60, n: 2 }], today);
    return { id, name };
  }

  test("D-11: axe sin serious ni critical con el aviso de peso dudoso y con «Semana cumplida» (/app e historial)", async ({ page, api }) => {
    const { id, name } = await seedDoubt(api);
    const today = todayMadrid();
    const twelve = await seedTwelveWeeks(api, prefix(), today);
    await openSets(page, id, name);
    await fillForm(page, { exercise: "Press banca", sets: "1", reps: "5", kg: "100" });
    await apuntar(page).click();
    await expect(doubt(page)).toBeVisible();
    await test.step("aviso de peso dudoso", () => expectNoSeriousA11yViolations(page));
    await openApp(page);
    await expect(item(page, twelve.name).getByText(DONE)).toBeVisible();
    await test.step("/app con «Semana cumplida»", () => expectNoSeriousA11yViolations(page));
    await openHistory(page, twelve.id, twelve.name);
    await expect(boardsDl(page).getByText(DONE)).toBeVisible();
    await test.step("historial con «Semana cumplida»", () => expectNoSeriousA11yViolations(page));
  });

  test("D-11: solo con teclado (foco visible): «Apuntar series» con Enter → «Ejercicio»; apuntar 100 kg → aviso; «Corregir» con Enter → foco en «Kg»; 62,5 se apunta; 100 otra vez → «Apuntar igualmente» con Espacio guarda", async ({ page, api }) => {
    const { id, name } = await seedDoubt(api);
    await openSets(page, id, name);
    const settle = trackActions(page);
    await tabUntil(page, shortcut(page));
    await page.keyboard.press("Enter");
    await expect.poll(() => isFocused(field(page, "Ejercicio"))).toBe(true);
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type("Press banca");
    await tabUntil(page, field(page, "Repeticiones"));
    await page.keyboard.type("5");
    await tabUntil(page, field(page, "Kg"));
    await page.keyboard.type("100");
    await tabUntil(page, apuntar(page));
    await page.keyboard.press("Enter");
    await expect(doubt(page)).toBeVisible();

    await tabUntil(page, correct(page));
    await page.keyboard.press("Enter");
    await expect(doubt(page)).toHaveCount(0);
    await expect.poll(() => isFocused(field(page, "Kg"))).toBe(true);
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type("62,5");
    await tabUntil(page, apuntar(page));
    await page.keyboard.press("Enter");
    await saved(api, id, 3, settle);

    await tabUntil(page, field(page, "Kg"));
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type("100");
    await tabUntil(page, apuntar(page));
    await page.keyboard.press("Enter");
    await expect(doubt(page)).toHaveText(doubtRx(100, "Press banca", 62.5));
    await tabUntil(page, anyway(page));
    await page.keyboard.press("Space");
    await expect.poll(async () => (await setsOf(api, id)).length).toBe(4);
    expect((await setsOf(api, id)).at(-1)?.kg).toBe(100);
  });

  test("D-12, textos y color: «Apuntar series», «Apuntar igualmente» y «Corregir» ≥ 44×44 a 375 px; nada en inglés; sin rojo de esprínter en el aviso ni en «Semana cumplida»; con prefers-reduced-motion solo fundidos", async ({ page, api }) => {
    const { id, name } = await seedDoubt(api);
    const twelve = await seedTwelveWeeks(api, prefix(), todayMadrid());
    const english = /\b(anyway|Fix|Correct|Edit|Undo|Your max|max(imum)?|Week (done|completed|met)|Weeks (done|completed|met)|Completed|Since start|where|Log (sets|anyway)|Add sets|Warning)\b/i;
    await page.setViewportSize({ width: 375, height: 812 });
    await page.emulateMedia({ reducedMotion: "reduce" });

    await openSets(page, id, name);
    await expectBig(shortcut(page), "Apuntar series (enlace)");
    await fillForm(page, { exercise: "Press banca", sets: "1", reps: "5", kg: "100" });
    await apuntar(page).click();
    await expect(doubt(page)).toBeVisible();
    await expectBig(anyway(page), "Apuntar igualmente");
    await expectBig(correct(page), "Corregir");
    expect(clean(await page.locator("main").innerText()), "texto con el aviso").not.toMatch(english);
    expect(await moving(page, ""), "reduce: con el aviso").toEqual([]);
    await doubt(page).scrollIntoViewIfNeeded();
    const boxes = [await rectOf(doubt(page)), await rectOf(anyway(page)), await rectOf(correct(page))];
    for (const [i, rows] of (await regions(page, boxes)).entries()) {
      expect(rows.flat().filter((px) => near(px, PALETTE.esprinter, 12)).length, `rojo de esprínter en ${["el aviso", "«Apuntar igualmente»", "«Corregir»"][i]}`).toBe(0);
    }

    await openApp(page);
    const cardDone = item(page, twelve.name).getByText(DONE);
    await expect(cardDone).toBeVisible();
    expect(clean(await page.locator("main").innerText()), "/app con «Semana cumplida»").not.toMatch(english);
    expect(await moving(page, ""), "reduce: /app con «Semana cumplida»").toEqual([]);
    await openHistory(page, twelve.id, twelve.name);
    const boardDone = boardsDl(page).getByText(DONE);
    await expect(boardDone).toBeVisible();
    await boardDone.scrollIntoViewIfNeeded();
    const [done] = await regions(page, [await rectOf(boardDone)]);
    expect(done.flat().filter((px) => near(px, PALETTE.esprinter, 12)).length, "rojo de esprínter en «Semana cumplida» (historial)").toBe(0);
    expect(clean(await page.locator("main").innerText()), "historial").not.toMatch(english);
    const labels = await page.locator("[aria-label]").evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")).join(" | "));
    expect(labels, "nombres accesibles").not.toMatch(english);
    expect(await moving(page, ""), "reduce: historial con «Semana cumplida»").toEqual([]);
    await openApp(page);
    await item(page, twelve.name).getByText(DONE).scrollIntoViewIfNeeded();
    const [cardPx] = await regions(page, [await rectOf(item(page, twelve.name).getByText(DONE))]);
    expect(cardPx.flat().filter((px) => near(px, PALETTE.esprinter, 12)).length, "rojo de esprínter en «Semana cumplida» (tarjeta)").toBe(0);
  });

  test("apuntar series (también con «Apuntar igualmente») sigue sin marcar el día", async ({ page, api }) => {
    const { id, name } = await seedDoubt(api);
    await openSets(page, id, name);
    const settle = trackActions(page);
    await fillForm(page, { exercise: "Press banca", sets: "1", reps: "5", kg: "62,5" });
    await apuntar(page).click();
    await saved(api, id, 3, settle);
    await fillForm(page, { kg: "200" });
    await apuntar(page).click();
    await anyway(page).click();
    await expect.poll(async () => (await setsOf(api, id)).length).toBe(4);
    await page.reload();
    expect(await marked(api, id), "ningún día marcado").toEqual([]);
  });

  // Fronteras de la regla semanal en zonas lejanas: el «hoy» y las semanas (lunes a domingo) son los de la zona del navegador.
  for (const zone of ["Pacific/Kiritimati", "America/Los_Angeles"]) {
    test.describe(`navegador en ${zone}`, () => {
      test.use({ timezoneId: zone });
      test(`semanas de lunes a domingo con el «hoy» de ${zone}: objetivo 1 con hoy → «Semana cumplida»; objetivo 2 con el domingo pasado y hoy → «1 de 2», sin cumplir; ficha «2 de 3»`, async ({ page, api, context, baseURL }) => {
        await context.addCookies([{ name: "tz", value: zone, url: baseURL! }]);
        const p = prefix();
        const today = dayAt(zone, new Date());
        const monday = mondayOf(today);
        const one = `${p}-uno`;
        const oneMarks = [addDays(monday, -14), today]; // semana −2 cumplida, −1 sin nada, esta cumplida
        expect(weeksMet(oneMarks, addDays(monday, -14), today, 1)).toEqual({ met: 2, total: 3 });
        const oneId = await insertHabit(api, { name: one, weekly_target: 1 }, oneMarks);
        const two = `${p}-dos`;
        await insertHabit(api, { name: two, weekly_target: 2 }, [addDays(monday, -1), today]);

        await openApp(page);
        await expect(page.getByRole("button", { name: `Hoy: ${one}`, exact: true }), "«Hoy» es el de la zona").toHaveAttribute("data-day", today);
        await expect.poll(() => cardText(page, one)).toMatch(new RegExp(`1 de 1 esta semana\\s*·\\s*${DONE}`));
        await expect.poll(() => cardText(page, two)).toMatch(/1 de 2 esta semana/);
        expect(await cardText(page, two), "el domingo pasado es de la semana anterior").not.toContain(DONE);

        await openHistory(page, oneId, one);
        expect(await readFicha(page)).toMatch(/Semanas cumplidas\s*2 de 3(?!\d)/);
      });
    });
  }
});

// ================================================================ Arbitraje del Orquestador (huecos del modo 1)
// Añadido tras el arbitraje de T44: lamas en dos filas antes que por debajo de 44 px (1), «Primera semana en curso» (2), sin
// atajo en hábitos sin series (3), peso dudoso sin distinguir mayúsculas (4), el aviso de récord se queda si se borra otra
// serie (5) y los heredados como criterios 11-14.

test.describe("arbitraje: huecos del modo 1", () => {
  for (const mode of [
    { what: "320×640", width: 320, height: 640, big: false },
    { what: "375×812 con el texto al 200 %", width: 375, height: 812, big: true },
  ]) {
    test(`hueco 1, ${mode.what}: las 7 lamas de la tarjeta miden ≥ 44×44 y caben (en dos filas si hace falta), sin scroll horizontal`, async ({ page, api }) => {
      const today = todayMadrid();
      const name = `${prefix()}-lamas`;
      await insertHabit(api, { name }, [today, ago(today, 1), ago(today, 2)]);
      await page.setViewportSize({ width: mode.width, height: mode.height });
      if (mode.big) await doubleText(page);
      await openApp(page);
      const days = item(page, name).locator("button[data-day]");
      await expect(days).toHaveCount(7);
      for (let i = 0; i < 7; i++) {
        const box = await days.nth(i).boundingBox();
        expect(box, `lama ${i + 1} visible`).not.toBeNull();
        expect(box!.width, `ancho de la lama ${i + 1}`).toBeGreaterThanOrEqual(44);
        expect(box!.height, `alto de la lama ${i + 1}`).toBeGreaterThanOrEqual(44);
        expect(box!.x + box!.width, `la lama ${i + 1} cabe en la pantalla`).toBeLessThanOrEqual(mode.width + 1);
        expect(box!.x, `la lama ${i + 1} cabe en la pantalla`).toBeGreaterThanOrEqual(-1);
      }
      await expectReflow(page, `${mode.what} · /app (lamas)`);
    });
  }

  test("hueco 1: a 375 px con el texto normal, las 7 lamas siguen en una fila", async ({ page, api }) => {
    const today = todayMadrid();
    const name = `${prefix()}-fila`;
    await insertHabit(api, { name }, [today]);
    await page.setViewportSize({ width: 375, height: 812 });
    await openApp(page);
    const days = item(page, name).locator("button[data-day]");
    await expect(days).toHaveCount(7);
    const tops = await days.evaluateAll((els) => els.map((el) => el.getBoundingClientRect().top));
    expect(Math.max(...tops) - Math.min(...tops), `una sola fila (tops ${tops.map((t) => t.toFixed(0)).join(", ")})`).toBeLessThanOrEqual(1);
  });

  test("hueco 2: sin ninguna semana que contar (creado esta semana, sin cumplir) la ficha dice «Semanas cumplidas» «Primera semana en curso», no «0 de 0»", async ({ page, api }) => {
    const name = `${prefix()}-primera`;
    const id = await insertHabit(api, { name, weekly_target: 6 });
    await openHistory(page, id, name);
    const ficha = await readFicha(page);
    expect(ficha).toMatch(/Semanas cumplidas\s*Primera semana en curso/);
    expect(ficha).not.toMatch(/0 de 0/);
  });

  test("hueco 3: en un hábito sin series no hay enlace «Apuntar series» (solo el plegado del final)", async ({ page, api }) => {
    const name = `${prefix()}-sin-atajo`;
    const id = await insertHabit(api, { name });
    await openHistory(page, id, name);
    await expect(page.locator("summary").filter({ hasText: /^\s*Apuntar series\s*$/ }), "el plegado sí está").toHaveCount(1);
    await expect(shortcut(page), "sin series, sin el atajo").toHaveCount(0);
  });

  test("hueco 4: peso dudoso sin distinguir mayúsculas; el mensaje usa la grafía de la serie más reciente («PRESS BANCA» 100 → «… Tu máximo en Press Banca es 60 kg.»)", async ({ page, api }) => {
    const name = `${prefix()}-grafia`;
    const today = todayMadrid();
    const id = await insertHabit(api, { name });
    await seedSets(api, id, [
      { day: ago(today, 5), exercise: "press banca", reps: 8, kg: 60 },
      { day: ago(today, 2), exercise: "Press Banca", reps: 8, kg: 50 },
    ], today);
    await openSets(page, id, name);
    await fillForm(page, { exercise: "PRESS BANCA", sets: "1", reps: "5", kg: "100" });
    await apuntar(page).click();
    await expect(doubt(page)).toHaveText(doubtRx(100, "Press Banca", 60));
    await expectStill(api, id, 2, "no se guarda todavía");
  });

  test("hueco 5: borrar una serie que NO produjo el aviso de récord no lo quita", async ({ page, api }) => {
    const name = `${prefix()}-otra`;
    const today = todayMadrid();
    const id = await insertHabit(api, { name });
    await seedSets(api, id, [{ day: ago(today, 7), exercise: "Press banca", reps: 8, kg: 60 }], today);
    await openSets(page, id, name);
    const settle = trackActions(page);
    await fillForm(page, { exercise: "Remo", sets: "1", reps: "10", kg: "40" });
    await apuntar(page).click();
    await saved(api, id, 2, settle);
    await fillForm(page, { exercise: "Press banca", sets: "1", reps: "8", kg: "62,5" });
    await apuntar(page).click();
    const status = recordStatus(page, new RegExp(`Nuevo récord de peso máximo en Press banca: ${N(62.5)}\\s*kg`));
    await expect(status).toBeVisible();
    await deleteSet(page, 10, 40, "Remo").click();
    await expect.poll(async () => (await setsOf(api, id)).length).toBe(2);
    await page.waitForTimeout(800);
    await expect(status, "el aviso de Press banca se queda").toBeVisible();
  });
});

test.describe("heredados (criterios 11-14)", () => {
  // Kiritimati y Honolulu tienen la misma hora y siempre un día de diferencia: el «hoy» de Kiritimati, que la BD acepta
  // (margen UTC+14), es siempre el «mañana» de Honolulu.
  test.describe("navegador en Pacific/Honolulu", () => {
    test.use({ timezoneId: "Pacific/Honolulu" });
    test("criterio 11: «Desde el inicio» cuenta solo hasta hoy; un día marcado «mañana» (el hoy de Kiritimati) ni cuenta ni lo pasa de 100 %", async ({ page, api, context, baseURL }) => {
      await context.addCookies([{ name: "tz", value: "Pacific/Honolulu", url: baseURL! }]);
      const p = prefix();
      const today = dayAt("Pacific/Honolulu", new Date());
      const tomorrow = dayAt("Pacific/Kiritimati", new Date());
      expect(tomorrow, "el hoy de Kiritimati es el mañana de Honolulu").toBe(addDays(today, 1));
      // 1 de 4 días hasta hoy → 25 % (contando mañana saldría 50 % o 40 %).
      const quarter = await insertHabit(api, { name: `${p}-cuarto` }, [addDays(today, -3), tomorrow]);
      // Hoy y mañana, con «Desde» hoy → 100 % (contando mañana, 200 %).
      const full = await insertHabit(api, { name: `${p}-lleno` }, [today, tomorrow]);
      await openHistory(page, quarter, `${p}-cuarto`);
      expect(await readFicha(page)).toMatch(/Desde el inicio\s*25\s*%/);
      await openHistory(page, full, `${p}-lleno`);
      expect(await readFicha(page)).toMatch(/Desde el inicio\s*100\s*%/);
    });
  });

  test("criterio 12: Escape con el desplegable «Objetivo» abierto no cancela la edición; Escape desde «Nombre» sí, sin guardar", async ({ page, api }) => {
    const name = `${prefix()}-escape`;
    const id = await insertHabit(api, { name, description: "Igual", weekly_target: 3 });
    await openHistory(page, id, name);
    await button(page, "Editar").click();
    const description = field(page, "Descripción (opcional)");
    await description.fill("Cambiada");
    // El desplegable nativo abierto no se puede abrir de forma fiable en Chromium sin cabeza: se reproduce el Escape que
    // deja pasar al cerrarse (keydown con el foco en el <select>), que es el que cancelaba la edición.
    await field(page, "Objetivo").focus();
    await page.keyboard.press("Escape");
    await page.waitForTimeout(300);
    await expect(description, "la edición sigue abierta tras cerrar el desplegable").toBeVisible();
    await expect(description, "y conserva lo escrito").toHaveValue("Cambiada");
    await field(page, "Nombre").focus();
    await page.keyboard.press("Escape");
    await expect(description, "Escape fuera del desplegable cancela").toBeHidden();
    const { data } = await api.from("habits").select("description, weekly_target").eq("id", id).single();
    expect(data, "nada guardado").toEqual({ description: "Igual", weekly_target: 3 });
  });

  test("criterio 13: borrar una serie que ya no existe (borrada en otra pestaña) avisa «Esa serie ya no está.» en role=alert y la lista se actualiza", async ({ page, api }) => {
    const name = `${prefix()}-fantasma`;
    const today = todayMadrid();
    const id = await insertHabit(api, { name });
    await seedSets(api, id, [
      { day: ago(today, 3), exercise: "Remo", reps: 10, kg: 40 },
      { day: today, exercise: "Press banca", reps: 8, kg: 60 },
    ], today);
    await openSets(page, id, name);
    const del = deleteSet(page, 8, 60, "Press banca");
    await expect(del).toHaveCount(1);
    const { error } = await api.from("workout_sets").delete().eq("habit_id", id).eq("day", today);
    expect(error, "borrada «en otra pestaña»").toBeNull();
    await del.click();
    await expect(page.getByRole("alert").filter({ hasText: "Esa serie ya no está." })).toBeVisible();
    await expect(del, "la lista se actualiza: la serie no vuelve").toHaveCount(0);
    expect(await setsOf(api, id)).toHaveLength(1);
  });

  test("criterio 14: un ejercicio sin sesiones en 12 meses muestra «Sin sesiones en los últimos 12 meses.» sin el marco de la gráfica ni su «Ver datos»; los Récords sí (de todo el historial)", async ({ page, api }) => {
    const name = `${prefix()}-antiguo`;
    const today = todayMadrid();
    const id = await insertHabit(api, { name });
    await seedSets(api, id, [
      { day: ago(today, 400), exercise: "Press banca", reps: 5, kg: 40 },
      { day: ago(today, 10), exercise: "Remo", reps: 10, kg: 45 },
    ], today);
    await openSets(page, id, name);
    await expect(summaries(page), "con Remo: el «Ver datos» de la progresión y los dos de «Constancia»").toHaveCount(3);
    await chartSelect(page).selectOption({ label: "Press banca" });
    await expect(page.getByText("Sin sesiones en los últimos 12 meses.", { exact: true })).toBeVisible();
    await expect(chart(page), "sin el marco de la gráfica").toBeHidden();
    await expect(summaries(page), "sin el «Ver datos» de la progresión").toHaveCount(2);
    await expect.poll(() => recordValue(page, "Peso máximo"), { message: "Récords de todo el historial" }).toMatch(new RegExp(`${N(40)}\\s*kg\\s*×\\s*${N(5)}.*${dateRx(ago(today, 400))}|${dateRx(ago(today, 400))}.*${N(40)}`));
  });
});

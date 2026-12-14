import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { randomUUID } from "node:crypto";
import { dirname, join } from "node:path";
import { test as base, expect, type APIRequestContext, type APIResponse, type BrowserContext } from "@playwright/test";
import { type SupabaseClient } from "@supabase/supabase-js";
import { addDays } from "../src/lib/dates";
import { MADRID, apiClient, button, env, expectedStats, field, login, statsIn } from "./helpers";

// T43: el bot con todo lo de la fase 11 (estadísticas según el objetivo, descripción, objetivo semanal y series), de
// punta a punta por el webhook y contra el simulador de la API de Telegram (como telegram-webhook.spec, T19/T27/T28).
// Aceptación escrita antes de la implementación, a partir de los criterios (sin leer src/).
//
// Cuenta propia: se registra por la API una cuenta e2e+t43-…@example.com por ejecución (nunca la demo, la de evaluación ni
// la del humano), con un solo login en el navegador guardado en test-results/. Los chats son ficticios (grandes y
// aleatorios). Tras cada test: telegram_cancel en cada chat usado (no quedan filas pendientes), se desvincula la cuenta y
// se borran todos sus hábitos (las series y los días caen en cascada). La cuenta se queda: la borra el Orquestador (T46).
// Solo corre en local (playwright.config.ts lo ignora con BASE_URL): contra producción hablaría con el Telegram real.
//
// Contrato que asumen estos tests (además de los textos exactos de los criterios; texto plano, callback_data ≤ 64 bytes):
// - Los callback_data de T27/T28 no cambian: «📅 Historial» m:<id>:<mes de hoy>, «✏️ Renombrar» r:<id>, «🗑️ Borrar» x:<id>,
//   «⬅️ Volver» l, h:<id> abre el menú. Los botones nuevos se buscan por su texto; su callback_data no se fija, salvo que
//   lleva el id del hábito (con otro id → «Ese hábito ya no existe.»).
// - Lista (/habitos): «Tus hábitos:» y, por hábito, «<nombre>» + sus 3 líneas de estadísticas, separados por una línea en
//   blanco (como en T27). Menú: «<nombre>», [«<descripción>»], y las 3 líneas. Con objetivo 7: «Racha actual: N día(s)»,
//   «Mejor racha: N día(s)», «Últimos 30 días: P %»; con M < 7: «Racha actual: N semana(s)», «Mejor racha: N semana(s)»,
//   «Esta semana: N/M».
// - «🎯 Objetivo» y elegir un objetivo editan el mismo mensaje; el «⬅️ Volver» de la pantalla del objetivo vuelve al menú.
// - Lo que responden «📝 Descripción», «🏋️ Series» y «✅ Terminar» puede ser un mensaje nuevo o una edición. «Descripción
//   guardada.» / «Descripción borrada.» seguido del menú: en un mismo mensaje (el aviso y, debajo, el menú) o en dos.
//   «Serie borrada.» / «Esa serie ya no está.»: en el aviso del botón o en un mensaje.
// - Tras apuntar: un mensaje con una línea «<Ejercicio> hoy: …» por ejercicio apuntado (los ejercicios de estos tests
//   empiezan por mayúscula, así que «<Ejercicio>» es lo escrito), justo debajo «La última vez, el <fecha>: …» si la hay
//   (fecha «9 de diciembre», con « de 2026» opcional, como acepta workout-sets.spec), los «Nuevo récord …» que toquen y
//   los botones «↩️ Deshacer la última» y «✅ Terminar». Grupos como en la web: «4 × 8 · 60 kg», separados por «, ».
//   Los «No he entendido «…». …» y el del límite son líneas de lo que diga el bot (en ese mensaje o en otro).
// Fuera de alcance aquí: la caducidad de 10 minutos y su renovación (fase A de T40), y provocar a voluntad un error de una
// RPC (lo cubren los tests unitarios de handleUpdate; aquí, la carrera de borrar el hábito mientras se apunta).

const HOOK = "/api/telegram/webhook";
const HEADER = "X-Telegram-Bot-Api-Secret-Token";

const LINKED = "¡Listo! Tu cuenta de Inercia está vinculada. Si no has sido tú, envía /desvincular.";
const LINK_FIRST = "Primero vincula tu cuenta desde la app con «Vincular con Telegram».";
const GONE = "Ese hábito ya no existe.";
const LIST_HEADER = "Tus hábitos:";
const CANCELLED = "Cancelado.";

const MENU_ROWS = [["📅 Historial"], ["🏋️ Series", "📝 Descripción", "🎯 Objetivo"], ["✏️ Renombrar", "🗑️ Borrar"], ["⬅️ Volver"]];
const SERIES = "🏋️ Series";
const DESCRIBE = "📝 Descripción";
const TARGET = "🎯 Objetivo";

const askTarget = (name: string) => `¿Cuántos días por semana quieres cumplir «${name}»?`;
const TARGET_BUTTONS = ["Todos los días", "1", "2", "3", "4", "5", "6", "⬅️ Volver"];
const TARGET_SAVED = "Objetivo guardado.";

const askDescribe = (name: string) => `Escribe la descripción de «${name}» (hasta 280 caracteres). Escribe «-» para borrarla.`;
const DESC_SAVED = "Descripción guardada.";
const DESC_DELETED = "Descripción borrada.";
const DESC_TOO_LONG = "La descripción admite 280 caracteres como máximo.";

const ASK_SETS = "Escribe cada serie en una línea: ejercicio, series x repeticiones y kg. Ejemplo: press banca 4x8 60";
const notUnderstood = (line: string) => `No he entendido «${line}». Escribe, por ejemplo: press banca 4x8 60`;
const SET_LIMIT = "Has llegado al máximo de 100 series de este hábito por hoy.";
const UNDO = "↩️ Deshacer la última";
const DONE = "✅ Terminar";
const UNDONE = "Serie borrada.";
const UNDO_GONE = "Esa serie ya no está.";

const HELP_LINE = "En /habitos, el menú de cada hábito: 🏋️ Series para apuntar tu entrenamiento, 📝 Descripción y 🎯 Objetivo semanal";

/** Errores crudos de PostgREST/Postgres y estados de las RPC que nunca deben llegar al usuario (como en telegram-webhook.spec). */
const RAW = /violates|duplicate key|invalid input|syntax error|constraint|PGRST|\b(?:22|23|42|P0)[0-9A-Z]{3}\b|not_linked|not_found|out_of_range|no_pending|not_empty|^(?:ok|invalid|duplicate|limit|create|rename|describe|sets)$/i;

// ---------------------------------------------------------------- Cuenta propia

type Session = { storageState: Awaited<ReturnType<BrowserContext["storageState"]>>; accessToken: string };

const test = base.extend<{ api: SupabaseClient }, { owner: Session }>({
  owner: [
    async ({ browser }, provide, workerInfo) => {
      const file = join(workerInfo.project.outputDir, ".auth", "t43-user.json");
      if (!existsSync(file)) {
        const email = `e2e+t43-${Date.now()}@example.com`;
        const password = `e2e-${randomUUID()}`;
        const { data, error } = await apiClient().auth.signUp({ email, password });
        if (error || !data.session) throw new Error(`No se pudo registrar la cuenta de T43: ${error?.message ?? "sin sesión"}`);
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

// ---------------------------------------------------------------- Simulador de la API de Telegram

type Body = Record<string, unknown>;
type Call = { method: string; body: Body; result: unknown; tokenOk: boolean };
type Button = { text: string; callback_data: string };

const calls: Call[] = [];
let nextMessageId = 1000;
let server: Server;
/** Los chats que ha usado el test, para llamar a telegram_cancel en el afterEach. */
const chats = new Set<number>();

function parseBody(raw: string, type: string): Body {
  const body: Body = type.includes("json") ? (raw ? JSON.parse(raw) : {}) : Object.fromEntries(new URLSearchParams(raw));
  if (typeof body.reply_markup === "string") body.reply_markup = JSON.parse(body.reply_markup);
  return body;
}

function reply(method: string, body: Body) {
  const chat = { id: Number(body.chat_id), type: "private" };
  const date = Math.floor(Date.now() / 1000);
  if (method === "sendMessage") return { message_id: nextMessageId++, date, chat, text: body.text };
  if (method === "editMessageText") return { message_id: Number(body.message_id), date, chat, text: body.text };
  return true;
}

test.beforeAll(async () => {
  const { port, hostname } = new URL(env("TELEGRAM_API_BASE"));
  const tokenPath = `/bot${env("TELEGRAM_BOT_TOKEN")}/`;
  server = createServer((req, res) => {
    let raw = "";
    req.on("data", (chunk) => (raw += chunk));
    req.on("end", () => {
      const path = req.url ?? "";
      const method = path.split("?")[0].split("/").pop() ?? "";
      let body: Body = {};
      try {
        body = parseBody(raw, req.headers["content-type"] ?? "");
      } catch {
        body = { unparsed: true };
      }
      const result = reply(method, body);
      calls.push({ method, body, result, tokenOk: path.startsWith(tokenPath) });
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify({ ok: true, result }));
    });
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(Number(port), hostname, resolve);
  });
});

test.afterAll(async () => {
  await new Promise<void>((resolve) => (server ? server.close(() => resolve()) : resolve()));
});

// ---------------------------------------------------------------- Updates

const fakeChat = () => {
  const chat = 8_000_000_000_000_000 + Math.floor(Math.random() * 1_000_000_000_000_000);
  chats.add(chat);
  return chat;
};
const updateId = () => Math.floor(Math.random() * 2_000_000_000);

function message(chat: number, text: string) {
  const command = text.match(/^\/\S+/);
  return {
    update_id: updateId(),
    message: {
      message_id: Math.floor(Math.random() * 100_000),
      date: Math.floor(Date.now() / 1000),
      from: { id: chat, is_bot: false, first_name: "E2E", language_code: "es" },
      chat: { id: chat, type: "private", first_name: "E2E" },
      text,
      ...(command ? { entities: [{ offset: 0, length: command[0].length, type: "bot_command" }] } : {}),
    },
  };
}

function callback(chat: number, data: string, messageId: number) {
  const id = randomUUID();
  return {
    id,
    update: {
      update_id: updateId(),
      callback_query: {
        id,
        from: { id: chat, is_bot: false, first_name: "E2E", language_code: "es" },
        message: {
          message_id: messageId,
          date: Math.floor(Date.now() / 1000),
          from: { id: 7_000_000_000, is_bot: true, first_name: "Inercia" },
          chat: { id: chat, type: "private", first_name: "E2E" },
          text: "Tus hábitos:",
        },
        chat_instance: String(updateId()),
        data,
      },
    },
  };
}

async function expectNoSecrets(res: APIResponse) {
  const all = (await res.text()) + JSON.stringify(res.headers());
  expect(all.includes(env("TELEGRAM_BOT_TOKEN")), "la respuesta no contiene el token").toBe(false);
  expect(all.includes(env("TELEGRAM_WEBHOOK_SECRET")), "la respuesta no contiene el secreto").toBe(false);
}

async function post(request: APIRequestContext, update: unknown, secret: string | null = env("TELEGRAM_WEBHOOK_SECRET")) {
  const res = await request.post(HOOK, { headers: secret === null ? {} : { [HEADER]: secret }, data: update, maxRedirects: 0 });
  await expectNoSecrets(res);
  return res;
}

/** Manda un texto (200) y devuelve desde qué llamada del simulador mirar lo que contesta el bot. */
async function say(request: APIRequestContext, chat: number, text: string) {
  const from = calls.length;
  const res = await post(request, message(chat, text));
  expect(res.status(), `«${text.slice(0, 40)}» → 200`).toBe(200);
  return from;
}

const sentTo = (chat: number, method = "sendMessage") =>
  calls.filter((c) => c.method === method && String(c.body.chat_id) === String(chat));

/** Lo que el bot dice o edita en el chat desde la llamada n.º `from`, en orden. */
const bodiesSince = (chat: number, from: number) =>
  calls
    .slice(from)
    .filter((c) => ["sendMessage", "editMessageText"].includes(c.method) && String(c.body.chat_id) === String(chat))
    .map((c) => c.body);

const plain = (text: unknown) => String(text ?? "").replace(/ /g, " ");
const linesOf = (body: Body) => plain(body.text).split("\n");
const linesSince = (chat: number, from: number) => bodiesSince(chat, from).flatMap(linesOf);

async function expectLine(chat: number, from: number, line: string, what = line) {
  await expect.poll(() => linesSince(chat, from), { message: `el bot dice «${what}»` }).toContain(line);
}

/** Manda un texto y espera el primer mensaje nuevo; devuelve su cuerpo. */
async function ask(request: APIRequestContext, chat: number, text: string) {
  const before = sentTo(chat).length;
  await say(request, chat, text);
  await expect.poll(() => sentTo(chat).length, { message: `respuesta a «${text.slice(0, 40)}»` }).toBeGreaterThan(before);
  return sentTo(chat)[before].body;
}

const keyboard = (body: Body): Button[][] =>
  ((body.reply_markup as { inline_keyboard?: Button[][] } | undefined)?.inline_keyboard ?? []).map((row) =>
    row.map(({ text, callback_data }) => ({ text, callback_data })),
  );
const buttons = (body: Body) => keyboard(body).flat();
const texts = (body: Body) => buttons(body).map((b) => b.text);
const dataOf = (body: Body, text: string) => {
  const found = buttons(body).find((b) => b.text === text);
  expect(found, `el botón «${text}»`).toBeDefined();
  return found!.callback_data;
};

const messageIdOf = (body: Body) => (calls.find((c) => c.body === body)?.result as { message_id: number }).message_id;

async function answered(callbackId: string) {
  const find = () => calls.find((c) => c.method === "answerCallbackQuery" && c.body.callback_query_id === callbackId);
  await expect.poll(() => find() !== undefined, { message: "answerCallbackQuery del botón" }).toBe(true);
  return find()!.body;
}

/** Pulsa un botón: 200, espera su answerCallbackQuery y da cómo esperar la edición del mismo mensaje. */
async function press(request: APIRequestContext, chat: number, data: string, messageId: number) {
  const from = calls.length;
  const before = sentTo(chat, "editMessageText").length;
  const cb = callback(chat, data, messageId);
  expect((await post(request, cb.update)).status(), `«${data}» → 200`).toBe(200);
  const answer = await answered(cb.id);
  return {
    answer,
    from,
    edit: async () => {
      await expect.poll(() => sentTo(chat, "editMessageText").length, { message: `«${data}» edita el mensaje` }).toBeGreaterThan(before);
      const body = sentTo(chat, "editMessageText")[before].body;
      expect(Number(body.message_id), `«${data}» edita el mismo mensaje`).toBe(messageId);
      return body;
    },
  };
}

/** Pulsa un botón y espera que el bot diga `text`, en el aviso del botón o en un mensaje (nuevo o editado). */
async function tapSays(request: APIRequestContext, chat: number, data: string, messageId: number, text: string) {
  const { answer, from } = await press(request, chat, data, messageId);
  await expect
    .poll(() => [plain(answer.text), ...linesSince(chat, from)], { message: `«${data.slice(0, 20)}…» dice «${text}»` })
    .toContain(text);
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 1000));

test.beforeEach(async ({ api }) => {
  calls.length = 0;
  chats.clear();
  await unlinkAll(api);
});

test.afterEach(async ({ api }) => {
  for (const chat of chats) {
    const { error } = await apiClient().rpc("telegram_cancel", { p_secret: env("TELEGRAM_WEBHOOK_SECRET"), p_chat_id: chat });
    if (error) throw new Error(`telegram_cancel falló: ${error.code} ${error.message}`);
  }
  await unlinkAll(api);
  const { error } = await api.from("habits").delete().not("id", "is", null);
  if (error) throw new Error(`No se pudieron borrar los hábitos de la cuenta de T43: ${error.message}`);
  expect(calls.filter((c) => !c.tokenOk).map((c) => c.method), "llamadas sin /bot<TOKEN>/ en la ruta").toEqual([]);
  expect(calls.filter((c) => "parse_mode" in c.body).map((c) => c.method), "llamadas con parse_mode").toEqual([]);
  const long = calls.flatMap((c) => buttons(c.body)).filter((b) => Buffer.byteLength(b.callback_data ?? "") > 64);
  expect(long, "callback_data de más de 64 bytes").toEqual([]);
  const said = calls.flatMap((c) => [c.body.text].filter((t): t is string => typeof t === "string"));
  expect(said.filter((t) => RAW.test(t)), "textos con el error crudo o el estado de la RPC").toEqual([]);
});

// ---------------------------------------------------------------- Datos y vínculo

async function unlinkAll(api: SupabaseClient) {
  const { error } = await api.from("telegram_links").delete().not("user_id", "is", null);
  if (error) throw new Error(`No se pudo desvincular la cuenta de T43: ${error.message}`);
}

async function linkChat(request: APIRequestContext, api: SupabaseClient) {
  const { data: code, error } = await api.rpc("create_telegram_link_code", { p_tz: MADRID });
  if (error) throw new Error(`create_telegram_link_code falló: ${error.code} ${error.message}`);
  const chat = fakeChat();
  expect(plain((await ask(request, chat, `/start ${code}`)).text)).toBe(LINKED);
  return chat;
}

type HabitRow = { name: string; color?: string; description?: string | null; weekly_target?: number };

/** Inserta el hábito y sus días como su dueño (uno tras otro, para que created_at los ordene). */
async function insertHabit(api: SupabaseClient, row: HabitRow, days: string[] = []) {
  const { data, error } = await api.from("habits").insert({ color: "blue", ...row }).select("id").single();
  if (error) throw new Error(`No se pudo sembrar «${row.name}»: ${error.message}`);
  if (days.length) {
    const { error: e } = await api.from("check_ins").insert([...new Set(days)].map((day) => ({ habit_id: data.id, day })));
    if (e) throw new Error(`No se pudieron sembrar los días de «${row.name}»: ${e.message}`);
  }
  return data.id as string;
}

type BotHabit = {
  habit_id: string; name: string; color: string; description: string | null; weekly_target: number; days: string[]; today: string;
};

/** Lo que ve el bot (telegram_habits de T40): los hábitos en el orden de la web, con descripción, objetivo, días y el hoy del vínculo. */
async function botHabits(chat: number) {
  const { data, error } = await apiClient().rpc("telegram_habits", { p_secret: env("TELEGRAM_WEBHOOK_SECRET"), p_chat_id: chat });
  if (error) throw new Error(`telegram_habits falló: ${error.code} ${error.message}`);
  return data as BotHabit[];
}
const habitRow = async (chat: number, id: string) => (await botHabits(chat)).find((r) => r.habit_id === id)!;
const linkToday = async (chat: number) => (await botHabits(chat))[0].today;

async function stored(api: SupabaseClient, id: string) {
  const { data, error } = await api.from("habits").select("name, description, weekly_target").eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  return data;
}

type SetRow = { day: string; exercise: string; reps: number; kg: number; n?: number };
type Stored = { exercise: string; reps: number; kg: number; day: string };

/** Inserta series como su dueño (como la web), n copias por fila, con created_at creciente (las de hoy, justo antes de ahora). */
async function seedSets(api: SupabaseClient, habitId: string, rows: SetRow[], today: string) {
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
  const { data, error } = await api.from("workout_sets").select("exercise, reps, kg, day").eq("habit_id", habitId).order("created_at").order("id");
  if (error) throw new Error(error.message);
  return data.map((r) => ({ exercise: r.exercise, reps: r.reps, kg: Number(r.kg), day: r.day }));
}

/** Hábitos (con descripción y objetivo), días y series de la cuenta, para comprobar que algo no cambia. */
async function snapshot(api: SupabaseClient) {
  const h = await api.from("habits").select("id, name, color, description, weekly_target").order("id");
  const c = await api.from("check_ins").select("habit_id, day").order("habit_id").order("day");
  const s = await api.from("workout_sets").select("id").order("id");
  if (h.error || c.error || s.error) throw new Error(`No se pudo leer: ${h.error?.message ?? c.error?.message ?? s.error?.message}`);
  return JSON.stringify([h.data, c.data, s.data]);
}

// ---------------------------------------------------------------- Estadísticas (las mismas reglas que la web)

const ago = (today: string, n: number) => addDays(today, -n);
/** 0 = lunes … 6 = domingo. */
const weekday = (day: string) => (new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7;
const mondayOf = (day: string) => addDays(day, -weekday(day));
/** Los `n` primeros días (desde el lunes) de la semana `k` respecto a la de hoy (0 = esta, −1 = la pasada…), sin futuros. */
const weekDays = (today: string, k: number, n: number) =>
  Array.from({ length: n }, (_, i) => addDays(mondayOf(today), 7 * k + i)).filter((d) => d <= today);
const weeks = (n: number) => `${n} ${n === 1 ? "semana" : "semanas"}`;

/** Oráculo de la regla semanal (el de habit-detail.spec, T41): semanas de lunes a domingo; la semana en curso solo suma. */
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

/** El ejemplo del criterio con objetivo 3: semanas −6, −5 y −4 cumplidas, la −3 con 2 días, la −2 y la −1 con 3, y hoy. */
const exampleWeeks = (today: string) => [...[-6, -5, -4, -2, -1].flatMap((k) => weekDays(today, k, 3)), ...weekDays(today, -3, 2), today];

function statLines(r: Pick<BotHabit, "days" | "today" | "weekly_target">) {
  if (r.weekly_target === 7) return Object.entries(expectedStats(r.days, r.today)).map(([k, v]) => `${k}: ${v}`);
  const w = weekly(r.days, r.today, r.weekly_target);
  return [`Racha actual: ${weeks(w.current)}`, `Mejor racha: ${weeks(w.best)}`, `Esta semana: ${w.thisWeek}/${r.weekly_target}`];
}
const listBlock = (r: BotHabit) => [r.name, ...statLines(r)].join("\n");
/** Arbitraje del hueco 5: el bot muestra la descripción aplanada (cualquier secuencia de espacios en blanco → un espacio). */
const menuText = (r: BotHabit) => [r.name, ...(r.description ? [r.description.replace(/\s+/g, " ")] : []), ...statLines(r)].join("\n");

const rowTexts = (body: Body) => keyboard(body).map((row) => row.map((b) => b.text));
const isMenu = (body: Body) => JSON.stringify(rowTexts(body)) === JSON.stringify(MENU_ROWS);

function expectList(body: Body, rows: BotHabit[]) {
  expect(plain(body.text), "el texto de la lista (sin descripciones)").toBe([LIST_HEADER, ...rows.map(listBlock)].join("\n\n"));
  expect(buttons(body), "un botón por hábito, en el orden de la web").toEqual(rows.map((r) => ({ text: r.name, callback_data: `h:${r.habit_id}` })));
}

function expectMenu(body: Body, row: BotHabit) {
  expect(plain(body.text), "el texto del menú").toBe(menuText(row));
  expect(rowTexts(body), "las filas de botones del menú, en orden").toEqual(MENU_ROWS);
  const id = row.habit_id;
  expect(dataOf(body, "📅 Historial"), "«📅 Historial» como en T27").toBe(`m:${id}:${row.today.slice(0, 7)}`);
  expect(dataOf(body, "✏️ Renombrar"), "«✏️ Renombrar» como en T28").toBe(`r:${id}`);
  expect(dataOf(body, "🗑️ Borrar"), "«🗑️ Borrar» como en T27").toBe(`x:${id}`);
  expect(dataOf(body, "⬅️ Volver"), "«⬅️ Volver» a la lista").toBe("l");
  for (const text of [SERIES, DESCRIBE, TARGET]) expect(dataOf(body, text), `«${text}» lleva el id del hábito`).toContain(id);
}

/** /habitos y el message_id del mensaje con el teclado. */
async function openList(request: APIRequestContext, chat: number) {
  const body = await ask(request, chat, "/habitos");
  return { body, messageId: messageIdOf(body) };
}

/** /habitos → h:<id>: el menú del hábito (editado en el mismo mensaje) y su message_id. */
async function openMenu(request: APIRequestContext, chat: number, id: string) {
  const { messageId } = await openList(request, chat);
  const menu = await (await press(request, chat, `h:${id}`, messageId)).edit();
  return { menu, messageId };
}

/** Espera, desde `from`, un mensaje (nuevo o editado) con el teclado del menú y lo devuelve (el último). */
async function menuSince(chat: number, from: number) {
  await expect.poll(() => bodiesSince(chat, from).some(isMenu), { message: "vuelve el menú del hábito" }).toBe(true);
  return bodiesSince(chat, from).filter(isMenu).at(-1)!;
}

/** «Aviso» seguido del menú: el primer texto nuevo empieza por el aviso y el último menú termina con el texto del menú. */
async function expectNoticeThenMenu(chat: number, from: number, notice: string, row: BotHabit) {
  const menu = await menuSince(chat, from);
  const first = bodiesSince(chat, from)[0];
  expect(plain(first.text).startsWith(notice), `«${plain(first.text).slice(0, 60)}» empieza por «${notice}»`).toBe(true);
  expect(plain(menu.text).endsWith(menuText(row)), `«${plain(menu.text)}» termina con el menú`).toBe(true);
  expect(rowTexts(menu)).toEqual(MENU_ROWS);
}

/** Toca un botón y espera el mensaje (nuevo o editado) cuyo texto es exactamente `text`; lo devuelve. */
async function tapUntil(request: APIRequestContext, chat: number, data: string, messageId: number, text: string) {
  const { from } = await press(request, chat, data, messageId);
  await expect.poll(() => bodiesSince(chat, from).map((b) => plain(b.text)), { message: `«${text}»` }).toContain(text);
  return bodiesSince(chat, from).find((b) => plain(b.text) === text)!;
}

/** Abre el menú, pulsa «🏋️ Series» y comprueba la instrucción con «✅ Terminar». Devuelve el message_id del menú. */
async function startSets(request: APIRequestContext, chat: number, id: string) {
  const { menu, messageId } = await openMenu(request, chat, id);
  const asked = await tapUntil(request, chat, dataOf(menu, SERIES), messageId, ASK_SETS);
  expect(texts(asked), "la instrucción lleva «✅ Terminar»").toEqual([DONE]);
  return { menu, messageId };
}

/** Abre el menú, pulsa «📝 Descripción» y espera la pregunta. */
async function startDescribe(request: APIRequestContext, chat: number, id: string, name: string) {
  const { menu, messageId } = await openMenu(request, chat, id);
  await tapSays(request, chat, dataOf(menu, DESCRIBE), messageId, askDescribe(name));
  return { menu, messageId };
}

// ---------------------------------------------------------------- Formato de las series (el de la web, workout-sets.spec)

const rx = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const fmt = (n: number) => new Intl.NumberFormat("es-ES", { maximumFractionDigits: 2, useGrouping: false }).format(n);
/** Una cifra en español («62,5»), con el punto de millares opcional («1.000»), sin pegarse a otras cifras. */
const N = (n: number) => {
  const [int, dec] = fmt(n).split(",");
  const intRx = int.length > 3 ? `${int.slice(0, -3)}\\.?${int.slice(-3)}` : int;
  return `(?<![\\d.,])${intRx}${dec ? `,${dec}` : ""}(?![\\d]|[.,]\\d)`;
};
const kgRx = (kg: number) => (kg === 0 ? "peso corporal" : `${N(kg)}\\s*kg`);
/** [series, reps, kg] → «4 × 8 · 60 kg», varios grupos separados por «, ». */
const groupsRx = (groups: [number, number, number][]) => groups.map(([s, r, kg]) => `${N(s)} × ${N(r)} · ${kgRx(kg)}`).join(", ");
const monthOf = (day: string) => new Intl.DateTimeFormat("es-ES", { month: "long", timeZone: "UTC" }).format(new Date(`${day}T00:00:00Z`));
/** «9 de diciembre», con « de 2026» opcional. */
const dateRx = (day: string) => {
  const [y, , d] = day.split("-").map(Number);
  return `${d} de ${monthOf(day)}(?: de ${y})?`;
};

/** Manda un texto con lo pendiente de series y espera el mensaje con la línea «<ejercicio> hoy: …». */
async function logSets(request: APIRequestContext, chat: number, text: string, exercise: string) {
  const from = await say(request, chat, text);
  const has = (b: Body) => linesOf(b).some((l) => l.startsWith(`${exercise} hoy: `));
  await expect.poll(() => bodiesSince(chat, from).some(has), { message: `«${exercise} hoy: …» tras «${text.slice(0, 40)}»` }).toBe(true);
  return { from, body: bodiesSince(chat, from).find(has)! };
}

type Expect = { today: [number, number, number][]; last?: { day: string; groups: [number, number, number][] } };

/** La línea de hoy del ejercicio y, justo debajo, «La última vez» (o que no la hay). */
function expectExercise(body: Body, exercise: string, { today, last }: Expect) {
  const lines = linesOf(body);
  const at = lines.findIndex((l) => l.startsWith(`${exercise} hoy: `));
  expect(lines.filter((l) => l.startsWith(`${exercise} hoy: `)), `una sola línea «${exercise} hoy:»`).toHaveLength(1);
  expect(lines[at], `«${exercise} hoy:»`).toMatch(new RegExp(`^${rx(exercise)} hoy: ${groupsRx(today)}$`));
  if (last) {
    expect(lines[at + 1] ?? "", `«La última vez» de ${exercise}, debajo`).toMatch(new RegExp(`^La última vez, el ${dateRx(last.day)}: ${groupsRx(last.groups)}$`));
  } else {
    expect(lines[at + 1] ?? "", `${exercise}: sin «La última vez»`).not.toMatch(/^La última vez/);
  }
  expect(texts(body), "los botones tras apuntar").toEqual([UNDO, DONE]);
}

const recordLines = (body: Body) => linesOf(body).filter((l) => l.startsWith("Nuevo récord"));

// ================================================================ 1. Estadísticas según el objetivo

test.describe("T43: estadísticas según el objetivo (criterio 1)", () => {
  test("/habitos: con objetivo 7, «Racha actual: 3 días», «Mejor racha: 5 días», «Últimos 30 días: …»; con objetivo 3, «Racha actual: 2 semanas», «Mejor racha: 3 semanas» y «Esta semana: 1/3» (sin «Últimos 30 días»); la lista no muestra la descripción", async ({ request, api }) => {
    const p = `e2e-${Date.now()}`;
    const today = (await botHabitsAfterLink(request, api)).today;
    const daily = await insertHabit(api, { name: `${p}-diario` }, [1, 2, 3, 10, 11, 12, 13, 14].map((n) => ago(today, n)));
    const gym = await insertHabit(api, { name: `${p}-gimnasio`, weekly_target: 3, description: "Pierna, empuje y tirón" }, exampleWeeks(today));
    expect(weekly(exampleWeeks(today), today, 3), "oráculo del ejemplo").toEqual({ current: 2, best: 3, thisWeek: 1 });
    const chat = await linkChat(request, api);
    const { body } = await openList(request, chat);
    const rows = (await botHabits(chat)).filter((r) => [daily, gym].includes(r.habit_id));
    expect(rows.map((r) => [r.weekly_target, r.description])).toEqual([[7, null], [3, "Pierna, empuje y tirón"]]);
    expectList(body, rows);
    const text = plain(body.text);
    for (const line of ["Racha actual: 3 días", "Mejor racha: 5 días", "Racha actual: 2 semanas", "Mejor racha: 3 semanas", "Esta semana: 1/3"]) {
      expect(text.split("\n"), `sanidad: «${line}»`).toContain(line);
    }
    expect(text.match(/Últimos 30 días/g), "«Últimos 30 días» solo en el de objetivo 7").toHaveLength(1);
    expect(text, "la lista no muestra la descripción").not.toContain("Pierna, empuje y tirón");
  });

  test("menú: con descripción, el nombre, la descripción completa (280 caracteres) en su propia línea y las estadísticas en semanas; sin descripción y con objetivo 7, como siempre; filas [📅 Historial] [🏋️ Series, 📝 Descripción, 🎯 Objetivo] [✏️ Renombrar, 🗑️ Borrar] [⬅️ Volver]", async ({ request, api }) => {
    const p = `e2e-${Date.now()}`;
    const today = (await botHabitsAfterLink(request, api)).today;
    const long = "Sentadilla, press y remo antes del trabajo, con buena técnica. ".repeat(5).slice(0, 279).trimEnd().padEnd(279, "x") + ".";
    expect(long).toHaveLength(280);
    const gym = await insertHabit(api, { name: `${p}-gimnasio`, weekly_target: 3, description: long }, exampleWeeks(today));
    const daily = await insertHabit(api, { name: `${p}-diario` }, [ago(today, 1), ago(today, 2)]);
    const chat = await linkChat(request, api);
    const { menu, messageId } = await openMenu(request, chat, gym);
    expectMenu(menu, await habitRow(chat, gym));
    expect(linesOf(menu).slice(0, 2), "la descripción, completa y justo debajo del nombre").toEqual([`${p}-gimnasio`, long]);
    expect(linesOf(menu).slice(2)).toEqual(["Racha actual: 2 semanas", "Mejor racha: 3 semanas", "Esta semana: 1/3"]);
    await (await press(request, chat, "l", messageId)).edit();
    const plainMenu = await (await press(request, chat, `h:${daily}`, messageId)).edit();
    expectMenu(plainMenu, await habitRow(chat, daily));
    expect(linesOf(plainMenu)[1], "sin descripción, la racha va justo debajo del nombre").toBe("Racha actual: 2 días");
  });

  test("/hoy no cambia con objetivo y descripción: «⬜ <nombre>» con c:<id>:1, sin la descripción", async ({ request, api }) => {
    const name = `e2e-${Date.now()}-hoy`;
    const id = await insertHabit(api, { name, weekly_target: 2, description: "No debería salir en /hoy" });
    const chat = await linkChat(request, api);
    const body = await ask(request, chat, "/hoy");
    expect(plain(body.text)).toMatch(/^Tus hábitos de hoy \(.+\):$/);
    expect(buttons(body)).toEqual([{ text: `⬜ ${name}`, callback_data: `c:${id}:1` }]);
  });
});

/** El hoy del vínculo antes de sembrar los días (telegram_habits necesita un hábito: se usa uno de paso y se desvincula). */
async function botHabitsAfterLink(request: APIRequestContext, api: SupabaseClient) {
  const probe = await insertHabit(api, { name: `e2e-${Date.now()}-sonda` });
  const chat = await linkChat(request, api);
  const today = await linkToday(chat);
  await api.from("habits").delete().eq("id", probe);
  await unlinkAll(api);
  return { today };
}

// ================================================================ 3. Objetivo

test.describe("T43: «🎯 Objetivo» (criterio 3)", () => {
  test("«🎯 Objetivo» edita a «¿Cuántos días por semana quieres cumplir «<nombre>»?» con «Todos los días», «1»…«6» y «⬅️ Volver»; «3» guarda (aviso «Objetivo guardado.») y vuelve al menú en semanas; «Todos los días» vuelve a 7 y a los días", async ({ request, api }) => {
    const name = `e2e-${Date.now()}-objetivo`;
    const today = (await botHabitsAfterLink(request, api)).today;
    const id = await insertHabit(api, { name }, exampleWeeks(today));
    const chat = await linkChat(request, api);
    const { menu, messageId } = await openMenu(request, chat, id);
    expectMenu(menu, await habitRow(chat, id));

    const screen = await (await press(request, chat, dataOf(menu, TARGET), messageId)).edit();
    expect(plain(screen.text)).toBe(askTarget(name));
    expect(texts(screen), "los botones del objetivo, en orden").toEqual(TARGET_BUTTONS);

    const three = await press(request, chat, dataOf(screen, "3"), messageId);
    expect(plain(three.answer.text)).toBe(TARGET_SAVED);
    const weeklyMenu = await three.edit();
    expect((await stored(api, id))?.weekly_target, "guardado en la BD").toBe(3);
    expectMenu(weeklyMenu, await habitRow(chat, id));
    expect(linesOf(weeklyMenu).slice(1)).toEqual(["Racha actual: 2 semanas", "Mejor racha: 3 semanas", "Esta semana: 1/3"]);

    const again = await (await press(request, chat, dataOf(weeklyMenu, TARGET), messageId)).edit();
    const every = await press(request, chat, dataOf(again, "Todos los días"), messageId);
    expect(plain(every.answer.text)).toBe(TARGET_SAVED);
    const dailyMenu = await every.edit();
    expect((await stored(api, id))?.weekly_target).toBe(7);
    expectMenu(dailyMenu, await habitRow(chat, id));
    expect(plain(dailyMenu.text)).toContain("Últimos 30 días:");
  });

  test("cada botón del 1 al 6 guarda ese objetivo; «⬅️ Volver» en la pantalla del objetivo vuelve al menú sin cambiar nada", async ({ request, api }) => {
    const id = await insertHabit(api, { name: `e2e-${Date.now()}-uno-a-seis` });
    const chat = await linkChat(request, api);
    const { menu, messageId } = await openMenu(request, chat, id);
    let current = menu;
    for (const n of [1, 2, 3, 4, 5, 6]) {
      const screen = await (await press(request, chat, dataOf(current, TARGET), messageId)).edit();
      const tap = await press(request, chat, dataOf(screen, String(n)), messageId);
      expect(plain(tap.answer.text)).toBe(TARGET_SAVED);
      current = await tap.edit();
      expect((await stored(api, id))?.weekly_target, `objetivo ${n}`).toBe(n);
      expect(linesOf(current), `menú con objetivo ${n}`).toContain(`Esta semana: 0/${n}`);
    }
    const before = await snapshot(api);
    const screen = await (await press(request, chat, dataOf(current, TARGET), messageId)).edit();
    const back = await (await press(request, chat, dataOf(screen, "⬅️ Volver"), messageId)).edit();
    expectMenu(back, await habitRow(chat, id));
    expect(await snapshot(api)).toBe(before);
  });
});

// ================================================================ 4. Descripción

test.describe("T43: «📝 Descripción» (criterio 4)", () => {
  test("«📝 Descripción» → «Escribe la descripción de «<nombre>» (hasta 280 caracteres). Escribe «-» para borrarla.»; el texto siguiente (sin espacios alrededor) se guarda: «Descripción guardada.» y el menú con la descripción; otro texto después → la ayuda", async ({ request, api }) => {
    const name = `e2e-${Date.now()}-describir`;
    const id = await insertHabit(api, { name });
    const chat = await linkChat(request, api);
    await startDescribe(request, chat, id, name);
    const from = await say(request, chat, "   Pierna los lunes, empuje los miércoles   ");
    await expect.poll(async () => (await stored(api, id))?.description, { message: "guardada sin espacios" }).toBe("Pierna los lunes, empuje los miércoles");
    await expectNoticeThenMenu(chat, from, DESC_SAVED, await habitRow(chat, id));

    const help = plain((await ask(request, chat, "/ayuda")).text);
    expect(plain((await ask(request, chat, "Esto ya no es una descripción")).text), "ya no queda nada pendiente").toBe(help);
    expect((await stored(api, id))?.description).toBe("Pierna los lunes, empuje los miércoles");
  });

  test("más de 280 caracteres → «La descripción admite 280 caracteres como máximo.» y sigue pendiente: con 280 se guarda entera", async ({ request, api }) => {
    const name = `e2e-${Date.now()}-larga`;
    const id = await insertHabit(api, { name });
    const chat = await linkChat(request, api);
    await startDescribe(request, chat, id, name);
    const exact = "d".repeat(279) + ".";
    expect(plain((await ask(request, chat, `${exact}x`)).text)).toBe(DESC_TOO_LONG);
    expect((await stored(api, id))?.description, "no se guarda").toBeNull();
    const from = await say(request, chat, exact);
    await expect.poll(async () => (await stored(api, id))?.description).toBe(exact);
    await expectNoticeThenMenu(chat, from, DESC_SAVED, await habitRow(chat, id));
  });

  test("arbitraje del hueco 5: una descripción con saltos de línea y espacios repetidos se guarda aplanada (un espacio) y el menú la muestra en una línea", async ({ request, api }) => {
    const name = `e2e-${Date.now()}-aplanar`;
    const id = await insertHabit(api, { name });
    const chat = await linkChat(request, api);
    await startDescribe(request, chat, id, name);
    const from = await say(request, chat, "Lunes: pierna\n\nMiércoles:   empuje\nViernes:\ttirón");
    await expect.poll(async () => (await stored(api, id))?.description).toBe("Lunes: pierna Miércoles: empuje Viernes: tirón");
    await expectNoticeThenMenu(chat, from, DESC_SAVED, await habitRow(chat, id));
  });

  test("S-1 (T43-r2a): una descripción con saltos de línea guardada desde fuera del bot (la web, por la API) se muestra aplanada en una línea en el menú; la lista sigue sin mostrarla", async ({ request, api }) => {
    const name = `e2e-${Date.now()}-saltos`;
    const id = await insertHabit(api, { name, description: "Lunes: pierna\n\nMiércoles:   empuje" });
    expect((await stored(api, id))?.description, "la BD la guarda con saltos").toBe("Lunes: pierna\n\nMiércoles:   empuje");
    const chat = await linkChat(request, api);
    const { body, messageId } = await openList(request, chat);
    expect(plain(body.text)).not.toContain("Lunes");
    const menu = await (await press(request, chat, `h:${id}`, messageId)).edit();
    expect(linesOf(menu).slice(0, 2)).toEqual([name, "Lunes: pierna Miércoles: empuje"]);
    expectMenu(menu, await habitRow(chat, id));
  });

  test("«-» borra la descripción: «Descripción borrada.» y el menú sin ella", async ({ request, api }) => {
    const name = `e2e-${Date.now()}-borrar-desc`;
    const id = await insertHabit(api, { name, description: "Una descripción que sobra" });
    const chat = await linkChat(request, api);
    await startDescribe(request, chat, id, name);
    const from = await say(request, chat, "-");
    await expect.poll(async () => (await stored(api, id))?.description).toBeNull();
    const row = await habitRow(chat, id);
    await expectNoticeThenMenu(chat, from, DESC_DELETED, row);
    expect(plain((await menuSince(chat, from)).text)).not.toContain("Una descripción que sobra");
  });

  test("el hábito se borra entre «📝 Descripción» y el texto → «Ese hábito ya no existe.», 200 y nada se crea", async ({ request, api }) => {
    const name = `e2e-${Date.now()}-desc-borrado`;
    const id = await insertHabit(api, { name });
    const chat = await linkChat(request, api);
    await startDescribe(request, chat, id, name);
    await api.from("habits").delete().eq("id", id);
    const from = await say(request, chat, "Demasiado tarde");
    await expectLine(chat, from, GONE);
    expect(await stored(api, id)).toBeNull();
  });
});

// ================================================================ 5. Series

test.describe("T43: «🏋️ Series» (criterio 5)", () => {
  test("los formatos válidos (x, X, ×, solo reps, coma, punto, «kg» pegado, números en el ejercicio, 0 kg y los límites) apuntan lo que dicen en el hoy del vínculo, sin marcar el día", async ({ request, api }) => {
    const id = await insertHabit(api, { name: `e2e-${Date.now()}-formatos` });
    const chat = await linkChat(request, api);
    await startSets(request, chat, id);
    const today = await linkToday(chat);
    const sixty = `E${"x".repeat(59)}`;
    const cases: [string, string, number, number, number][] = [
      ["Press banca 4x8 60", "Press banca", 4, 8, 60],
      ["Press militar 4X8 60", "Press militar", 4, 8, 60],
      ["Remo 4×8 60", "Remo", 4, 8, 60],
      ["Curl 8 60", "Curl", 1, 8, 60],
      ["Sentadilla 4x8 62,5", "Sentadilla", 4, 8, 62.5],
      ["Jalón 4x8 62.5", "Jalón", 4, 8, 62.5],
      ["Fondos lastrados 4x8 60kg", "Fondos lastrados", 4, 8, 60],
      ["Press inclinado 45 3x10 20", "Press inclinado 45", 3, 10, 20],
      ["Dominadas 3x10 0", "Dominadas", 3, 10, 0],
      ["Peso muerto 20x1000 1000", "Peso muerto", 20, 1000, 1000],
      [`${sixty} 1x1 0,01`, sixty, 1, 1, 0.01],
    ];
    let total = 0;
    for (const [text, exercise, sets, reps, kg] of cases) {
      const { body } = await logSets(request, chat, text, exercise);
      expectExercise(body, exercise, { today: [[sets, reps, kg]] });
      total += sets;
      const rows = await setsOf(api, id);
      expect(rows, `«${text}»: ${sets} filas más`).toHaveLength(total);
      expect(rows.slice(-sets), `«${text}»`).toEqual(Array(sets).fill({ exercise, reps, kg, day: today }));
    }
    expect((await api.from("check_ins").select("day").eq("habit_id", id)).data, "apuntar no marca el día").toEqual([]);
  });

  test("«kg» suelto al final (sin distinguir mayúsculas) o pegado se ignora: «press banca 4x8 60 kg», «press banca 4x8 62,5 KG», «Press banca 1x5 62,5kg»; el ejercicio, con la grafía de la serie más reciente", async ({ request, api }) => {
    const id = await insertHabit(api, { name: `e2e-${Date.now()}-kg` });
    const chat = await linkChat(request, api);
    await startSets(request, chat, id);
    const today = await linkToday(chat);
    const first = await logSets(request, chat, "press banca 4x8 60 kg", "press banca");
    expectExercise(first.body, "press banca", { today: [[4, 8, 60]] });
    const second = await logSets(request, chat, "press banca 4x8 62,5 KG", "press banca");
    expectExercise(second.body, "press banca", { today: [[4, 8, 60], [4, 8, 62.5]] });
    const third = await logSets(request, chat, "Press banca 1x5 62,5kg", "Press banca");
    expectExercise(third.body, "Press banca", { today: [[4, 8, 60], [4, 8, 62.5], [1, 5, 62.5]] });
    expect((await setsOf(api, id)).map((s) => [s.exercise, s.reps, s.kg, s.day])).toEqual([
      ...Array(4).fill(["press banca", 8, 60, today]),
      ...Array(4).fill(["press banca", 8, 62.5, today]),
      ["Press banca", 5, 62.5, today],
    ]);
  });

  test("varias líneas en un mensaje: las que no se entienden dicen «No he entendido «<línea>». Escribe, por ejemplo: press banca 4x8 60» y no se apuntan; las válidas sí, con una línea «hoy» por ejercicio", async ({ request, api }) => {
    const id = await insertHabit(api, { name: `e2e-${Date.now()}-mezcla` });
    const chat = await linkChat(request, api);
    await startSets(request, chat, id);
    const bad = [
      "Press banca", // sin números
      "Press banca 4x8 -60", // kg negativo
      "Press banca 4x8 62,555", // más de 2 decimales
      "Press banca 4x8 62.555",
      "Press banca 21x8 60", // series fuera de 1-20
      "Press banca 0x8 60",
      "Press banca 4x0 60", // reps fuera de 1-1000
      "Press banca 0 60",
      "Press banca 4x1001 60",
      "Press banca 4x8 1000,01", // kg > 1000
      "Press banca 4x8 1001",
      "4x8 60", // ejercicio vacío
      `E${"x".repeat(60)} 4x8 60`, // ejercicio de 61
    ];
    const from = await say(request, chat, ["Remo 2x10 40", ...bad, "Remo 1x8 45", "Sentadilla 3x5 100"].join("\n"));
    for (const line of bad) await expectLine(chat, from, notUnderstood(line));
    const remo = bodiesSince(chat, from).find((b) => linesOf(b).some((l) => l.startsWith("Remo hoy: ")));
    expect(remo, "la respuesta con lo apuntado").toBeDefined();
    expectExercise(remo!, "Remo", { today: [[2, 10, 40], [1, 8, 45]] });
    expectExercise(remo!, "Sentadilla", { today: [[3, 5, 100]] });
    expect((await setsOf(api, id)).map((s) => [s.exercise, s.reps, s.kg])).toEqual([
      ["Remo", 10, 40], ["Remo", 10, 40], ["Remo", 8, 45], ["Sentadilla", 5, 100], ["Sentadilla", 5, 100], ["Sentadilla", 5, 100],
    ]);
  });

  test("solo líneas que no se entienden → «No he entendido …» y no se apunta nada; lo pendiente sigue y la siguiente línea válida se apunta", async ({ request, api }) => {
    const id = await insertHabit(api, { name: `e2e-${Date.now()}-nada` });
    const chat = await linkChat(request, api);
    await startSets(request, chat, id);
    const from = await say(request, chat, "hola");
    await expectLine(chat, from, notUnderstood("hola"));
    await settle();
    expect(await setsOf(api, id)).toEqual([]);
    const { body } = await logSets(request, chat, "Curl 3x12 15", "Curl");
    expectExercise(body, "Curl", { today: [[3, 12, 15]] });
  });

  test("«La última vez, el <fecha>: …» con las series del día anterior más reciente de ese ejercicio (sin distinguir mayúsculas), agrupadas; las de hoy incluyen las de antes; sin días anteriores, sin «La última vez»", async ({ request, api }) => {
    const id = await insertHabit(api, { name: `e2e-${Date.now()}-ultima` });
    const chat = await linkChat(request, api);
    const today = await linkToday(chat);
    const last = ago(today, 4);
    await seedSets(api, id, [
      { day: ago(today, 9), exercise: "Press banca", reps: 8, kg: 55, n: 2 },
      { day: last, exercise: "press banca", reps: 8, kg: 60, n: 3 },
      { day: last, exercise: "press banca", reps: 6, kg: 62.5 },
      { day: today, exercise: "Press banca", reps: 10, kg: 50 },
    ], today);
    await startSets(request, chat, id);
    const { body } = await logSets(request, chat, "Press banca 2x8 60", "Press banca");
    expectExercise(body, "Press banca", { today: [[1, 10, 50], [2, 8, 60]], last: { day: last, groups: [[3, 8, 60], [1, 6, 62.5]] } });
    const { body: remo } = await logSets(request, chat, "Remo 1x10 40", "Remo");
    expectExercise(remo, "Remo", { today: [[1, 10, 40]] });
  });

  test("«Nuevo récord de …» con la regla de la web: peso máximo, 1RM estimado, volumen y repeticiones (el de más arriba); la primera serie de un ejercicio nuevo no lo anuncia", async ({ request, api }) => {
    const id = await insertHabit(api, { name: `e2e-${Date.now()}-records` });
    const chat = await linkChat(request, api);
    const today = await linkToday(chat);
    await seedSets(api, id, [
      { day: ago(today, 7), exercise: "Press banca", reps: 8, kg: 60 },
      { day: ago(today, 7), exercise: "Dominadas", reps: 10, kg: 0 },
    ], today);
    await startSets(request, chat, id);
    const steps: [string, string, RegExp | null][] = [
      // 62,5 × 8 bate el peso máximo (60), el 1RM y el volumen: se anuncia el de más arriba. Arbitraje T43-r2 (corrección de
      // un test propio): como en la web (T42), el peso máximo se anuncia con sus repeticiones, «62,5 kg × 8».
      ["Press banca 1x8 62,5", "Press banca", new RegExp(`^Nuevo récord de peso máximo en Press banca: ${N(62.5)}\\s*kg × ${N(8)}$`)],
      // 60 × 10: 1RM 80 > 79,2; no bate el peso máximo.
      ["Press banca 1x10 60", "Press banca", new RegExp(`^Nuevo récord de 1RM estimado en Press banca: ${N(80)}\\s*kg$`)],
      // 50 × 12: ni peso ni 1RM (70); el volumen de hoy sube a 500 + 600 + 600 = 1700.
      ["Press banca 1x12 50", "Press banca", new RegExp(`^Nuevo récord de volumen en Press banca: ${N(1700)}\\s*kg$`)],
      // Primera serie de Remo: nada que batir.
      ["Remo 1x10 40", "Remo", null],
      // Dominadas a 0 kg: solo cuentan las repeticiones (12 > 10).
      ["Dominadas 1x12 0", "Dominadas", new RegExp(`^Nuevo récord de repeticiones en Dominadas: ${N(12)}`)],
      // Igualar no es batir.
      ["Dominadas 1x12 0", "Dominadas", null],
    ];
    for (const [text, exercise, record] of steps) {
      const { body } = await logSets(request, chat, text, exercise);
      const found = recordLines(body);
      if (record) {
        expect(found, `«${text}»: un solo récord`).toHaveLength(1);
        expect(found[0], `«${text}»`).toMatch(record);
      } else expect(found, `«${text}»: sin récord`).toEqual([]);
    }
    const { body: last } = await logSets(request, chat, "Dominadas 1x8 0", "Dominadas");
    expectExercise(last, "Dominadas", { today: [[2, 12, 0], [1, 8, 0]], last: { day: ago(today, 7), groups: [[1, 10, 0]] } });
  });

  test("«↩️ Deshacer la última» borra solo la última serie apuntada (la de la última línea): «Serie borrada.»; otro toque → «Esa serie ya no está.» y no borra otra", async ({ request, api }) => {
    const id = await insertHabit(api, { name: `e2e-${Date.now()}-deshacer` });
    const chat = await linkChat(request, api);
    await startSets(request, chat, id);
    const { body } = await logSets(request, chat, "Press banca 2x8 60\nRemo 3x10 40", "Remo");
    const undo = dataOf(body, UNDO);
    const messageId = messageIdOf(body);
    expect(await setsOf(api, id)).toHaveLength(5);
    await tapSays(request, chat, undo, messageId, UNDONE);
    expect((await setsOf(api, id)).map((s) => s.exercise), "se va una de Remo").toEqual(["Press banca", "Press banca", "Remo", "Remo"]);
    await tapSays(request, chat, undo, messageId, UNDO_GONE);
    expect(await setsOf(api, id), "el segundo toque no borra otra").toHaveLength(4);
  });

  test("doble toque simultáneo en «↩️ Deshacer la última» → se borra una sola serie, un «Serie borrada.» y un «Esa serie ya no está.»", async ({ request, api }) => {
    const id = await insertHabit(api, { name: `e2e-${Date.now()}-doble` });
    const chat = await linkChat(request, api);
    await startSets(request, chat, id);
    const { body } = await logSets(request, chat, "Press banca 3x8 60", "Press banca");
    const from = calls.length;
    const taps = [callback(chat, dataOf(body, UNDO), messageIdOf(body)), callback(chat, dataOf(body, UNDO), messageIdOf(body))];
    const responses = await Promise.all(taps.map((t) => post(request, t.update)));
    expect(responses.map((r) => r.status())).toEqual([200, 200]);
    const answers = await Promise.all(taps.map((t) => answered(t.id)));
    const said = () => [...answers.map((a) => plain(a.text)), ...linesSince(chat, from)];
    await expect.poll(() => said().filter((t) => t === UNDONE || t === UNDO_GONE).sort(), { message: "un borrado y un «ya no está»" }).toEqual([UNDO_GONE, UNDONE].sort());
    expect(await setsOf(api, id)).toHaveLength(2);
  });

  test("límite de 100 por hábito y día, todo o nada por línea: con 98, «3x» → «Has llegado al máximo de 100 series de este hábito por hoy.» sin apuntar; «2x» en el mismo mensaje sí; luego 1 más → el aviso", async ({ request, api }) => {
    const id = await insertHabit(api, { name: `e2e-${Date.now()}-limite` });
    const chat = await linkChat(request, api);
    const today = await linkToday(chat);
    await seedSets(api, id, [{ day: today, exercise: "Remo", reps: 10, kg: 40, n: 98 }], today);
    await startSets(request, chat, id);
    const { from, body } = await logSets(request, chat, "Press banca 3x8 60\nPress banca 2x8 60", "Press banca");
    await expectLine(chat, from, SET_LIMIT);
    expectExercise(body, "Press banca", { today: [[2, 8, 60]] });
    expect(await setsOf(api, id)).toHaveLength(100);
    const after = await say(request, chat, "Press banca 1x8 60");
    await expectLine(chat, after, SET_LIMIT);
    expect(await setsOf(api, id)).toHaveLength(100);
  });

  test("«✅ Terminar» termina lo pendiente y vuelve al menú del hábito; un texto después ya no apunta (la ayuda)", async ({ request, api }) => {
    const id = await insertHabit(api, { name: `e2e-${Date.now()}-terminar` });
    const chat = await linkChat(request, api);
    await startSets(request, chat, id);
    const { body } = await logSets(request, chat, "Press banca 1x8 60", "Press banca");
    const { from } = await press(request, chat, dataOf(body, DONE), messageIdOf(body));
    const menu = await menuSince(chat, from);
    expect(plain(menu.text).endsWith(menuText(await habitRow(chat, id))), "el menú del hábito").toBe(true);
    const help = plain((await ask(request, chat, "/ayuda")).text);
    expect(plain((await ask(request, chat, "Press banca 1x8 60")).text), "ya no se apunta").toBe(help);
    expect(await setsOf(api, id)).toHaveLength(1);
    // Arbitraje T43-r2: tras «✅ Terminar», «↩️ Deshacer la última» ya no borra: «Esa serie ya no está.».
    await tapSays(request, chat, dataOf(body, UNDO), messageIdOf(body), UNDO_GONE);
    expect(await setsOf(api, id), "la serie sigue").toHaveLength(1);
  });

  test("«✅ Terminar» de la instrucción (antes de apuntar nada) también termina y vuelve al menú", async ({ request, api }) => {
    const id = await insertHabit(api, { name: `e2e-${Date.now()}-terminar-ya` });
    const chat = await linkChat(request, api);
    const { menu, messageId } = await openMenu(request, chat, id);
    const asked = await tapUntil(request, chat, dataOf(menu, SERIES), messageId, ASK_SETS);
    const { from } = await press(request, chat, dataOf(asked, DONE), messageIdOf(asked));
    await menuSince(chat, from);
    await ask(request, chat, "Press banca 1x8 60");
    await settle();
    expect(await setsOf(api, id)).toEqual([]);
  });
});

// ================================================================ 6. Comandos, /cancelar y /ayuda

test.describe("T43: comandos y /cancelar terminan lo pendiente; /ayuda (criterio 6)", () => {
  test("/cancelar con series pendientes → «Cancelado.» y el texto siguiente no se apunta; con una descripción pendiente → «Cancelado.» y no se guarda", async ({ request, api }) => {
    const name = `e2e-${Date.now()}-cancelar`;
    const id = await insertHabit(api, { name });
    const chat = await linkChat(request, api);
    await startSets(request, chat, id);
    expect(plain((await ask(request, chat, "/cancelar")).text)).toBe(CANCELLED);
    await ask(request, chat, "Press banca 1x8 60");
    await settle();
    expect(await setsOf(api, id)).toEqual([]);

    await startDescribe(request, chat, id, name);
    expect(plain((await ask(request, chat, "/cancelar")).text)).toBe(CANCELLED);
    await ask(request, chat, "No se guarda");
    await settle();
    expect((await stored(api, id))?.description).toBeNull();
  });

  for (const command of ["/hoy", "/habitos", "/ayuda", "/nuevo e2e-cmd-nuevo", "/inventado"]) {
    test(`${command.split(" ")[0]} con series pendientes las termina: el texto siguiente no se apunta`, async ({ request, api }) => {
      const id = await insertHabit(api, { name: `e2e-${Date.now()}-cmd` });
      const chat = await linkChat(request, api);
      await startSets(request, chat, id);
      await ask(request, chat, command);
      await ask(request, chat, "Press banca 1x8 60");
      await settle();
      expect(await setsOf(api, id)).toEqual([]);
    });
  }

  test("/hoy con una descripción pendiente la termina: el texto siguiente no se guarda", async ({ request, api }) => {
    const name = `e2e-${Date.now()}-desc-hoy`;
    const id = await insertHabit(api, { name });
    const chat = await linkChat(request, api);
    await startDescribe(request, chat, id, name);
    await ask(request, chat, "/hoy");
    await ask(request, chat, "No se guarda");
    await settle();
    expect((await stored(api, id))?.description).toBeNull();
  });

  test("/ayuda añade «En /habitos, el menú de cada hábito: 🏋️ Series para apuntar tu entrenamiento, 📝 Descripción y 🎯 Objetivo semanal», y lo de /cancelar dice que cancela también apuntar series o escribir una descripción", async ({ request, api }) => {
    const chat = await linkChat(request, api);
    const help = plain((await ask(request, chat, "/ayuda")).text);
    expect(help.split("\n"), "la línea nueva, tal cual").toContain(HELP_LINE);
    const cancel = help.split("\n").filter((l) => /\/cancelar(?![a-z])/.test(l));
    expect(cancel, "una línea de /cancelar").toHaveLength(1);
    expect(cancel[0], "/cancelar: apuntar series").toMatch(/series/i);
    expect(cancel[0], "/cancelar: escribir una descripción").toMatch(/descripción/i);
    for (const command of ["/hoy", "/habitos", "/nuevo", "/ejemplo", "/cancelar", "/vincular", "/desvincular", "/ayuda"]) {
      expect(help, `sigue nombrando ${command}`).toMatch(new RegExp(`${command}(?![a-z])`));
    }
  });
});

// ================================================================ 7. Errores

test.describe("T43: errores (criterio 7)", () => {
  test("el hábito se borra en la web mientras se apuntan series → «Ese hábito ya no existe.», 200 y el texto siguiente ya no apunta", async ({ request, api }) => {
    const id = await insertHabit(api, { name: `e2e-${Date.now()}-se-va` });
    const chat = await linkChat(request, api);
    await startSets(request, chat, id);
    await api.from("habits").delete().eq("id", id);
    const from = await say(request, chat, "Press banca 3x8 60");
    await expectLine(chat, from, GONE);
    const { count } = await api.from("workout_sets").select("id", { count: "exact", head: true }).eq("habit_id", id);
    expect(count).toBe(0);
  });

  test("carrera: apuntar y borrar el hábito a la vez (5 veces) → siempre 200 y una respuesta en español sin el error crudo (lo comprueba el afterEach)", async ({ request, api }) => {
    const chat = await linkChat(request, api);
    for (let i = 0; i < 5; i++) {
      const id = await insertHabit(api, { name: `e2e-${Date.now()}-carrera-${i}` });
      await startSets(request, chat, id);
      const from = calls.length;
      const [res] = await Promise.all([post(request, message(chat, "Press banca 3x8 60\nRemo 2x10 40")), api.from("habits").delete().eq("id", id)]);
      expect(res.status(), `ronda ${i}: 200`).toBe(200);
      await expect.poll(() => bodiesSince(chat, from).length, { message: `ronda ${i}: el bot contesta` }).toBeGreaterThan(0);
      await ask(request, chat, "/cancelar");
    }
  });

  test("con el hábito borrado, «🏋️ Series», «📝 Descripción», «🎯 Objetivo» y elegir un objetivo → «Ese hábito ya no existe.»; con otro id (inexistente) en esos botones, lo mismo; nada cambia", async ({ request, api }) => {
    const id = await insertHabit(api, { name: `e2e-${Date.now()}-fantasma` });
    const keep = await insertHabit(api, { name: `e2e-${Date.now()}-queda` });
    const chat = await linkChat(request, api);
    const { menu, messageId } = await openMenu(request, chat, id);
    const screen = await (await press(request, chat, dataOf(menu, TARGET), messageId)).edit();
    const data = [dataOf(menu, SERIES), dataOf(menu, DESCRIBE), dataOf(menu, TARGET), dataOf(screen, "3"), dataOf(screen, "Todos los días")];
    for (const d of data) expect(d, "el callback_data lleva el id del hábito").toContain(id);
    const before = await snapshot(api);
    for (const d of data) {
      const other = d.replace(id, randomUUID());
      expect(plain((await press(request, chat, other, messageId)).answer.text), `«${other.slice(0, 2)}…» con un id inexistente`).toBe(GONE);
    }
    expect(await snapshot(api)).toBe(before);
    await api.from("habits").delete().eq("id", id);
    for (const d of data) expect(plain((await press(request, chat, d, messageId)).answer.text), `«${d.slice(0, 2)}…» tras borrarlo`).toBe(GONE);
    expect((await stored(api, keep))?.weekly_target, "el otro hábito no cambia").toBe(7);
  });
});

// ================================================================ 8. Con la web

test.describe("T43: el bot y la web dan lo mismo (criterio 8)", () => {
  test("rachas semanales: el menú del bot y las pizarras del historial dicen «2 semanas», «3 semanas» y «1/3»; el objetivo cambiado en el bot se ve en la web al recargar", async ({ request, api, page }) => {
    const name = `e2e-${Date.now()}-paridad`;
    const today = (await botHabitsAfterLink(request, api)).today;
    const id = await insertHabit(api, { name }, exampleWeeks(today));
    const chat = await linkChat(request, api);
    const { menu, messageId } = await openMenu(request, chat, id);
    const screen = await (await press(request, chat, dataOf(menu, TARGET), messageId)).edit();
    const saved = await press(request, chat, dataOf(screen, "3"), messageId);
    const weeklyMenu = await saved.edit();
    expect(linesOf(weeklyMenu).slice(1)).toEqual(["Racha actual: 2 semanas", "Mejor racha: 3 semanas", "Esta semana: 1/3"]);

    await page.goto(`/app/habitos/${id}`);
    await expect(page.getByRole("heading", { level: 1, name, exact: true })).toBeVisible();
    const pairs = (await statsIn(page.locator("main"))).flat().map(([k, v]) => [k, v.replace(/\s*\/\s*/g, "/")]);
    expect(pairs).toContainEqual(["Racha actual", "2 semanas"]);
    expect(pairs).toContainEqual(["Mejor racha", "3 semanas"]);
    expect(pairs).toContainEqual(["Esta semana", "1/3"]);
  });

  test("series: lo apuntado en la web lo ve el bot («hoy» y «La última vez») y lo apuntado en el bot lo ve la web al recargar, con el mismo récord", async ({ request, api, page }) => {
    const name = `e2e-${Date.now()}-gimnasio-web`;
    const id = await insertHabit(api, { name });
    const chat = await linkChat(request, api);
    const today = await linkToday(chat);
    const last = ago(today, 3);
    await seedSets(api, id, [{ day: last, exercise: "Press banca", reps: 8, kg: 60, n: 2 }], today);

    await page.goto(`/app/habitos/${id}`);
    await expect(page.getByRole("heading", { level: 1, name, exact: true })).toBeVisible();
    await field(page, "Ejercicio").fill("Press banca");
    await field(page, "Series").fill("1");
    await field(page, "Repeticiones").fill("10");
    await field(page, "Kg").fill("50");
    await button(page, "Apuntar").click();
    await expect.poll(async () => (await setsOf(api, id)).length, { message: "la web apunta" }).toBe(3);

    await startSets(request, chat, id);
    const { body } = await logSets(request, chat, "Press banca 1x8 62,5", "Press banca");
    expectExercise(body, "Press banca", { today: [[1, 10, 50], [1, 8, 62.5]], last: { day: last, groups: [[2, 8, 60]] } });
    // Arbitraje T43-r2: «62,5 kg × 8», como la web.
    expect(recordLines(body)).toEqual([expect.stringMatching(new RegExp(`^Nuevo récord de peso máximo en Press banca: ${N(62.5)}\\s*kg × ${N(8)}$`))]);

    await page.reload();
    await expect(page.getByRole("heading", { level: 3, name: "Press banca", exact: true })).toBeVisible();
    const main = (await page.locator("main").innerText()).replace(/\s+/g, " ");
    expect(main, "la web ve la serie del bot, después de la suya").toMatch(new RegExp(`${groupsRx([[1, 10, 50]])}.*${groupsRx([[1, 8, 62.5]])}`));
    expect(main, "y la misma «La última vez»").toMatch(new RegExp(`La última vez, el ${dateRx(last)}:\\s*${groupsRx([[2, 8, 60]])}`));
    expect(main, "y el mismo peso máximo").toMatch(new RegExp(`Peso máximo\\s*${N(62.5)}\\s*kg`));
  });
});

// ================================================================ 9. Seguridad

test.describe("T43: seguridad y sin vínculo (criterio 9)", () => {
  test("sin vínculo: /habitos → «Primero vincula tu cuenta…»; los botones nuevos de otro chat dicen algo en el aviso y no cambian nada; un texto de series no apunta", async ({ request, api }) => {
    const id = await insertHabit(api, { name: `e2e-${Date.now()}-ajeno` });
    const chat = await linkChat(request, api);
    const { menu, messageId } = await openMenu(request, chat, id);
    const screen = await (await press(request, chat, dataOf(menu, TARGET), messageId)).edit();
    const data = [dataOf(menu, SERIES), dataOf(menu, DESCRIBE), dataOf(menu, TARGET), dataOf(screen, "3")];
    const before = await snapshot(api);
    const stranger = fakeChat();
    expect(plain((await ask(request, stranger, "/habitos")).text)).toBe(LINK_FIRST);
    for (const d of data) {
      const { answer } = await press(request, stranger, d, 1);
      expect(plain(answer.text).trim(), `«${d.slice(0, 2)}…» sin vínculo dice algo`).not.toBe("");
      expect(plain(answer.text)).not.toBe(TARGET_SAVED);
    }
    await ask(request, stranger, "Press banca 3x8 60");
    await settle();
    expect(await snapshot(api)).toBe(before);
  });

  test("con series pendientes, el webhook sin secreto o con uno incorrecto → 401 y no se apunta nada", async ({ request, api }) => {
    const id = await insertHabit(api, { name: `e2e-${Date.now()}-secreto` });
    const chat = await linkChat(request, api);
    await startSets(request, chat, id);
    for (const secret of [null, "secreto-incorrecto"]) {
      const res = await post(request, message(chat, "Press banca 3x8 60"), secret);
      expect(res.status(), `secreto ${secret === null ? "ausente" : "incorrecto"}`).toBe(401);
    }
    await settle();
    expect(await setsOf(api, id)).toEqual([]);
  });
});

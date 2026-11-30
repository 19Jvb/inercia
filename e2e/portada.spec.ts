import AxeBuilder from "@axe-core/playwright";
import { expect, test as anonymous, type Browser, type Page } from "@playwright/test";
import {
  GENERIC,
  HABIT_TONES,
  LOGIN_URL,
  PALETTE,
  SECUNDARIO,
  SOBRE_TINTA,
  STAYERS,
  button,
  failServerActions,
  families,
  moving,
  near,
  openApp,
  tabTo,
  test as withSession,
  type RGB,
} from "./helpers";

// T34: la portada con scrollytelling y 3D (tasks/todo.md, «Especificación del Orquestador», y PRODUCT.md). Sin sesión y
// sin logins: los envíos de la demo se interceptan (500) y no llegan al servidor. Lo visual (la pista, la esfera, las lamas
// que se encienden, el frenazo de la escena 4, la cámara) se revisa con capturas en el modo 2; aquí, lo comprobable.
//
// Lo que fija Testing (además de la especificación):
// - Las escenas son los <section> de primer nivel de <main> (los que no están dentro de otro <section>), 6 y en orden
//   (T38: sale la escena del relevo de agentes). La 1 (salida) lleva el h1 «Inercia», el lema, «Probar con la cuenta
//   demo», «Entrar» y «Crear cuenta». Las 2 a 6 llevan como primer h2: «Cada día es una lama», «La racha es velocidad»,
//   «Fallar frena, no borra», «También desde Telegram» (con o sin punto final) y, la meta, un h2 con la palabra «meta».
//   La meta lleva otra vez «Probar con la cuenta demo» y el CTA «Dale el primer empujón» → /registro (de T33).
// - Escena 3: la vista previa (el aria-hidden con «Leer 20 minutos») y un texto legible (no aria-hidden) con «ejemplo».
//   Escena 5: el texto «Así se ve en Telegram» (no aria-hidden) y ningún control (button, input, select, textarea ni
//   tabindex): el chat es una ilustración.
// - T38: en la portada no queda nada del relevo: ningún enlace a github.com (ningún <a> cuyo href lo contenga) y ningún
//   texto del documento (nodos de texto fuera de script, style, noscript y template) con las palabras «Orquestador»,
//   «Develop» o «Testing».
// - La ilustración estática: un <svg> (o <img>) aria-hidden de 200×100 px o más en la primera pantalla, fuera del h1.
// - El canvas: aria-hidden, dentro de <main> y en la primera pantalla. Con movimiento reducido o sin WebGL, ninguno.
// - El marcador: el único elemento con el atributo `data-marcador`, cuyo texto son solo cifras, en Big Shoulders con
//   tabular-nums y aria-hidden (es parte de la animación: un número que cambia con el scroll no es contenido).
//   T37: cuenta vueltas (de 0 a 4) y, con movimiento reducido, también cambia con el scroll, sin animación; la etiqueta
//   «vuelta(s)» y el resto del contrato del marcador están en remate.spec.ts.
// - three/R3F se reconocen por contenido, no por nombre de chunk: el global «__THREE__» de three y los mensajes «R3F: …»
//   de React Three Fiber son literales que sobreviven a la minificación (comprobado en three 0.187 y R3F 9.8).
// - WebGL en headless: Chromium usa SwiftShader con --enable-unsafe-swiftshader (playwright.config.ts). Cada test de 3D
//   comprueba primero que hay WebGL; si el entorno no lo tiene, falla con ese mensaje y no en falso.
// - «Sin WebGL» se simula con un init script: getContext("webgl"/"webgl2"/"experimental-webgl") devuelve null.

const DEMO = "Probar con la cuenta demo";
const CTA = "Dale el primer empujón";
const LEMA = "Lo difícil es empezar. Después, todo empuja.";
const TELEGRAM = "Así se ve en Telegram";
/** T38: lo que ya no puede salir en la portada. */
const AGENTS = /\b(Orquestador|Develop|Testing)\b/;
/** Los h2 de las escenas 2 a 6, en orden. */
const SCENES = [/^Cada día es una lama\.?$/, /^La racha es velocidad\.?$/, /^Fallar frena, no borra\.?$/, /^También desde Telegram\.?$/, /\bmeta\b/i];
const THREE_JS = /__THREE__|R3F: /;

const scenes = (page: Page) => page.locator("main section:not(section section)");
const scene = (page: Page, n: number) => scenes(page).nth(n - 1);
const marcador = (page: Page) => page.locator("[data-marcador]");
/** La meta, la última escena (la 6 desde T38). */
const META = 6;

/** Errores de la consola y excepciones sin capturar. */
function watchErrors(page: Page) {
  const errors: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(`consola: ${m.text()}`);
  });
  page.on("pageerror", (e) => errors.push(`excepción: ${e.message}`));
  return errors;
}

/** El cuerpo de cada script que descarga la página y si lleva three/R3F. */
function watchScripts(page: Page) {
  const bodies: Promise<{ url: string; three: boolean }>[] = [];
  page.on("response", (r) => {
    if (r.request().resourceType() !== "script") return;
    bodies.push(r.text().then((t) => ({ url: r.url(), three: THREE_JS.test(t) }), () => ({ url: r.url(), three: false })));
  });
  return () => Promise.all(bodies);
}

const hasWebGL = (page: Page) =>
  page.evaluate(() => {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") ?? c.getContext("webgl"));
  });

/** Los <canvas> del documento: dónde están, si son aria-hidden, su caja en la página y su resolución frente a su caja. */
const canvases = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll("canvas")].map((c) => {
      const r = c.getBoundingClientRect();
      let opacity = 1;
      for (let n: Element | null = c; n; n = n.parentElement) opacity *= parseFloat(getComputedStyle(n).opacity);
      return {
        inMain: c.closest("main") !== null,
        hidden: c.closest('[aria-hidden="true"]') !== null,
        w: r.width,
        h: r.height,
        top: r.top + window.scrollY,
        bottom: r.bottom + window.scrollY,
        opacity,
        scaleX: c.width / Math.max(1, r.width),
        scaleY: c.height / Math.max(1, r.height),
      };
    }),
  );

/** Cuántas ilustraciones estáticas se ven en la primera pantalla (svg o img aria-hidden, ≥ 200×100, fuera del h1). */
const staticArt = (page: Page) =>
  page.evaluate(() => {
    const opacity = (el: Element) => {
      let o = 1;
      for (let n: Element | null = el; n; n = n.parentElement) o *= parseFloat(getComputedStyle(n).opacity);
      return o;
    };
    return [...document.querySelectorAll("main svg, main img")]
      .filter((el) => !el.closest("h1") && !el.parentElement?.closest("svg") && el.closest('[aria-hidden="true"]') !== null)
      .filter((el) => {
        const r = el.getBoundingClientRect();
        const top = r.top + window.scrollY;
        return r.width >= 200 && r.height >= 100 && top < window.innerHeight && getComputedStyle(el).visibility === "visible" && opacity(el) > 0.5;
      }).length;
  });

/** Recorre la página de arriba abajo en pasos de media pantalla y vuelve arriba. */
async function scrollThrough(page: Page, pause = 120) {
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  const step = await page.evaluate(() => window.innerHeight / 2);
  for (let y = 0; y <= height; y += step) {
    await page.evaluate((top) => window.scrollTo(0, top), y);
    await page.waitForTimeout(pause);
  }
}

/** Valores del marcador al bajar de la salida al centro de la escena 4, en 12 pasos (y uno más tras esperar 1 s). */
async function marcadorAlongScenes(page: Page) {
  await expect(marcador(page), "un solo marcador").toHaveCount(1);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(300);
  const target = await scene(page, 4).evaluate((s) => {
    const r = s.getBoundingClientRect();
    return r.top + window.scrollY + r.height / 2 - window.innerHeight / 2;
  });
  const read = async () => ((await marcador(page).textContent()) ?? "").trim();
  const values = [await read()];
  for (let k = 1; k <= 12; k++) {
    await page.evaluate((top) => window.scrollTo(0, top), (target * k) / 12);
    await page.waitForTimeout(200);
    values.push(await read());
  }
  await page.waitForTimeout(1000);
  values.push(await read());
  return values;
}

/**
 * Los textos (h1, h2 y p) de las escenas que no llegan a leerse: para cada uno, se lleva al centro de la pantalla y se
 * sigue bajando de cuarto en cuarto de pantalla (8 intentos); se lee si en algún momento está entero en pantalla, visible
 * y con opacidad efectiva ≥ 0,9. Sin bucles en la página: funciona también con JavaScript desactivado.
 */
async function unreadable(page: Page) {
  const bad: string[] = [];
  await expect(scenes(page), "6 escenas que leer").toHaveCount(6);
  const texts = scenes(page).locator("h1, h2, p");
  const count = await texts.count();
  expect(count, "las escenas tienen texto (h1, h2 o p)").toBeGreaterThanOrEqual(8);
  for (let i = 0; i < count; i++) {
    const el = texts.nth(i);
    const text = ((await el.textContent()) ?? "").replace(/\s+/g, " ").trim();
    if (!text) continue;
    await el.evaluate((e) => e.scrollIntoView({ block: "center" }));
    let seen = { ok: false, opacity: 0 };
    for (let step = 0; step < 8 && !seen.ok; step++) {
      await page.waitForTimeout(150);
      seen = await el.evaluate((e) => {
        let opacity = 1;
        for (let n: Element | null = e; n; n = n.parentElement) opacity *= parseFloat(getComputedStyle(n).opacity);
        const r = e.getBoundingClientRect();
        const inView = r.width > 0 && r.height > 0 && r.top >= 0 && r.bottom <= window.innerHeight;
        return { ok: inView && getComputedStyle(e).visibility === "visible" && opacity >= 0.9, opacity };
      });
      if (!seen.ok) await page.evaluate(() => window.scrollBy(0, window.innerHeight / 4));
    }
    if (!seen.ok) bad.push(`«${text.slice(0, 50)}» (opacidad ${seen.opacity.toFixed(2)})`);
  }
  await page.evaluate(() => window.scrollTo(0, 0));
  return bad;
}

/** La estructura de 6 escenas con lo que fija la cabecera de este archivo. */
async function expectScenes(page: Page) {
  await expect(scenes(page), "6 escenas (<section> de primer nivel en <main>)").toHaveCount(6);
  const salida = scene(page, 1);
  await expect(salida.getByRole("heading", { level: 1, name: "Inercia", exact: true }), "salida: el h1 «Inercia»").toHaveCount(1);
  await expect(salida.getByText(LEMA, { exact: true }), "salida: el lema").toHaveCount(1);
  await expect(salida.getByRole("button", { name: DEMO, exact: true }), "salida: el botón demo").toHaveCount(1);
  for (const name of ["Entrar", "Crear cuenta"]) {
    await expect(salida.getByRole("link", { name, exact: true }), `salida: «${name}»`).toHaveCount(1);
  }
  for (const [i, name] of SCENES.entries()) {
    await expect(scene(page, i + 2).locator("h2").first(), `escena ${i + 2}: su h2`).toHaveText(name);
    await expect(scene(page, i + 2).getByRole("heading", { level: 2, name }), `escena ${i + 2}: el h2 con nombre accesible`).toHaveCount(1);
  }

  const preview = await page.evaluate(() => {
    const all = [...document.querySelectorAll("main section")].filter((s) => !s.parentElement?.closest("section"));
    const root = [...document.querySelectorAll('[aria-hidden="true"], [role="img"]')].find((el) => (el.textContent ?? "").includes("Leer 20 minutos"));
    const third = all[2];
    const own = (el: Element) => [...el.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE).map((n) => n.textContent).join(" ");
    const example = third ? [...third.querySelectorAll("*")].some((el) => /ejemplo/i.test(own(el)) && !el.closest('[aria-hidden="true"]')) : false;
    return { inThird: !!root && !!third && third.contains(root), example };
  });
  expect(preview.inThird, "escena 3: la vista previa de la tarjeta («Leer 20 minutos», aria-hidden o role=img)").toBe(true);
  expect(preview.example, "escena 3: un texto legible (no aria-hidden) que rotula los datos como «ejemplo»").toBe(true);

  const telegram = scene(page, 5);
  await expect(telegram.getByText(TELEGRAM, { exact: true }), `escena 5: «${TELEGRAM}»`).toHaveCount(1);
  expect(
    await telegram.getByText(TELEGRAM, { exact: true }).evaluate((el) => el.closest('[aria-hidden="true"]') === null),
    `escena 5: «${TELEGRAM}» lo leen también los lectores de pantalla (no aria-hidden)`,
  ).toBe(true);
  await expect(telegram.locator('button, input, select, textarea, [tabindex]:not([tabindex="-1"])'), "escena 5: el chat de ejemplo no tiene controles").toHaveCount(0);

  // T38: ni rastro del relevo de agentes ni del repo.
  const relay = await page.evaluate((source) => {
    const re = new RegExp(source);
    const github = [...document.querySelectorAll("a[href]")].map((a) => a.getAttribute("href") ?? "").filter((h) => /github\.com/i.test(h));
    const words: string[] = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (n.parentElement?.closest("script, style, noscript, template")) continue;
      const text = (n.textContent ?? "").replace(/\s+/g, " ").trim();
      if (re.test(text)) words.push(text.slice(0, 60));
    }
    return { github, words };
  }, AGENTS.source);
  expect(relay.github, "T38: enlaces a github.com en la portada").toEqual([]);
  expect(relay.words, "T38: textos con «Orquestador», «Develop» o «Testing» en la portada").toEqual([]);

  const meta = scene(page, META);
  await expect(meta.getByRole("button", { name: DEMO, exact: true }), "meta: el botón demo otra vez").toHaveCount(1);
  await expect(meta.getByRole("link", { name: CTA, exact: true }), `meta: «${CTA}»`).toHaveAttribute("href", "/registro");

  await expect(button(page, DEMO), "dos botones demo en total (salida y meta)").toHaveCount(2);
  for (const name of ["Entrar", "Crear cuenta", CTA]) {
    await expect(page.getByRole("link", { name, exact: true }), `un solo «${name}»`).toHaveCount(1);
  }
}

// ---------------------------------------------------------------- Estructura, con y sin JavaScript

anonymous.describe("T34 · las escenas (6 desde T38)", () => {
  anonymous("6 <section> en orden: la salida (h1, lema y sus 3 acciones), las escenas 2-6 con su h2, la vista previa en la 3, el chat rotulado en la 5 y la meta con la demo y «Dale el primer empujón»; ni enlace a github.com ni «Orquestador», «Develop» o «Testing» (T38)", async ({ page }) => {
    await page.goto("/");
    await expectScenes(page);
  });

  anonymous("todo el texto de las escenas (h1, h2 y párrafos) llega a leerse al bajar: entero en pantalla y con opacidad ≥ 0,9", async ({ page }) => {
    anonymous.setTimeout(180_000);
    await page.goto("/");
    expect(await unreadable(page), "textos que nunca llegan a leerse").toEqual([]);
  });

  anonymous("SSR: el HTML inicial ya trae el h1 «Inercia» y los dos botones demo, y ningún <canvas>", async ({ request }) => {
    const html = await (await request.get("/")).text();
    expect(html, "el h1 con «Inercia» en el HTML").toMatch(/<h1[^>]*>[\s\S]*?Inercia[\s\S]*?<\/h1>/);
    const demos = html.match(/<button[^>]*>(?:(?!<\/button>)[\s\S])*?Probar con la cuenta demo/g) ?? [];
    expect(demos, "los dos botones demo en el HTML").toHaveLength(2);
    expect(html, "ningún <canvas> en el HTML: el 3D se monta en el cliente").not.toMatch(/<canvas/i);
  });
});

anonymous.describe("T34 · sin JavaScript", () => {
  anonymous.use({ javaScriptEnabled: false });

  anonymous("la estructura entera, todo el texto legible, la ilustración estática y ningún canvas", async ({ page }) => {
    anonymous.setTimeout(180_000);
    await page.goto("/");
    await expectScenes(page);
    for (const demo of await button(page, DEMO).all()) {
      await expect(demo).toBeVisible();
      await expect(demo).toBeEnabled();
    }
    expect(await staticArt(page), "la ilustración estática en la primera pantalla").toBeGreaterThan(0);
    expect(await canvases(page), "sin JavaScript no hay canvas").toEqual([]);
    await expect(marcador(page), "el marcador está en el HTML").toHaveCount(1);
    await expect(marcador(page), "el marcador enseña una cifra").toHaveText(/^\d+$/);
    expect(await unreadable(page), "textos que nunca llegan a leerse").toEqual([]);
  });

  anonymous("los enlaces funcionan: «Entrar» → /login, «Crear cuenta» y «Dale el primer empujón» → /registro", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("link", { name: "Entrar", exact: true }).click();
    await expect(page).toHaveURL(LOGIN_URL);
    for (const name of ["Crear cuenta", CTA]) {
      await page.goto("/");
      await page.getByRole("link", { name, exact: true }).click();
      await expect(page).toHaveURL(/\/registro\/?$/);
    }
  });
});

// ---------------------------------------------------------------- 3D, respaldo y carga

anonymous.describe("T34 · 3D en escritorio con WebGL", () => {
  anonymous.use({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 });

  anonymous("carga diferida: mientras el chunk de three no llega se ve la ilustración y no hay canvas; al llegar, un <canvas> aria-hidden en <main> en la primera pantalla; three no va en el JS inicial y no hay errores en la consola", async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto("/login");
    expect(await hasWebGL(page), "este navegador no tiene WebGL: el test no puede comprobar el canvas").toBe(true);

    // Se retiene cada script que lleve three/R3F hasta haber comprobado el estado de «mientras carga».
    const held: string[] = [];
    let release = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    await page.route(/\/_next\/static\/.+\.js(\?.*)?$/, async (route) => {
      const response = await route.fetch();
      const body = await response.body();
      if (THREE_JS.test(body.toString("utf8"))) {
        held.push(route.request().url());
        await gate;
      }
      const headers = { ...response.headers() };
      delete headers["content-encoding"];
      delete headers["content-length"];
      await route.fulfill({ status: response.status(), headers, body });
    });
    try {
      await page.goto("/");
      await expect.poll(() => held.length, { message: "la portada pide un chunk con three/R3F después de cargar" }).toBeGreaterThan(0);
      expect(await canvases(page), "mientras carga el 3D no hay canvas").toEqual([]);
      expect(await staticArt(page), "mientras carga el 3D se ve la ilustración estática").toBeGreaterThan(0);

      const html = await (await page.request.get("/")).text();
      // En Vercel los chunks van en /_next/static/immutable/chunks/; en local, en /_next/static/chunks/ (T35).
      const initial = new Set([...html.matchAll(/static\/(?:immutable\/)?chunks\/[^"'\\\s]+\.js/g)].map((m) => `/_next/${m[0]}`));
      expect(initial.size, "el HTML inicial enlaza chunks de JS").toBeGreaterThan(0);
      expect(held.filter((url) => initial.has(new URL(url).pathname)), "chunks con three/R3F en el HTML inicial").toEqual([]);
    } finally {
      release();
    }

    await expect.poll(async () => (await canvases(page)).length, { message: "aparece el canvas" }).toBeGreaterThan(0);
    await page.waitForTimeout(1500);
    const all = await canvases(page);
    expect(all, "un solo canvas").toHaveLength(1);
    const [canvas] = all;
    expect(canvas.inMain, "el canvas, dentro de <main>").toBe(true);
    expect(canvas.hidden, "el canvas es aria-hidden").toBe(true);
    expect(canvas.top < 800 && canvas.bottom > 0, "el canvas está en la primera pantalla").toBe(true);
    expect(canvas.w >= 200 && canvas.h >= 150, `el canvas tiene tamaño (${canvas.w}×${canvas.h})`).toBe(true);
    expect(canvas.opacity, "el canvas se ve").toBeGreaterThan(0.5);
    expect(errors, "errores en la consola").toEqual([]);
  });

  anonymous("dpr limitado a 1,5: con deviceScaleFactor 2, el canvas no tiene más de 1,5 píxeles por píxel CSS", async ({ page }) => {
    await page.goto("/");
    expect(await hasWebGL(page), "este navegador no tiene WebGL").toBe(true);
    await expect.poll(async () => (await canvases(page)).length, { message: "aparece el canvas" }).toBeGreaterThan(0);
    await page.waitForTimeout(1000);
    const [canvas] = await canvases(page);
    expect(canvas.scaleX, "píxeles del canvas por píxel CSS (ancho)").toBeLessThanOrEqual(1.51);
    expect(canvas.scaleY, "píxeles del canvas por píxel CSS (alto)").toBeLessThanOrEqual(1.51);
  });

  anonymous("el scroll de las escenas 1-4 hace pintar el canvas y, en la meta (fuera de pantalla), el render se pausa: 0 llamadas de dibujo en 1,5 s", async ({ page }) => {
    await page.addInitScript(() => {
      const w = window as unknown as Record<string, number>;
      w.__draws = 0;
      for (const ctor of [window.WebGLRenderingContext, window.WebGL2RenderingContext]) {
        if (!ctor) continue;
        const proto = ctor.prototype as unknown as Record<string, (...args: unknown[]) => unknown>;
        for (const name of ["drawArrays", "drawElements", "drawArraysInstanced", "drawElementsInstanced", "drawRangeElements"]) {
          const original = proto[name];
          if (typeof original !== "function") continue;
          proto[name] = function (this: unknown, ...args: unknown[]) {
            w.__draws++;
            return original.apply(this, args);
          };
        }
      }
    });
    const draws = () => page.evaluate(() => (window as unknown as Record<string, number>).__draws);
    await page.goto("/");
    await expect(scenes(page), "6 escenas").toHaveCount(6);
    expect(await hasWebGL(page), "este navegador no tiene WebGL").toBe(true);
    await expect.poll(async () => (await canvases(page)).length, { message: "aparece el canvas" }).toBeGreaterThan(0);
    await page.waitForTimeout(1000);

    const before = await draws();
    const target = await scene(page, 4).evaluate((s) => s.getBoundingClientRect().top + window.scrollY);
    for (let k = 1; k <= 10; k++) {
      await page.evaluate((top) => window.scrollTo(0, top), (target * k) / 10);
      await page.waitForTimeout(150);
    }
    expect(await draws(), "al hacer scroll por las escenas 1-4 el canvas pinta").toBeGreaterThan(before);

    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await page.waitForTimeout(1000);
    const resting = await draws();
    await page.waitForTimeout(1500);
    expect((await draws()) - resting, "llamadas de dibujo con la portada en la meta (el canvas fuera de pantalla)").toBe(0);
  });
});

anonymous.describe("T34 · respaldo sin 3D", () => {
  anonymous.use({ viewport: { width: 1280, height: 800 } });

  anonymous("sin WebGL: la ilustración estática, ningún canvas en toda la página y sin errores en la consola", async ({ page }) => {
    await page.addInitScript(() => {
      for (const ctor of [window.HTMLCanvasElement, window.OffscreenCanvas]) {
        if (!ctor) continue;
        const proto = ctor.prototype as unknown as { getContext: (type: string, ...rest: unknown[]) => unknown };
        const original = proto.getContext;
        proto.getContext = function (this: unknown, type: string, ...rest: unknown[]) {
          return /webgl/i.test(type) ? null : original.call(this, type, ...rest);
        };
      }
    });
    const errors = watchErrors(page);
    await page.goto("/");
    expect(await hasWebGL(page), "la simulación quita WebGL").toBe(false);
    await page.waitForTimeout(2000);
    expect(await staticArt(page), "la ilustración estática en la primera pantalla").toBeGreaterThan(0);
    await scrollThrough(page);
    expect(await canvases(page), "sin WebGL no hay canvas").toEqual([]);
    await page.evaluate(() => window.scrollTo(0, 0));
    expect(await staticArt(page), "la ilustración sigue al volver arriba").toBeGreaterThan(0);
    expect(errors, "errores en la consola").toEqual([]);
  });

  anonymous("con movimiento reducido: la ilustración, ningún canvas, nada se desplaza ni escala (tampoco lo ligado al scroll), el marcador sigue el scroll (T37) y sin errores", async ({ page }) => {
    const errors = watchErrors(page);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    await expect(scenes(page), "6 escenas").toHaveCount(6);
    await page.waitForTimeout(2000);
    expect(await staticArt(page), "la ilustración estática en la primera pantalla").toBeGreaterThan(0);

    const values = await marcadorAlongScenes(page);
    expect(values.every((v) => /^\d+$/.test(v)), `el marcador enseña cifras: ${values.join(", ")}`).toBe(true);
    // T37 (triaje, punto 3): con movimiento reducido el valor también se actualiza con el scroll, sin animación.
    const numbers = values.map(Number);
    expect(numbers.every((n, i) => i === 0 || n >= numbers[i - 1]), `con reduce, al bajar el marcador no baja: ${values.join(", ")}`).toBe(true);
    expect(numbers.at(-1)!, `con reduce, al llegar a la escena 4 el marcador ha subido: ${values.join(", ")}`).toBeGreaterThan(numbers[0]);

    await scrollThrough(page);
    expect(await canvases(page), "con movimiento reducido no hay canvas").toEqual([]);
    // Las animaciones vivas (también las ligadas al scroll, que no tienen duración) que tocan algo más que la opacidad.
    const scrollTop = await scene(page, 3).evaluate((s) => s.getBoundingClientRect().top + window.scrollY);
    await page.evaluate((top) => window.scrollTo(0, top), scrollTop);
    await page.waitForTimeout(300);
    const live = await page.evaluate(() =>
      document.getAnimations().flatMap((a) => {
        const effect = a.effect as KeyframeEffect | null;
        const props = new Set((effect?.getKeyframes() ?? []).flatMap((k) => Object.keys(k)));
        for (const meta of ["offset", "computedOffset", "easing", "composite"]) props.delete(meta);
        if (a instanceof CSSTransition) props.add(a.transitionProperty);
        const moved = [...props].filter((p) => p !== "opacity");
        const target = effect?.target as Element | null;
        return moved.length ? [`${target?.tagName.toLowerCase() ?? "?"} «${(target?.textContent ?? "").trim().slice(0, 30)}»: ${moved.join("+")}`] : [];
      }),
    );
    expect(live, "con reduce, animaciones que mueven algo").toEqual([]);
    expect(await moving(page, ""), "con reduce, transiciones o animaciones declaradas que no son de opacidad").toEqual([]);
    await page.evaluate(() => window.scrollTo(0, 0));
    expect(await staticArt(page), "la ilustración sigue al volver arriba").toBeGreaterThan(0);
    expect(errors, "errores en la consola").toEqual([]);
  });
});

// T36: la ilustración estática con la paleta «Azul noche». Cada fill y stroke pintado de sus formas es un color de la
// paleta (±4 por canal: la base, el azul de stayers, los textos secundarios, los tonos de hábito y el blanco) o un matiz
// de la madera y el fondo: una mezcla de dos de tiza, lama, veta, tinta y blanco (±6 por canal, para variar las lamas o
// sombrearlas); nada del
// azul provisional #8EC5FF de T34-r3 ni de la paleta de T33. Lleva la madera (lama) y el azul #2E5BA8 (las lamas
// encendidas, con el azul del hábito de ejemplo). Sin degradados (T34): un fill o stroke con url() solo puede apuntar a un
// <pattern>, cuyas formas se miran igual. El canvas se revisa con capturas en el modo 2 (con la luz, sus píxeles no son
// los colores planos).
const ALLOWED: RGB[] = [...Object.values(PALETTE), STAYERS, SECUNDARIO, SOBRE_TINTA, ...Object.values(HABIT_TONES), [255, 255, 255]];
const WOOD: RGB[] = [PALETTE.tiza, PALETTE.lama, PALETTE.veta, PALETTE.tinta, [255, 255, 255]];
/** c está (±tol por canal) en el segmento que va de p a q: una mezcla de los dos. */
const onMix = (c: RGB, p: RGB, q: RGB, tol: number) => {
  const d = q.map((v, k) => v - p[k]);
  const dd = d.reduce((s, v) => s + v * v, 0);
  const t = Math.max(0, Math.min(1, dd ? c.reduce((s, v, k) => s + (v - p[k]) * d[k], 0) / dd : 0));
  return p.every((v, k) => Math.abs(v + t * d[k] - c[k]) <= tol);
};
const inArtPalette = (c: RGB) => ALLOWED.some((p) => near(c, p, 4)) || WOOD.some((p, i) => WOOD.some((q, j) => j > i && onMix(c, p, q, 6)));

anonymous.describe("T36 · la ilustración con la paleta Azul noche", () => {
  anonymous.use({ viewport: { width: 1280, height: 800 } });

  anonymous("con movimiento reducido, la ilustración estática solo usa colores de la paleta nueva (o matices de su madera), con la lama y el azul #2E5BA8, y sin degradados", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    await page.waitForTimeout(1000);
    expect(await staticArt(page), "la ilustración estática en la primera pantalla").toBeGreaterThan(0);
    const art = await page.evaluate(() => {
      const svg = [...document.querySelectorAll("main svg")]
        .filter((el) => !el.closest("h1") && !el.parentElement?.closest("svg") && el.closest('[aria-hidden="true"]') !== null)
        .map((el) => ({ el, area: el.getBoundingClientRect().width * el.getBoundingClientRect().height }))
        .sort((a, b) => b.area - a.area)[0]?.el;
      if (!svg) return null;
      const ctx = document.createElement("canvas").getContext("2d")!;
      const rgb = (c: string) => {
        ctx.clearRect(0, 0, 1, 1);
        ctx.fillStyle = "rgba(0, 0, 0, 0)";
        ctx.fillStyle = c;
        ctx.fillRect(0, 0, 1, 1);
        const d = ctx.getImageData(0, 0, 1, 1).data;
        return d[3] > 0 ? [d[0], d[1], d[2]] : null;
      };
      const colors: number[][] = [];
      const gradients: string[] = [];
      for (const el of svg.querySelectorAll("path, rect, circle, ellipse, line, polyline, polygon, text, tspan, use")) {
        const s = getComputedStyle(el);
        for (const paint of [s.fill, s.stroke]) {
          if (!paint || paint === "none") continue;
          const ref = paint.match(/url\(["']?#([^"')]+)/);
          if (ref) {
            const target = svg.ownerDocument.getElementById(ref[1]);
            if (target?.tagName.toLowerCase() !== "pattern") gradients.push(`${el.tagName.toLowerCase()} → ${paint} (${target?.tagName ?? "?"})`);
            continue;
          }
          const c = rgb(paint);
          if (c) colors.push(c);
        }
      }
      return { colors, gradients };
    });
    expect(art, "el svg de la ilustración").not.toBeNull();
    const foreign = [...new Set(art!.colors.map((c) => c.join(",")))].filter((c) => !inArtPalette(c.split(",").map(Number) as RGB));
    expect(foreign, "colores de la ilustración fuera de la paleta Azul noche").toEqual([]);
    expect(art!.gradients, "sin degradados").toEqual([]);
    expect(art!.colors.some((c) => near(c as RGB, PALETTE.lama, 4)), "la madera: lama #E8DCC6").toBe(true);
    expect(art!.colors.some((c) => near(c as RGB, PALETTE.azul, 4)), "el azul #2E5BA8 (lamas encendidas y banda)").toBe(true);
  });
});

anonymous.describe("T34 · carga", () => {
  anonymous("/login y /registro no descargan three ni R3F (y / sí, tras cargar: la detección funciona)", async ({ page }) => {
    for (const path of ["/login", "/registro"]) {
      const scripts = watchScripts(page);
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      await page.waitForTimeout(1500);
      const all = await scripts();
      expect(all.length, `${path}: descarga JS`).toBeGreaterThan(0);
      expect(all.filter((s) => s.three).map((s) => s.url), `${path}: scripts con three/R3F`).toEqual([]);
      page.removeAllListeners("response");
    }
    const scripts = watchScripts(page);
    await page.goto("/");
    expect(await hasWebGL(page), "este navegador no tiene WebGL").toBe(true);
    await expect.poll(async () => (await canvases(page)).length, { message: "aparece el canvas" }).toBeGreaterThan(0);
    expect((await scripts()).some((s) => s.three), "en / se descarga three/R3F: si no, la detección no vale").toBe(true);
  });

  anonymous("el LCP es texto de la salida (el h1, el lema, la explicación o el CTA), no una imagen ni el canvas", async ({ page }) => {
    await page.goto("/");
    await page.waitForTimeout(2500);
    const lcp = await page.evaluate(
      () =>
        new Promise<{ url: string; inSalida: boolean; decorative: boolean; tag: string; text: string } | null>((resolve) => {
          new PerformanceObserver((list) => {
            const entry = list.getEntries().at(-1) as (PerformanceEntry & { element: Element | null; url: string }) | undefined;
            const el = entry?.element ?? null;
            const salida = [...document.querySelectorAll("main section")].find((s) => !s.parentElement?.closest("section"));
            resolve(
              entry
                ? {
                    url: entry.url,
                    inSalida: !!el && !!salida && salida.contains(el),
                    decorative: !!el?.closest('[aria-hidden="true"]'),
                    tag: el?.tagName.toLowerCase() ?? "",
                    text: (el?.textContent ?? "").trim().slice(0, 60),
                  }
                : null,
            );
          }).observe({ type: "largest-contentful-paint", buffered: true });
          setTimeout(() => resolve(null), 3000);
        }),
    );
    expect(lcp, "hay una entrada de LCP").not.toBeNull();
    expect(lcp!.url, `el LCP es texto, no una imagen (${lcp!.tag} «${lcp!.text}»)`).toBe("");
    expect(lcp!.inSalida && !lcp!.decorative, `el LCP está en la salida y no es decorativo (${lcp!.tag} «${lcp!.text}»)`).toBe(true);
  });
});

withSession("T34 · /app no descarga three ni R3F", async ({ page }) => {
  const scripts = watchScripts(page);
  await openApp(page);
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(1500);
  const all = await scripts();
  expect(all.length, "/app descarga JS").toBeGreaterThan(0);
  expect(all.filter((s) => s.three).map((s) => s.url), "/app: scripts con three/R3F").toEqual([]);
});

// ---------------------------------------------------------------- El marcador

anonymous.describe("T34 · el marcador", () => {
  anonymous.use({ viewport: { width: 1280, height: 800 } });

  anonymous("un solo [data-marcador] aria-hidden con cifras en Big Shoulders tabulares, en pantalla en la salida y en la escena 4, que sube al bajar por las escenas 1-4 (nunca baja)", async ({ page }) => {
    await page.goto("/");
    await expect(scenes(page), "6 escenas").toHaveCount(6);
    const m = marcador(page);
    await expect(m, "un solo marcador").toHaveCount(1);
    await expect(m).toBeInViewport();
    const look = await m.evaluate((el) => ({
      hidden: el.closest('[aria-hidden="true"]') !== null,
      numeric: getComputedStyle(el).fontVariantNumeric,
      inCanvas: el.closest("canvas") !== null,
    }));
    expect(look.hidden, "el marcador es aria-hidden").toBe(true);
    expect(look.numeric, "cifras tabulares").toContain("tabular-nums");
    expect(await families(m), "el marcador en Big Shoulders").toContain("bigshoulders");

    const values = await marcadorAlongScenes(page);
    expect(values.every((v) => /^\d+$/.test(v)), `el marcador enseña cifras: ${values.join(", ")}`).toBe(true);
    const numbers = values.map(Number);
    expect(numbers.every((n, i) => i === 0 || n >= numbers[i - 1]), `al bajar, el marcador no baja: ${values.join(", ")}`).toBe(true);
    expect(numbers.at(-1)!, `al llegar a la escena 4 el marcador ha subido: ${values.join(", ")}`).toBeGreaterThan(numbers[0]);
    await expect(m, "el marcador se ve en la escena 4").toBeInViewport();
  });
});

// ---------------------------------------------------------------- Calidad: axe, teclado y móvil

anonymous.describe("T34 · calidad", () => {
  anonymous("D-11 · axe sin serious ni critical en cada escena (traída a pantalla) y en la página entera, con y sin movimiento reducido", async ({ page }) => {
    anonymous.setTimeout(180_000);
    const serious = async (include?: string) => {
      const builder = new AxeBuilder({ page }).exclude("nextjs-portal");
      const { violations } = await (include ? builder.include(include) : builder).analyze();
      return violations
        .filter((v) => v.impact === "serious" || v.impact === "critical")
        .map((v) => `${v.impact} ${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`);
    };
    await page.goto("/");
    await expect(scenes(page), "6 escenas").toHaveCount(6);
    await page.waitForTimeout(1500);
    expect(await serious(), "página entera, arriba").toEqual([]);
    await page.evaluate(() =>
      [...document.querySelectorAll("main section")]
        .filter((s) => !s.parentElement?.closest("section"))
        .forEach((s, i) => s.setAttribute("data-e2e-escena", String(i + 1))),
    );
    for (let n = 1; n <= META; n++) {
      await scene(page, n).evaluate((s) => s.scrollIntoView({ block: "start" }));
      await page.waitForTimeout(600);
      expect(await serious(`[data-e2e-escena="${n}"]`), `escena ${n}`).toEqual([]);
    }
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    await page.waitForTimeout(1000);
    expect(await serious(), "página entera con movimiento reducido").toEqual([]);
  });

  anonymous("D-11 · solo con teclado: Tab llega (con foco visible) al demo de la salida y al demo de la meta, y Enter en este con 500 anuncia el genérico en la meta", async ({ page }) => {
    await page.goto("/");
    await expect(scenes(page), "6 escenas").toHaveCount(6);
    await tabTo(page, scene(page, 1).getByRole("button", { name: DEMO, exact: true }));
    await failServerActions(page);
    await page.goto("/");
    await expect(scenes(page), "6 escenas").toHaveCount(6);
    await tabTo(page, scene(page, META).getByRole("button", { name: DEMO, exact: true }));
    await page.keyboard.press("Enter");
    await expect(scene(page, META).getByRole("alert").filter({ hasText: GENERIC })).toBeVisible();
  });

  anonymous("D-12 · a 375×812: sin scroll horizontal en ninguna escena y los dos demos, «Entrar», «Crear cuenta» y «Dale el primer empujón» ≥ 44×44", async ({ page }) => {
    const errors = watchErrors(page);
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto("/");
    await expect(scenes(page), "6 escenas").toHaveCount(6);
    for (let n = 1; n <= META; n++) {
      await scene(page, n).evaluate((s) => s.scrollIntoView({ block: "center" }));
      await page.waitForTimeout(300);
      const { scrollWidth, clientWidth } = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }));
      expect(scrollWidth, `scroll horizontal a 375 px en la escena ${n}`).toBeLessThanOrEqual(clientWidth);
    }
    const targets = [
      ...(await button(page, DEMO).all()),
      page.getByRole("link", { name: "Entrar", exact: true }),
      page.getByRole("link", { name: "Crear cuenta", exact: true }),
      page.getByRole("link", { name: CTA, exact: true }),
    ];
    expect(targets.length, "los dos demos y los 3 enlaces").toBe(5);
    for (const target of targets) {
      await target.scrollIntoViewIfNeeded();
      const box = await target.boundingBox();
      const name = ((await target.textContent()) ?? "").trim();
      expect(box, `«${name}» visible`).not.toBeNull();
      expect(box!.width, `ancho de «${name}»`).toBeGreaterThanOrEqual(44);
      expect(box!.height, `alto de «${name}»`).toBeGreaterThanOrEqual(44);
    }
    expect(errors, "errores en la consola").toEqual([]);
  });
});

// ---------------------------------------------------------------- T39: el 3D arranca casi al instante al hacer scroll

// T39 (tasks/todo.md): el chunk de three/R3F se descarga en segundo plano en cuanto la página está asentada, pero three no
// se evalúa ni se monta hasta los 2,5 s (en idle) o el primer scroll; al hacer scroll, el montaje no espera a la red.
//
// Lo que fija Testing:
// - «Asentada» = después del evento load y del pintado del LCP (la última entrada «largest-contentful-paint» que ve la
//   página): la descarga anticipada empieza después de los dos (no compite con la carga ni retrasa el LCP; T39-r1, F-1:
//   aquí el load llega antes que el LCP) y antes del scroll. Como el HTML inicial no puede enlazar chunks de three (T34,
//   «carga diferida»), el aviso de descarga lo añade el cliente.
// - «Evaluado» = el global «__THREE__» que three define al evaluarse (se espía con un setter); «montado» = un <canvas> en
//   el documento; «listo» = el canvas se ve (opacidad efectiva > 0,5, como en T34) y ya ha dibujado (una llamada de
//   dibujo de WebGL). Los tiempos, en ms desde el inicio de la navegación (performance.now() de la página).
// - Los chunks de three se reconocen por contenido (THREE_JS), cargando antes / en otro contexto sin limitar.
// - La red lenta es la «Fast 3G» de DevTools (562,5 ms de latencia, 1,44 Mbit/s de bajada) y la CPU va ×4, por CDP.
// - Medida de la base (HEAD de T38, build de producción local, 5 repeticiones, mediana; scroll con la rueda a 1,5 s del
//   load): listo a 2,89 s del scroll (2,87-2,92). Con la misma base y un <link rel="prefetch"> del chunk inyectado en el
//   load (la técnica que pide la tarea, simulada sin tocar src/): 1,27 s (1,25-1,30). Umbral: 1,7 s.
const FAST_3G = { offline: false, latency: 562.5, downloadThroughput: 180_000, uploadThroughput: 84_375 };
const SETTLE_MS = 1500;
const READY_AFTER_SCROLL_MS = 1700;
const IDLE_MS = 2500;

/** Apunta en window.__t (ms desde la navegación) el load, la evaluación de three, el canvas, cuándo se ve y el primer dibujo. */
async function watchMount(page: Page) {
  await page.addInitScript(() => {
    const t: Record<string, number> = {};
    (window as unknown as { __t: Record<string, number> }).__t = t;
    let three: unknown;
    Object.defineProperty(window, "__THREE__", {
      configurable: true,
      get: () => three,
      set: (v) => {
        three = v;
        t.three ??= performance.now();
      },
    });
    for (const ctor of [window.WebGLRenderingContext, window.WebGL2RenderingContext]) {
      if (!ctor) continue;
      const proto = ctor.prototype as unknown as Record<string, (...args: unknown[]) => unknown>;
      for (const name of ["drawArrays", "drawElements", "drawArraysInstanced", "drawElementsInstanced", "drawRangeElements"]) {
        const original = proto[name];
        if (typeof original !== "function") continue;
        proto[name] = function (this: unknown, ...args: unknown[]) {
          t.draw ??= performance.now();
          return original.apply(this, args);
        };
      }
    }
    const tick = () => {
      const c = document.querySelector("canvas");
      if (c) {
        t.canvas ??= performance.now();
        let o = 1;
        for (let n: Element | null = c; n; n = n.parentElement) o *= parseFloat(getComputedStyle(n).opacity);
        if (o > 0.5) t.visible ??= performance.now();
      }
      if (t.visible === undefined) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    addEventListener("load", () => (t.load = performance.now()));
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) t.lcp = e.startTime;
    }).observe({ type: "largest-contentful-paint", buffered: true });
  });
}

const mountTimes = (page: Page) => page.evaluate(() => ({ ...(window as unknown as { __t: Record<string, number> }).__t }));
const ready = (t: Record<string, number>) => (t.visible !== undefined && t.draw !== undefined ? Math.max(t.visible, t.draw) : undefined);

/** Los pathname de los chunks con three/R3F: se carga / sin limitar en otro contexto, se espera al canvas y se mira cada .js. */
async function threeChunks(browser: Browser) {
  const context = await browser.newContext();
  try {
    const page = await context.newPage();
    await page.goto("/");
    expect(await hasWebGL(page), "este navegador no tiene WebGL: el test no puede comprobar el canvas").toBe(true);
    await expect.poll(async () => (await canvases(page)).length, { message: "aparece el canvas" }).toBeGreaterThan(0);
    const urls = await page.evaluate(() => [
      ...new Set(
        performance
          .getEntriesByType("resource")
          .map((e) => new URL(e.name))
          .filter((u) => u.origin === location.origin && u.pathname.endsWith(".js"))
          .map((u) => u.href),
      ),
    ]);
    const found: string[] = [];
    for (const url of urls) if (THREE_JS.test(await (await page.request.get(url)).text())) found.push(new URL(url).pathname);
    expect(found.length, "hay chunks con three/R3F en / (si no, la detección no vale)").toBeGreaterThan(0);
    return found;
  } finally {
    await context.close();
  }
}

/** La primera descarga de cada chunk según Resource Timing (ms desde la navegación); start/end null si no hay ninguna. */
const chunkTimings = (page: Page, paths: string[]) =>
  page.evaluate(
    (paths) =>
      paths.map((path) => {
        const entries = (performance.getEntriesByType("resource") as PerformanceResourceTiming[]).filter((e) => new URL(e.name).pathname === path);
        const ends = entries.map((e) => e.responseEnd).filter((v) => v > 0);
        return {
          path,
          start: entries.length ? Math.round(Math.min(...entries.map((e) => e.startTime))) : null,
          end: ends.length ? Math.round(Math.min(...ends)) : null,
        };
      }),
    paths,
  );

anonymous.describe("T39 · el 3D arranca casi al instante al hacer scroll", () => {
  anonymous.use({ viewport: { width: 1280, height: 800 } });

  anonymous("sin scroll y sin limitar la red: el chunk de three se descarga entero antes de los 2,5 s (y después del load), pero three no se evalúa ni hay canvas hasta los 2,5 s; después el canvas llega solo, sin errores", async ({ page, browser }) => {
    const paths = await threeChunks(browser);
    const errors = watchErrors(page);
    await watchMount(page);
    await page.goto("/");
    await expect
      .poll(async () => (await chunkTimings(page, paths)).every((c) => c.end !== null), {
        message: "los chunks de three se descargan sin hacer scroll",
        timeout: 10_000,
      })
      .toBe(true);
    await expect.poll(async () => ready(await mountTimes(page)), { message: "sin scroll, el canvas llega solo (el camino de los 2,5 s)", timeout: 15_000 }).toBeDefined();
    expect(await page.evaluate(() => window.scrollY), "el test no ha hecho scroll").toBe(0);

    const t = await mountTimes(page);
    const chunks = await chunkTimings(page, paths);
    const report = `load ${Math.round(t.load)} · LCP ${Math.round(t.lcp)} · chunks ${JSON.stringify(chunks)} · three ${Math.round(t.three)} · canvas ${Math.round(t.canvas)} (ms desde la navegación)`;
    for (const c of chunks) {
      expect(c.end!, `${c.path}: descargado antes de los 2,5 s, sin scroll (${report})`).toBeLessThan(IDLE_MS);
      expect(c.start!, `${c.path}: la descarga empieza con la página asentada, tras el load (${report})`).toBeGreaterThanOrEqual(t.load - 1);
      expect(t.lcp, `hay LCP (${report})`).toBeDefined();
      expect(c.start!, `${c.path}: la descarga empieza tras el pintado del LCP (${report})`).toBeGreaterThanOrEqual(t.lcp - 1);
    }
    expect(t.three, `three no se evalúa antes de los 2,5 s (${report})`).toBeGreaterThanOrEqual(IDLE_MS);
    expect(t.canvas, `el canvas no se monta antes de los 2,5 s (${report})`).toBeGreaterThanOrEqual(IDLE_MS);
    expect(errors, "errores en la consola").toEqual([]);
  });

  anonymous("con Fast 3G y la CPU ×4: a 1,5 s del load el chunk de three ya se está descargando pero no hay canvas ni three evaluado; tras el scroll, el canvas está listo (se ve y dibuja) en ≤ 1,7 s (la base: 2,9 s)", async ({ page, browser }) => {
    anonymous.setTimeout(120_000);
    const paths = await threeChunks(browser);
    const errors = watchErrors(page);
    await watchMount(page);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Network.enable");
    await cdp.send("Network.emulateNetworkConditions", FAST_3G);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    const requested = new Set<string>();
    page.on("request", (r) => {
      const path = new URL(r.url()).pathname;
      if (paths.includes(path)) requested.add(path);
    });

    await page.goto("/", { waitUntil: "load", timeout: 60_000 });
    expect(await hasWebGL(page), "este navegador no tiene WebGL").toBe(true);
    await page.waitForTimeout(SETTLE_MS);

    const before = await mountTimes(page);
    expect(await canvases(page), "antes del scroll (y de los 2,5 s) no hay canvas").toEqual([]);
    expect(before.three, "antes del scroll (y de los 2,5 s) three no se ha evaluado").toBeUndefined();
    expect.soft([...requested].sort(), "antes del scroll ya se han pedido los chunks de three (descarga en segundo plano)").toEqual([...paths].sort());

    await page.mouse.move(640, 400);
    const scrollAt = await page.evaluate(() => performance.now());
    await page.mouse.wheel(0, 400);
    await expect.poll(async () => ready(await mountTimes(page)), { message: "tras el scroll, el canvas se ve y dibuja", timeout: 20_000 }).toBeDefined();

    const t = await mountTimes(page);
    const chunks = await chunkTimings(page, paths);
    const report = `load ${Math.round(t.load)} · LCP ${Math.round(t.lcp)} · scroll ${Math.round(scrollAt)} · chunks ${JSON.stringify(chunks)} · three ${Math.round(t.three)} · canvas ${Math.round(t.canvas)} · se ve ${Math.round(t.visible)} · dibuja ${Math.round(t.draw)} (ms desde la navegación)`;
    for (const c of chunks) {
      expect.soft(c.start!, `${c.path}: la descarga empieza antes del scroll (${report})`).toBeLessThan(scrollAt);
      expect.soft(c.start!, `${c.path}: la descarga empieza con la página asentada, tras el load (${report})`).toBeGreaterThanOrEqual(t.load - 1);
      expect.soft(c.start!, `${c.path}: la descarga empieza tras el pintado del LCP (${report})`).toBeGreaterThanOrEqual(t.lcp - 1);
    }
    expect(Math.round(ready(t)! - scrollAt), `ms del scroll al canvas listo; umbral ${READY_AFTER_SCROLL_MS} (${report})`).toBeLessThanOrEqual(READY_AFTER_SCROLL_MS);
    expect(errors, "errores en la consola").toEqual([]);
  });
});

import { expect, test as anonymous, type Locator, type Page } from "@playwright/test";
import {
  GENERIC,
  HABIT_TONES,
  MADRID,
  PALETTE,
  SECUNDARIO,
  STAYERS,
  announced,
  button,
  cleanUp,
  contrast,
  dayAt,
  dayButton,
  failServerActions,
  field,
  firstFamily,
  mark,
  near,
  openApp,
  paint,
  prefix,
  rectOf,
  regions,
  seed,
  seenFills,
  shownToday,
  sprinterRows,
  test as withSession,
  type Box,
  type RGB,
} from "./helpers";

// T37: el remate de la revisión final de diseño (tasks/todo.md, «Triaje del Orquestador», puntos 1 a 8). Aquí, lo que se
// puede medir de forma robusta; lo visual (el hueco y la veta en el 3D, el barniz, el aire de la placa de salida, la
// cámara de la escena 4 a 1440) lo revisa Testing con capturas en el modo 2, y el revisor de impeccable.
//
// Lo que fija Testing (además del triaje):
// - La placa del marcador es [data-marcador] (solo la cifra, como en T34) o su ancestro más cercano con fondo opaco
//   (alfa ≥ 0,9). Su texto (textContent, con los espacios normalizados) es «<n> vuelta» si n = 1 y «<n> vueltas» si no,
//   con n de 0 a 4. Empieza en 0 arriba del todo, no baja al bajar, en el centro de la escena 4 vale 3 o más y llega a 4
//   antes del final de la página. Con movimiento reducido también cambia con el scroll, y la placa no anima nada.
// - La veta en la ilustración: formas (o un <g>, o el propio <svg>) con fill/stroke url(#…) a un <pattern> o con
//   filter url(#…) a un <filter>, que cubren al menos el 10 % de la ilustración.
// - El rojo de esprínter (#C2452E, ±3) en la portada solo vale en la ilustración (la pista pintada), en la franja de meta
//   y en la línea de hoy de la tarjeta de ejemplo (bajo su «Hoy»). La cabecera (role=banner) conserva su franja.
// - El color de error es el token aviso #9E3241 (±3): el texto de los mensajes de error es ese color.
//
// T38: la última ronda de diseño (tasks/todo.md). Desde T38 la portada tiene 6 escenas (sale la del relevo de agentes; la
// meta es la 6). Sustituye los contratos de T37 del hueco, la madera, los choques con la placa y la línea de salida:
// - El hueco. Para buscarlo se captura una sola cosa (el canvas o la ilustración: todo lo demás, visibility hidden) y se
//   mira la «mancha de tinta»: píxeles oscuros de tinta (contraste ≥ 7:1 con la tiza y azul − rojo ≤ 45, para no contar
//   el azul de las lamas a la sombra), erosionados 7×7 (fuera los trazos finos: los bordes de la pista), en componentes
//   conexas. Una mancha de hueco es una componente de área ≥ 0,1 % de la captura y al menos 1,8 veces más ancha que alta
//   (la esfera es redonda). El gris del hueco antiguo es #929598 (±8).
//   - En la salida (scroll 0) no hay hueco: ni en el canvas (con 3D) ni en la ilustración estática hay mancha de hueco
//     ni más del 0,2 % de píxeles del gris.
//   - La ilustración estática enseña la pista intacta siempre (también donde se ve en la escena 4): lo mismo que en la
//     salida y, si quedan elementos [data-hueco] con caja en pantalla, en su caja se ve madera (≥ 60 %, ver `woodShare`):
//     las lamas siguen en su sitio. Con movimiento reducido el hueco ya no se exige en la ilustración: lo cuenta el texto
//     de la escena 4 («queda un hueco en la pista»), y el hueco con 3D es lo que se mide.
//   - Con 3D, en el centro de la escena 4 hay una mancha de hueco y en su caja (la de la componente, 3 px más ancha por
//     lado) dominan los oscuros de tinta (≥ 50 %), el gris no llega al 1 % y lo que no es la paleta ni sus sombras (sobre
//     la mezcla de un color de la paleta con negro, tinta o blanco, o lama→veta, ±14) no llega al 10 %.
// - La madera de las superficies grandes: el panel de Telegram (el elemento aria-hidden más grande de la escena 5) y la
//   franja de meta (el elemento aria-hidden sin texto más grande de la escena 6). En una línea de exploración (una fila o
//   una columna cerca de cada borde y en el centro, 6 px hacia dentro), cada posición se clasifica con la mediana de una
//   franja perpendicular de 9 px: lama (t ≤ 0,45 sobre lama #E8DCC6 → veta #D6C4A4, ±10), veta (t ≥ 0,55) o nada (menos
//   de la mitad de la franja es madera: un globo del chat, una junta); se suaviza con la moda de 9 px. Las lamas son
//   contables si en alguna línea hay ≥ 2 bandas interiores (entre dos cambios lama↔veta separados por ≤ 6 px de nada) de
//   40 a 72 px, y al menos el 75 % de las bandas interiores mide eso; y la junta se ve: en la mitad o más de esos cambios,
//   a ±3 px en la línea central de la franja, hay un píxel que no es madera (ni lama, ni veta, ni su mezcla, ±8).
//   El texto encima (cada nodo de texto dentro de la superficie) contrasta ≥ 4,5:1 con su fondo: el primer ancestro
//   opaco (alfa ≥ 0,9) hasta la superficie o, si no hay, con la lama y con la veta.
// - Choques con la placa (la de T37): la caja de la placa no se corta con ninguna línea de texto (las cajas de
//   Range.getClientRects de los nodos de texto de los h2/p de las escenas 2 a 4, fuera de aria-hidden y con opacidad
//   > 0,1); con la tarjeta de la escena 3 sigue valiendo que la placa quede encima (elementFromPoint, con pointer-events
//   forzado en la placa). En lg (1024 y 1440) la tarjeta (el aria-hidden con «Leer 20 minutos»), mientras está en
//   pantalla, termina ≥ 16 px a la izquierda de la placa.
// - La línea de salida: un elemento con `data-linea-salida` en la salida, aria-hidden (él o un ancestro), de 2 px de alto
//   o más. Por los dos lados va más allá del primer «Probar con la cuenta demo»: a menos de lg, de 10 px del borde
//   izquierdo del viewport a 10 px del derecho o más; en lg, ≥ 48 px más allá del grupo de acciones de la salida (la caja
//   que une el demo, «Entrar» y «Crear cuenta») por cada lado y ≥ 1,5 veces su ancho. Queda detrás del tercio inferior
//   del botón: su borde superior está por encima del borde inferior del botón y por debajo de sus 2/3 de alto, y en el
//   centro de esa zona común, con pointer-events forzado en la línea, lo que está encima es el botón. Se ve: de sus
//   píxeles fuera de la caja del botón, ≥ 30 % contrastan ≥ 3:1 con lo que hay justo debajo de ella.

const DEMO = "Probar con la cuenta demo";
const AVISO: RGB = [158, 50, 65];
const WHITE: RGB = [255, 255, 255];

const scenes = (page: Page) => page.locator("main section:not(section section)");
const scene = (page: Page, n: number) => scenes(page).nth(n - 1);
const marcador = (page: Page) => page.locator("[data-marcador]");

/** t de la proyección de c sobre el segmento p→q y si está a ±tol por canal de él. */
const onSegment = (c: RGB, p: RGB, q: RGB, tol: number) => {
  const d = q.map((v, k) => v - p[k]);
  const dd = d.reduce((s, v) => s + v * v, 0);
  const t = Math.max(0, Math.min(1, c.reduce((s, v, k) => s + (v - p[k]) * d[k], 0) / dd));
  return { t, on: p.every((v, k) => Math.abs(v + t * d[k] - c[k]) <= tol) };
};

/**
 * Píxeles (sRGB) de una caja en coordenadas del viewport, aplanados: una captura solo de esa caja (sin fullPage, que en
 * una portada tan alta puede fallar), decodificada en el navegador.
 */
async function pixels(page: Page, box: Box): Promise<RGB[]> {
  return (await picture(page, box)).px;
}

/** Como `pixels`, con el ancho y el alto de la captura: el píxel (x, y) es px[y * w + x]. */
async function picture(page: Page, box: Box): Promise<{ w: number; h: number; px: RGB[] }> {
  const clip = { x: box.left, y: box.top, width: Math.max(1, box.right - box.left), height: Math.max(1, box.bottom - box.top) };
  const png = await page.screenshot({ clip, animations: "disabled", caret: "hide" });
  return page.evaluate(async (b64) => {
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const bitmap = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
    const ctx = new OffscreenCanvas(bitmap.width, bitmap.height).getContext("2d")!;
    ctx.drawImage(bitmap, 0, 0);
    const data = ctx.getImageData(0, 0, bitmap.width, bitmap.height).data;
    const px: [number, number, number][] = [];
    for (let o = 0; o < data.length; o += 4) px.push([data[o], data[o + 1], data[o + 2]]);
    return { w: bitmap.width, h: bitmap.height, px };
  }, png.toString("base64"));
}

/** La caja recortada al viewport. */
const onScreen = (b: Box, vw: number, vh: number): Box => ({ left: Math.max(0, b.left), right: Math.min(vw, b.right), top: Math.max(0, b.top), bottom: Math.min(vh, b.bottom) });

const inset = (b: Box, k: number): Box => ({ left: b.left + k, right: b.right - k, top: b.top + k, bottom: b.bottom - k });

// ---------------------------------------------------------------- 3 · El marcador cuenta vueltas

/** El texto de la placa del marcador (ver la cabecera), con los espacios normalizados. */
const placaText = (page: Page) =>
  marcador(page).evaluate((el) => {
    let placa: Element = el;
    const ctx = document.createElement("canvas").getContext("2d")!;
    const alpha = (c: string) => {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = "rgba(0, 0, 0, 0)";
      ctx.fillStyle = c;
      ctx.fillRect(0, 0, 1, 1);
      return ctx.getImageData(0, 0, 1, 1).data[3] / 255;
    };
    for (let n: Element | null = el; n && n !== document.body; n = n.parentElement) {
      if (alpha(getComputedStyle(n).backgroundColor) >= 0.9) {
        placa = n;
        break;
      }
    }
    return (placa.textContent ?? "").replace(/\s+/g, " ").trim();
  });

/** «<n> vuelta(s)» con n de 0 a 4 y la etiqueta concordada, o el motivo por el que no lo es. */
function parseVueltas(text: string): { n: number } | { error: string } {
  if (/d[ií]as?\b/i.test(text)) return { error: `«${text}» habla de días` };
  const m = text.match(/^([0-4])\s*(vueltas?)$/i);
  if (!m) return { error: `«${text}» no es «<0-4> vuelta(s)»` };
  const n = Number(m[1]);
  if (m[2].toLowerCase() !== (n === 1 ? "vuelta" : "vueltas")) return { error: `«${text}»: la etiqueta no concuerda con ${n}` };
  return { n };
}

/** Lo que anima dentro de la placa ahora mismo (animaciones y transiciones vivas, de cualquier propiedad). */
const placaAnimations = (page: Page) =>
  marcador(page).evaluate((el) => {
    const placa = el.closest('[aria-hidden="true"]') ?? el;
    return document.getAnimations().flatMap((a) => {
      const target = (a.effect as KeyframeEffect | null)?.target as Element | null;
      if (!target || !(placa.contains(target) || target.contains(placa))) return [];
      const name = a instanceof CSSTransition ? `transición ${a.transitionProperty}` : a instanceof CSSAnimation ? `animación ${a.animationName}` : "animación";
      return [`${target.tagName.toLowerCase()} «${(target.textContent ?? "").trim().slice(0, 20)}»: ${name}`];
    });
  });

/** Lecturas de la placa de arriba abajo de la página (pasos de 1/3 de pantalla), y la del centro de la escena 4. */
async function vueltasAlongPage(page: Page, { watchAnimations = false } = {}) {
  await expect(marcador(page), "un solo [data-marcador]").toHaveCount(1);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(400);
  const readings: string[] = [await placaText(page)];
  const animations: string[] = [];
  const height = await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight);
  const step = await page.evaluate(() => window.innerHeight / 3);
  for (let y = step; y < height + step; y += step) {
    await page.evaluate((top) => window.scrollTo(0, top), Math.min(y, height));
    if (watchAnimations) {
      await page.waitForTimeout(40);
      animations.push(...(await placaAnimations(page)));
    }
    await page.waitForTimeout(200);
    readings.push(await placaText(page));
  }
  await scene(page, 4).evaluate((s) => {
    const r = s.getBoundingClientRect();
    window.scrollTo(0, r.top + window.scrollY + r.height / 2 - window.innerHeight / 2);
  });
  await page.waitForTimeout(600);
  const atScene4 = await placaText(page);
  return { readings, atScene4, animations };
}

function expectVueltas({ readings, atScene4 }: { readings: string[]; atScene4: string }) {
  const all = `lecturas: ${readings.join(" · ")}`;
  const parsed = [...readings, atScene4].map(parseVueltas);
  const errors = parsed.flatMap((p) => ("error" in p ? [p.error] : []));
  expect(errors, `la placa dice «<0-4> vuelta(s)» y nunca «días» (${all})`).toEqual([]);
  const ns = readings.map((r) => (parseVueltas(r) as { n: number }).n);
  expect(ns[0], `arriba del todo, 0 vueltas (${all})`).toBe(0);
  expect(ns.every((n, i) => i === 0 || n >= ns[i - 1]), `al bajar, las vueltas no bajan (${all})`).toBe(true);
  expect(Math.max(...ns), `llega a 4 vueltas antes del final (${all})`).toBe(4);
  expect((parseVueltas(atScene4) as { n: number }).n, `en el centro de la escena 4, 3 vueltas o más («${atScene4}»)`).toBeGreaterThanOrEqual(3);
}

anonymous.describe("T37 · 3 · el marcador cuenta vueltas", () => {
  anonymous.use({ viewport: { width: 1280, height: 800 } });

  anonymous("la placa dice «<n> vuelta(s)» (de 0 a 4, concordada, nunca «días»): 0 arriba, sube al bajar, ≥ 3 en la escena 4 y llega a 4", async ({ page }) => {
    await page.goto("/");
    await expect(scenes(page), "6 escenas").toHaveCount(6);
    await page.waitForTimeout(1000);
    expectVueltas(await vueltasAlongPage(page));
  });

  anonymous("con movimiento reducido, la placa también cuenta las vueltas con el scroll, y sin animar nada", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    await expect(scenes(page), "6 escenas").toHaveCount(6);
    await page.waitForTimeout(1000);
    const along = await vueltasAlongPage(page, { watchAnimations: true });
    expectVueltas(along);
    expect(along.animations, "con reduce, animaciones o transiciones en la placa al cambiar").toEqual([]);
  });

  anonymous("sin JavaScript, la placa dice «0 vueltas»", async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    await page.goto("/");
    await expect(marcador(page), "un solo [data-marcador]").toHaveCount(1);
    expect(await placaText(page)).toBe("0 vueltas");
    await context.close();
  });
});

// ---------------------------------------------------------------- 1 · El hueco en la ilustración estática

/**
 * Parte de los píxeles que son madera de lama: sobre lama→veta (±8), o lama/veta sombreadas hacia la tinta (t ≤ 0,25,
 * ±8), o el azul de las lamas encendidas (±8). La tinta translúcida sobre la tiza no es madera.
 */
const woodShare = (px: RGB[]) => {
  const wood = px.filter(
    (c) =>
      onSegment(c, PALETTE.lama, PALETTE.veta, 8).on ||
      [PALETTE.lama, PALETTE.veta].some((w) => {
        const s = onSegment(c, w, PALETTE.tinta, 8);
        return s.on && s.t <= 0.25;
      }) ||
      near(c, PALETTE.azul, 8),
  ).length;
  return wood / Math.max(1, px.length);
};

/** La ilustración: el <svg> aria-hidden más grande de <main> (fuera del h1 y de otros svg). */
const artBox = (page: Page) =>
  page.evaluate(() => {
    const svg = [...document.querySelectorAll("main svg")]
      .filter((el) => !el.closest("h1") && !el.parentElement?.closest("svg") && el.closest('[aria-hidden="true"]') !== null)
      .map((el) => ({ el, r: el.getBoundingClientRect() }))
      .sort((a, b) => b.r.width * b.r.height - a.r.width * a.r.height)[0];
    if (!svg) return null;
    svg.el.setAttribute("data-e2e-arte", "");
    const box = (r: DOMRect) => ({ left: r.left, right: r.right, top: r.top, bottom: r.bottom });
    const huecos = [...svg.el.querySelectorAll("[data-hueco]")].map((h) => box(h.getBoundingClientRect())).filter((b) => b.right > b.left && b.bottom > b.top);
    return { art: box(svg.r), huecos };
  });

/** El gris del hueco de T37, #929598. */
const GRIS: RGB = [146, 149, 152];
const BLACK: RGB = [0, 0, 0];
const grey = (c: RGB) => near(c, GRIS, 8);
/** Oscuro de tinta: contraste ≥ 7:1 con la tiza y sin el azul de las lamas a la sombra (azul − rojo ≤ 45). */
const inky = (c: RGB) => contrast(c, PALETTE.tiza) >= 7 && c[2] - c[0] <= 45;
/** Un color de la paleta, o su mezcla con negro, tinta o blanco (sombras y luces), o lama→veta; ±14 por canal. */
const SHADED: RGB[] = [...Object.values(PALETTE), STAYERS, WHITE];
const paletteOrShade = (c: RGB) =>
  onSegment(c, PALETTE.lama, PALETTE.veta, 14).on || SHADED.some((p) => [BLACK, PALETTE.tinta, WHITE].some((q) => onSegment(c, p, q, 14).on));
const share = (px: RGB[], f: (c: RGB) => boolean) => px.filter(f).length / Math.max(1, px.length);
const pct = (x: number) => `${(x * 100).toFixed(1)} %`;

type Picture = { w: number; h: number; px: RGB[] };
type Blob = Box & { area: number };

/** Las manchas de tinta (cabecera, T38): componentes conexas de los oscuros de tinta erosionados 7×7, en px de la captura. */
function inkBlobs({ w, h, px }: Picture): Blob[] {
  const R = 3;
  const W = w + 1;
  const sum = new Int32Array(W * (h + 1));
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) sum[(y + 1) * W + x + 1] = (inky(px[y * w + x]) ? 1 : 0) + sum[y * W + x + 1] + sum[(y + 1) * W + x] - sum[y * W + x];
  }
  const solid = new Uint8Array(w * h);
  for (let y = R; y < h - R; y++) {
    for (let x = R; x < w - R; x++) {
      const [x0, y0, x1, y1] = [x - R, y - R, x + R + 1, y + R + 1];
      if (sum[y1 * W + x1] - sum[y0 * W + x1] - sum[y1 * W + x0] + sum[y0 * W + x0] === (2 * R + 1) ** 2) solid[y * w + x] = 1;
    }
  }
  const blobs: Blob[] = [];
  for (let i = 0; i < w * h; i++) {
    if (solid[i] !== 1) continue;
    solid[i] = 2;
    const stack = [i];
    const b: Blob = { left: w, right: 0, top: h, bottom: 0, area: 0 };
    while (stack.length) {
      const j = stack.pop()!;
      const x = j % w;
      const y = (j - x) / w;
      b.area++;
      [b.left, b.right, b.top, b.bottom] = [Math.min(b.left, x), Math.max(b.right, x + 1), Math.min(b.top, y), Math.max(b.bottom, y + 1)];
      for (const [k, ok] of [[j - 1, x > 0], [j + 1, x < w - 1], [j - w, y > 0], [j + w, y < h - 1]] as const) {
        if (ok && solid[k] === 1) {
          solid[k] = 2;
          stack.push(k);
        }
      }
    }
    blobs.push(b);
  }
  return blobs;
}

/** Las manchas de hueco: área ≥ 0,1 % de la captura y al menos 1,8 veces más anchas que altas (la esfera es redonda). */
const holeBlobs = (pic: Picture) =>
  inkBlobs(pic)
    .filter((b) => b.area >= 0.001 * pic.w * pic.h && b.right - b.left >= 1.8 * (b.bottom - b.top))
    .sort((a, b) => b.area - a.area);

/** Deja a la vista solo lo que casa con `selector` (lo de dentro conserva su propia visibilidad); con null, lo deshace. */
const solo = (page: Page, selector: string | null) =>
  page.evaluate((selector) => {
    document.getElementById("e2e-solo")?.remove();
    document.querySelectorAll("[data-e2e-solo]").forEach((el) => el.removeAttribute("data-e2e-solo"));
    if (!selector) return;
    document.querySelector(selector)?.setAttribute("data-e2e-solo", "");
    const style = document.createElement("style");
    style.id = "e2e-solo";
    style.textContent = "body *:not([data-e2e-solo], [data-e2e-solo] *) { visibility: hidden !important; } [data-e2e-solo] { visibility: visible !important; }";
    document.head.append(style);
  }, selector);

/** Captura solo `selector`, en la caja `box` (coordenadas del viewport). */
async function soloPicture(page: Page, selector: string, box: Box) {
  await solo(page, selector);
  await page.waitForTimeout(100);
  const pic = await picture(page, box);
  await solo(page, null);
  return pic;
}

anonymous.describe("T38 · el hueco", () => {
  for (const viewport of [
    { width: 1280, height: 800 },
    { width: 390, height: 844 },
  ]) {
    anonymous(`a ${viewport.width} px, con movimiento reducido, la ilustración estática enseña la pista intacta en la salida y en la escena 4: sin mancha de hueco, sin el gris #929598 y, si quedan [data-hueco], con madera en su caja`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto("/");
      await expect(scenes(page), "6 escenas").toHaveCount(6);
      const problems: string[] = [];
      for (const where of ["salida", "escena 4"] as const) {
        if (where === "salida") await page.evaluate(() => window.scrollTo(0, 0));
        else {
          await scene(page, 4).evaluate((s) => {
            const r = s.getBoundingClientRect();
            window.scrollTo(0, r.top + window.scrollY + r.height / 2 - window.innerHeight / 2);
          });
        }
        await page.waitForTimeout(800);
        const found = await artBox(page);
        const art = found ? onScreen(found.art, viewport.width, viewport.height) : null;
        if (!art || art.right - art.left < 50 || art.bottom - art.top < 50) {
          // En la escena 4 la ilustración puede haberse quedado arriba; en la salida tiene que estar.
          if (where === "salida") problems.push("salida: no se ve la ilustración estática (svg aria-hidden)");
          continue;
        }
        for (const h of found!.huecos) {
          const v = onScreen(h, viewport.width, viewport.height);
          if (v.right - v.left < 12 || v.bottom - v.top < 6) continue;
          const wood = woodShare(await pixels(page, inset(v, 1)));
          if (wood < 0.6) problems.push(`${where}: un [data-hueco] sin madera en su caja (${pct(wood)}): las lamas no siguen en su sitio`);
        }
        const pic = await soloPicture(page, "[data-e2e-arte]", art);
        if (where === "salida" && woodShare(pic.px) <= 0.05) problems.push(`salida: control, la captura de la ilustración no tiene madera (${pct(woodShare(pic.px))})`);
        const holes = holeBlobs(pic);
        if (holes.length) problems.push(`${where}: mancha de hueco en la ilustración ${JSON.stringify(holes[0])}`);
        const g = share(pic.px, grey);
        if (g > 0.002) problems.push(`${where}: el gris #929598 en el ${pct(g)} de la ilustración`);
      }
      expect(problems, "la pista de la ilustración estática no está intacta").toEqual([]);
    });
  }

  anonymous("a 1280×800, con el 3D: en la salida el canvas no tiene hueco (ni mancha de tinta ancha ni el gris #929598); en el centro de la escena 4 sí, una mancha en la que domina la tinta, sin el gris y sin colores fuera de la paleta y sus sombras", async ({ page }) => {
    anonymous.setTimeout(90_000);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/");
    await expect(scenes(page), "6 escenas").toHaveCount(6);
    expect(
      await page.evaluate(() => {
        const c = document.createElement("canvas");
        return !!(c.getContext("webgl2") ?? c.getContext("webgl"));
      }),
      "este navegador no tiene WebGL",
    ).toBe(true);
    await expect.poll(() => page.locator("main canvas").count(), { message: "aparece el canvas" }).toBeGreaterThan(0);
    await page.locator("main canvas").first().evaluate((c) => c.setAttribute("data-e2e-lienzo", ""));
    const shot = async () => soloPicture(page, "[data-e2e-lienzo]", onScreen(await rectOf(page.locator("[data-e2e-lienzo]")), 1280, 800));

    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(2000);
    const salida = await shot();
    expect(share(salida.px, (c) => !near(c, PALETTE.tiza, 6)), "control: en la salida el canvas pinta la pista").toBeGreaterThan(0.05);
    expect(holeBlobs(salida), "salida: manchas de hueco en el canvas").toEqual([]);
    expect(share(salida.px, grey), "salida: parte del canvas con el gris #929598").toBeLessThanOrEqual(0.002);

    await scene(page, 4).evaluate((s) => {
      const r = s.getBoundingClientRect();
      window.scrollTo(0, r.top + window.scrollY + r.height / 2 - window.innerHeight / 2);
    });
    await page.waitForTimeout(2500);
    const s4 = await shot();
    const [hole] = holeBlobs(s4);
    expect(hole, "escena 4: una mancha de hueco de tinta en el canvas").toBeDefined();
    const inside: RGB[] = [];
    for (let y = Math.max(0, hole.top - 3); y < Math.min(s4.h, hole.bottom + 3); y++) {
      for (let x = Math.max(0, hole.left - 3); x < Math.min(s4.w, hole.right + 3); x++) inside.push(s4.px[y * s4.w + x]);
    }
    const where = `caja del hueco ${JSON.stringify(hole)}`;
    expect(share(inside, inky), `escena 4: oscuros de tinta en la ${where}`).toBeGreaterThanOrEqual(0.5);
    expect(share(inside, grey), `escena 4: el gris #929598 en la ${where}`).toBeLessThan(0.01);
    expect(share(inside, (c) => !inky(c) && !paletteOrShade(c)), `escena 4: colores fuera de la paleta y sus sombras en la ${where}`).toBeLessThan(0.1);
  });
});

// ---------------------------------------------------------------- 2 · Madera de verdad, sin recursos externos

/** T38: marca con data-e2e-madera las superficies grandes de madera (cabecera del archivo) y devuelve cuáles encontró. */
const markWood = (page: Page) =>
  page.evaluate(() => {
    const all = [...document.querySelectorAll("main section")].filter((s) => !s.parentElement?.closest("section"));
    const area = (el: Element) => {
      const r = el.getBoundingClientRect();
      return r.width * r.height;
    };
    const largest = (els: Element[]) => els.sort((a, b) => area(b) - area(a))[0];
    const hidden = (s: Element | undefined) => (s ? [...s.querySelectorAll('[aria-hidden="true"]')] : []);
    const found: Record<string, Element | undefined> = {
      telegram: largest(hidden(all[4])),
      meta: largest(hidden(all[5]).filter((el) => !(el.textContent ?? "").trim())),
    };
    for (const [k, el] of Object.entries(found)) el?.setAttribute("data-e2e-madera", k);
    return Object.entries(found).filter(([, el]) => el).map(([k]) => k);
  });
const WOOD_SURFACES = ["telegram", "meta"];

type Tone = "L" | "V" | null;
type Run = { tone: "L" | "V"; start: number; end: number };

/**
 * Las bandas de lama y veta a lo largo de una línea (cabecera, T38): `strips[i]` son los píxeles de la franja
 * perpendicular en la posición i y `center[i]`, el de la línea central. Devuelve el largo de cada banda interior, cuántos
 * cambios lama↔veta hay y en cuántos se ve la junta.
 */
function bandsAlong(strips: RGB[][], center: RGB[]) {
  const raw: Tone[] = strips.map((strip) => {
    const ts = strip
      .map((c) => onSegment(c, PALETTE.lama, PALETTE.veta, 10))
      .filter((s) => s.on)
      .map((s) => s.t)
      .sort((a, b) => a - b);
    if (ts.length < strip.length / 2) return null;
    const t = ts[Math.floor(ts.length / 2)];
    return t <= 0.45 ? "L" : t >= 0.55 ? "V" : null;
  });
  // La moda en una ventana de 9 px: fuera los trazos de veta y las juntas de 1 o 2 px.
  const tones: Tone[] = raw.map((own, i) => {
    let l = 0;
    let v = 0;
    for (let k = Math.max(0, i - 4); k <= Math.min(raw.length - 1, i + 4); k++) {
      if (raw[k] === "L") l++;
      else if (raw[k] === "V") v++;
    }
    if (l + v < 3) return null;
    return l > v ? "L" : v > l ? "V" : own;
  });
  const runs: Run[] = [];
  tones.forEach((tone, i) => {
    if (!tone) return;
    const last = runs.at(-1);
    if (last && last.tone === tone && i - last.end <= 6) last.end = i + 1;
    else runs.push({ tone, start: i, end: i + 1 });
  });
  const linked = (a: Run, b: Run) => a.tone !== b.tone && b.start - a.end <= 6;
  const cut = (a: Run, b: Run) => (a.end + b.start) / 2;
  const changes: number[] = [];
  const bands: number[] = [];
  for (let i = 1; i < runs.length; i++) if (linked(runs[i - 1], runs[i])) changes.push(cut(runs[i - 1], runs[i]));
  for (let i = 1; i < runs.length - 1; i++) {
    if (linked(runs[i - 1], runs[i]) && linked(runs[i], runs[i + 1])) bands.push(cut(runs[i], runs[i + 1]) - cut(runs[i - 1], runs[i]));
  }
  const wood = (c: RGB) => onSegment(c, PALETTE.lama, PALETTE.veta, 8).on;
  const juntas = changes.filter((x) => center.slice(Math.max(0, Math.round(x) - 3), Math.round(x) + 4).some((c) => !wood(c))).length;
  return { bands, changes: changes.length, juntas };
}

/** Las líneas de exploración de una captura: filas y columnas cerca de cada borde y en el centro, con franjas de 9 px. */
function scanLines({ w, h, px }: Picture) {
  const at = (x: number, y: number) => px[y * w + x];
  const lines: { name: string; strips: RGB[][]; center: RGB[] }[] = [];
  for (const y of [4, Math.floor(h / 2), h - 5]) {
    if (y < 4 || y > h - 5) continue;
    const xs = [...Array(w).keys()];
    lines.push({ name: `fila ${y}`, strips: xs.map((x) => [...Array(9).keys()].map((k) => at(x, y - 4 + k))), center: xs.map((x) => at(x, y)) });
  }
  for (const x of [4, Math.floor(w / 2), w - 5]) {
    if (x < 4 || x > w - 5) continue;
    const ys = [...Array(h).keys()];
    lines.push({ name: `columna ${x}`, strips: ys.map((y) => [...Array(9).keys()].map((k) => at(x - 4 + k, y))), center: ys.map((y) => at(x, y)) });
  }
  return lines;
}

/** Si en alguna línea las lamas son contables (cabecera, T38); si no, lo mejor que se vio. */
function countableWood(pic: Picture) {
  const seen: string[] = [];
  for (const line of scanLines(pic)) {
    const { bands, changes, juntas } = bandsAlong(line.strips, line.center);
    const good = bands.filter((b) => b >= 40 && b <= 72).length;
    if (good >= 2 && good >= 0.75 * bands.length && juntas >= changes / 2) return { ok: true, seen: [] };
    seen.push(`${line.name}: bandas [${bands.map((b) => b.toFixed(0)).join(", ")}], ${changes} cambios, ${juntas} con junta`);
  }
  return { ok: false, seen };
}

anonymous.describe("T37 · 2 · madera de verdad", () => {
  anonymous.use({ viewport: { width: 1280, height: 800 } });

  anonymous("la ilustración lleva la veta: formas con url() a un <pattern> o a un <filter> que cubren ≥ 10 % de ella", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    await page.waitForTimeout(800);
    const wood = await page.evaluate(() => {
      const svg = [...document.querySelectorAll("main svg")]
        .filter((el) => !el.closest("h1") && !el.parentElement?.closest("svg") && el.closest('[aria-hidden="true"]') !== null)
        .sort((a, b) => b.getBoundingClientRect().width * b.getBoundingClientRect().height - a.getBoundingClientRect().width * a.getBoundingClientRect().height)[0];
      if (!svg) return null;
      const target = (paint: string) => {
        const id = paint.match(/url\(["']?#([^"')]+)/)?.[1];
        return id ? svg.ownerDocument.getElementById(id)?.tagName.toLowerCase() : undefined;
      };
      const art = svg.getBoundingClientRect();
      let covered = 0;
      const users: string[] = [];
      for (const el of [svg, ...svg.querySelectorAll("*")]) {
        if (el.closest("pattern, filter, defs, mask, clipPath")) continue;
        const s = getComputedStyle(el);
        const kinds = [target(s.fill) === "pattern" || target(s.stroke) === "pattern" ? "pattern" : "", target(s.filter) === "filter" ? "filter" : ""].filter(Boolean);
        if (!kinds.length) continue;
        const r = el.getBoundingClientRect();
        const w = Math.max(0, Math.min(r.right, art.right) - Math.max(r.left, art.left));
        const h = Math.max(0, Math.min(r.bottom, art.bottom) - Math.max(r.top, art.top));
        covered += w * h;
        users.push(`${el.tagName.toLowerCase()} (${kinds.join("+")})`);
      }
      return { share: covered / Math.max(1, art.width * art.height), users: users.length };
    });
    expect(wood, "la ilustración estática (svg aria-hidden)").not.toBeNull();
    expect(wood!.users, "formas con la veta (url() a <pattern> o <filter>)").toBeGreaterThan(0);
    expect(wood!.share, "parte de la ilustración cubierta por la veta").toBeGreaterThanOrEqual(0.1);
  });

  for (const viewport of [
    { width: 1280, height: 800 },
    { width: 390, height: 844 },
  ]) {
    anonymous(`T38 · a ${viewport.width} px, el panel de Telegram y la franja de meta son lamas contables: bandas alternas de lama #E8DCC6 y veta #D6C4A4 de 40 a 72 px, con junta`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto("/");
      await expect(scenes(page), "6 escenas").toHaveCount(6);
      expect(await markWood(page), "las dos superficies").toEqual(WOOD_SURFACES);
      const problems: string[] = [];
      for (const name of WOOD_SURFACES) {
        const surface = page.locator(`[data-e2e-madera="${name}"]`);
        await surface.evaluate((el) => el.scrollIntoView({ block: "center" }));
        await page.waitForTimeout(400);
        const box = inset(onScreen(await rectOf(surface), viewport.width, viewport.height), 6);
        const { ok, seen } = countableWood(await picture(page, box));
        if (!ok) problems.push(`${name}: ${seen.join(" · ")}`);
      }
      expect(problems, "superficies sin lamas contables").toEqual([]);
    });

    anonymous(`T38 · a ${viewport.width} px, el texto encima del panel de Telegram y de la franja de meta contrasta ≥ 4,5:1 con su fondo (la madera, si no hay otro)`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto("/");
      await expect(scenes(page), "6 escenas").toHaveCount(6);
      expect(await markWood(page), "las dos superficies").toEqual(WOOD_SURFACES);
      const texts = await page.evaluate(() => {
        const ctx = document.createElement("canvas").getContext("2d")!;
        const alpha = (c: string) => {
          ctx.clearRect(0, 0, 1, 1);
          ctx.fillStyle = "rgba(0, 0, 0, 0)";
          ctx.fillStyle = c;
          ctx.fillRect(0, 0, 1, 1);
          return ctx.getImageData(0, 0, 1, 1).data[3] / 255;
        };
        const out: { surface: string; text: string; color: string; bg: string | null }[] = [];
        for (const surface of document.querySelectorAll("[data-e2e-madera]")) {
          const walker = document.createTreeWalker(surface, NodeFilter.SHOW_TEXT);
          for (let n = walker.nextNode(); n; n = walker.nextNode()) {
            const text = (n.textContent ?? "").trim();
            const el = n.parentElement;
            if (!text || !el || getComputedStyle(el).visibility !== "visible") continue;
            let bg: string | null = null;
            for (let x: Element | null = el; x && x !== surface; x = x.parentElement) {
              const c = getComputedStyle(x).backgroundColor;
              if (alpha(c) >= 0.9) {
                bg = c;
                break;
              }
            }
            out.push({ surface: surface.getAttribute("data-e2e-madera")!, text: text.slice(0, 30), color: getComputedStyle(el).color, bg });
          }
        }
        return out;
      });
      const bad: string[] = [];
      for (const t of texts) {
        const grounds = t.bg ? [t.bg] : [`rgb(${PALETTE.lama.join(",")})`, `rgb(${PALETTE.veta.join(",")})`];
        for (const ground of grounds) {
          const ratio = contrast(await paint(page, [ground, t.color]), await paint(page, [ground]));
          if (ratio < 4.5) bad.push(`${t.surface}: «${t.text}» ${t.color} sobre ${ground}: ${ratio.toFixed(2)}:1`);
        }
      }
      expect(bad, "texto sobre la madera con menos de 4,5:1").toEqual([]);
    });
  }

  anonymous("no se descargan fotos ni texturas: con el 3D y al recorrer la portada, ninguna imagen ni medio salvo los iconos propios, y nada de otro origen", async ({ page, baseURL }) => {
    const bad: string[] = [];
    page.on("request", (r) => {
      const url = new URL(r.url());
      if (url.protocol === "data:" || url.protocol === "blob:") return;
      if (url.origin !== new URL(baseURL!).origin) bad.push(`otro origen: ${r.url()}`);
      const media = ["image", "media"].includes(r.resourceType()) || /\.(jpe?g|png|webp|avif|gif|ktx2|basis|hdr|exr|dds|tga)(\?|$)/i.test(url.pathname);
      if (media && !/^\/(icon|apple-icon|favicon)[^/]*$/.test(url.pathname)) bad.push(`${r.resourceType()}: ${url.pathname}`);
    });
    await page.goto("/");
    await expect(scenes(page), "6 escenas").toHaveCount(6);
    await page.waitForTimeout(2000);
    const height = await page.evaluate(() => document.documentElement.scrollHeight);
    for (let y = 0; y <= height; y += 400) {
      await page.evaluate((top) => window.scrollTo(0, top), y);
      await page.waitForTimeout(120);
    }
    await page.waitForTimeout(1000);
    expect(bad, "descargas de imágenes, texturas o de otro origen").toEqual([]);
  });
});

// ---------------------------------------------------------------- 4 · El texto y la tarjeta no chocan con la placa

/**
 * En la posición de scroll actual (T38, cabecera): las líneas de texto (h2/p de las escenas 2 a 4, fuera de aria-hidden
 * y con opacidad > 0,1) cuya caja se corta con la de la placa, y dónde la tarjeta de la escena 3 (pegajosa: puede seguir
 * en pantalla en la 4) se corta con la placa y la placa no queda encima. `cardGap`: si la tarjeta está en pantalla,
 * cuántos px hay de su borde derecho al izquierdo de la placa. Necesita el estilo de `hitPlaca`.
 */
const collisions = (page: Page) =>
  page.evaluate(() => {
    const placa = document.querySelector("[data-e2e-placa]");
    if (!placa) return { out: ["no hay placa"], cardGap: null };
    const opacity = (el: Element) => {
      let o = 1;
      for (let x: Element | null = el; x; x = x.parentElement) o *= parseFloat(getComputedStyle(x).opacity);
      return o;
    };
    const P = placa.getBoundingClientRect();
    if (opacity(placa) < 0.1 || getComputedStyle(placa).visibility !== "visible" || P.width < 1) return { out: [], cardGap: null };
    const all = [...document.querySelectorAll("main section")].filter((s) => !s.parentElement?.closest("section"));
    const out: string[] = [];
    const overlaps = (what: string, r: { left: number; right: number; top: number; bottom: number }) => {
      const w = Math.min(r.right, P.right) - Math.max(r.left, P.left);
      const h = Math.min(r.bottom, P.bottom, window.innerHeight) - Math.max(r.top, P.top, 0);
      if (w >= 1 && h >= 1) out.push(`${what}: su línea (${r.left.toFixed(0)}-${r.right.toFixed(0)} × ${r.top.toFixed(0)}-${r.bottom.toFixed(0)}) se corta con la placa (${P.left.toFixed(0)}-${P.right.toFixed(0)} × ${P.top.toFixed(0)}-${P.bottom.toFixed(0)})`);
    };
    const check = (what: string, r: { left: number; right: number; top: number; bottom: number }, grid: number) => {
      const left = Math.max(r.left, P.left);
      const right = Math.min(r.right, P.right);
      const top = Math.max(r.top, P.top, 0);
      const bottom = Math.min(r.bottom, P.bottom, window.innerHeight);
      if (right - left < 1 || bottom - top < 1) return;
      for (let i = 0; i < grid; i++) {
        for (let j = 0; j < grid; j++) {
          const x = left + ((i + 0.5) / grid) * (right - left);
          const y = top + ((j + 0.5) / grid) * (bottom - top);
          const hit = document.elementFromPoint(x, y);
          if (!hit || !placa.contains(hit)) {
            out.push(`${what} en (${x.toFixed(0)}, ${y.toFixed(0)}): encima está ${hit ? `${hit.tagName.toLowerCase()} «${(hit.textContent ?? "").trim().slice(0, 25)}»` : "nada"}`);
            return;
          }
        }
      }
    };
    for (const el of all.slice(1, 4).flatMap((s) => [...s.querySelectorAll("h2, p")])) {
      if (el.closest('[aria-hidden="true"]') || opacity(el) <= 0.1) continue;
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let t = walker.nextNode(); t; t = walker.nextNode()) {
        if (!(t.textContent ?? "").trim()) continue;
        const range = document.createRange();
        range.selectNodeContents(t);
        for (const line of range.getClientRects()) overlaps(`«${(t.textContent ?? "").trim().slice(0, 25)}»`, line);
      }
    }
    const card = [...(all[2]?.querySelectorAll('[aria-hidden="true"]') ?? [])].find((el) => (el.textContent ?? "").includes("Leer 20 minutos"));
    let cardGap: number | null = null;
    if (card && opacity(card) > 0.1) {
      const C = card.getBoundingClientRect();
      check("la tarjeta de ejemplo", C, 5);
      if (C.bottom > 0 && C.top < window.innerHeight) cardGap = P.left - C.right;
    }
    return { out, cardGap };
  });

/** Marca la placa y le fuerza pointer-events, para que elementFromPoint la vea si está encima. */
async function hitPlaca(page: Page) {
  await expect(marcador(page), "un solo [data-marcador]").toHaveCount(1);
  await marcador(page).evaluate((el) => {
    const ctx = document.createElement("canvas").getContext("2d")!;
    const alpha = (c: string) => {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = "rgba(0, 0, 0, 0)";
      ctx.fillStyle = c;
      ctx.fillRect(0, 0, 1, 1);
      return ctx.getImageData(0, 0, 1, 1).data[3] / 255;
    };
    let placa: Element = el;
    for (let n: Element | null = el; n && n !== document.body; n = n.parentElement) {
      if (alpha(getComputedStyle(n).backgroundColor) >= 0.9) {
        placa = n;
        break;
      }
    }
    placa.setAttribute("data-e2e-placa", "");
  });
  await page.addStyleTag({ content: "[data-e2e-placa], [data-e2e-placa] * { pointer-events: auto !important; }" });
}

/** Recorre las escenas 2 a 4 (de cuarto en cuarto de pantalla) y junta los choques y las distancias tarjeta-placa. */
async function alongScenes2to4(page: Page, viewport: { width: number; height: number }) {
  await page.setViewportSize(viewport);
  await page.goto("/");
  await expect(scenes(page), "6 escenas").toHaveCount(6);
  await page.waitForTimeout(1000);
  await hitPlaca(page);
  const bad: string[] = [];
  const gaps: string[] = [];
  for (const n of [2, 3, 4]) {
    const { top, bottom } = await scene(page, n).evaluate((s) => {
      const r = s.getBoundingClientRect();
      return { top: r.top + window.scrollY, bottom: r.bottom + window.scrollY };
    });
    for (let y = top - viewport.height / 2; y <= bottom - viewport.height / 2; y += viewport.height / 4) {
      await page.evaluate((y) => window.scrollTo(0, y), Math.max(0, y));
      await page.waitForTimeout(250);
      const { out, cardGap } = await collisions(page);
      for (const c of out) bad.push(`escena ${n}, scroll ${Math.round(y)}: ${c}`);
      if (cardGap !== null && cardGap < 16) gaps.push(`escena ${n}, scroll ${Math.round(y)}: la tarjeta termina a ${cardGap.toFixed(0)} px de la placa`);
    }
  }
  return { bad: [...new Set(bad)], gaps: [...new Set(gaps)] };
}

anonymous.describe("T38 · el marcador no tapa nada", () => {
  for (const viewport of [
    { width: 390, height: 844 },
    { width: 768, height: 1024 },
    { width: 1440, height: 900 },
  ]) {
    anonymous(`a ${viewport.width}×${viewport.height}, al recorrer las escenas 2 a 4, ninguna línea de los h2 y párrafos se cruza con la caja de la placa, y la tarjeta de la escena 3 no queda encima de ella`, async ({ page }) => {
      anonymous.setTimeout(120_000);
      const { bad } = await alongScenes2to4(page, viewport);
      expect(bad, "choques con la placa").toEqual([]);
    });
  }

  for (const viewport of [
    { width: 1024, height: 768 },
    { width: 1440, height: 900 },
  ]) {
    anonymous(`en lg (${viewport.width}×${viewport.height}), mientras la tarjeta de la escena 3 está en pantalla, termina ≥ 16 px a la izquierda de la placa`, async ({ page }) => {
      anonymous.setTimeout(120_000);
      const { gaps } = await alongScenes2to4(page, viewport);
      expect(gaps, "la tarjeta de la escena 3 a menos de 16 px de la placa").toEqual([]);
    });
  }
});

anonymous.describe("T37 · 4 · la cámara de la escena 4 en pantallas estrechas", () => {

  for (const viewport of [
    { width: 390, height: 844 },
    { width: 768, height: 1024 },
  ]) {
    anonymous(`a ${viewport.width}×${viewport.height}, con el 3D, el canvas no pinta pista bajo el párrafo de la escena 4 mientras se lee (con el párrafo del 25 % al 75 % de la pantalla, < 3 % de píxeles que no son tiza ni su texto)`, async ({ page }) => {
      anonymous.setTimeout(90_000);
      await page.setViewportSize(viewport);
      await page.goto("/");
      await expect(scenes(page), "6 escenas").toHaveCount(6);
      expect(
        await page.evaluate(() => {
          const c = document.createElement("canvas");
          return !!(c.getContext("webgl2") ?? c.getContext("webgl"));
        }),
        "este navegador no tiene WebGL",
      ).toBe(true);
      await expect.poll(() => page.locator("main canvas").count(), { message: "aparece el canvas" }).toBeGreaterThan(0);
      await page.waitForTimeout(1500);
      const p = scene(page, 4).locator("p").first();
      const ground = (c: RGB) => [PALETTE.tinta, SECUNDARIO, WHITE].some((ink) => onSegment(c, PALETTE.tiza, ink, 12).on) || near(c, WHITE, 6);
      const bad: string[] = [];
      for (const at of [0.25, 0.5, 0.75]) {
        // El centro del párrafo, al `at` de la altura de la pantalla.
        await p.evaluate((el, at) => {
          const r = el.getBoundingClientRect();
          window.scrollTo(0, r.top + window.scrollY + r.height / 2 - window.innerHeight * at);
        }, at);
        await page.waitForTimeout(1500);
        const b = await rectOf(p);
        if (b.top < 0 || b.bottom > viewport.height) continue;
        const px = await pixels(page, b);
        const share = px.filter((c) => !ground(c)).length / Math.max(1, px.length);
        if (share >= 0.03) bad.push(`párrafo al ${at * 100} % de la pantalla: ${(share * 100).toFixed(1)} % de píxeles de pista`);
      }
      expect(bad, "pista bajo el párrafo de la escena 4").toEqual([]);
    });
  }
});

// ---------------------------------------------------------------- 5 · La placa de salida

anonymous.describe("T37 · 5 · la placa de salida", () => {
  for (const viewport of [
    { width: 390, height: 844 },
    { width: 1440, height: 900 },
  ]) {
    anonymous(`a ${viewport.width} px, el primer «${DEMO}» es una placa en Big Shoulders de ≥ 64 px de alto; T38: la línea de salida pintada se ve, va más allá del botón por los dos lados (${viewport.width < 1024 ? "de lado a lado del viewport" : "mucho más ancha que el grupo de acciones"}) y queda detrás de su tercio inferior`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.goto("/");
      await expect(scenes(page), "6 escenas").toHaveCount(6);
      const demo = scene(page, 1).getByRole("button", { name: DEMO, exact: true });
      await expect(demo).toBeVisible();
      await page.mouse.move(0, 0);
      await page.waitForTimeout(600);
      const font = await demo.evaluate((el) => {
        const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        for (let n = walker.nextNode(); n; n = walker.nextNode()) {
          if ((n.textContent ?? "").trim()) return getComputedStyle(n.parentElement!).fontFamily.split(",")[0].toLowerCase().replace(/[^a-z]/g, "");
        }
        return "";
      });
      expect(font, "el texto de la placa de salida en Big Shoulders").toMatch(/^bigshoulders/);
      expect(await firstFamily(demo), "la placa de salida en Big Shoulders").toMatch(/^bigshoulders/);
      const b = await rectOf(demo);
      expect(b.bottom - b.top, "alto de la placa de salida").toBeGreaterThanOrEqual(64);

      const line = scene(page, 1).locator("[data-linea-salida]");
      await expect(line, "una línea de salida ([data-linea-salida]) en la salida").toHaveCount(1);
      expect(await line.evaluate((el) => el.closest('[aria-hidden="true"]') !== null), "la línea de salida es aria-hidden").toBe(true);
      const l = await rectOf(line);
      expect(l.bottom - l.top, "la línea de salida tiene ≥ 2 px de alto").toBeGreaterThanOrEqual(2);
      const span = `línea ${l.left.toFixed(0)}-${l.right.toFixed(0)}, botón ${b.left.toFixed(0)}-${b.right.toFixed(0)}`;
      expect(l.left < b.left && l.right > b.right, `la línea va más allá del botón por los dos lados (${span})`).toBe(true);
      if (viewport.width < 1024) {
        expect(l.left <= 10 && l.right >= viewport.width - 10, `a ${viewport.width} px la línea cruza el viewport de lado a lado (${span}, viewport 0-${viewport.width})`).toBe(true);
      } else {
        const actions = [demo, scene(page, 1).getByRole("link", { name: "Entrar", exact: true }), scene(page, 1).getByRole("link", { name: "Crear cuenta", exact: true })];
        const boxes = await Promise.all(actions.map((a) => rectOf(a)));
        const g = { left: Math.min(...boxes.map((x) => x.left)), right: Math.max(...boxes.map((x) => x.right)) };
        const group = `línea ${l.left.toFixed(0)}-${l.right.toFixed(0)}, grupo de acciones ${g.left.toFixed(0)}-${g.right.toFixed(0)}`;
        expect(l.left <= g.left - 48 && l.right >= g.right + 48, `en lg la línea sale ≥ 48 px por cada lado del grupo de acciones (${group})`).toBe(true);
        expect(l.right - l.left, `en lg la línea mide ≥ 1,5 veces el grupo de acciones (${group})`).toBeGreaterThanOrEqual(1.5 * (g.right - g.left));
      }
      const lowerThird = b.top + ((b.bottom - b.top) * 2) / 3;
      expect(l.top < b.bottom && l.top >= lowerThird, `el borde superior de la línea (${l.top.toFixed(0)}) cae en el tercio inferior del botón (${lowerThird.toFixed(0)}-${b.bottom.toFixed(0)})`).toBe(true);
      await page.addStyleTag({ content: "[data-linea-salida] { pointer-events: auto !important; }" });
      const covered = await demo.evaluate(
        (el, { x, y }) => {
          const hit = document.elementFromPoint(x, y);
          return hit ? (el.contains(hit) ? "" : `${hit.tagName.toLowerCase()}${hit.hasAttribute("data-linea-salida") ? " (la línea)" : ""}`) : "nada";
        },
        { x: (b.left + b.right) / 2, y: (Math.max(l.top, lowerThird) + Math.min(l.bottom, b.bottom)) / 2 },
      );
      expect(covered, "donde se juntan, el botón queda delante de la línea (lo que está encima)").toBe("");

      // Se ve: los píxeles de la línea fuera de la caja del botón, frente a lo que hay justo debajo.
      const box = onScreen(l, viewport.width, viewport.height);
      const [under] = await seenFills(page, [{ left: box.left, right: box.right, top: l.bottom + 1, bottom: l.bottom + 5 }], 0);
      const pic = await picture(page, box);
      const outside = pic.px.filter((_, i) => {
        const x = box.left + (i % pic.w) + 0.5;
        const y = box.top + Math.floor(i / pic.w) + 0.5;
        return x < b.left || x > b.right || y < b.top || y > b.bottom;
      });
      expect(outside.length, "hay línea fuera de la caja del botón").toBeGreaterThan(0);
      const seen = outside.filter((c) => contrast(c, under) >= 3).length / outside.length;
      expect(seen, `la línea de salida se ve fuera del botón: píxeles con ≥ 3:1 frente a lo de debajo (${under})`).toBeGreaterThanOrEqual(0.3);
    });
  }
});

// ---------------------------------------------------------------- 6 · El rojo de esprínter, solo de hoy

/** Lo que usa el rojo de esprínter en la página fuera de lo permitido (ver la cabecera; vacío = bien). */
const redOutside = (page: Page) =>
  page.evaluate((red) => {
    const ctx = document.createElement("canvas").getContext("2d")!;
    const isRed = (color: string) => {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = "rgba(0, 0, 0, 0)";
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
      return a > 0 && Math.abs(r - red[0]) <= 3 && Math.abs(g - red[1]) <= 3 && Math.abs(b - red[2]) <= 3;
    };
    const area = (el: Element) => el.getBoundingClientRect().width * el.getBoundingClientRect().height;
    const all = [...document.querySelectorAll("main section")].filter((s) => !s.parentElement?.closest("section"));
    const art = [...document.querySelectorAll("main svg")]
      .filter((el) => !el.closest("h1") && !el.parentElement?.closest("svg") && el.closest('[aria-hidden="true"]') !== null)
      .sort((a, b) => area(b) - area(a))[0];
    const meta = all[5] ? [...all[5].querySelectorAll('[aria-hidden="true"]')].filter((el) => !(el.textContent ?? "").trim()).sort((a, b) => area(b) - area(a))[0] : undefined;
    const card = all[2] ? [...all[2].querySelectorAll('[aria-hidden="true"]')].find((el) => (el.textContent ?? "").includes("Leer 20 minutos")) : undefined;
    const hoy = card ? [...card.querySelectorAll("*")].filter((el) => [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && (n.textContent ?? "").trim() === "Hoy")) : [];
    const hoyBoxes = hoy.map((el) => el.getBoundingClientRect());
    const allowed = (el: Element) => {
      if (el.closest('header, [role="banner"]')) return true;
      // El glifo de la marca (svg aria-hidden en el h1 o la cabecera).
      if (el.closest('svg[aria-hidden="true"], [aria-hidden="true"] svg')?.closest("h1, header")) return true;
      if (art?.contains(el) || meta?.contains(el)) return true;
      if (!card?.contains(el)) return false;
      if (hoy.some((h) => h.contains(el))) return true;
      const r = el.getBoundingClientRect();
      return hoyBoxes.some((b) => r.left >= b.left - 4 && r.right <= b.right + 4 && r.top >= b.top - 2 && r.top <= b.bottom + 12);
    };
    const out: string[] = [];
    for (const el of document.querySelectorAll("body *")) {
      if (el.closest("script, style, noscript, template, nextjs-portal")) continue;
      for (const pseudo of ["", "::before", "::after"]) {
        const s = getComputedStyle(el, pseudo || null);
        if (pseudo && (s.content === "none" || s.content === "normal")) continue;
        const used: string[] = [];
        const ownText = [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && (n.textContent ?? "").trim());
        if ((ownText || pseudo) && isRed(s.color)) used.push("color");
        if (isRed(s.backgroundColor)) used.push("background-color");
        for (const side of ["top", "right", "bottom", "left"]) {
          if (parseFloat(s.getPropertyValue(`border-${side}-width`)) > 0 && s.getPropertyValue(`border-${side}-style`) !== "none" && isRed(s.getPropertyValue(`border-${side}-color`))) used.push(`border-${side}`);
        }
        if (s.outlineStyle !== "none" && parseFloat(s.outlineWidth) > 0 && isRed(s.outlineColor)) used.push("outline");
        if (el instanceof SVGElement && (isRed(s.fill) || isRed(s.stroke))) used.push("fill/stroke");
        if ((s.boxShadow.match(/(rgba?|oklch|oklab|lab|lch|color)\([^)]*\)/g) ?? []).some(isRed)) used.push("box-shadow");
        if (s.textDecorationLine !== "none" && isRed(s.textDecorationColor)) used.push("text-decoration");
        if (used.length && !allowed(el)) {
          const where = el.closest("section, header, footer, h1")?.querySelector("h1, h2")?.textContent?.trim().slice(0, 30) ?? "";
          out.push(`${el.tagName.toLowerCase()}${pseudo} «${(el.textContent ?? "").trim().slice(0, 30)}» (en «${where}»): ${used.join(", ")}`);
        }
      }
    }
    return out;
  }, PALETTE.esprinter);

anonymous.describe("T37 · 6 · el rojo de esprínter, solo de hoy", () => {
  for (const reduce of [false, true]) {
    anonymous(`portada${reduce ? " con movimiento reducido" : ""}: #C2452E solo en la pista pintada, la franja de meta y la línea de hoy de la tarjeta de ejemplo (la calle «Testing» del relevo ya no es roja)`, async ({ page }) => {
      if (reduce) await page.emulateMedia({ reducedMotion: "reduce" });
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto("/");
      await expect(scenes(page), "6 escenas").toHaveCount(6);
      const height = await page.evaluate(() => document.documentElement.scrollHeight);
      for (let y = 0; y <= height; y += 400) {
        await page.evaluate((top) => window.scrollTo(0, top), y);
        await page.waitForTimeout(80);
      }
      await page.waitForTimeout(500);
      expect(await redOutside(page), "el rojo de esprínter fuera de su sitio").toEqual([]);
    });
  }

  for (const [path, submit] of [
    ["/login", "Entrar"],
    ["/registro", "Crear cuenta"],
  ] as const) {
    anonymous(`${path}, con el error a la vista: nada usa #C2452E fuera de la franja de la cabecera`, async ({ page }) => {
      await failServerActions(page);
      await page.goto(path);
      await field(page, "Email").fill("e2e-fallo@example.com");
      await field(page, "Contraseña").fill("una-contraseña-larga-123");
      await button(page, submit).click();
      await expect(announced(page, GENERIC)).toBeVisible();
      expect(await redOutside(page), `${path}: el rojo de esprínter fuera de su sitio`).toEqual([]);
    });
  }
});

// ---------------------------------------------------------------- 7 · El color de error en la paleta

/** El color (sobre blanco) y el fondo pintado del texto del mensaje anunciado. */
async function errorInk(page: Page, message: Locator) {
  await expect(message).toBeVisible();
  const { color, chain } = await message.evaluate((root) => {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let el: Element = root;
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if ((n.textContent ?? "").trim()) {
        el = n.parentElement!;
        break;
      }
    }
    const chain: string[] = [];
    for (let x: Element | null = el; x; x = x.parentElement) chain.unshift(getComputedStyle(x).backgroundColor);
    return { color: getComputedStyle(el).color, chain };
  });
  const bg = await paint(page, chain);
  return { ink: await paint(page, [...chain, color]), bg };
}

async function expectAviso(page: Page, message: Locator, where: string) {
  const { ink, bg } = await errorInk(page, message);
  expect(near(ink, AVISO, 3), `${where}: el error en aviso #9E3241 (es ${ink})`).toBe(true);
  expect(contrast(ink, bg), `${where}: contraste del error sobre su fondo (${bg})`).toBeGreaterThanOrEqual(4.5);
}

/** Las reglas de las hojas de estilo de la página que usan un rojo de Tailwind (red-50 … red-950). */
async function tailwindReds(page: Page) {
  const hrefs = await page.evaluate(() => [...document.styleSheets].map((s) => s.href).filter((h): h is string => !!h));
  const inline = await page.evaluate(() => [...document.querySelectorAll("style")].map((s) => s.textContent ?? "").join("\n"));
  const found: string[] = [];
  for (const css of [inline, ...(await Promise.all(hrefs.map(async (h) => (await page.request.get(h)).text())))]) {
    found.push(...(css.match(/[\w\\:.-]*-red-(?:50|[1-9]00|950)\b/g) ?? []));
  }
  return [...new Set(found)];
}

anonymous.describe("T37 · 7 · el error en aviso #9E3241", () => {
  anonymous("el token aviso contrasta ≥ 4,5:1 sobre blanco y sobre tiza", () => {
    expect(contrast(AVISO, WHITE), "sobre blanco").toBeGreaterThanOrEqual(4.5);
    expect(contrast(AVISO, PALETTE.tiza), "sobre tiza").toBeGreaterThanOrEqual(4.5);
  });

  for (const path of ["/", "/login", "/registro"]) {
    anonymous(`${path}: las hojas de estilo no usan ningún red- de Tailwind`, async ({ page }) => {
      await page.goto(path);
      expect(await tailwindReds(page), `${path}: rojos de Tailwind en el CSS`).toEqual([]);
    });
  }

  for (const [path, submit] of [
    ["/login", "Entrar"],
    ["/registro", "Crear cuenta"],
  ] as const) {
    anonymous(`${path}: con 500, el genérico se escribe en aviso #9E3241 (≥ 4,5:1 sobre su fondo)`, async ({ page }) => {
      await failServerActions(page);
      await page.goto(path);
      await field(page, "Email").fill("e2e-fallo@example.com");
      await field(page, "Contraseña").fill("una-contraseña-larga-123");
      await button(page, submit).click();
      await expectAviso(page, announced(page, GENERIC), path);
    });
  }

  anonymous("/login con credenciales malas: «Email o contraseña incorrectos» en aviso #9E3241", async ({ page }) => {
    await page.goto("/login");
    await field(page, "Email").fill(`e2e-${Date.now()}@example.com`);
    await field(page, "Contraseña").fill("contraseña-incorrecta-123");
    await button(page, "Entrar").click();
    await expectAviso(page, announced(page, "Email o contraseña incorrectos"), "/login");
  });

  anonymous("portada: el error del demo de la meta (500) en aviso #9E3241", async ({ page }) => {
    await failServerActions(page);
    await page.goto("/");
    await expect(scenes(page), "6 escenas").toHaveCount(6);
    await scene(page, 6).getByRole("button", { name: DEMO, exact: true }).click();
    await expectAviso(page, scene(page, 6).getByRole("alert").filter({ hasText: GENERIC }), "/ (meta)");
  });
});

withSession.describe("T37 · 7 · el error en /app", () => {
  withSession.use({ timezoneId: MADRID });
  withSession.afterEach(async ({ api }) => {
    await cleanUp(api);
  });

  withSession("/app: las hojas de estilo no usan ningún red- de Tailwind, y el error de marcar un día (500) va en aviso #9E3241", async ({ page, api }) => {
    const name = `${prefix()}-aviso`;
    await seed(api, { name, color: "blue" });
    await openApp(page);
    expect(await tailwindReds(page), "/app: rojos de Tailwind en el CSS").toEqual([]);
    await failServerActions(page);
    await dayButton(page, "Ayer", name).click();
    await expectAviso(page, announced(page, GENERIC), "/app");
  });
});

// ---------------------------------------------------------------- 8 · Teja frente al rojo de hoy

type Band = "teja" | "roja" | "filo" | "otro";
const bandOf = (c: RGB): Band => {
  const dt = Math.max(...c.map((v, k) => Math.abs(v - HABIT_TONES.orange[k])));
  const dr = Math.max(...c.map((v, k) => Math.abs(v - PALETTE.esprinter[k])));
  if (dt <= 12 && dt < dr) return "teja";
  if (dr <= 12 && dr <= dt) return "roja";
  if (near(c, PALETTE.tiza, 6) || near(c, WHITE, 6)) return "filo";
  return "otro";
};

/** En columnas al 30, 50 y 70 % del día: entre la última fila de teja y la primera de rojo, cuántas filas de tiza/blanco. */
async function edgeUnderToday(page: Page, day: Locator) {
  await day.scrollIntoViewIfNeeded();
  await page.mouse.move(0, 0);
  await page.waitForTimeout(400);
  const b = await rectOf(day);
  const columns = [0.3, 0.5, 0.7].map((f) => b.left + f * (b.right - b.left));
  const cols = await regions(page, columns.map((x) => ({ left: x, right: x + 1, top: b.top + 2, bottom: b.bottom + 14 })));
  return cols.map((rows, i) => {
    const bands = rows.map(([px]) => bandOf(px));
    const lastTeja = bands.lastIndexOf("teja");
    const firstRed = bands.indexOf("roja", Math.max(0, lastTeja));
    const between = lastTeja >= 0 && firstRed > lastTeja ? bands.slice(lastTeja + 1, firstRed) : [];
    return {
      column: `${Math.round([30, 50, 70][i])} %`,
      teja: bands.filter((x) => x === "teja").length,
      roja: bands.filter((x) => x === "roja").length,
      filo: between.filter((x) => x === "filo").length,
      bands: bands.join(","),
    };
  });
}

withSession.describe("T37 · 8 · Teja frente al rojo de hoy", () => {
  withSession.use({ timezoneId: MADRID });
  withSession.afterEach(async ({ api }) => {
    await cleanUp(api);
  });

  for (const width of [1280, 375]) {
    withSession(`a ${width} px, con un hábito Teja y hoy marcado: entre el relleno #B0442F y la línea #C2452E hay ≥ 2 px de tiza o blanco, en la tarjeta y en el historial`, async ({ page, api }) => {
      await page.setViewportSize({ width, height: 900 });
      const name = `${prefix()}-teja`;
      const [id] = await seed(api, { name, color: "orange" });
      await mark(api, id, dayAt(MADRID, new Date()));
      await openApp(page);
      await shownToday(page, name, MADRID);
      const hoy = dayButton(page, "Hoy", name);
      await expect(hoy).toHaveAttribute("aria-pressed", "true");
      const problems: string[] = [];
      const judge = (where: string, cols: Awaited<ReturnType<typeof edgeUnderToday>>) => {
        for (const c of cols) {
          if (c.teja < 4 || c.roja < 2 || c.filo < 2) problems.push(`${where}, columna al ${c.column}: teja ${c.teja} filas, rojo ${c.roja}, filo ${c.filo} (${c.bands})`);
        }
      };
      expect(await sprinterRows(page, hoy), "la línea de hoy, bajo «Hoy»").toBeGreaterThanOrEqual(2);
      judge("tarjeta", await edgeUnderToday(page, hoy));
      await page.goto(`/app/habitos/${id}`);
      const hist = page.getByRole("button", { name: /, hoy$/ });
      await expect(hist).toHaveAttribute("aria-pressed", "true");
      judge("historial", await edgeUnderToday(page, hist));
      expect(problems, "filo de tiza entre Teja y el rojo de hoy").toEqual([]);
    });
  }
});

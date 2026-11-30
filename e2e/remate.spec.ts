import { expect, test as anonymous, type Locator, type Page } from "@playwright/test";
import {
  GENERIC,
  HABIT_TONES,
  MADRID,
  PALETTE,
  SECUNDARIO,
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
// - El hueco de la ilustración estática: el elemento o elementos con `data-hueco` dentro de su <svg> (las lamas del hueco
//   o una forma que las cubre). En su caja, en una captura, casi no se ve madera (ver `woodShare`): las lamas del hueco
//   no se pintan como las demás (desaparecen, se hunden o quedan en tinta translúcida).
// - La veta en la ilustración: formas (o un <g>, o el propio <svg>) con fill/stroke url(#…) a un <pattern> o con
//   filter url(#…) a un <filter>, que cubren al menos el 10 % de la ilustración.
// - Las superficies grandes de madera: el relevo es la lista (ol/ul) de la escena 6 con las tres calles; el panel de
//   Telegram, el elemento aria-hidden más grande de la escena 5; la franja de meta, el elemento aria-hidden sin texto más
//   grande de la escena 7. Dentro de cada una (6 px hacia dentro), en una captura, hay lama y hay veta: píxeles sobre la
//   mezcla lama #E8DCC6 → veta #D6C4A4 (±8 por canal), ≥ 5 % cerca de la lama (t ≤ 0,35) y ≥ 1 % cerca de la veta
//   (t ≥ 0,65). Una lama plana, o con solo un borde de veta, no llega.
// - La línea de salida: un elemento con `data-linea-salida`, aria-hidden (él o un ancestro), de 2 px de alto o más, que
//   va de lado a lado del primer «Probar con la cuenta demo» (al menos su ancho) y cuyo borde superior está entre 2 px por
//   encima y 16 px por debajo del borde inferior del botón. Se ve: ≥ 30 % de sus píxeles contrastan ≥ 3:1 con lo que hay
//   justo debajo de ella.
// - Choques con la placa: con pointer-events forzado en la placa, en cada punto de una rejilla dentro de la intersección
//   de la placa con una línea de texto (h2/p de la escena, fuera de aria-hidden) o con la tarjeta de la escena 3, lo que
//   está encima (elementFromPoint) es la placa. Si no se cortan, no hay nada que mirar.
// - El rojo de esprínter (#C2452E, ±3) en la portada solo vale en la ilustración (la pista pintada), en la franja de meta
//   y en la línea de hoy de la tarjeta de ejemplo (bajo su «Hoy»). La cabecera (role=banner) conserva su franja.
// - El color de error es el token aviso #9E3241 (±3): el texto de los mensajes de error es ese color.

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
  const clip = { x: box.left, y: box.top, width: Math.max(1, box.right - box.left), height: Math.max(1, box.bottom - box.top) };
  const png = await page.screenshot({ clip, animations: "disabled", caret: "hide" });
  return page.evaluate(async (b64) => {
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const bitmap = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
    const ctx = new OffscreenCanvas(bitmap.width, bitmap.height).getContext("2d")!;
    ctx.drawImage(bitmap, 0, 0);
    const data = ctx.getImageData(0, 0, bitmap.width, bitmap.height).data;
    const out: [number, number, number][] = [];
    for (let o = 0; o < data.length; o += 4) out.push([data[o], data[o + 1], data[o + 2]]);
    return out;
  }, png.toString("base64"));
}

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
    await expect(scenes(page), "7 escenas").toHaveCount(7);
    await page.waitForTimeout(1000);
    expectVueltas(await vueltasAlongPage(page));
  });

  anonymous("con movimiento reducido, la placa también cuenta las vueltas con el scroll, y sin animar nada", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    await expect(scenes(page), "7 escenas").toHaveCount(7);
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
    const hueco = huecos.length
      ? {
          left: Math.min(...huecos.map((b) => b.left)),
          right: Math.max(...huecos.map((b) => b.right)),
          top: Math.min(...huecos.map((b) => b.top)),
          bottom: Math.max(...huecos.map((b) => b.bottom)),
        }
      : null;
    return { art: box(svg.r), hueco, count: svg.el.querySelectorAll("[data-hueco]").length };
  });

anonymous.describe("T37 · 1 · el hueco en la ilustración", () => {
  for (const viewport of [
    { width: 1280, height: 800 },
    { width: 390, height: 844 },
  ]) {
    anonymous(`a ${viewport.width} px, con movimiento reducido: la ilustración marca el hueco ([data-hueco]) y en su caja casi no hay madera (< 20 %), aunque en el resto sí la hay`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto("/");
      await expect(scenes(page), "7 escenas").toHaveCount(7);
      await scene(page, 4).evaluate((s) => s.scrollIntoView({ block: "center" }));
      await page.waitForTimeout(800);
      const found = await artBox(page);
      expect(found, "la ilustración estática (svg aria-hidden)").not.toBeNull();
      expect(found!.count, "la ilustración marca el hueco con [data-hueco]").toBeGreaterThan(0);
      const { art, hueco } = found!;
      expect(hueco, "el hueco tiene caja (se pinta o se deja ver)").not.toBeNull();
      const visible: Box = {
        left: Math.max(0, hueco!.left),
        right: Math.min(viewport.width, hueco!.right),
        top: Math.max(0, hueco!.top),
        bottom: Math.min(viewport.height, hueco!.bottom),
      };
      expect(visible.right - visible.left >= 12 && visible.bottom - visible.top >= 6, `el hueco se ve en la pantalla de la escena 4 (${JSON.stringify(visible)})`).toBe(true);
      const artVisible: Box = { left: Math.max(0, art.left), right: Math.min(viewport.width, art.right), top: Math.max(0, art.top), bottom: Math.min(viewport.height, art.bottom) };
      expect(woodShare(await pixels(page, artVisible)), "control: la ilustración tiene madera de lama").toBeGreaterThan(0.05);
      const share = woodShare(await pixels(page, inset(visible, 1)));
      expect(share, `madera dentro de la caja del hueco: ${(share * 100).toFixed(1)} %`).toBeLessThan(0.2);
    });
  }
});

// ---------------------------------------------------------------- 2 · Madera de verdad, sin recursos externos

/** Parte de los píxeles cerca de la lama y cerca de la veta (sobre la mezcla lama→veta, ±8). */
const grain = (px: RGB[]) => {
  let lama = 0;
  let veta = 0;
  for (const c of px) {
    const s = onSegment(c, PALETTE.lama, PALETTE.veta, 8);
    if (!s.on) continue;
    if (s.t <= 0.35) lama++;
    else if (s.t >= 0.65) veta++;
  }
  return { lama: lama / Math.max(1, px.length), veta: veta / Math.max(1, px.length) };
};

/** Marca con data-e2e-madera las tres superficies de la cabecera del archivo y devuelve cuáles encontró. */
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
      relevo: [...(all[5]?.querySelectorAll("ol, ul") ?? [])].find((l) => ["Orquestador", "Develop", "Testing"].every((n) => (l.textContent ?? "").includes(n))),
      telegram: largest(hidden(all[4])),
      meta: largest(hidden(all[6]).filter((el) => !(el.textContent ?? "").trim())),
    };
    for (const [k, el] of Object.entries(found)) el?.setAttribute("data-e2e-madera", k);
    return Object.entries(found).filter(([, el]) => el).map(([k]) => k);
  });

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
    anonymous(`a ${viewport.width} px, el relevo, el panel de Telegram y la franja de meta son madera con veta: lama (≥ 5 %) y veta (≥ 1 %) dentro de cada una`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto("/");
      await expect(scenes(page), "7 escenas").toHaveCount(7);
      expect(await markWood(page), "las tres superficies").toEqual(["relevo", "telegram", "meta"]);
      const problems: string[] = [];
      for (const name of ["relevo", "telegram", "meta"]) {
        const surface = page.locator(`[data-e2e-madera="${name}"]`);
        await surface.evaluate((el) => el.scrollIntoView({ block: "center" }));
        await page.waitForTimeout(400);
        const b = await rectOf(surface);
        const box = inset({ left: Math.max(0, b.left), right: Math.min(viewport.width, b.right), top: Math.max(0, b.top), bottom: Math.min(viewport.height, b.bottom) }, 6);
        const g = grain(await pixels(page, box));
        if (g.lama < 0.05 || g.veta < 0.01) problems.push(`${name}: lama ${(g.lama * 100).toFixed(1)} %, veta ${(g.veta * 100).toFixed(1)} %`);
      }
      expect(problems, "superficies sin la veta de la madera").toEqual([]);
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
    await expect(scenes(page), "7 escenas").toHaveCount(7);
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
 * En la posición de scroll actual: dónde la placa y una línea de texto (h2/p de las escenas 2 a 4, fuera de aria-hidden
 * y con opacidad > 0,1) o la tarjeta de la escena 3 (pegajosa: puede seguir en pantalla en la 4) se cortan y la placa no
 * queda encima. Necesita el estilo de `hitPlaca`.
 */
const collisions = (page: Page) =>
  page.evaluate(() => {
    const placa = document.querySelector("[data-e2e-placa]");
    if (!placa) return ["no hay placa"];
    const opacity = (el: Element) => {
      let o = 1;
      for (let x: Element | null = el; x; x = x.parentElement) o *= parseFloat(getComputedStyle(x).opacity);
      return o;
    };
    const P = placa.getBoundingClientRect();
    if (opacity(placa) < 0.1 || getComputedStyle(placa).visibility !== "visible" || P.width < 1) return [];
    const all = [...document.querySelectorAll("main section")].filter((s) => !s.parentElement?.closest("section"));
    const out: string[] = [];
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
        for (const line of range.getClientRects()) check(`«${(t.textContent ?? "").trim().slice(0, 25)}»`, line, 3);
      }
    }
    const card = [...(all[2]?.querySelectorAll('[aria-hidden="true"]') ?? [])].find((el) => (el.textContent ?? "").includes("Leer 20 minutos"));
    if (card && opacity(card) > 0.1) check("la tarjeta de ejemplo", card.getBoundingClientRect(), 5);
    return out;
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

anonymous.describe("T37 · 4 · ni el texto ni la tarjeta chocan con la placa", () => {
  for (const viewport of [
    { width: 390, height: 844 },
    { width: 768, height: 1024 },
    { width: 1440, height: 900 },
  ]) {
    anonymous(`a ${viewport.width}×${viewport.height}, al recorrer las escenas 2 a 4, ninguna línea de los h2 y párrafos ni la tarjeta de la escena 3 queda encima de la placa`, async ({ page }) => {
      anonymous.setTimeout(120_000);
      await page.setViewportSize(viewport);
      await page.goto("/");
      await expect(scenes(page), "7 escenas").toHaveCount(7);
      await page.waitForTimeout(1000);
      await hitPlaca(page);
      const bad: string[] = [];
      for (const n of [2, 3, 4]) {
        const { top, bottom } = await scene(page, n).evaluate((s) => {
          const r = s.getBoundingClientRect();
          return { top: r.top + window.scrollY, bottom: r.bottom + window.scrollY };
        });
        for (let y = top - viewport.height / 2; y <= bottom - viewport.height / 2; y += viewport.height / 4) {
          await page.evaluate((y) => window.scrollTo(0, y), Math.max(0, y));
          await page.waitForTimeout(250);
          for (const c of await collisions(page)) bad.push(`escena ${n}, scroll ${Math.round(y)}: ${c}`);
        }
      }
      expect([...new Set(bad)], "choques con la placa").toEqual([]);
    });
  }

  for (const viewport of [
    { width: 390, height: 844 },
    { width: 768, height: 1024 },
  ]) {
    anonymous(`a ${viewport.width}×${viewport.height}, con el 3D, el canvas no pinta pista bajo el párrafo de la escena 4 mientras se lee (con el párrafo del 25 % al 75 % de la pantalla, < 3 % de píxeles que no son tiza ni su texto)`, async ({ page }) => {
      anonymous.setTimeout(90_000);
      await page.setViewportSize(viewport);
      await page.goto("/");
      await expect(scenes(page), "7 escenas").toHaveCount(7);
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
    anonymous(`a ${viewport.width} px, el primer «${DEMO}» es una placa en Big Shoulders de ≥ 64 px de alto, sobre una línea de salida pintada que se ve`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.goto("/");
      await expect(scenes(page), "7 escenas").toHaveCount(7);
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
      expect(l.left <= b.left + 1 && l.right >= b.right - 1, `la línea va de lado a lado de la placa (línea ${l.left.toFixed(0)}-${l.right.toFixed(0)}, placa ${b.left.toFixed(0)}-${b.right.toFixed(0)})`).toBe(true);
      expect(l.top >= b.bottom - 2 && l.top <= b.bottom + 16, `la placa está sobre la línea (borde inferior de la placa ${b.bottom.toFixed(0)}, línea desde ${l.top.toFixed(0)})`).toBe(true);
      const band: Box = { left: Math.max(b.left, l.left), right: Math.min(b.right, l.right), top: l.top, bottom: l.bottom };
      const [under] = await seenFills(page, [{ left: band.left, right: band.right, top: l.bottom + 1, bottom: l.bottom + 5 }], 0);
      const px = await pixels(page, band);
      const seen = px.filter((c) => contrast(c, under) >= 3).length / Math.max(1, px.length);
      expect(seen, `la línea de salida se ve: píxeles con ≥ 3:1 frente a lo de debajo (${under})`).toBeGreaterThanOrEqual(0.3);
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
    const meta = all[6] ? [...all[6].querySelectorAll('[aria-hidden="true"]')].filter((el) => !(el.textContent ?? "").trim()).sort((a, b) => area(b) - area(a))[0] : undefined;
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
      await expect(scenes(page), "7 escenas").toHaveCount(7);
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
    await expect(scenes(page), "7 escenas").toHaveCount(7);
    await scene(page, 7).getByRole("button", { name: DEMO, exact: true }).click();
    await expectAviso(page, scene(page, 7).getByRole("alert").filter({ hasText: GENERIC }), "/ (meta)");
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

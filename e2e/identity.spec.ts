import { expect, test as anonymous, type Locator, type Page } from "@playwright/test";
import { type SupabaseClient } from "@supabase/supabase-js";
import { addDays } from "../src/lib/dates";
import {
  EASE_OUT,
  GENERIC,
  MADRID,
  COLORS,
  PALETTE,
  STAYERS,
  TRANSFORM,
  announced,
  backdrop,
  button,
  cleanUp,
  contrast,
  dayAt,
  dayButton,
  env,
  expectFitsMobile,
  expectNoSeriousA11yViolations,
  failServerActions,
  firstFamily,
  inHue,
  item,
  mark,
  moving,
  near,
  openApp,
  paint,
  prefix,
  pressedScale,
  recordAnimations,
  rectOf,
  regions,
  seed,
  seenFills,
  shownToday,
  sprinterRows,
  tabTo,
  test,
  transitionsOf,
  wipeAll,
  type Recorded,
  type RGB,
} from "./helpers";

// T33: la app con la identidad Velódromo (tasks/todo.md, «Especificación del Orquestador»). Solo lo medible: estilos
// computados, píxeles de una captura (lo que se ve, pinte quien pinte), el SVG del glifo, los PNG de los iconos y las
// animaciones que de verdad arrancan (recordAnimations). Lo puramente visual (la placa de marcador, la veta de la madera,
// las «pizarras», el aire de velódromo) lo revisa Testing con capturas en el modo 2.
// /app con el usuario de E2E (lo sembrado empieza por «e2e-» y se borra al terminar; los datos de ejemplo, con wipeAll,
// como sample.spec) y el navegador en Madrid. Sin sesión, nada se envía. La cuenta demo no se toca.

const NO_SESSION = { cookies: [], origins: [] };
const LOAD = "Cargar datos de ejemplo";
const SAMPLE = ["Beber 2 litros de agua", "Caminar 30 minutos", "Leer 20 minutos"];
const isTransform = (p: string) => TRANSFORM.includes(p);
const describe = (r: Recorded) => `${r.where} day=${r.day} link=${r.link} ${r.props.join("+")} ${r.ms}ms`;
const banner = (page: Page) => page.getByRole("banner");

/** Siembra hábitos azules (el azul no se confunde con el rojo de esprínter) con días relativos a hoy y abre /app. */
async function seedAndOpen(page: Page, api: SupabaseClient, ...habits: number[][]) {
  const p = prefix();
  const names = habits.map((_, i) => `${p}-${i}`);
  const ids = await seed(api, ...names.map((name) => ({ name, color: "blue" })));
  const today = dayAt(MADRID, new Date());
  for (const [i, offsets] of habits.entries()) if (offsets.length) await mark(api, ids[i], ...offsets.map((n) => addDays(today, n)));
  await openApp(page);
  return { names, ids, today: await shownToday(page, names[0], MADRID) };
}

const dayIn = (page: Page, name: string, day: string) => item(page, name).locator(`button[data-day="${day}"]`);

/** Cada texto visible del elemento: su tinta pintada sobre sus fondos. */
const inks = (target: Locator) =>
  target.evaluate((root) => {
    const found: { text: string; chain: string[]; color: string }[] = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const el = n.parentElement!;
      const r = el.getBoundingClientRect();
      if (!(n.textContent ?? "").trim() || r.width <= 1 || r.height <= 1) continue;
      const chain: string[] = [];
      for (let x: Element | null = el; x; x = x.parentElement) chain.unshift(getComputedStyle(x).backgroundColor);
      found.push({ text: (n.textContent ?? "").trim(), chain, color: getComputedStyle(el).color });
    }
    return found;
  });

// ---------------------------------------------------------------- Carcasa

// T36: cada línea de la franja, con su color exacto (±10 por canal): pista-azul #2E5BA8, tinta #16202E, azul de stayers
// #8FA7CF y esprínter #C2452E.
type Kind = "tinta" | "azul" | "stayers" | "roja" | "tiza" | "otro";
const kindOf = (px: RGB): Kind => {
  if (near(px, PALETTE.tinta, 10)) return "tinta";
  if (near(px, PALETTE.esprinter, 10)) return "roja";
  if (near(px, PALETTE.azul, 10)) return "azul";
  if (near(px, STAYERS, 10)) return "stayers";
  if (near(px, PALETTE.tiza, 4)) return "tiza";
  return "otro";
};

/**
 * Las líneas de pista bajo la cabecera, en una columna de píxeles a `dx` px del borde de la placa: desde dentro de la
 * placa (tinta) hacia abajo, las tiras de color que siguen, sin la de la placa ni las de 1 px de antialias.
 */
async function trackLines(page: Page, plate: Locator, dx: number) {
  const b = await rectOf(plate);
  const x = dx >= 0 ? b.left + dx : b.right + dx;
  const [rows] = await regions(page, [{ left: x, right: x + 1, top: b.top + 2, bottom: b.bottom + 30 }]);
  const runs: { kind: Kind; px: number }[] = [];
  for (const [px] of rows) {
    const kind = kindOf(px);
    const last = runs[runs.length - 1];
    if (last && last.kind === kind) last.px++;
    else runs.push({ kind, px: 1 });
  }
  let y = b.top + 2;
  const placed = runs.map((r) => ({ ...r, y: (y += r.px) - r.px }));
  const clean = placed.filter((r) => !(r.kind === "otro" && r.px <= 1));
  const merged: typeof clean = [];
  for (const r of clean) {
    const last = merged[merged.length - 1];
    if (last && last.kind === r.kind) last.px += r.px;
    else merged.push({ ...r });
  }
  expect(merged[0]?.kind, `columna a ${dx} px: empieza en la placa de tinta (${JSON.stringify(merged)})`).toBe("tinta");
  return { x, lines: merged.slice(1, 5) };
}

/** Fondo tiza, una sola cabecera (banner) en tinta con «Inercia» en blanco y el glifo, textos legibles y la franja de pista. */
async function expectShell(page: Page, where: string) {
  const main = page.getByRole("main").first();
  await expect(main, `${where}: <main>`).toBeVisible();
  const ground = await paint(page, await backdrop(main));
  expect(near(ground, PALETTE.tiza, 3), `${where}: el fondo detrás de <main> es tiza #F7F4EE (es ${ground})`).toBe(true);

  await expect(banner(page), `${where}: una sola cabecera (role=banner)`).toHaveCount(1);
  const plate = banner(page);
  const fill = await paint(page, await backdrop(plate));
  expect(near(fill, PALETTE.tinta, 3), `${where}: la cabecera es una placa en tinta #16202E (es ${fill})`).toBe(true);

  const brand = plate.getByText("Inercia", { exact: true }).first();
  await expect(brand, `${where}: la marca «Inercia» en la cabecera`).toBeVisible();
  const [ink] = await inks(brand);
  const white = await paint(page, [...ink.chain, ink.color]);
  expect(Math.min(...white), `${where}: la marca en blanco (es ${white})`).toBeGreaterThanOrEqual(234);
  expect(await firstFamily(brand), `${where}: la marca en Big Shoulders`).toMatch(/^bigshoulders/);
  const glyphs = await plate.locator("svg").evaluateAll((els) => els.filter((s) => s.closest('[aria-hidden="true"]') && s.getBoundingClientRect().width > 0).length);
  expect(glyphs, `${where}: el glifo (svg aria-hidden) en la cabecera`).toBeGreaterThan(0);

  for (const t of await inks(plate)) {
    const bg = await paint(page, t.chain);
    const fg = await paint(page, [...t.chain, t.color]);
    expect(contrast(fg, bg), `${where}: contraste de «${t.text}» en la cabecera (${fg} sobre ${bg})`).toBeGreaterThanOrEqual(4.5);
  }

  for (const dx of [3, -4]) {
    const { x, lines } = await trackLines(page, plate, dx);
    expect(lines.map((l) => l.kind), `${where}: bajo la placa, pista-azul #2E5BA8, tinta, stayers #8FA7CF y esprínter #C2452E (columna a ${dx} px: ${JSON.stringify(lines)})`).toEqual(["azul", "tinta", "stayers", "roja"]);
    for (const l of lines) expect(l.px >= 2 && l.px <= 4, `${where}: la línea ${l.kind} mide ${l.px} px (de 2 a 4)`).toBe(true);
    // Decorativa: lo que hay en la línea roja es aria-hidden, no tiene texto o es un pseudo-elemento de la cabecera.
    const red = lines[3];
    const at = await plate.evaluate(
      (el, { x, y }) => {
        const top = document.elementFromPoint(x, y);
        if (!top) return "nada";
        if (top === el || top.closest('[aria-hidden="true"]') || (top.textContent ?? "").trim() === "") return "decorativa";
        return `${top.tagName.toLowerCase()} «${(top.textContent ?? "").trim().slice(0, 30)}»`;
      },
      { x: x + 0.5, y: (red?.y ?? 0) + (red?.px ?? 0) / 2 },
    );
    expect(at, `${where}: la franja es decorativa`).toBe("decorativa");
  }
}

anonymous.describe("T33 · carcasa sin sesión", () => {
  anonymous.use({ storageState: NO_SESSION });
  for (const [path, status] of [
    ["/login", 200],
    ["/registro", 200],
    ["/no-existe", 404],
  ] as const) {
    anonymous(`${path}: fondo tiza, cabecera en tinta con «Inercia» en blanco y el glifo, la franja de líneas de pista (#2E5BA8, tinta, #8FA7CF, #C2452E; 2-4 px) y axe sin serious ni critical`, async ({ page }) => {
      const response = await page.goto(path);
      expect(response?.status(), `${path}: estado HTTP`).toBe(status);
      await expectShell(page, path);
      await expectNoSeriousA11yViolations(page);
    });
  }
});

test.describe("T33 · carcasa con sesión", () => {
  test.use({ timezoneId: MADRID });
  test.afterEach(async ({ api }) => {
    await cleanUp(api);
  });

  test("/app, /app/habitos/<id>, el 404 de hábito y el 404 de página: fondo tiza, cabecera en tinta con «Inercia» en blanco, el glifo y la franja de pista; axe sin serious ni critical", async ({ page, api }) => {
    const [id] = await seed(api, { name: `${prefix()}-carcasa`, color: "blue" });
    for (const [path, status] of [
      ["/app", 200],
      [`/app/habitos/${id}`, 200],
      [`/app/habitos/${crypto.randomUUID()}`, 404],
      ["/no-existe", 404],
    ] as const) {
      const response = await page.goto(path);
      expect(response?.status(), `${path}: estado HTTP`).toBe(status);
      await expectShell(page, path);
      await expectNoSeriousA11yViolations(page);
    }
  });

  test("/app: el email y «Cerrar sesión» van en la placa y se leen (≥ 4.5:1); a 375×812, sin scroll horizontal y «Cerrar sesión» ≥ 44×44", async ({ page }) => {
    await openApp(page);
    await expect(banner(page).getByText(env("E2E_USER_EMAIL"), { exact: true }), "el email en la cabecera").toBeVisible();
    await expect(banner(page).getByRole("button", { name: "Cerrar sesión", exact: true }), "«Cerrar sesión» en la cabecera").toBeVisible();
    await page.setViewportSize({ width: 375, height: 812 });
    await expectShell(page, "/app a 375 px");
    await expectFitsMobile(page, ["Cerrar sesión"]);
  });

  test("/app: la selección, el caret, el anillo de foco y la barra de desplazamiento se tiñen con la paleta (sin el rojo de esprínter)", async ({ page, api }) => {
    await seed(api, { name: `${prefix()}-superficies`, color: "blue" });
    await openApp(page);
    const palette = Object.entries(PALETTE).filter(([k]) => k !== "esprinter").map(([, v]) => v as RGB).concat([[255, 255, 255]]);
    const rgba = (color: string) =>
      page.evaluate((color) => {
        const ctx = document.createElement("canvas").getContext("2d")!;
        ctx.clearRect(0, 0, 1, 1);
        ctx.fillStyle = color;
        ctx.fillRect(0, 0, 1, 1);
        return [...ctx.getImageData(0, 0, 1, 1).data] as [number, number, number, number];
      }, color);
    const inPalette = async (what: string, color: string) => {
      const [r, g, b, a] = await rgba(color);
      expect(a, `${what}: ${color} no es transparente`).toBeGreaterThan(0);
      expect(palette.some((p) => near([r, g, b], p, 4)), `${what}: ${color} es de la paleta (tiza, lama, veta, azul, tinta o blanco)`).toBe(true);
    };
    const surfaces = await page.evaluate(() => {
      const p = document.querySelector("main p") ?? document.querySelector("main")!;
      const input = document.querySelector("main input[type=text], main input:not([type])")!;
      return {
        selection: getComputedStyle(p, "::selection").backgroundColor,
        caret: getComputedStyle(input).caretColor,
        text: getComputedStyle(input).color,
        scrollbar: getComputedStyle(document.documentElement).scrollbarColor,
      };
    });
    await inPalette("::selection", surfaces.selection);
    expect(surfaces.caret, "caret-color propio (no el del texto)").not.toBe(surfaces.text);
    await inPalette("caret-color", surfaces.caret);
    expect(surfaces.scrollbar, "scrollbar-color del <html>").not.toBe("auto");
    const parts = surfaces.scrollbar.match(/(rgba?|oklch|oklab|lab|lch|color)\([^)]*\)|#[0-9a-f]{3,8}\b/gi) ?? [];
    expect(parts.length, `scrollbar-color con dos colores: ${surfaces.scrollbar}`).toBe(2);
    for (const c of parts) await inPalette("scrollbar-color", c);

    const crear = button(page, "Crear");
    await tabTo(page, crear);
    const rings = await crear.evaluate((el) => {
      const s = getComputedStyle(el);
      return s.outlineStyle !== "none" && parseFloat(s.outlineWidth) > 0 ? [s.outlineColor] : (s.boxShadow.match(/(rgba?|oklch|oklab|lab|lch|color)\([^)]*\)/g) ?? []);
    });
    const visible: string[] = [];
    for (const c of rings) if ((await rgba(c))[3] > 0) visible.push(c);
    expect(visible.length, `anillo de foco visible en «Crear»: ${rings}`).toBeGreaterThan(0);
    await inPalette("anillo de foco de «Crear»", visible[0]);
  });
});

// ---------------------------------------------------------------- Tramo de impulso

test.describe("T33 · el tramo de impulso", () => {
  test.use({ timezoneId: MADRID });
  test.afterEach(async ({ api }) => {
    await cleanUp(api);
  });

  for (const width of [1280, 375]) {
    test(`a ${width} px, en la tarjeta: «Hoy» lleva la línea de esprínter (#C2452E) debajo, marcado o no, y ningún otro día; los días sin marcar son lamas (#E8DCC6) de esquinas cortas (radio de 1 a 4 px)`, async ({ page, api }) => {
      await page.setViewportSize({ width, height: 900 });
      // Hábito 0: hoy y hoy−2 marcados. Hábito 1: solo hoy−2. Ayer y hoy−4 quedan sin marcar y sueltos.
      const { names, today } = await seedAndOpen(page, api, [0, -2], [-2]);
      for (const name of names) {
        expect(await sprinterRows(page, dayIn(page, name, today)), `«${name}»: filas de la línea roja bajo «Hoy»`).toBeGreaterThanOrEqual(2);
        for (const n of [-1, -2, -4]) {
          expect(await sprinterRows(page, dayIn(page, name, addDays(today, n))), `«${name}»: hoy${n} no lleva la línea roja`).toBe(0);
        }
        const [ayer, cuatro, dos] = await seenFills(page, [
          await rectOf(dayIn(page, name, addDays(today, -1))),
          await rectOf(dayIn(page, name, addDays(today, -4))),
          await rectOf(dayIn(page, name, addDays(today, -2))),
        ]);
        expect(near(ayer, PALETTE.lama, 4), `«${name}»: Ayer sin marcar es una lama (${ayer})`).toBe(true);
        expect(near(cuatro, PALETTE.lama, 4), `«${name}»: hoy−4 sin marcar es una lama (${cuatro})`).toBe(true);
        expect(inHue(dos, "blue"), `«${name}»: hoy−2 marcado, relleno del hábito (${dos})`).toBe(true);
        const radii = await dayIn(page, name, addDays(today, -4)).evaluate((el) => {
          const s = getComputedStyle(el);
          return [s.borderTopLeftRadius, s.borderTopRightRadius, s.borderBottomRightRadius, s.borderBottomLeftRadius].map(parseFloat);
        });
        expect(radii.every((r) => r >= 1 && r <= 4), `«${name}»: esquinas cortas de una lama suelta: ${radii} px`).toBe(true);
      }
      const [hoyMarcado] = await seenFills(page, [await rectOf(dayIn(page, names[0], today))]);
      expect(inHue(hoyMarcado, "blue"), `«Hoy» marcado se rellena con el color del hábito (${hoyMarcado})`).toBe(true);
    });
  }

  test("en el historial: el día de hoy lleva la misma línea de esprínter, sin marcar y marcado; los demás días son lamas sin línea", async ({ page, api }) => {
    const name = `${prefix()}-pista`;
    const [id] = await seed(api, { name, color: "blue" });
    const today = dayAt(MADRID, new Date());
    await page.goto(`/app/habitos/${id}`);
    const hoy = page.getByRole("button", { name: /, hoy$/ });
    await expect(hoy, "el botón de hoy («<d> de <mes>, hoy»)").toHaveCount(1);
    await expect(hoy).toHaveAttribute("aria-pressed", "false");
    expect(await sprinterRows(page, hoy), "hoy sin marcar: filas de la línea roja").toBeGreaterThanOrEqual(2);
    const [fill] = await seenFills(page, [await rectOf(hoy)]);
    expect(near(fill, PALETTE.lama, 4), `hoy sin marcar es una lama (${fill})`).toBe(true);
    if (today.slice(8) !== "01") {
      const first = page.getByRole("button", { name: /^1 de / });
      expect(await sprinterRows(page, first), "el día 1 no lleva la línea roja").toBe(0);
      const [lama] = await seenFills(page, [await rectOf(first)]);
      expect(near(lama, PALETTE.lama, 4), `el día 1 sin marcar es una lama (${lama})`).toBe(true);
    }
    await mark(api, id, today);
    await page.reload();
    await expect(hoy).toHaveAttribute("aria-pressed", "true");
    expect(await sprinterRows(page, hoy), "hoy marcado: filas de la línea roja").toBeGreaterThanOrEqual(2);
    const [marked] = await seenFills(page, [await rectOf(hoy)]);
    expect(inHue(marked, "blue"), `hoy marcado, con el color del hábito (${marked})`).toBe(true);
  });

  /** Lo que dentro de <main> usa el rojo de esprínter y no es la línea de hoy (vacío = bien). */
  const redOutsideToday = (page: Page, today: string) =>
    page.evaluate(({ today, red }) => {
      const ctx = document.createElement("canvas").getContext("2d")!;
      const isRed = (color: string) => {
        ctx.clearRect(0, 0, 1, 1);
        ctx.fillStyle = color;
        ctx.fillRect(0, 0, 1, 1);
        const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
        return a > 0 && Math.abs(r - red[0]) <= 3 && Math.abs(g - red[1]) <= 3 && Math.abs(b - red[2]) <= 3;
      };
      const todays = [...document.querySelectorAll(`button[data-day="${today}"], [data-today="true"]`)];
      const boxes = todays.map((el) => el.getBoundingClientRect());
      const isTodayLine = (el: Element) => {
        if (todays.some((t) => t.contains(el))) return true;
        const r = el.getBoundingClientRect();
        return boxes.some((b) => r.left >= b.left - 4 && r.right <= b.right + 4 && r.top >= b.top - 2 && r.top <= b.bottom + 12);
      };
      const out: string[] = [];
      for (const el of document.querySelectorAll("main *")) {
        const glyph = el.closest('svg[aria-hidden="true"]');
        if (glyph && !glyph.closest("button, a")) continue;
        for (const pseudo of ["", "::before", "::after"]) {
          const s = getComputedStyle(el, pseudo || null);
          if (pseudo && (s.content === "none" || s.content === "normal")) continue;
          const used: string[] = [];
          const ownText = [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && (n.textContent ?? "").trim());
          if (ownText && isRed(s.color)) used.push("color");
          if (isRed(s.backgroundColor)) used.push("background-color");
          for (const side of ["top", "right", "bottom", "left"]) {
            if (parseFloat(s.getPropertyValue(`border-${side}-width`)) > 0 && s.getPropertyValue(`border-${side}-style`) !== "none" && isRed(s.getPropertyValue(`border-${side}-color`))) used.push(`border-${side}`);
          }
          if (s.outlineStyle !== "none" && parseFloat(s.outlineWidth) > 0 && isRed(s.outlineColor)) used.push("outline");
          if (el instanceof SVGElement && (isRed(s.fill) || isRed(s.stroke))) used.push("fill/stroke");
          if ((s.boxShadow.match(/(rgba?|oklch|oklab|lab|lch|color)\([^)]*\)/g) ?? []).some(isRed)) used.push("box-shadow");
          if (s.textDecorationLine !== "none" && isRed(s.textDecorationColor)) used.push("text-decoration");
          if (used.length && !isTodayLine(el)) out.push(`${el.tagName.toLowerCase()}${pseudo} «${(el.textContent ?? "").trim().slice(0, 30)}»: ${used.join(", ")}`);
        }
      }
      return out;
    }, { today, red: PALETTE.esprinter });

  test("el rojo de esprínter (#C2452E) es solo de hoy: nada más en <main> lo usa, tampoco el mensaje de error", async ({ page, api }) => {
    const { names, today } = await seedAndOpen(page, api, [0, -1], []);
    expect(await redOutsideToday(page, today), "en reposo").toEqual([]);
    await failServerActions(page);
    await dayButton(page, "Ayer", names[1]).click();
    await expect(announced(page, GENERIC)).toBeVisible();
    expect(await redOutsideToday(page, today), "con el error a la vista").toEqual([]);
  });
});

// ---------------------------------------------------------------- Cifras

test.describe("T33 · las cifras, en fila de marcador", () => {
  test.use({ timezoneId: MADRID });
  test.afterEach(async ({ api }) => {
    await cleanUp(api);
  });

  for (const width of [1280, 375]) {
    test(`a ${width} px: las tres cifras de la <dl> (racha, mejor racha y 30 días) en Big Shoulders con cifras tabulares, en ese orden de izquierda a derecha y con la misma línea base (± 1,5 px)`, async ({ page, api }) => {
      await page.setViewportSize({ width, height: 900 });
      const { names } = await seedAndOpen(page, api, [0, -1, -2, -5, -6, -7]);
      const figures = await item(page, names[0])
        .locator("dl")
        .evaluate((dl) => {
          // La línea base: la de la caja del texto, a la altura que marca el ascendente de esa fuente (medido con una
          // sonda inline-block, que se apoya en la línea base) en un bloque aparte con la misma fuente.
          const ratio = (s: CSSStyleDeclaration) => {
            const box = document.createElement("div");
            box.style.cssText = `position:absolute;left:-9999px;top:0;font-family:${s.fontFamily};font-weight:${s.fontWeight};font-stretch:${s.fontStretch};font-size:100px;line-height:normal`;
            const text = document.createElement("span");
            text.textContent = "0";
            const probe = document.createElement("span");
            probe.style.cssText = "display:inline-block;width:0;height:0;vertical-align:baseline";
            box.append(text, probe);
            document.body.append(box);
            const t = text.getBoundingClientRect();
            const value = (probe.getBoundingClientRect().bottom - t.top) / (t.bottom - t.top);
            box.remove();
            return value;
          };
          return [...dl.querySelectorAll("dd")].map((dd) => {
            const walker = document.createTreeWalker(dd, NodeFilter.SHOW_TEXT);
            for (let n = walker.nextNode(); n; n = walker.nextNode()) {
              const el = n.parentElement!;
              if (!/\d/.test(n.textContent ?? "") || el.getBoundingClientRect().width <= 1) continue;
              const range = document.createRange();
              range.selectNodeContents(n);
              const r = range.getBoundingClientRect();
              const s = getComputedStyle(el);
              return {
                text: (n.textContent ?? "").trim(),
                family: s.fontFamily.split(",")[0].toLowerCase().replace(/[^a-z]/g, ""),
                numeric: s.fontVariantNumeric,
                left: r.left,
                baseline: r.top + ratio(s) * (r.bottom - r.top),
              };
            }
            return null;
          });
        });
      expect(figures.length, "tres <dd>").toBe(3);
      expect(figures.every(Boolean), `las tres cifras se ven: ${JSON.stringify(figures)}`).toBe(true);
      for (const f of figures) {
        expect(f!.family, `«${f!.text}» en Big Shoulders`).toMatch(/^bigshoulders/);
        expect(f!.numeric, `«${f!.text}» con cifras tabulares`).toContain("tabular-nums");
      }
      const [a, b, c] = figures.map((f) => f!);
      expect(a.left < b.left && b.left < c.left, `en fila y en orden: ${a.left} < ${b.left} < ${c.left}`).toBe(true);
      for (const f of [b, c]) {
        expect(Math.abs(f.baseline - a.baseline), `línea base de «${f.text}» (${f.baseline.toFixed(1)}) frente a la racha (${a.baseline.toFixed(1)})`).toBeLessThanOrEqual(1.5);
      }
      await expectFitsMobile(page, []);
    });
  }
});

// ---------------------------------------------------------------- Textos con la voz de impulso

anonymous.describe("T33 · la voz de impulso en la portada", () => {
  anonymous.use({ storageState: NO_SESSION });
  anonymous("el CTA final dice «Dale el primer empujón» y lleva a /registro; «Empieza tu cadena» ya no aparece", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("link", { name: "Dale el primer empujón", exact: true })).toHaveAttribute("href", "/registro");
    await expect(page.getByText("Empieza tu cadena")).toHaveCount(0);
  });
});

test.describe("T33 · la voz de impulso en /app", () => {
  test.use({ timezoneId: MADRID });
  test.afterEach(async ({ api }) => {
    await cleanUp(api);
  });

  test("con racha 0, «Marca hoy y coge impulso»; con racha 1, «Marca hoy para llegar a 2 días»; «empezar tu cadena» ya no aparece", async ({ page, api }) => {
    const { names } = await seedAndOpen(page, api, [], [-1]);
    await expect(item(page, names[0]).getByText("Marca hoy y coge impulso", { exact: true })).toBeVisible();
    await expect(item(page, names[1]).getByText("Marca hoy para llegar a 2 días", { exact: true })).toBeVisible();
    await expect(page.getByText(/empezar tu cadena/i)).toHaveCount(0);
  });
});

// ---------------------------------------------------------------- El glifo y los iconos

/**
 * El glifo junto a «Inercia» en la cabecera: si es aria-hidden, si quedan los rect girados de los eslabones viejos,
 * cuántas esferas (circle/ellipse) tiene, los colores de sus formas y su dibujo (las formas, sin <defs>/<clipPath>/<mask>
 * ni el rect de fondo, con su geometría y ordenadas). Si se pasa el texto de /icon.svg, también el dibujo de ese archivo.
 */
async function readGlyph(page: Page, iconSvg?: string) {
  await expect(banner(page).locator("svg").first(), "un <svg> (el glifo) en la cabecera (role=banner)").toBeAttached({ timeout: 5000 });
  return banner(page)
    .locator("svg")
    .first()
    .evaluate((svg, iconSvg) => {
      const SHAPES = "circle, ellipse, path, line, polyline, polygon, rect";
      const GEOMETRY = ["cx", "cy", "r", "rx", "ry", "x", "y", "width", "height", "x1", "y1", "x2", "y2", "points", "d", "transform"];
      const drawing = (root: Element) => {
        const box = (root.getAttribute("viewBox") ?? "").split(/[\s,]+/).map(Number);
        return [...root.querySelectorAll(SHAPES)]
          .filter((el) => !el.closest("defs, clipPath, mask, symbol"))
          .filter((el) => {
            if (el.tagName.toLowerCase() !== "rect") return true;
            const w = el.getAttribute("width");
            const h = el.getAttribute("height");
            return !((w === "100%" && h === "100%") || (box.length === 4 && Number(w) === box[2] && Number(h) === box[3]));
          })
          .map((el) => `${el.tagName.toLowerCase()}(${GEOMETRY.filter((a) => el.hasAttribute(a)).map((a) => `${a}=${el.getAttribute(a)!.replace(/\s+/g, " ").trim()}`).join(" ")})`)
          .sort();
      };
      // Los eslabones viejos: dos rect redondeados dentro de un <g transform="rotate(-45 12 12)">. Cuenta el giro del
      // propio rect o de cualquier <g> que lo contenga dentro del svg.
      const rotated = (root: Element) =>
        [...root.querySelectorAll("rect")].filter((r) => {
          for (let n: Element | null = r; n && n !== root.parentElement; n = n.parentElement) if (/rotate/.test(n.getAttribute("transform") ?? "")) return true;
          return false;
        }).length;
      const ctx = document.createElement("canvas").getContext("2d")!;
      const rgb = (c: string) => {
        ctx.clearRect(0, 0, 1, 1);
        ctx.fillStyle = c;
        ctx.fillRect(0, 0, 1, 1);
        const d = ctx.getImageData(0, 0, 1, 1).data;
        return d[3] > 0 ? [d[0], d[1], d[2]] : null;
      };
      const icon = iconSvg ? new DOMParser().parseFromString(iconSvg, "image/svg+xml").documentElement : null;
      return {
        hidden: svg.closest('[aria-hidden="true"]') !== null,
        drawing: drawing(svg),
        rotatedRects: rotated(svg),
        spheres: svg.querySelectorAll("circle, ellipse").length,
        colors: [...svg.querySelectorAll(SHAPES)]
          .flatMap((el) => [rgb(getComputedStyle(el).fill), rgb(getComputedStyle(el).stroke)])
          .filter((c): c is number[] => c !== null),
        icon: icon ? { drawing: drawing(icon), rotatedRects: rotated(icon) } : null,
      };
    }, iconSvg);
}

/** El dibujo del glifo viejo (los dos eslabones), tal como lo lee readGlyph: el nuevo no puede ser este. */
const OLD_DRAWING = ["rect(rx=4 x=1.5 y=8 width=12 height=8)", "rect(rx=4 x=10.5 y=8 width=12 height=8)"];

test.describe("T33 · el glifo nuevo de Inercia", () => {
  test("la cabecera de /app lleva el glifo nuevo (aria-hidden): una esfera (circle/ellipse) sobre líneas de pista con azul y rojo, sin los dos rect girados de los eslabones; /icon.svg es el mismo dibujo", async ({ page, request }) => {
    const icon = await request.get("/icon.svg");
    expect(icon.status(), "/icon.svg").toBe(200);
    await openApp(page);
    const glyph = await readGlyph(page, await icon.text());
    expect(glyph.hidden, "el glifo es aria-hidden").toBe(true);
    expect(glyph.drawing, "no es el dibujo de los dos eslabones").not.toEqual(OLD_DRAWING);
    expect(glyph.rotatedRects, `sin rect girados (los eslabones del glifo viejo): ${glyph.drawing.join(" | ")}`).toBe(0);
    expect(glyph.spheres, "una esfera (circle o ellipse)").toBeGreaterThan(0);
    expect(glyph.drawing.length - glyph.spheres, `líneas de pista (al menos tres formas más): ${glyph.drawing.join(" | ")}`).toBeGreaterThanOrEqual(3);
    expect(glyph.colors.some((c) => near(c as RGB, PALETTE.azul, 6)), `una línea pista-azul #2E5BA8 (colores: ${JSON.stringify(glyph.colors)})`).toBe(true);
    expect(glyph.colors.some((c) => near(c as RGB, PALETTE.esprinter, 6)), `una línea de esprínter #C2452E (colores: ${JSON.stringify(glyph.colors)})`).toBe(true);
    expect(glyph.icon!.drawing, "/icon.svg no es el dibujo de los dos eslabones").not.toEqual(OLD_DRAWING);
    expect(glyph.icon!.rotatedRects, "/icon.svg sin los rect girados del glifo viejo").toBe(0);
    expect(glyph.icon!.drawing, "/icon.svg es el mismo dibujo que el glifo de la cabecera (formas y geometría)").toEqual(glyph.drawing);
  });
});

anonymous.describe("T33 · el glifo y los iconos sin sesión", () => {
  anonymous.use({ storageState: NO_SESSION });

  anonymous("en /login, el glifo de la cabecera es el nuevo: aria-hidden, con esfera y sin los rect girados de los eslabones", async ({ page }) => {
    await page.goto("/login");
    const glyph = await readGlyph(page);
    expect(glyph.hidden, "aria-hidden").toBe(true);
    expect(glyph.drawing, "no es el dibujo de los dos eslabones").not.toEqual(OLD_DRAWING);
    expect(glyph.rotatedRects, "sin rect girados").toBe(0);
    expect(glyph.spheres, "una esfera").toBeGreaterThan(0);
  });

  anonymous("theme_color del manifest y <meta name=theme-color> en la tinta #16202E; los iconos PNG (192, 512, maskable y apple-touch) llevan el glifo nuevo sobre tinta: esquina #16202E, pista-azul #2E5BA8 y esprínter #C2452E, y en el maskable todo el dibujo dentro del área segura (círculo del 80 %)", async ({ page, request, baseURL }) => {
    const manifest = (await (await request.get("/manifest.webmanifest")).json()) as { theme_color?: string; icons?: { src: string; purpose?: string }[] };
    expect(String(manifest.theme_color).toLowerCase(), "theme_color del manifest").toBe("#16202e");
    await page.goto("/login");
    const themes = await page.locator('meta[name="theme-color"]').evaluateAll((ms) => ms.map((m) => (m as HTMLMetaElement).content.toLowerCase()));
    expect(themes, "<meta name=theme-color>").toContain("#16202e");
    const apple = await page
      .locator('link[rel~="apple-touch-icon"]')
      .evaluateAll((ls) => ls.map((l) => new URL((l as HTMLLinkElement).href).pathname + new URL((l as HTMLLinkElement).href).search));
    const icons = [
      ...(manifest.icons ?? []).map((i) => ({ src: new URL(i.src, new URL("/manifest.webmanifest", baseURL)).pathname, maskable: (i.purpose ?? "").includes("maskable") })),
      ...apple.map((src) => ({ src, maskable: false })),
    ];
    expect(icons.length, "iconos que mirar").toBeGreaterThanOrEqual(4);
    await page.goto("about:blank");
    for (const icon of icons) {
      const body = await (await request.get(icon.src)).body();
      const info = await page.evaluate(
        async ({ b64, tinta, azul, roja }) => {
          const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
          const bmp = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
          const canvas = new OffscreenCanvas(bmp.width, bmp.height);
          const ctx = canvas.getContext("2d")!;
          ctx.drawImage(bmp, 0, 0);
          const d = ctx.getImageData(0, 0, bmp.width, bmp.height).data;
          const dist = (o: number, c: number[]) => Math.max(Math.abs(d[o] - c[0]), Math.abs(d[o + 1] - c[1]), Math.abs(d[o + 2] - c[2]));
          let blue = 0;
          let red = 0;
          let outside = 0;
          const c = bmp.width / 2;
          for (let y = 0; y < bmp.height; y++) {
            for (let x = 0; x < bmp.width; x++) {
              const o = (y * bmp.width + x) * 4;
              if (dist(o, azul) <= 16) blue++;
              if (dist(o, roja) <= 16) red++;
              if (dist(o, tinta) > 40 && Math.hypot(x + 0.5 - c, y + 0.5 - c) > 0.4 * bmp.width + 1) outside++;
            }
          }
          const corner = (8 * bmp.width + 8) * 4;
          return { size: bmp.width, corner: [d[corner], d[corner + 1], d[corner + 2]], blue, red, outside };
        },
        { b64: body.toString("base64"), tinta: PALETTE.tinta, azul: PALETTE.azul, roja: PALETTE.esprinter },
      );
      expect(near(info.corner as RGB, PALETTE.tinta, 6), `${icon.src}: fondo en tinta (esquina ${info.corner})`).toBe(true);
      const minimum = Math.max(8, (info.size * info.size) / 2000);
      expect(info.blue, `${icon.src}: píxeles azul de pista`).toBeGreaterThanOrEqual(minimum);
      expect(info.red, `${icon.src}: píxeles rojo de esprínter`).toBeGreaterThanOrEqual(minimum);
      if (icon.maskable) expect(info.outside, `${icon.src}: píxeles del dibujo fuera del área segura`).toBe(0);
    }
  });

  anonymous("pulsar en /login: «Entrar» y «Probar con la cuenta demo» bajan a scale 0.97 con transform ≤ 160 ms (soltar fuera no envía nada)", async ({ page }) => {
    await page.goto("/login");
    for (const name of ["Entrar", "Probar con la cuenta demo"]) {
      const target = button(page, name);
      const press = (await transitionsOf(target)).filter((t) => isTransform(t.property));
      expect(press.length, `«${name}»: transición de transform`).toBeGreaterThan(0);
      for (const t of press) expect(t.ms, `«${name}»: ${t.property}`).toBeLessThanOrEqual(160);
      expect(await pressedScale(page, target), `«${name}»: escala mientras está pulsado`).toBeCloseTo(0.97, 2);
    }
    await expect(page, "sigue en /login").toHaveURL(/\/login\/?$/);
  });
});

// ---------------------------------------------------------------- Movimiento

test.describe("T33 · movimiento", () => {
  test.use({ timezoneId: MADRID });
  test.afterEach(async ({ api }) => {
    await cleanUp(api);
  });

  test("/app no tiene animación de entrada: al cargar (con días marcados y tramos) no arranca ninguna animación ni transición", async ({ page, api }) => {
    const take = await recordAnimations(page);
    await seedAndOpen(page, api, [0, -1, -3], [-2]);
    await page.waitForTimeout(1200);
    expect((await take()).map(describe), "animaciones al cargar /app").toEqual([]);
  });

  test("marcar un día que no es hoy: el relleno entra con clip-path (≤ 200 ms, ease-out) en ese día; nada más se desplaza ni escala salvo el propio botón al pulsar (≤ 160 ms): la línea de esprínter no se mueve", async ({ page, api }) => {
    const take = await recordAnimations(page);
    const { names, today } = await seedAndOpen(page, api, []);
    await page.waitForTimeout(500);
    await take();
    const ayer = addDays(today, -1);
    await dayIn(page, names[0], ayer).click();
    await expect(dayIn(page, names[0], ayer)).toHaveAttribute("aria-pressed", "true");
    await page.waitForTimeout(600);
    const all = await take();
    const clip = all.filter((r) => r.props.includes("clip-path"));
    expect(clip.length, `el relleno entra con clip-path: ${all.map(describe).join(" | ")}`).toBeGreaterThan(0);
    for (const r of clip) {
      expect(r.day, `clip-path solo en el día marcado: ${describe(r)}`).toBe(ayer);
      expect(r.ms > 0 && r.ms <= 200, `≤ 200 ms: ${describe(r)}`).toBe(true);
      expect([EASE_OUT, "ease-out"], `curva ease-out: ${describe(r)} (${r.easing})`).toContain(r.easing);
    }
    const moved = all.filter((r) => r.props.some(isTransform) && !(r.onDay && r.day === ayer && r.ms <= 160));
    expect(moved.map(describe), "transform fuera del feedback al pulsar").toEqual([]);
  });

  test("marcar hoy: la línea de esprínter se recorre de una vez (transform/scaleX de 200 a 240 ms) bajo «Hoy»", async ({ page, api }) => {
    const take = await recordAnimations(page);
    const { names, today } = await seedAndOpen(page, api, []);
    await page.waitForTimeout(500);
    await take();
    const hoy = dayIn(page, names[0], today);
    const box = await rectOf(hoy);
    await hoy.click();
    await expect(hoy).toHaveAttribute("aria-pressed", "true");
    await page.waitForTimeout(600);
    const all = await take();
    const line = all.filter(
      (r) =>
        r.props.some(isTransform) &&
        !r.onDay &&
        (r.day === today || (r.box.left >= box.left - 4 && r.box.right <= box.right + 4 && r.box.top >= box.top - 2 && r.box.top <= box.bottom + 12)),
    );
    expect(line.length, `la línea de hoy se mueve con transform: ${all.map(describe).join(" | ")}`).toBeGreaterThan(0);
    for (const r of line) expect(r.ms >= 200 && r.ms <= 240, `de 200 a 240 ms: ${describe(r)}`).toBe(true);
    expect(await sprinterRows(page, hoy), "al terminar, la línea roja se ve entera").toBeGreaterThanOrEqual(2);
  });

  test("unir dos tramos: los conectores [data-link] crecen con transform (≤ 180 ms) desde el lado del día ya marcado (transform-origin a la izquierda en el de la izquierda y a la derecha en el de la derecha)", async ({ page, api }) => {
    const take = await recordAnimations(page);
    const { names, today } = await seedAndOpen(page, api, [-3, -1]);
    await page.waitForTimeout(500);
    await take();
    await dayIn(page, names[0], addDays(today, -2)).click();
    await expect(dayIn(page, names[0], addDays(today, -2))).toHaveAttribute("aria-pressed", "true");
    await page.waitForTimeout(600);
    const all = await take();
    const grow = all.filter((r) => r.link && r.props.some(isTransform));
    expect(grow.length, `los conectores crecen con transform: ${all.map(describe).join(" | ")}`).toBeGreaterThanOrEqual(2);
    for (const r of grow) expect(r.ms > 0 && r.ms <= 180, `≤ 180 ms: ${describe(r)}`).toBe(true);
    const lefts = grow.map((r) => r.box.left);
    const mid = (Math.min(...lefts) + Math.max(...lefts)) / 2;
    for (const r of grow) {
      const leftSide = r.box.left < mid;
      if (leftSide) expect(r.originX, `hoy−3→hoy−2 crece desde hoy−3 (izquierda): origin ${r.originX} px`).toBeLessThanOrEqual(1);
      else expect(Math.abs(r.originX - r.width), `hoy−2→hoy−1 crece desde hoy−1 (derecha): origin ${r.originX} px de ${r.width}`).toBeLessThanOrEqual(1);
    }
  });

  test("borrar un hábito: su fila se va con opacidad y scale (≤ 160 ms) antes de quitarse; nunca se anima la altura, los márgenes ni el relleno", async ({ page, api }) => {
    const take = await recordAnimations(page);
    const { names } = await seedAndOpen(page, api, [], []);
    await page.waitForTimeout(500);
    await take();
    await button(page, `Borrar ${names[0]}`).click();
    await page.getByRole("dialog").getByRole("button", { name: "Sí, borrar", exact: true }).click();
    await expect(item(page, names[0])).toHaveCount(0);
    await page.waitForTimeout(500);
    const all = (await take()).filter((r) => !r.inDialog);
    const row = all.filter((r) => r.li !== null && r.li.includes(names[0]));
    expect(row.length, `la fila del hábito borrado se anima: ${all.map(describe).join(" | ")}`).toBeGreaterThan(0);
    for (const r of row) {
      expect(r.props.every((p) => p === "opacity" || isTransform(p)), `solo opacity y transform: ${describe(r)}`).toBe(true);
      expect(r.ms > 0 && r.ms <= 160, `≤ 160 ms: ${describe(r)}`).toBe(true);
    }
    expect(row.some((r) => r.props.includes("opacity")), "con opacidad").toBe(true);
    expect(row.some((r) => r.props.some(isTransform)), "con scale").toBe(true);
    const layout = all.filter((r) => r.props.some((p) => /^(height|min-height|max-height|block-size|grid-template-rows|margin|padding)/.test(p)));
    expect(layout.map(describe), "animaciones de altura, márgenes o relleno").toEqual([]);
  });

  test("los datos de ejemplo recién cargados entran escalonados (40 ms entre fila y fila, solo opacidad y transform); al recargar, nada entra", async ({ page, api }) => {
    await wipeAll(api);
    try {
      const take = await recordAnimations(page);
      await openApp(page);
      await page.waitForTimeout(500);
      await take();
      await button(page, LOAD).click();
      for (const name of SAMPLE) await expect(item(page, name), `«${name}» en la lista`).toHaveCount(1);
      await page.waitForTimeout(800);
      const all = (await take()).filter((r) => r.li !== null && SAMPLE.some((s) => r.li!.includes(s)));
      for (const r of all) expect(r.props.every((p) => p === "opacity" || isTransform(p)), `solo opacity y transform: ${describe(r)}`).toBe(true);
      const starts = SAMPLE.map((s) => Math.min(...all.filter((r) => r.li!.includes(s)).map((r) => r.start)));
      expect(starts.every(Number.isFinite), `entra cada fila de ejemplo: ${all.map(describe).join(" | ")}`).toBe(true);
      const sorted = [...starts].sort((x, y) => x - y);
      for (let i = 1; i < sorted.length; i++) expect(Math.abs(sorted[i] - sorted[i - 1] - 40), `escalonado de 40 ms: ${sorted.map((s) => (s - sorted[0]).toFixed(0))}`).toBeLessThanOrEqual(10);

      await page.reload();
      await expect(item(page, SAMPLE[0])).toHaveCount(1);
      await page.waitForTimeout(1000);
      expect((await take()).map(describe), "al recargar, nada entra").toEqual([]);
    } finally {
      await wipeAll(api);
    }
  });

  test("con prefers-reduced-motion: reduce, nada se desplaza ni escala (como mucho, opacidad) al unir tramos, marcar hoy, borrar ni cargar los datos de ejemplo, y al pulsar no hay escala", async ({ page, api }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    const take = await recordAnimations(page);
    const { names, today } = await seedAndOpen(page, api, [-3, -1], []);
    expect(await moving(page, ""), "en reposo").toEqual([]);
    expect(await pressedScale(page, dayIn(page, names[0], today)), "«Hoy» pulsado no escala").toBeCloseTo(1, 3);
    await page.waitForTimeout(300);
    await take();
    await dayIn(page, names[0], addDays(today, -2)).click();
    await expect(dayIn(page, names[0], addDays(today, -2))).toHaveAttribute("aria-pressed", "true");
    await dayIn(page, names[0], today).click();
    await expect(dayIn(page, names[0], today)).toHaveAttribute("aria-pressed", "true");
    await button(page, `Borrar ${names[1]}`).click();
    await page.getByRole("dialog").getByRole("button", { name: "Sí, borrar", exact: true }).click();
    await expect(item(page, names[1])).toHaveCount(0);
    await page.waitForTimeout(600);
    const notOpacity = (list: Recorded[]) => list.filter((r) => r.props.some((p) => p !== "opacity")).map(describe);
    expect(notOpacity(await take()), "con reduce, animaciones que no son de opacidad").toEqual([]);

    await wipeAll(api);
    try {
      await page.reload();
      await expect(button(page, LOAD)).toBeVisible();
      await page.waitForTimeout(300);
      await take();
      await button(page, LOAD).click();
      for (const name of SAMPLE) await expect(item(page, name)).toHaveCount(1);
      await page.waitForTimeout(800);
      expect(notOpacity(await take()), "con reduce, la entrada de los datos de ejemplo").toEqual([]);
    } finally {
      await wipeAll(api);
    }
  });

  test("pulsar: «Cerrar sesión», «Historial», «Volver a tus hábitos», «Mes anterior» y un día del calendario bajan a scale 0.97 con transform ≤ 160 ms (soltar fuera no hace nada)", async ({ page, api }) => {
    const { names, ids } = await seedAndOpen(page, api, []);
    const targets: [string, Locator][] = [
      ["Cerrar sesión", button(page, "Cerrar sesión")],
      ["Historial", item(page, names[0]).getByRole("link", { name: `Ver el historial de ${names[0]}`, exact: true })],
    ];
    const check = async (label: string, target: Locator) => {
      const press = (await transitionsOf(target)).filter((t) => isTransform(t.property));
      expect(press.length, `«${label}»: transición de transform`).toBeGreaterThan(0);
      for (const t of press) expect(t.ms, `«${label}»: ${t.property}`).toBeLessThanOrEqual(160);
      expect(await pressedScale(page, target), `«${label}»: escala mientras está pulsado`).toBeCloseTo(0.97, 2);
    };
    for (const [label, target] of targets) await check(label, target);
    await expect(page, "soltar fuera no navega ni cierra la sesión").toHaveURL(/\/app\/?$/);
    await page.goto(`/app/habitos/${ids[0]}`);
    for (const [label, target] of [
      ["Volver a tus hábitos", page.getByRole("link", { name: "Volver a tus hábitos", exact: true })],
      ["Mes anterior", page.getByRole("link", { name: "Mes anterior", exact: true })],
      ["el día de hoy", page.getByRole("button", { name: /, hoy$/ })],
    ] as const) {
      await check(label, target);
    }
    await expect(page.getByRole("button", { name: /, hoy$/ }), "soltar fuera no marca el día").toHaveAttribute("aria-pressed", "false");
  });
});

// ---------------------------------------------------------------- T36 · la paleta «Azul noche»
// Lo que fija Testing: el botón principal de cada pantalla (/login «Entrar», /registro «Crear cuenta», /app «Crear» y, en
// la portada, la placa de salida «Probar con la cuenta demo») se ve en tinta #16202E (el color que más se ve dentro de
// su caja, ±4) con el texto en tiza #F7F4EE (±4). El contraste de todo texto visible se mide contra el color que más se ve
// en su caja de texto en una captura (lo que se ve, lo pinte quien lo pinte: el propio elemento, un ::before, un hijo o la
// ilustración): ≥ 4,5:1, o ≥ 3:1 en texto grande (≥ 24 px, o ≥ 18,66 px en negrita). Los controles deshabilitados no
// cuentan (WCAG 1.4.3); los placeholders, sí. La portada se mide con movimiento reducido (la ilustración estática, sin
// canvas): el canvas se revisa con capturas en el modo 2.

type TextBox = { left: number; right: number; top: number; bottom: number };

/** El texto visible de la página que no llega a su contraste (vacío = bien). */
async function lowContrast(page: Page) {
  await page.evaluate(() => window.scrollTo(0, 0));
  const texts = await page.evaluate(() => {
    const ctx = document.createElement("canvas").getContext("2d")!;
    const alpha = (c: string) => {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = "rgba(0, 0, 0, 0)";
      ctx.fillStyle = c;
      ctx.fillRect(0, 0, 1, 1);
      return ctx.getImageData(0, 0, 1, 1).data[3];
    };
    const opacity = (el: Element) => {
      let o = 1;
      for (let x: Element | null = el; x; x = x.parentElement) o *= parseFloat(getComputedStyle(x).opacity);
      return o;
    };
    const big = (s: CSSStyleDeclaration) => parseFloat(s.fontSize) >= 24 || (parseInt(s.fontWeight, 10) >= 700 && parseFloat(s.fontSize) >= 18.66);
    const box = (r: DOMRect) => ({ left: r.left, right: r.right, top: r.top, bottom: r.bottom });
    const out: { text: string; color: string; op: number; large: boolean; box: { left: number; right: number; top: number; bottom: number } }[] = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const text = (n.textContent ?? "").trim();
      const el = n.parentElement!;
      if (!text || el.closest("script, style, noscript, template, select, nextjs-portal") || el.closest(":disabled")) continue;
      const s = getComputedStyle(el);
      if (s.visibility !== "visible" || alpha(s.color) === 0) continue;
      const own = el.getBoundingClientRect();
      if (own.width <= 1 || own.height <= 1) continue;
      const range = document.createRange();
      range.selectNodeContents(n);
      const r = range.getBoundingClientRect();
      if (r.width <= 1 || r.height <= 1) continue;
      const op = opacity(el);
      if (op === 0) continue;
      out.push({ text: text.slice(0, 40), color: s.color, op, large: big(s), box: box(r) });
    }
    for (const input of document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input[placeholder], textarea[placeholder]")) {
      if (input.value || !input.placeholder.trim() || input.disabled) continue;
      const r = input.getBoundingClientRect();
      if (r.width <= 1 || r.height <= 1) continue;
      const s = getComputedStyle(input, "::placeholder");
      out.push({ text: `placeholder «${input.placeholder}»`, color: s.color, op: opacity(input), large: big(s), box: box(r) });
    }
    return out;
  });
  expect(texts.length, "hay texto que medir").toBeGreaterThan(0);
  const fills = await seenFills(page, texts.map((t) => t.box), 1);
  const bad: string[] = [];
  for (const [i, t] of texts.entries()) {
    let bg = fills[i];
    let fg = await paint(page, [`rgb(${bg.join(",")})`, t.color]);
    if (near(fg, bg, 12)) {
      // Una cifra grande puede ocupar casi toda su caja: se mira con 6 px de margen alrededor.
      const b: TextBox = { left: t.box.left - 6, right: t.box.right + 6, top: t.box.top - 6, bottom: t.box.bottom + 6 };
      [bg] = await seenFills(page, [b], 0);
      fg = await paint(page, [`rgb(${bg.join(",")})`, t.color]);
    }
    fg = fg.map((v, k) => Math.round(bg[k] + (v - bg[k]) * t.op)) as RGB;
    const min = t.large ? 3 : 4.5;
    const ratio = contrast(fg, bg);
    if (ratio < min) bad.push(`«${t.text}»: ${ratio.toFixed(2)}:1 (${fg} sobre ${bg}; mínimo ${min}:1)`);
  }
  return bad;
}

/** El botón principal: lo que más se ve dentro es tinta, y su texto visible, tiza (≥ 4,5:1). */
async function expectPrimary(page: Page, target: Locator, where: string) {
  await expect(target, `${where}: el botón principal`).toBeVisible();
  await target.scrollIntoViewIfNeeded();
  await page.mouse.move(0, 0);
  const [fill] = await seenFills(page, [await rectOf(target)], 3);
  expect(near(fill, PALETTE.tinta, 4), `${where}: el botón principal en tinta #16202E (se ve ${fill})`).toBe(true);
  const texts = await inks(target);
  expect(texts.length, `${where}: el botón tiene texto visible`).toBeGreaterThan(0);
  for (const t of texts) {
    const ink = await paint(page, [`rgb(${fill.join(",")})`, t.color]);
    expect(near(ink, PALETTE.tiza, 4), `${where}: «${t.text}» en tiza #F7F4EE (es ${ink})`).toBe(true);
    expect(contrast(ink, fill), `${where}: contraste de «${t.text}»`).toBeGreaterThanOrEqual(4.5);
  }
}

anonymous.describe("T36 · paleta Azul noche sin sesión", () => {
  anonymous.use({ storageState: NO_SESSION });

  anonymous("el botón principal en tinta #16202E con el texto en tiza: «Entrar» en /login, «Crear cuenta» en /registro y la placa de salida «Probar con la cuenta demo» en /", async ({ page }) => {
    await page.goto("/login");
    await expectPrimary(page, button(page, "Entrar"), "/login");
    await page.goto("/registro");
    await expectPrimary(page, button(page, "Crear cuenta"), "/registro");
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    await expectPrimary(page, button(page, "Probar con la cuenta demo").first(), "/");
  });

  for (const path of ["/login", "/registro", "/no-existe", "/"]) {
    anonymous(`${path}: ningún texto visible por debajo de 4,5:1 (3:1 en grande) contra lo que tiene detrás`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto(path);
      if (path === "/") {
        // Que entre todo lo que entra al bajar; lowContrast vuelve arriba.
        const height = await page.evaluate(() => document.documentElement.scrollHeight);
        for (let y = 0; y <= height; y += 400) {
          await page.evaluate((top) => window.scrollTo(0, top), y);
          await page.waitForTimeout(80);
        }
      }
      await page.waitForTimeout(300);
      expect(await lowContrast(page), `${path}: textos con poco contraste`).toEqual([]);
    });
  }
});

test.describe("T36 · paleta Azul noche con sesión", () => {
  test.use({ timezoneId: MADRID });
  test.afterEach(async ({ api }) => {
    await cleanUp(api);
  });

  test("/app: «Crear» es el botón principal, en tinta #16202E con el texto en tiza", async ({ page }) => {
    await openApp(page);
    await expectPrimary(page, button(page, "Crear"), "/app");
  });

  test("/app con un hábito de cada color (hoy y hoy−2 marcados), su historial y el mensaje de error: ningún texto visible por debajo de 4,5:1 (3:1 en grande)", async ({ page, api }) => {
    const p = prefix();
    const names = COLORS.map((c) => `${p}-${c}`);
    const ids = await seed(api, ...COLORS.map((color, i) => ({ name: names[i], color })));
    const today = dayAt(MADRID, new Date());
    for (const id of ids) await mark(api, id, today, addDays(today, -2));
    await openApp(page);
    for (const name of names) await expect(dayButton(page, "Hoy", name)).toHaveAttribute("aria-pressed", "true");
    await page.waitForTimeout(300);
    expect(await lowContrast(page), "/app: textos con poco contraste").toEqual([]);

    await failServerActions(page);
    await dayButton(page, "Ayer", names[0]).click();
    await expect(announced(page, GENERIC)).toBeVisible();
    await page.waitForTimeout(300);
    expect(await lowContrast(page), "/app con el error a la vista: textos con poco contraste").toEqual([]);

    for (const id of [ids[0], ids[4]]) {
      await page.goto(`/app/habitos/${id}`);
      await expect(page.getByRole("button", { name: /, hoy$/ })).toHaveAttribute("aria-pressed", "true");
      await page.waitForTimeout(300);
      expect(await lowContrast(page), `/app/habitos/${id}: textos con poco contraste`).toEqual([]);
    }
  });
});

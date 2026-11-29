import { expect, request as playwrightRequest, test as anonymous, type Page } from "@playwright/test";
import { cleanUp, prefix, seed, test as withSession } from "./helpers";

// T32: la app se llama «Inercia». Del nombre viejo no queda rastro en el texto visible, los nombres accesibles,
// el <title>, las metas ni el manifest. Lo técnico que se renombra en T35 (URLs y dominio, el usuario del bot y los
// emails de las cuentas) se descarta antes de buscar: no es marca visible de la app.

const NO_SESSION = { cookies: [], origins: [] };
const BRAND = "Inercia";
/** Sin tildes ni mayúsculas: «Eslabón», «Eslabon», «ESLABÓN», «eslabón»… */
const OLD = /eslabon/i;

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const technical = ["TELEGRAM_BOT_USERNAME", "E2E_USER_EMAIL", "DEMO_EMAIL"]
  .map((name) => process.env[name])
  .filter((value): value is string => !!value);

/** Las líneas de `text` que nombran la marca vieja (vacío = bien). */
function leftovers(where: string, text: string) {
  let clean = text.replace(/https?:\/\/\S+/g, "");
  for (const value of technical) clean = clean.replace(new RegExp(escape(value), "gi"), "");
  return clean
    .split("\n")
    .filter((line) => OLD.test(line.normalize("NFD").replace(/\p{M}/gu, "")))
    .map((line) => `${where}: ${line.trim().slice(0, 160)}`);
}

/** El title, el texto visible, los nombres accesibles (aria-label, alt, title, placeholder) y todas las metas. */
const surfaces = (page: Page) =>
  page.evaluate(() => {
    const attrs = ["aria-label", "alt", "title", "placeholder"];
    return {
      title: document.title,
      text: document.body.innerText,
      names: [...document.querySelectorAll(attrs.map((a) => `[${a}]`).join(","))]
        .flatMap((el) => attrs.map((a) => el.getAttribute(a) ?? ""))
        .join("\n"),
      metas: [...document.querySelectorAll("meta[content]")]
        .map((m) => `${m.getAttribute("name") ?? m.getAttribute("property") ?? m.getAttribute("itemprop")}=${m.getAttribute("content")}`)
        .join("\n"),
    };
  });

async function expectNewBrandOnly(page: Page, path: string, status: number) {
  const response = await page.goto(path);
  expect(response?.status(), `${path}: estado HTTP`).toBe(status);
  await page.waitForLoadState("networkidle");
  const s = await surfaces(page);
  expect.soft(
    [...leftovers("title", s.title), ...leftovers("texto", s.text), ...leftovers("nombre accesible", s.names), ...leftovers("meta", s.metas)],
    `${path}: el nombre viejo (vacío = bien)`,
  ).toEqual([]);
  expect.soft(`${s.title}\n${s.text}`, `${path}: la marca «${BRAND}» en el título o en la página`).toContain(BRAND);
}

anonymous.describe("T32 · la marca «Inercia» sin sesión", () => {
  anonymous.use({ storageState: NO_SESSION });

  for (const [path, status] of [
    ["/", 200],
    ["/login", 200],
    ["/registro", 200],
    ["/no-existe", 404],
  ] as const) {
    anonymous(`${path}: ni «Eslabón» ni «Eslabon» en el texto visible, los nombres accesibles, el <title> ni las metas; sí «Inercia»`, async ({ page }) => {
      await expectNewBrandOnly(page, path, status);
    });
  }

  anonymous("/manifest.webmanifest: name y short_name «Inercia», y ni name, ni short_name ni description nombran «Eslabón»", async ({ baseURL }) => {
    const request = await playwrightRequest.newContext({ baseURL, storageState: NO_SESSION });
    try {
      const response = await request.get("/manifest.webmanifest");
      expect(response.status()).toBe(200);
      const m = (await response.json()) as Record<string, unknown>;
      expect(m.name, "name").toBe(BRAND);
      expect(m.short_name, "short_name").toBe(BRAND);
      const fields = ["name", "short_name", "description"].flatMap((key) => leftovers(key, String(m[key] ?? "")));
      expect(fields, "el nombre viejo en el manifest (vacío = bien)").toEqual([]);
    } finally {
      await request.dispose();
    }
  });
});

withSession.describe("T32 · la marca «Inercia» con sesión (usuario de E2E)", () => {
  withSession.afterEach(async ({ api }) => {
    await cleanUp(api);
  });

  withSession("/app, /app/habitos/<id>, el 404 de hábito y el 404 de página: ni «Eslabón» ni «Eslabon» en el texto visible, los nombres accesibles, el <title> ni las metas; sí «Inercia»", async ({ page, api }) => {
    const [id] = await seed(api, { name: `${prefix()}-marca` });
    for (const [path, status] of [
      ["/app", 200],
      [`/app/habitos/${id}`, 200],
      [`/app/habitos/${crypto.randomUUID()}`, 404],
      ["/no-existe", 404],
    ] as const) {
      await expectNewBrandOnly(page, path, status);
    }
  });
});

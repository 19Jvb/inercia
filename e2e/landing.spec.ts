import { expect, request as playwrightRequest, test as anonymous, type Page } from "@playwright/test";
import {
  APP_URL,
  GENERIC,
  LOGIN_URL,
  button,
  env,
  expectFitsMobile,
  expectNoSeriousA11yViolations,
  heading,
  tabTo,
  test as withSession,
} from "./helpers";

// T10: la portada pública. Solo un login en todo el archivo (el de la demo con Enter), y solo lee: la demo tiene
// los datos de ejemplo que verán los evaluadores. El resto de envíos se interceptan y no llegan al servidor.
// T34: la portada es un recorrido de escenas (<section>); los 3 puntos de T10 pasan a ser las escenas, con sus h2
// (portada.spec). T38: sin la escena del relevo de agentes, son 6. «Probar con la cuenta demo» sale dos veces: en la
// salida (escena 1) y en la meta (escena 6).

const DEMO = "Probar con la cuenta demo";
const LEMA = "Lo difícil es empezar. Después, todo empuja.";
/** T34 (T38: sin el relevo): los h2 de las escenas 2 a 6, en orden (la 1, la salida, lleva el h1). */
const SCENES = [/^Cada día es una lama\.?$/, /^La racha es velocidad\.?$/, /^Fallar frena, no borra\.?$/, /^También desde Telegram\.?$/, /\bmeta\b/i];
const link = (page: Page, name: string) => page.getByRole("link", { name, exact: true });
const brand = (page: Page) => page.getByRole("heading", { level: 1, name: "Inercia", exact: true });
const scenes = (page: Page) => page.locator("main section:not(section section)");

withSession("/ es estática: 200 sin sesión, la misma respuesta con la cookie de sesión y sin el email de nadie", async ({ session, baseURL }) => {
  const get = async (storageState?: typeof session.storageState) => {
    const context = await playwrightRequest.newContext({ baseURL, storageState });
    // Sin seguir redirecciones: si con sesión mandara a /app, se ve aquí como un 3xx.
    const response = await context.get("/", { maxRedirects: 0 });
    // Next pone un id de petición distinto en cada respuesta (self.__next_r="…"): es lo único que se normaliza.
    const body = (await response.text()).replace(/self\.__next_r="[^"]*"/g, 'self.__next_r=""');
    const result = { status: response.status(), body };
    await context.dispose();
    return result;
  };
  const anon = await get();
  const logged = await get(session.storageState);
  expect(anon.status, "sin sesión").toBe(200);
  expect(logged.status, "con la cookie de sesión").toBe(200);
  expect(logged.body, "la respuesta cambia con la cookie de sesión: la página lee la sesión").toBe(anon.body);
  for (const email of [env("E2E_USER_EMAIL"), env("DEMO_EMAIL")]) {
    expect(anon.body.includes(email), "la portada contiene el email de un usuario").toBe(false);
  }
});

anonymous.describe("portada sin sesión", () => {
  anonymous("contenido: h1 «Inercia», el lema y una explicación de 1 o 2 frases en la salida, y los h2 de las escenas 2 a 6 (T34, T38)", async ({ page }) => {
    await page.goto("/");
    await expect(brand(page)).toBeVisible();
    await expect(page.getByText(LEMA, { exact: true })).toBeVisible();
    const salida = scenes(page).first();
    await expect(salida.getByRole("heading", { level: 1, name: "Inercia", exact: true }), "el h1 en la salida (escena 1)").toHaveCount(1);
    await expect(salida.getByText(LEMA, { exact: true }), "el lema en la salida").toHaveCount(1);
    for (const name of SCENES) {
      await expect(page.getByRole("heading", { level: 2, name }), `h2 ${name}`).toHaveCount(1);
    }
    // La explicación: un párrafo de la salida (que no es el lema), de 1 o 2 frases.
    const sentences = await salida.evaluate((section, lema) =>
      [...section.querySelectorAll("p")]
        .map((p) => (p.textContent ?? "").replace(/\s+/g, " ").trim())
        .filter((text) => text !== lema && text.length >= 20)
        .map((text) => (text.match(/[.!?…](?=\s|$)/g) ?? []).length),
      LEMA,
    );
    expect(sentences.some((n) => n >= 1 && n <= 2), "un <p> de 1 o 2 frases en la salida").toBe(true);
  });

  anonymous("<title> «Inercia · Lo difícil es empezar. Después, todo empuja.» y una meta description en español", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveTitle("Inercia · Lo difícil es empezar. Después, todo empuja.");
    const description = page.locator('meta[name="description"]');
    await expect(description).toHaveCount(1);
    const content = ((await description.getAttribute("content")) ?? "").trim();
    expect(content.length, "meta description vacía o demasiado corta").toBeGreaterThanOrEqual(20);
    expect(content, "meta description en español").toMatch(/\b(de|del|tu|tus|cada|con|los|las|una?|día|días|hábitos?|racha)\b/i);
    expect(content).not.toMatch(/create next app/i);
  });

  anonymous("S-2 (T24): /login y /registro llevan la misma meta description que /: un solo texto, el de la marca", async ({ page }) => {
    const descriptionOf = async (path: string) => {
      await page.goto(path);
      const description = page.locator('meta[name="description"]');
      await expect(description, path).toHaveCount(1);
      return ((await description.getAttribute("content")) ?? "").trim();
    };
    const landing = await descriptionOf("/");
    expect(landing.length).toBeGreaterThanOrEqual(20);
    for (const path of ["/login", "/registro"]) expect(await descriptionOf(path), path).toBe(landing);
  });

  anonymous("los enlaces «Entrar» → /login y «Crear cuenta» → /registro (los dos, en la salida)", async ({ page }) => {
    await page.goto("/");
    for (const name of ["Entrar", "Crear cuenta"]) {
      await expect(scenes(page).first().getByRole("link", { name, exact: true }), `«${name}» en la salida`).toHaveCount(1);
    }
    await link(page, "Entrar").click();
    await expect(page).toHaveURL(LOGIN_URL);
    await page.goto("/");
    await link(page, "Crear cuenta").click();
    await expect(page).toHaveURL(/\/registro\/?$/);
  });

  // D-10 sin gastar logins: el envío se retrasa y responde 500 sin llegar al servidor. T34: los dos botones demo (la
  // salida, escena 1, y la meta, escena 6 desde T38), cada uno con su error en su escena.
  for (const [index, where] of [
    [0, "la salida"],
    [5, "la meta"],
  ] as const) {
    anonymous(`D-10 · doble clic en «Probar con la cuenta demo» de ${where} con 500: un envío, deshabilitado mientras envía, genérico en role=alert en su escena y la portada sigue usable`, async ({ page }) => {
      const sent: string[] = [];
      await page.route("**/*", async (route) => {
        const request = route.request();
        if (request.method() === "POST" && (await request.headerValue("next-action")) !== null) {
          sent.push(request.url());
          await new Promise((resolve) => setTimeout(resolve, 1500));
          return route.fulfill({ status: 500, contentType: "text/plain", body: "Internal Server Error" });
        }
        return route.continue();
      });
      await page.goto("/");
      await expect(button(page, DEMO), "dos botones demo: la salida y la meta").toHaveCount(2);
      const scene = scenes(page).nth(index);
      const demo = scene.getByRole("button", { name: DEMO, exact: true });
      await expect(demo, `el botón demo en ${where}`).toHaveCount(1);
      await demo.dblclick();
      await expect(demo).toBeDisabled();
      await expect(scene.getByRole("alert").filter({ hasText: GENERIC }), `el genérico en ${where}`).toBeVisible();
      await expect(page).toHaveURL(/\/$/);
      await expect(brand(page)).toBeVisible();
      await expect(demo).toBeEnabled();
      expect(sent, "envíos de la Server Action").toHaveLength(1);
    });
  }

  anonymous("D-11 · axe sin violaciones serious ni critical", async ({ page }) => {
    await page.goto("/");
    await expect(brand(page)).toBeVisible();
    await expectNoSeriousA11yViolations(page);
  });

  // El único login del archivo: la demo, solo lectura.
  anonymous("D-11 · solo con teclado se llega a «Entrar», «Crear cuenta» y al botón demo, y Enter en el demo entra en /app como la demo", async ({ page }) => {
    for (const target of [link(page, "Entrar"), link(page, "Crear cuenta"), button(page, DEMO).first()]) {
      await page.goto("/");
      await tabTo(page, target);
    }
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(APP_URL);
    await expect(heading(page)).toBeVisible();
    await expect(page.getByText(env("DEMO_EMAIL")).first()).toBeVisible();
  });

  anonymous("D-12 · a 375×812 sin scroll horizontal y las acciones de la salida (y el demo de la meta) ≥ 44×44", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto("/");
    await expectFitsMobile(page, []);
    const demos = await button(page, DEMO).all();
    expect(demos, "dos botones demo").toHaveLength(2);
    for (const demo of demos) {
      const box = await demo.boundingBox();
      expect(box, "botón demo visible").not.toBeNull();
      expect(box!.width, "ancho del botón demo").toBeGreaterThanOrEqual(44);
      expect(box!.height, "alto del botón demo").toBeGreaterThanOrEqual(44);
    }
    for (const name of ["Entrar", "Crear cuenta"]) {
      const box = await link(page, name).boundingBox();
      expect(box, `enlace «${name}» visible`).not.toBeNull();
      expect(box!.width, `ancho de «${name}»`).toBeGreaterThanOrEqual(44);
      expect(box!.height, `alto de «${name}»`).toBeGreaterThanOrEqual(44);
    }
  });
});

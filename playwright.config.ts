import { existsSync } from "node:fs";
import { defineConfig, devices } from "@playwright/test";

// En local las credenciales salen de .env.local; en CI llegan ya en el entorno.
if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const baseURL = process.env.BASE_URL ?? "http://localhost:3000";

// T19: en local, la app le habla al simulador de la API de Telegram que arranca telegram-webhook.spec. Se fija aquí
// para que lo hereden el webServer y los workers (gana a .env.local: Next no pisa una variable que ya existe).
if (!process.env.BASE_URL) process.env.TELEGRAM_API_BASE = "http://127.0.0.1:4545";

export default defineConfig({
  testDir: "e2e",
  timeout: 60_000,
  expect: { timeout: 15_000 },
  // Sin reintentos: el registro crea cuentas que no se pueden borrar y Supabase limita los logins por IP.
  retries: 0,
  forbidOnly: true,
  // En serie: los archivos comparten el usuario de E2E (rls.spec borra sus «e2e-%», auth.spec cierra su sesión)
  // y en paralelo se pisarían los datos.
  workers: 1,
  // telegram-webhook.spec y telegram-fase11.spec (T43) necesitan que la app hable con el simulador local; contra BASE_URL
  // (producción) hablarían con el Telegram real, así que solo corren en local. La prueba real con Telegram es la del humano.
  testIgnore: process.env.BASE_URL ? ["**/telegram-webhook.spec.ts", "**/telegram-fase11.spec.ts"] : undefined,
  reporter: "list",
  use: { baseURL, actionTimeout: 15_000, navigationTimeout: 30_000, trace: "retain-on-failure" },
  // T34: la portada pinta un canvas WebGL. Chromium sin GPU (headless, CI) lo hace con SwiftShader, y desde Chrome 137 ese
  // respaldo por software solo se activa con --enable-unsafe-swiftshader. portada.spec comprueba que hay WebGL antes de
  // exigir el canvas, así que un entorno sin él falla con ese mensaje y no en falso.
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"], launchOptions: { args: ["--enable-unsafe-swiftshader"] } } },
  ],
  // En local, un build de producción (como Vercel): `next dev` no se comporta igual (p. ej., sin Cache-Control
  // private, que cache.spec exige). Si ya hay algo en el puerto 3000, se reutiliza tal cual.
  webServer: process.env.BASE_URL
    ? undefined
    : {
        command: "npm run build && npm run start",
        url: "http://localhost:3000",
        // Un servidor ya arrancado se reutiliza: tiene que tener TELEGRAM_API_BASE (si no, telegram-webhook.spec falla).
        reuseExistingServer: true,
        timeout: 300_000,
      },
});

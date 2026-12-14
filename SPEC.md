# Spec: «Inercia», tracker de hábitos hecho por un equipo de 3 agentes

> Documento vivo. Si cambia una decisión, se actualiza aquí **antes** de tocar el código.

## 1. Objetivo

**Qué entrega la prueba:** un proyecto Next.js construido por tres agentes de Claude Code (Orquestador, Develop y Testing), con base de datos Supabase gratuita y publicado en Vercel en una URL **pública** de producción.

**La app:** «Inercia» («Lo difícil es empezar. Después, todo empuja.»: cada día cumplido suma impulso y la racha es la velocidad) sirve para crear hábitos diarios, marcarlos cada día y ver la constancia (racha actual, mejor racha, % de cumplimiento y un mapa de calor). Cada usuario ve **solo sus datos**.
- **Historial completo:** cada hábito tiene un calendario mensual para completar cualquier día pasado.
- **Bot de Telegram:** hace todo lo de la web desde el chat. Es la integración con otro sistema.
- **PWA:** la app se puede instalar en el móvil.

**Quién la usa:** cualquiera que se registre. Para la evaluación hay una cuenta demo con datos: se entra con el botón «Probar con la cuenta demo».

**Principios del proceso:**
1. **Trazabilidad.** Cada ronda de Testing deja un informe en `docs/revisiones/` y cada tarea aprobada es un commit que enlaza su informe.
2. **La aceptación va primero.** En las tareas con UI, Testing escribe los E2E a partir de los criterios antes de la implementación. Develop los ejecuta pero no los edita.
3. **Directrices verificables.** Cada directriz tiene un ID estable (`D-xx`) y un comando o una inspección concreta que la comprueba.
4. **Corrección en los bordes.** El «hoy» se calcula en la zona horaria del usuario (el servidor está en UTC); las rachas que cruzan el cambio de mes, de año o de horario están testeadas, y el aislamiento entre usuarios se prueba contra la API real.

## 2. Supuestos (aprobados)

1. La interfaz está en español. El código y los identificadores, en inglés.
2. Login con email y contraseña de Supabase. **«Confirm email» desactivado** en Supabase, para que registrarse sea inmediato (el SMTP gratuito de Supabase limita mucho los envíos). Queda documentado como decisión.
3. Solo hábitos **diarios**. Los semanales o «X veces por semana» quedan fuera del alcance.
4. En la tarjeta se marcan hoy y los 6 días anteriores; en el historial de cada hábito, cualquier día desde el 2000-01-01 hasta hoy (cambio pedido por el humano el 2026-11-28). Los días futuros nunca.
5. La zona horaria del usuario la da el navegador (`Intl`) y se guarda en una cookie. Si no hay cookie, se usa `Europe/Madrid`.
6. La cuenta demo es compartida por quien evalúe. Por eso existe «Cargar datos de ejemplo» para cualquier cuenta sin hábitos, por si alguien la vacía.

## 3. Funcionalidades y criterios de aceptación

| ID | Funcionalidad | Criterios de aceptación |
|---|---|---|
| F1 | Landing pública | `/` responde 200 sin sesión. Explica la app y tiene el CTA «Probar con la cuenta demo» y enlaces a login y registro. |
| F2 | Autenticación | Registro, login y logout. Errores claros y en español (credenciales incorrectas, email ya usado, contraseña de menos de 8). `/app/**` sin sesión → redirige a `/login`. Con sesión, `/login` → redirige a `/app`. El botón demo entra con la cuenta demo. |
| F3 | Hábitos (CRUD) | Crear (nombre de 1 a 60 caracteres sin espacios sobrantes, color de una paleta fija), renombrar y borrar con confirmación. Se valida igual en el cliente y en el servidor (zod). No se permiten dos hábitos con el mismo nombre (lo impone una restricción en la BD). Descripción opcional (hasta 280 caracteres) y objetivo de 1 a 7 días por semana, 7 por defecto (T40-T41). |
| F4 | Marcar el día | Un toggle por hábito para hoy, con UI optimista y vuelta atrás si falla. El doble clic no crea duplicados (PK `(habit_id, day)`). En la tarjeta se marcan los últimos 7 días; en la página de historial de cada hábito (calendario mensual), cualquier día desde el 2000-01-01 hasta hoy (cambio pedido por el humano el 2026-11-28). El servidor rechaza fechas futuras o anteriores a esa. |
| F5 | Estadísticas | Por hábito: racha actual (si hoy aún no está marcado, la racha que viene de ayer sigue viva), mejor racha, % de los últimos 30 días y mapa de calor de 12 semanas. Con un objetivo de menos de 7 días por semana, la racha cuenta semanas seguidas cumplidas (de lunes a domingo; la semana en curso no la rompe mientras pueda cumplirse) y «Últimos 30 días» pasa a «Esta semana N/objetivo». En el historial, además, la ficha de cifras (desde cuándo, días cumplidos, % desde el inicio, mejor racha con fechas) y la constancia (% por mes y por día de la semana de los últimos 12 meses). Todo se calcula con funciones puras testeadas, las mismas en la web y en el bot. |
| F6 | Datos de ejemplo | Si la cuenta no tiene hábitos, aparece el botón «Cargar datos de ejemplo»: 3 hábitos con unos 60 días de historial realista. Es idempotente. |
| F7 | Seguridad de datos | RLS activada en todas las tablas: un usuario no puede leer ni escribir nada de otro, aunque llame directamente a la API de Supabase con la anon key. Máximo de 50 hábitos por cuenta, impuesto en la BD (T24). Cabeceras de seguridad, cookies de sesión `httpOnly` y `/app/**` con `Cache-Control: private, no-store`. |
| F8 | Historial por hábito | `/app/habitos/<id>?mes=YYYY-MM`: calendario mensual de lunes a domingo, navegable entre enero de 2000 y el mes de hoy, con la cadena dibujada como en la tarjeta. Las estadísticas se recalculan al marcar. Un id inválido, inexistente o ajeno da el mismo 404 en español (T22). |
| F9 | Bot de Telegram | Vinculación desde `/app` con un código de un solo uso (10 minutos). Comandos: `/hoy`, `/habitos` (estadísticas y menú de cada hábito: historial en calendario, renombrar y borrar), `/nuevo` (con la paleta de colores), `/ejemplo`, `/cancelar`, `/vincular`, `/desvincular` y `/ayuda`. Las reglas son las de la web. El «hoy» del bot usa la zona horaria guardada al generar el código (la de la cookie `tz`; si falta, `Europe/Madrid`). Webhook verificado y sin `service_role` (T17–T19 y T26–T28). |
| F10 | App instalable | Manifest, iconos generados sin dependencias y `theme-color`. Sin service worker, a propósito, para no guardar datos privados sin conexión (T23). |
| F11 | Series, progresión y récords | Opcional en cualquier hábito (pensado para «Gimnasio»): apuntar series de hoy con ejercicio, repeticiones y kg; ver las de hoy agrupadas por ejercicio, borrar una y «Repetir la última»; por ejercicio, «La última vez», la gráfica de progresión (mejor serie de cada sesión, 12 meses) y 4 récords (peso máximo, 1RM estimado con Epley, volumen en una sesión, repeticiones en una serie) con aviso de «Nuevo récord». Las series **no dependen** del día marcado (decisión del humano, 2026-12-12): apuntar no marca el día y desmarcar no borra series; borrar el hábito sí las borra. Desde la web y desde el bot (T40-T43). |

## 4. Stack

- **Next.js 16** (App Router, Server Components, Server Actions), con la versión que instale `create-next-app@latest` (hoy 16.4.x), **React 19**, **TypeScript** estricto y **Tailwind CSS 4**.
- **Supabase**: Postgres, Auth y RLS, con `@supabase/ssr` y `@supabase/supabase-js`.
- **zod** para validar en los límites de confianza.
- **Vitest** para los tests unitarios. **Playwright** + **@axe-core/playwright** para E2E y accesibilidad.
- **Vercel** (plan Hobby) y **GitHub Actions** (CI y keep-alive).
- **API de bots de Telegram** (webhook con `secret_token`), llamada con `fetch` y sin SDK.
- **three** y **@react-three/fiber** (y `@types/three` en desarrollo): el velódromo 3D de la portada, cargado de forma diferida solo en `/`. Aprobadas por el humano el 2026-11-29 (T34).
- Ninguna dependencia más sin aprobación (ver Límites).

## 5. Comandos

```bash
npm run dev          # desarrollo en http://localhost:3000
npm run lint         # ESLint (el límite de 0 warnings lo impone npm run check, con --max-warnings=0)
npm run typecheck    # tsc --noEmit
npm test             # Vitest (unitarios)
npm run build        # build de producción
npm run check        # eslint --max-warnings=0 && tsc --noEmit && vitest run && next build: la puerta de Testing y de CI
npm run e2e          # Playwright contra BASE_URL (por defecto localhost:3000)
BASE_URL=https://<prod>.vercel.app npm run e2e   # E2E contra producción
```

## 6. Estructura

```
CLAUDE.md                  → Orquestador: reglas del equipo y el ciclo Develop ⇄ Testing
.claude/agents/develop.md  → Subagente Develop: cómo programar en este repo
.claude/agents/testing.md  → Subagente Testing: DIRECTRICES D-xx y formato del informe
SPEC.md                    → este documento
tasks/plan.md, todo.md     → plan y tareas con sus criterios
tasks/T24-auditoria.md     → la auditoría de seguridad de T24 y su triaje
docs/revisiones/           → un informe por tarea y ronda de Testing (la evidencia)
docs/capturas/             → capturas de producción para el README
supabase/migrations/       → el SQL versionado (esquema, RLS, triggers y funciones)
supabase/config.jsonc      → la config de auth que aplica `config push` (mínima a propósito)
next.config.ts             → cabeceras de seguridad, y Cache-Control private, no-store en /app/**
src/app/                   → rutas: / (landing), /login, /registro, /app, /app/habitos/[id] (historial),
                             /api/telegram/webhook (bot), manifest e iconos de la PWA, not-found en español
                             (y /habito-no-encontrado, el destino del rewrite del proxy)
src/proxy.ts               → renueva la sesión, protege /app/** y da el 404 real del historial
src/lib/                   → lógica pura (fechas, rachas, calendario, bot de Telegram), clientes de Supabase, esquemas zod
src/**/*.test.ts           → tests unitarios junto a su código (src/lib/ y src/proxy.test.ts)
e2e/                       → tests de aceptación (solo los escribe Testing)
.github/workflows/ci.yml   → CI: npm run check
.github/workflows/keepalive.yml → cada 3 días: login, lectura y logout, para que Supabase no pause el proyecto
.env.example               → nombres de las variables, sin valores
```

## 7. Modelo de datos (Supabase)

```sql
habits    (id uuid pk, user_id uuid → auth.users default auth.uid(),
           name text check 1..60, color text check en paleta, created_at timestamptz,
           description text null check 1..280, weekly_target smallint default 7 check 1..7)   -- T40
           unique (user_id, lower(name))
check_ins (habit_id uuid → habits on delete cascade, user_id uuid default auth.uid(),
           day date, created_at timestamptz, primary key (habit_id, day))
workout_sets (id uuid pk, habit_id uuid → habits on delete cascade, user_id uuid default auth.uid(),
           day date, exercise text check 1..60 sin espacios sobrantes, reps int check 1..1000,
           kg numeric(6,2) check 0..1000, created_at timestamptz)        -- F11, T40; una fila = una serie
telegram_links (user_id uuid pk → auth.users, chat_id bigint unique, tz text, linked_at timestamptz)
private.telegram_link_codes (user_id unique, código de 8 caracteres, caduca a los 10 minutos)
private.telegram_pending    (chat_id pk, action 'create'|'rename'|'describe'|'sets', habit_id, name, expires_at a los 10 minutos)
private.telegram_secret     (una fila; secreto de 32 a 256 caracteres [A-Za-z0-9_-])
```
**RLS y permisos:**
- **`habits`:** una política por operación con `user_id = auth.uid()`. El update solo afecta a `name`, `color`, `description` y `weekly_target`.
- **`check_ins`:** select, insert y delete propios, y **sin update**: un check-in se marca o se desmarca, nunca se modifica. El insert exige que el hábito sea del usuario y que el día esté entre `2000-01-01` y mañana en UTC, un margen para UTC+14. El día exacto lo valida el servidor con la zona horaria del usuario.
- **`workout_sets`:** select, insert y delete propios, **sin update**, con las mismas condiciones de insert que `check_ins`; máximo de 100 series por hábito y día (trigger `private.workout_sets_limit`) (T40).
- **`telegram_links`:** el dueño lee `user_id`, `tz` y `linked_at`, y puede borrar. El `chat_id` no se puede leer.
- **El esquema `private`** no se expone por la API.

**Triggers y funciones:**
- `private.protect_demo_account` (trigger `before update on auth.users`): impide cambiar el email o la contraseña de la cuenta demo (`raw_app_meta_data->>'demo' = 'true'`).
- `private.habits_limit` (trigger `before insert on habits`): máximo de 50 hábitos por usuario, con un advisory lock por usuario. Sin sesión (`auth.uid()` null) no cuenta; por eso las RPC del bot que crean comprueban el límite ellas mismas, con el mismo lock.
- `load_sample_data(p_today)`: los datos de ejemplo, para `authenticated`. La lógica vive en `private.load_sample_data_for`, que comparte con el bot.
- 22 funciones `telegram_*` para `anon` (15 hasta T26 y 7 de T40): todas exigen el secreto del bot y actúan solo sobre el usuario vinculado.
- `create_telegram_link_code(p_tz)`: genera el código de vinculación, para `authenticated`.
- Dos auxiliares privadas que, a propósito, **no** son `security definer`: `private.telegram_check_secret` (compara `p_secret` con el secreto guardado, por su hash) y `private.load_sample_data_for`. Solo se llaman desde las anteriores, se ejecutan como su dueño y nadie más tiene `execute`.

Las demás son `security definer`. Todas llevan `search_path = ''` y grants explícitos (`revoke all … from public, anon, authenticated` y solo el `grant execute` que corresponde). En la app solo se usa la **anon/publishable key**. La `service_role` no se usa en ningún sitio.

## 8. Estilo de código (referencia; ejemplo simplificado)

```ts
// src/lib/streak.ts: lógica pura, sin I/O, días como 'YYYY-MM-DD'
export function currentStreak(days: ReadonlySet<string>, today: string): number {
  let cursor = days.has(today) ? today : addDays(today, -1); // hoy sin marcar no rompe la racha
  let count = 0;
  while (days.has(cursor)) { count++; cursor = addDays(cursor, -1); }
  return count;
}
```
- Server Components por defecto. `"use client"` solo donde hay interacción.
- Las mutaciones son Server Actions: validan con zod, comprueban la sesión, devuelven `{ ok } | { error }` y llaman a `revalidatePath`.
- Nombres: componentes en `PascalCase`, funciones en `camelCase`, archivos en `kebab-case`.
- Nada de `any`, ni `@ts-ignore`, ni `console.log` en el código entregado.

## 9. Estrategia de pruebas

| Nivel | Qué cubre | Quién lo escribe |
|---|---|---|
| Unitario (Vitest) | Fechas y zona horaria, rachas, %, mapa de calor, calendario mensual, esquemas zod y la lógica del bot (`handleUpdate` con las dependencias simuladas). Casos límite: fin de mes y de año, cambio de horario, años bisiestos, conjunto vacío, días duplicados y emoji (UTF-16); rachas semanales, constancia, récords y el parser de series del bot. **655 tests.** | Develop (TDD) |
| E2E (Playwright) | Landing, auth, hábitos, días, historial, estadísticas, datos de ejemplo, RLS entre usuarios, caché, PWA, cabeceras y cookies, el límite de 50 con concurrencia real, las RPC del bot por la API y el bot entero contra un simulador de la API de Telegram. **534 tests; 432 también contra producción.** Se ejecutan siempre con 1 worker: comparten el usuario de E2E. | Testing, **antes** de que Develop implemente (sin leer `src/`) |
| SQL | Cada migración con funciones o políticas se revisa **antes** de aplicarla, en PGlite, con baterías adversariales y mutaciones (fase A), y después contra el alojado (fase B). | Testing |
| Accesibilidad | axe en cada página: landing, login, registro, /app (con la sección Telegram), el historial y los dos 404. 0 violaciones `serious` o `critical` | Testing |
| Estático | lint con 0 warnings, tipos y build (`npm run check`). Secretos: los comandos D-04 de `testing.md` en el repo, y en todo el historial con `git log -p` (T15) | Testing |

## 10. Límites

- **Siempre:** `npm run check` en verde antes de entregar una tarea a Testing. Validar entradas en el servidor. Mantener al día `SPEC.md` y `tasks/todo.md`. Commits pequeños, uno por tarea aprobada.
- **Preguntar antes:** añadir dependencias, cambiar el esquema de la BD fuera de una migración nueva, tocar el CI y cualquier paso en servicios externos (GitHub, Supabase, Vercel).
- **Nunca:** subir claves o `.env*` (salvo `.env.example`), usar la `service_role` key, desactivar RLS, saltarse o borrar tests (`.skip`/`.only`) para que algo «pase», y que Develop edite `e2e/` o los informes de Testing.

## 11. Criterios de éxito (entrega): todos cumplidos el 2026-11-28

- [x] La URL de **producción** abre en incógnito sin pedir login de Vercel (Deployment Protection desactivada).
- [x] La cuenta demo funciona y muestra datos.
- [x] `npm run check` y el CI de GitHub en verde.
- [x] `npm run e2e` en verde contra **producción**, incluido el test de aislamiento RLS.
- [x] axe: 0 violaciones serious o critical.
- [x] Cada tarea revisable tiene al menos un informe en `docs/revisiones/` y su commit lo enlaza. No tienen informe, a propósito: T00 (los agentes aún no existían), T15a (recarga de la demo, una operación de datos del Orquestador), T16 (las respuestas del humano, que están en el chat) y T20 (la puesta en marcha manual y la prueba real del humano).
- [x] Ningún secreto en el historial de git (comprobado).
- [x] README con la URL, la cuenta demo, el diagrama del flujo de agentes, cómo ejecutarlo y las decisiones tomadas.

## 12. Preguntas abiertas

1. ~~Las 4 preguntas de la entrega~~ → respondidas (T16).
2. ~~Nombre~~ → **Inercia** (decidido). Repo: `github.com/19Jvb/inercia`.
3. ~~GitHub~~ → `19Jvb` (decidido).

# Tareas: Inercia

> Ciclo de cada tarea (CLAUDE.md): [en las tareas con UI, Testing escribe primero los E2E] → Develop implementa → `npm run check` en verde → Testing revisa contra las directrices D-xx → informe `docs/revisiones/Txx-rN.md` → se repite hasta que sale APROBADO → commit. Todas las tareas incluyen D-01 (`npm run check` en verde) en su verificación.

## Fase 0: Equipo de agentes
- [x] **T00: Crear el equipo de agentes** (Orquestador; los subagentes aún no existen)
  - Aceptación: `git init` (rama `main`). `.gitignore` que excluye `.env*` salvo `.env.example`, y `.gitattributes` con LF. Existen `CLAUDE.md` (Orquestador), `.claude/agents/develop.md` y `.claude/agents/testing.md` (directrices D-01…D-16 con sus comandos). `docs/revisiones/README.md` (índice de las revisiones).
  - Verificar: Claude Code lista los agentes `develop` y `testing`. Los comandos de D-03 y D-04 detectan una trampa y una clave falsas en archivos nuevos (prueba en un repo temporal).

## Fase 1: Fundación
- [x] **T01: Scaffold de Next.js 16** (M, sin UI propia)
  - create-next-app solo acepta una carpeta casi vacía y crea `AGENTS.md` por defecto. Por eso se genera aparte y se mueve:
    `npx create-next-app@16.4.6 tmp-app --ts --tailwind --eslint --app --src-dir --import-alias "@/*" --use-npm --no-agents-md --no-agent-feedback --yes`
    (comprobado por el Orquestador: con esos flags no pide nada ni genera `AGENTS.md`).
    Después: se borra `tmp-app/.git` (lo crea el scaffold; nunca se mueve), se mueve el resto a la raíz, se fusiona su `.gitignore` con el nuestro (sin perder ninguna línea del nuestro) y se sustituye su `README.md` por el nuestro (T15). Al final se borra `tmp-app/`.
  - Dependencias (las de SPEC §4): `@supabase/ssr`, `@supabase/supabase-js`, `zod`. De desarrollo: `vitest`, `@playwright/test`, `@axe-core/playwright`.
  - Scripts: `"typecheck": "tsc --noEmit"`, `"test": "vitest run"`, `"check": "eslint --max-warnings=0 && tsc --noEmit && vitest run && next build"` y `"e2e": "playwright test"`.
  - `.env.example` con las 6 variables de `develop.md`, sin valores. La página de bienvenida del scaffold, sustituida por una página mínima de «Inercia» (se diseña en T10).
  - Aceptación: `npm run check` → exit 0 con al menos un test real de Vitest. `npm run dev` sirve `/` con 200. No existen ni `AGENTS.md` ni `tmp-app/`.
- [x] **T02: CI en GitHub Actions** (XS)
  - Aceptación: `.github/workflows/ci.yml` ejecuta `npm ci && npm run check` en cada push y PR, con Node 22. El build usa valores ficticios que no se parecen a claves reales (`NEXT_PUBLIC_SUPABASE_URL=http://localhost:54321`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=dummy`), para no disparar D-04.
  - Verificar: el YAML es válido. En verde tras el primer push (T12).
- [x] **T03: Lógica pura de fechas y rachas, con TDD** (M, sin UI)
  - Aceptación:
    - `src/lib/dates.ts`: `todayIn(tz)`, `addDays`, `isEditableDay(day, today)` (de hoy a hoy−6).
    - `src/lib/streak.ts`: `currentStreak` (si hoy no está marcado, la racha que viene de ayer sigue viva), `bestStreak`, `completionRate(days, today, 30)` y `heatmapWeeks(days, today, 12)`.
  - Verificar: tests de fin de mes y de año, 29 de febrero, cambio de horario en Europe/Madrid (último domingo de marzo y de octubre), conjunto vacío y entrada desordenada o duplicada.

### Checkpoint A: el humano revisa los informes y las rondas de rechazo

## Fase 2: Supabase y Auth
- [x] **T04: Esquema, RLS y clientes de Supabase** (M, sin UI) · manual: el humano crea el proyecto y ejecuta el SQL
  - Aceptación:
    - `supabase/migrations/<timestamp>_init.sql` (creada con `npx supabase@latest migration new init`): las tablas, restricciones y RLS de SPEC §7.
    - **Protección de la cuenta demo:** un trigger `before update on auth.users` que lanza un error si cambia `email` o `encrypted_password` de un usuario con `raw_app_meta_data->>'demo' = 'true'`. La marca se pone a mano en el SQL Editor, así el email no queda escrito en el repo.
    - Clientes de servidor y navegador con `@supabase/ssr`. Refresco de sesión en `proxy.ts`.
  - Verificar: el SQL se ejecuta sin errores. Sin sesión, una consulta con la publishable key devuelve 0 filas.
- [x] **T05: Auth: registro, login, logout y acceso demo** (M, con UI) · manual: el humano crea el usuario demo (lo marca como demo) y el de E2E. El Orquestador ejecuta `npx playwright install chromium`
  - Aceptación (con los nombres visibles exactos que usarán los E2E):
    - `/login` tiene «Email», «Contraseña» y el botón «Entrar». `/registro`, «Email», «Contraseña» y «Crear cuenta». Ambas, el botón «Probar con la cuenta demo».
    - Errores en español: «Email o contraseña incorrectos», «Ya existe una cuenta con ese email», «La contraseña debe tener al menos 8 caracteres».
    - `/app` sin sesión → `/login`. `/login` con sesión → `/app`. Botón «Cerrar sesión».
    - `/app` (esqueleto, los hábitos llegan en T06): encabezado h1 «Tus hábitos» y el email del usuario visible. «Cerrar sesión» lleva a `/login`. `/registro` con sesión → `/app`. Tras un registro correcto se entra directamente en `/app` (no hay confirmación de email).
    - Sin parámetro `?next=` (YAGNI): después del login siempre se va a `/app`.
    - Cada `<title>` de página es descriptivo: «Entrar · Inercia», «Crear cuenta · Inercia» y «Tus hábitos · Inercia».
  - Verificar: E2E de auth, RLS (D-06), cuenta demo protegida (D-06), axe (D-11) y 375 px (D-12).

### Checkpoint B: login demo funcionando en local

## Fase 3: Funcionalidades (todas con UI: Testing escribe primero los E2E)
- [x] **T06: Hábitos: crear, listar, renombrar y borrar** (M): SPEC F3. Nombres visibles: «Nuevo hábito», «Nombre», «Crear», «Renombrar», «Borrar» y la confirmación «Sí, borrar».
  - Lista: los hábitos del usuario en una lista (`<ul>`/`<li>`), ordenados por fecha de creación (el más antiguo primero), cada uno con su nombre y una muestra de su color.
  - Vacío: si no hay hábitos, se ve el texto «Aún no tienes hábitos» junto al formulario de creación.
  - Crear: sección con el encabezado «Nuevo hábito», campo «Nombre», un grupo de radios «Color» (Rojo, Naranja, Ámbar, Verde, Azul y Violeta; por defecto Verde) y el botón «Crear». Tras crear, el campo se vacía y el hábito aparece en la lista.
  - Errores (en `role="alert"`): «Escribe un nombre» (vacío o solo espacios), «Máximo 60 caracteres» y «Ya tienes un hábito con ese nombre.» (también si solo cambian mayúsculas o minúsculas).
  - Renombrar: cada hábito tiene un botón con el nombre accesible «Renombrar <nombre>». Abre un formulario en línea con el campo «Nuevo nombre» ya relleno y los botones «Guardar» y «Cancelar». Escape cancela. Se aplican los mismos errores.
  - Borrar: botón «Borrar <nombre>» → confirmación (diálogo accesible) con el texto «¿Borrar «<nombre>»? Se perderá su historial.» y los botones «Sí, borrar» y «Cancelar». El foco vuelve a un sitio lógico al cerrar.
  - Fuera de alcance: cambiar el color de un hábito ya creado.
  - Heredado de T05-r1: con más rutas bajo /app, la comprobación de sesión sube a `src/app/app/layout.tsx`.
  - Heredado de T04-r2: para editar se usa `update({ name, color }).eq("id", …)`, nunca `upsert`, porque el grant de update es solo sobre esas columnas y tocar `id` o `user_id` da 42501. El 23505 se convierte en «Ya tienes un hábito con ese nombre.».
- [x] **T07: Marcar y desmarcar días** (hoy y los 6 anteriores), cookie de zona horaria y UI optimista (M): SPEC F4 y D-10.
  - Cada hábito de la lista muestra una fila con sus **7 últimos días** (de hoy−6 a hoy, de izquierda a derecha). Cada día es un `<button>` con `aria-pressed` (true = marcado) y el atributo `data-day="YYYY-MM-DD"` (el contrato para los tests).
  - Nombre accesible de cada botón: `«<etiqueta>: <nombre del hábito>»`. La etiqueta es «Hoy» para hoy, «Ayer» para ayer, y para el resto el día de la semana con mayúscula y el número del día (p. ej. «Lunes 23»), calculados en la zona del usuario. Visualmente cada botón muestra la inicial del día y el número.
  - Pulsar cambia el estado al instante (UI optimista con `useOptimistic`). Si la acción falla: vuelve al estado anterior y sale el genérico en `role="alert"`. Tras un doble clic rápido, el estado de la UI coincide con el de la BD al recargar.
  - Zona horaria: un script mínimo de cliente guarda `Intl.DateTimeFormat().resolvedOptions().timeZone` en la cookie `tz` (path=/, SameSite=Lax, 1 año). El servidor calcula «hoy» con `todayIn(tz)`. Si la cookie falta o no es válida → `Europe/Madrid`. Con un navegador en `Pacific/Kiritimati` o en `Pacific/Honolulu`, el `data-day` de «Hoy» es el día de esa zona.
  - El servidor rechaza cualquier día fuera de `isEditableDay` (futuro, más de 6 días atrás o malformado) con «Solo puedes marcar los últimos 7 días.», sin tocar la BD.
  - Heredado de T06-r2: `signIn` y `signUp` (src/app/(auth)/actions.ts) devuelven el genérico si el argumento no es `FormData`, antes de `Object.fromEntries`, para no responder 500 a peticiones manipuladas. Las acciones nuevas de T07 siguen el mismo patrón.
  - Heredado de T06-r1: si T07 añade una tercera copia de las clases de input y botón (auth-form, sign-out-form, habit-forms), se unifican en un solo sitio.
  - Heredado de T04-r2: marcar un día es un `insert`, y el 23505 se trata como «ya estaba marcado» (idempotente). Desmarcar es un `delete`. Nada de update ni de `upsert` con update (darían 42501).
  - Heredado de T03-r1 (sugerencias que pasan a ser criterios): si falta la cookie `tz`, o no es válida, se usa `Europe/Madrid`, nunca la zona del servidor. Los días que llegan del cliente se validan con `isEditableDay` antes de tocar la BD (`addDays` no valida: `2026-02-30` se normaliza sin avisar). Una línea en `dates.ts` deja claro ese contrato.
- [x] **T08: Estadísticas y mapa de calor de 12 semanas** (M): SPEC F5.
  - Cada hábito muestra sus estadísticas en una `<dl>` con los términos «Racha actual», «Mejor racha» y «Últimos 30 días». Los valores son «N días» («1 día» en singular, «0 días» si es cero) y «N %», calculados con `currentStreak`, `bestStreak` y `completionRate` de `src/lib/streak.ts`, con el «hoy» del usuario (`userToday`). La mejor racha es la de **todo el historial**, no la de una ventana.
  - Mapa de calor de 12 semanas por hábito: rejilla de 12 columnas (semanas, de lunes a domingo) por 7 filas, salida de `heatmapWeeks`. El contenedor tiene `role="img"` y el nombre accesible «Historial de 12 semanas de <hábito>: N de M días cumplidos» (M = los días no futuros de la rejilla). Las celdas van con `aria-hidden` y llevan `data-day` y `data-done="true|false"`; las futuras, además, `data-future="true"`. Cumplido y no cumplido se distinguen con algo más que el color (WCAG 1.4.1: borde o relleno). Cabe a 375 px sin scroll horizontal.
  - Tras marcar o desmarcar un día (T07), las estadísticas y el mapa se actualizan sin recargar.
  - Sin dependencias nuevas: la rejilla se hace con CSS grid.
  - Heredado de T07-r1: marcar un día de un hábito ya borrado (en otra pestaña) responde «Ese hábito ya no existe.» y revalida /app, igual que renombrar y borrar. La consulta de check_ins de las estadísticas no puede cortar filas sin avisar por el `max_rows` de 1000 de PostgREST: o se acota el número de hábitos por usuario (con una restricción en la BD) o se pagina, y se elige lo más simple que sea correcto.
  - Heredado de T03-r1: `completionRate` con `windowDays <= 0` no puede devolver `NaN` (que devuelva 0 o lance un error claro, con su test), y `heatmapWeeks` tiene un test del cambio de horario de marzo.
- [x] **T09: «Cargar datos de ejemplo», idempotente** (S): SPEC F6.
  - En el estado vacío de /app (0 hábitos) aparece el botón «Cargar datos de ejemplo». Con 1 hábito o más, no aparece.
  - Al pulsarlo se crean exactamente 3 hábitos: «Leer 20 minutos» (azul), «Caminar 30 minutos» (verde) y «Beber 2 litros de agua» (ámbar). Tienen unos 60 días de historial **deterministas** (un patrón fijo según el desplazamiento del día, sin azar, para poder testearlo) y realistas: rachas variadas, algún hueco y una mejor racha mayor que la actual en al menos uno. **Hoy queda sin marcar** en los 3, para que quien evalúe lo marque y vea subir la racha.
  - Idempotente: con hábitos ya existentes no hace nada. El doble clic o dos llamadas a la vez dejan exactamente 3 hábitos (sin duplicados ni error crudo).
  - Migración NUEVA con una función `public.load_sample_data(p_today date)`. Requisitos:
    - `security definer`, `set search_path = ''` y todo cualificado con su esquema;
    - `revoke all … from public, anon`; `grant execute … to authenticated`;
    - usa `auth.uid()` (error si es null) y nunca un user_id que llegue de fuera;
    - valida `p_today between current_date - 1 and current_date + 1` (el «hoy» del usuario según su zona) y genera los días relativos a `p_today`, todos `< p_today`.
    - Se llama con `supabase.rpc` desde una Server Action (zod + getUser + el genérico).
  - Después de aplicarla, `db advisors` no da problemas nuevos.
  - Paso del Orquestador tras la aprobación y con el OK del humano: aplicar la migración (`db push`) y cargar los datos de ejemplo en la cuenta demo, para que quien evalúe vea datos nada más entrar.
  - Heredado de T08-r1: (a) en `setCheckIn`, ante un 42501 se comprueba si el hábito existe (`select id … maybeSingle`): si no existe, HABIT_GONE; si existe, el genérico. Así nunca se dice «ya no existe» por error. (b) `fetchAll` pagina por clave (`habit_id`, `day`) en vez de por posición, para no saltarse filas si se borra una entre páginas, y su test simula el 416 real (PGRST103) en vez de un 200 vacío.
  - OJO (Orquestador, al planificar T08): la RLS de check_ins solo permite insertar días entre `current_date - 8` y `current_date + 1`. Un historial de unos 60 días NO se puede insertar desde el cliente. Hace falta una migración nueva con una función `security definer` (`set search_path = ''`, `revoke execute ... from public, anon`, grant solo a authenticated) que inserte los datos de ejemplo para `auth.uid()`, solo si el usuario no tiene hábitos (idempotente). Se llama por RPC desde una Server Action. La revisión de seguridad de esa función es obligatoria (D-06). La migración se aplica con el OK del humano.
- [x] **T10: Landing pública con el CTA de la demo** (S): SPEC F1. Heredado de T05-r1: la portada enlaza a /login y a /registro.
  - `/` responde 200 sin sesión y es estática (no lee cookies ni datos del usuario).
  - Contenido: h1 «Inercia», el lema «No rompas la cadena.», una explicación de 1 o 2 frases y 3 puntos con estos títulos exactos: «Marca cada día», «Mira crecer tu racha» y «Tus datos son solo tuyos».
  - Acciones: el botón «Probar con la cuenta demo» (la misma Server Action `signInDemo` de T05 → `/app` con la demo) y los enlaces «Entrar» (→ /login) y «Crear cuenta» (→ /registro).
  - `<title>` «Inercia · No rompas la cadena» y una `meta description` en español.
  - D-10 en el botón demo (un 500 → el genérico, sin perder la página). D-11 (axe y teclado). D-12 (375 px, 44×44).
- [x] **T11: Pulido visual (identidad de cadena y eslabones) y accesibilidad** (M): D-11 y D-12 en todas las páginas.
  - Dirección visual (Orquestador con la skill impeccable, modo *polish*: se conserva la identidad actual, con la paleta verde, la estructura y los textos; las capturas de partida están revisadas):
    1. **Tipografía propia** con `next/font/google` (viene con Next, se autoaloja en el build y no es una dependencia nueva): **Bricolage Grotesque** (600–700) para el h1 y los encabezados, e **Instrument Sans** para el texto y la UI. `display: swap`. En tiempo de ejecución no puede haber ninguna petición a fonts.googleapis/gstatic.
    2. **El color del hábito recorre su cadena:** los botones de día marcados y las celdas cumplidas del mapa usan el color del hábito (tono 700 con texto blanco en los botones, con contraste de 4.5:1 o más; tono 600 o 700 en las celdas), en lugar del verde para todos. La paleta, en un solo sitio (`src/lib/habits.ts`). Se mantiene cumplido = relleno y no cumplido = solo borde (WCAG 1.4.1).
    3. **Tarjeta del hábito en escritorio (≥ 768 px):** dos columnas alineadas arriba; a la izquierda, la fila de días y justo debajo la `<dl>`; a la derecha, el mapa. Sin el hueco vertical actual entre los días y las estadísticas. En móvil, todo apilado como ahora.
    4. **«Renombrar» y «Borrar» como botones de icono** (SVG propio, mismo trazo, `aria-hidden`), de 44×44, con el mismo nombre accesible («Renombrar <nombre>» / «Borrar <nombre>») y `title` con ese mismo texto. Así el nombre del hábito no se parte en móvil.
    5. **Landing:** fuera las 3 tarjetas iguales (un patrón genérico que la skill veta). En su lugar, una **vista previa estática del producto**: un hábito de ejemplo («Leer 20 minutos») con su fila de 7 días (solo las iniciales L…D, sin fechas, porque la página es estática) y un mapa pequeño con un patrón fijo. La vista previa lleva `aria-hidden` o `role="img"` con un nombre que NO empiece por «Historial de 12 semanas de». Los 3 puntos (los mismos títulos `h2` y los mismos textos) como lista ligera, sin cajas: título y una línea, separados por espacio o por una regla fina. La landing sigue estática (○).
    6. **Marca:** un glifo de eslabón en SVG propio junto a «Inercia» en la cabecera de /app y en la tarjeta de auth, y el mismo glifo como favicon (`src/app/icon.svg`): `/icon.svg` responde 200 y deja de haber 404 de favicon.
    7. **Superficies del navegador:** `::selection` y `caret-color` con la paleta; `accent-color` en los radios; `font-variant-numeric: tabular-nums` en las cifras de las estadísticas y en los números de los días; `text-underline-offset` en los enlaces; `color-scheme: light`.
    8. **Un solo momento de movimiento:** al marcar un día, el botón se rellena con una transición breve (≤ 200 ms, ease-out, desde un estado ya visible). Con `prefers-reduced-motion: reduce`, sin animación. Nada más se anima.
    9. **Prohibido** (suelo de calidad de impeccable): texto con degradado, glassmorphism decorativo, bordes laterales de color de más de 1 px, sombras duras desplazadas, emoji como iconos, *eyebrows*/*kickers* sobre los títulos y tarjetas anidadas. Los textos secundarios con un contraste de 4.5:1 o más (nada de grises más claros que neutral-500 sobre blanco).
  - Verificación: todos los E2E anteriores en verde (los nombres accesibles no cambian) + los nuevos de Testing. Al terminar, el Orquestador pasa el detector `impeccable detect` sobre los archivos cambiados y revisa capturas a 375, 768 y 1280.
  - Heredado de T10-r1: las dos copias del anillo de foco escritas a mano (`(auth)/layout.tsx:11`, `app/page.tsx:18`) pasan a usar `focusRing` de ui.ts; simplificar la firma de `DemoForm` (el `disabled` que no se usa).
  - Heredado de T08-r1: contraste de las celdas del mapa (WCAG 1.4.11, 3:1 como mínimo para los elementos gráficos): el borde de las no cumplidas y de las futuras, con `neutral-500` o más oscuro.
  - Heredado de T06-r2: al renombrar un hábito ya borrado, el foco no pasa por `body` (unos 275 ms) antes de llegar al h1.
  - Heredado de T05-r2: si la acción falla con un 500, el formulario conserva el email escrito. Si cabe sin complicar, los formularios de auth también funcionan antes de que cargue el JS (mejora progresiva); si no, se documenta como limitación.

- [x] **T11b: Tarjeta del hábito: «Hoy» visible, jerarquía, mapa legible, cadena y movimiento** (M). Origen: crítica de impeccable (28/40, `.impeccable/critique/`, local) + emil-design-eng, con el alcance aprobado por el humano. Pule lo que ya existe; no añade funcionalidades.
  - **Hoy visible [P1]:** el botón de hoy muestra visible «Hoy» (en lugar de la inicial) encima del número, y el de ayer, «Ayer». Hoy, sin marcar, lleva un borde de 2 px o más y más oscuro que el resto (neutral-900). El nombre accesible no cambia («Hoy: <hábito>»).
  - **Jerarquía [P2]:** en la `<dl>` (misma estructura: 3 `<dt>` en el mismo orden y los mismos textos de valor), el valor de «Racha actual» va en `font-display`, con un tamaño de 1,5 veces o más el de los otros dos valores, y en el tono 700 del hábito (contraste ≥ 4.5:1). Los otros dos se quedan como están.
  - **Mapa legible [P2]:** celdas de 12 px (`size-3`) con 3 px de separación. Etiquetas de fila «L», «X» y «V» a la izquierda (`aria-hidden`, fuera de las 84 `[data-day]`). La celda de hoy lleva `data-today="true"` y un anillo visible. Pie mínimo, visible y `aria-hidden`: «Últimas 12 semanas» con una leyenda de cumplido, sin marcar y futuro. El nombre accesible del `role="img"` no cambia.
  - **Cadena:** entre dos días contiguos de la fila, ambos marcados, se ve un conector (un elemento `aria-hidden` con `data-link`, de ancho > 0, en el tono del hábito). Si alguno de los dos no está marcado, el conector no se ve. Sigue a la UI optimista (aparece y desaparece al instante y vuelve atrás si falla).
  - **Movimiento (la regla de T11 se amplía con permiso del humano):** se permiten SOLO estos, todos `motion-safe`, de 200 ms o menos y solo transform/opacity (más los colores del relleno del día):
    - (1) el relleno del día, como ya está, pero con la curva `--ease-out: cubic-bezier(0.23, 1, 0.32, 1)` definida en globals.css;
    - (2) feedback al pulsar: `active:scale-[0.97]` en los botones (buttonBase y botones de día), con una transición de transform de 160 ms o menos;
    - (3) un pulso en la cifra de «Racha actual» cuando SUBE tras una acción del usuario (no al cargar), ≤ 200 ms;
    - (4) la entrada del diálogo de borrar con `@starting-style` (opacidad 0 y escala 0.97 → 1, ≤ 200 ms, centrado).
    - Con `prefers-reduced-motion: reduce`, nada se mueve.
  - **Anuncio [P2, a11y]:** una región `aria-live="polite"` anuncia «Racha actual de <hábito>: N días» cuando la racha cambia por una acción del usuario (no al cargar la página).
  - **Selector de color:** a 1280 los 6 colores caben en una fila (sin «Violeta» huérfana); a 375, en una rejilla ordenada.
- [x] **T11c: Landing y detalles menores** (S). Mismo origen.
  - El h1 lleva el glifo `aria-hidden` (su nombre accesible sigue siendo exactamente «Inercia»).
  - Tercer punto, el mismo título, con el texto en lenguaje de usuario: «Nadie más ve tus hábitos: cada cuenta solo puede leer y editar los suyos.».
  - CTA final tras la lista: un enlace «Empieza tu cadena» → /registro (con un nombre distinto de los que ya existen, para no duplicar los roles que usan los tests).
  - La vista previa imita la app: 7 días que terminan en «Hoy» (las iniciales de una semana fija, sin dígitos), la cadena dibujada entre los días consecutivos y el mapa con las etiquetas L/X/V. Sigue `aria-hidden` y estática.
  - Auth: el enlace del logo mide 44 px de alto o más; un separador visual «o» (`aria-hidden`) entre el botón principal y el botón demo.
  - Estado vacío: «Aún no tienes hábitos. Crea el primero en «Nuevo hábito».» (sin referencias de dirección).
  - Heredado de T11b-r1 (S-2): la leyenda del mapa reutiliza `cellClass(…)` en lugar de repetir sus clases (una sola fuente, D-15).
  - Heredado de T11b-r1: feedback al pulsar (`active:scale-[0.97]`, transform ≤ 160 ms, motion-safe) también en los botones de icono Renombrar y Borrar, por coherencia.
  - Fuera de alcance, documentado: título en el diálogo de borrar (cambiaría su nombre accesible, fijado en T06), «Cerrar sesión» → / (T05 fija /login), separar más naranja y ámbar (el contraste mínimo de 3:1 lo limita).

- [x] **T11d: Cadena visible en móvil, aviso de hoy pendiente y estadísticas en la vista previa** (S). Origen: 2.ª crítica de impeccable (28/40, con los 5 problemas de la 1.ª resueltos) y alcance aprobado por el humano. El resto de esa crítica queda documentado como decisión (las flechas en la fila de días y el enlace de salto: poco retorno para la prueba; `maxLength`/`required`: se descartan a propósito desde T06 para mostrar los mensajes del servidor).
  - **Cadena visible a cualquier ancho [P1]:** dos días contiguos marcados se funden en una banda continua. El conector `[data-link]` ocupa el 80 % o más de la altura del botón, con el mismo color de relleno que los botones marcados (el tono 700 del hábito), y las esquinas interiores de los dos botones unidos tienen un radio de 0 (las exteriores conservan el suyo). Sin unir, todo sigue igual. Sigue a la UI optimista y vuelve atrás con un 500. Aplica también a la vista previa de la landing (`ChainLink` compartido).
  - **Aviso de hoy pendiente [P2]:** si hoy no está marcado, debajo de las estadísticas (FUERA de la `<dl>`, para no alterar sus valores) se ve «Marca hoy para llegar a N días» (N = racha actual + 1, con N ≥ 2), o «Marca hoy para empezar tu cadena» si la racha es 0. Con hoy marcado no se muestra. Se actualiza al instante con el estado optimista. Contraste ≥ 4.5:1.
  - **Vista previa fiel [P2]:** la vista previa de la landing añade las mismas tres estadísticas («Racha actual», «Mejor racha», «Últimos 30 días»), con la racha destacada como en la app, y el aviso de hoy pendiente, todo calculado con `src/lib/streak.ts` sobre su propio patrón fijo (no son números inventados). Los días de su fila siguen sin dígitos: los únicos dígitos de la vista previa son los de las estadísticas y los del aviso. Sigue `aria-hidden` y estática.

### Checkpoint C: flujo completo en local; el humano lo prueba

## Fase 4: Publicación
- [x] **T12: Repo en GitHub y despliegue en Vercel** · manual guiado
  - Heredado de T04-r3: declarar en `supabase/config.jsonc` el `site_url` de producción y `additional_redirect_urls` (producción + localhost). Antes del `config push`, repetir `config diff` y confirmar que solo hay `update` declarados y esperados. Región de las funciones de Vercel: `fra1` (Supabase está en eu-central-1).
  - Aceptación: repo público `19Jvb/inercia` con el CI en verde. Producción con las variables en Vercel y Deployment Protection desactivada.
  - Verificar: `curl -sI <prod>` sin cookies → 200 (no 401 ni redirección a vercel.com), y la ventana de incógnito del humano abre la app.
- [x] **T13: Keep-alive de Supabase** (XS) · manual: secrets de GitHub
  - Aceptación: `.github/workflows/keepalive.yml`, programado (`cron` cada 3 días) y con `workflow_dispatch`. Hace actividad REAL en la BD, la misma que un usuario: (1) login del usuario E2E con la API de Auth (`/auth/v1/token?grant_type=password`), (2) `GET /rest/v1/habits?select=id&limit=1` con su token → 200, (3) logout `scope=local`. Si cualquier paso no da el código esperado, el job FALLA (GitHub avisa al dueño por email). Secrets de GitHub (nunca en el repo): `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `E2E_USER_EMAIL` y `E2E_USER_PASSWORD`. Sin imprimir ningún secreto ni token en el log (`::add-mask::` para el token). Permisos `contents: read` y `timeout-minutes`.
  - Heredado de T02-r1: `ci.yml` con `timeout-minutes` y `push` limitado a `main` (los PR siguen con `pull_request`).
  - Paso del Orquestador tras la aprobación: crear los 4 secrets por la API de GitHub (cifrados con la clave pública del repo, sin mostrar los valores), lanzar el workflow con `workflow_dispatch` y comprobar que sale en verde.
  - Verificar: lanzado a mano, sale en verde.
- [x] **T14: E2E contra producción**
  - Verificar: `BASE_URL=<prod> npm run e2e` en verde, incluido el aislamiento RLS. Informe de Testing.

- [x] **T14b: Cabeceras de caché privadas en /app** (XS). Origen: sugerencia de T14-r1 (privacidad). Con sesión, el HTML de /app salía con `Cache-Control: public, max-age=0, must-revalidate` y contenía el email.
  - Aceptación: toda respuesta de `/app` (y de `/app/**`) lleva `Cache-Control` con `private` y `no-store`, comprobado EN PRODUCCIÓN con sesión (curl con la cookie de una sesión del usuario E2E) y en local con `next start`. `/`, `/login` y `/registro` siguen estáticas (○) y sin cambios de caché. Un E2E de Testing lo cubre (con sesión, la cabecera de /app contiene private y no-store). Sin romper los 167 E2E.

## Fase 5: Entrega
- [x] **T15a (Orquestador, justo antes de entregar): recargar los datos de ejemplo de la cuenta demo** (como la demo, borrar sus hábitos y llamar a `load_sample_data` con el hoy de Madrid), para que las rachas estén vivas el día que se evalúa. Borrar también las cuentas `e2e+…@example.com` acumuladas.
- [x] **T15: README** Documentar en «Decisiones»: la ventana de edición de 7 días es una decisión de producto confirmada por el humano el 2026-11-27 (racha honesta, sin cambiar la RLS y sin 84 botones por hábito). Los dos avisos de `db advisors`: (1) `authenticated_security_definer_function_executable` sobre load_sample_data, que es intencionado y está blindado (T09-r1a); (2) `auth_leaked_password_protection`, que hay que comprobar si el plan Free lo permite y activarlo, y si no, documentarlo. (URL, cuenta demo, diagrama del equipo, cómo ejecutarlo y decisiones) **y escaneo de secretos en todo el historial** (`git log -p` con los patrones de D-04).
- [x] **T16: Respuestas a las 4 preguntas** (borrador del Orquestador; el humano lo revisa y le pone su voz).

## Fase 6: bot de Telegram (aprobado por el humano como diferenciador, 2026-11-27)
> Objetivo: una integración real con otro sistema (equivalente a WhatsApp Business API: webhook verificado, vinculación segura de cuentas, idempotencia), hecha con el mismo ciclo de agentes.

**Diseño de seguridad (fijado por el Orquestador):**
- **Sin `service_role`.** La route del webhook no tiene sesión de usuario, así que actúa mediante funciones SQL `security definer` estrechas, ejecutables por `anon`, que exigen un **secreto del bot** (alta entropía) y lo comparan con el guardado en el esquema `private` (que no se expone por la API). El secreto vive solo en Vercel (`TELEGRAM_WEBHOOK_SECRET`) y en `private`, nunca en el repo. Con el secreto solo se pueden hacer estas operaciones, no leer ni escribir tablas arbitrarias. Es mínimo privilegio en lugar de la llave maestra.
- **Webhook verificado:** la cabecera `X-Telegram-Bot-Api-Secret-Token` se compara en tiempo constante con `TELEGRAM_WEBHOOK_SECRET`; si no coincide → 401 y no se procesa nada. Las respuestas a Telegram siempre son 200 rápidas (idempotente ante reintentos).
- **Vinculación:** desde /app, el usuario genera un **código de un solo uso** (aleatorio, 10 minutos, se invalida el anterior). El enlace profundo `https://t.me/<bot>?start=<código>` vincula en un toque (también funciona `/vincular <código>`). Un usuario tiene un chat; volver a vincular sustituye el anterior. «Desvincular» desde la app o con `/desvincular`.
- **El «hoy» del bot:** la zona horaria del usuario (de su cookie `tz`) se guarda al generar el código; si falta → Europe/Madrid. Los días se validan con la misma ventana que la app.
- **Token del bot:** solo en Vercel (`TELEGRAM_BOT_TOKEN`, servidor). El humano lo escribe en `.env.local` y el Orquestador lo sube sin imprimirlo. Nunca pasa por el chat ni por el repo.

- [x] **T17: Migración de Telegram (revisión del SQL en dos fases, como en T09):** las tablas `telegram_links` (user_id pk, chat_id único, tz, linked_at; RLS: el dueño puede select y delete) y `private.telegram_link_codes`; el secreto en `private`; las RPC `create_telegram_link_code(p_tz)` (authenticated) y `telegram_link`, `telegram_unlink`, `telegram_today` y `telegram_set_checkin` (anon, con `p_secret`). Insert idempotente. Ventana de días como la app.
- [x] **T18: Vincular desde /app (UI, la aceptación va primero):** una sección «Telegram» con el estado (vinculado o no), «Vincular con Telegram» (genera el código y muestra el enlace profundo, el código y la caducidad) y «Desvincular». Server Actions con zod, getUser y el genérico.
  - Contrato de la interfaz (debajo de la lista de hábitos, antes de «Nuevo hábito»): sección con h2 «Telegram».
    - **Sin vincular:** el texto «Marca tus hábitos de hoy desde Telegram.» y el botón «Vincular con Telegram». Al pulsarlo (Server Action: getUser + RPC `create_telegram_link_code` con el tz de la cookie) aparecen:
      - un enlace «Abrir Telegram» con `href="https://t.me/<TELEGRAM_BOT_USERNAME>?start=<CÓDIGO>"`, `target="_blank"` y `rel="noopener noreferrer"`;
      - el código visible, de 8 caracteres, con la etiqueta «Código»;
      - el texto «Caduca en 10 minutos. También puedes enviar /vincular <CÓDIGO> al bot.»;
      - el botón «Comprobar vinculación», que vuelve a leer el estado.
      - Volver a pulsar «Vincular con Telegram» genera otro código y el anterior deja de valer.
    - **Vinculado:** el texto «Vinculado con Telegram desde el <fecha>» (fecha `es-ES` larga, en la zona del usuario) y el botón «Desvincular». Al desvincular (getUser + `delete().eq("user_id")`, sin pedir chat_id), vuelve al estado sin vincular.
    - `TELEGRAM_BOT_USERNAME` (servidor; se añade a `.env.example`) da el usuario del bot. Si falta, la sección dice «Telegram no está disponible ahora mismo.» sin romper la página.
    - D-05 (zod + getUser + el genérico, también ante un cuerpo que no es el esperado), D-10 (un 500 → el genérico y la UI estable; doble clic → un solo código), D-11 (axe y teclado) y D-12 (375 px, 44×44).
  - Heredado de T17-r1 (Testing, su territorio): `npm run e2e` en local tiene que salir ENTERO en verde. Hoy cache.spec falla contra `next dev` (en dev no hay `private`). Que el webServer de Playwright use un build de producción (`next build && next start`) cuando no hay BASE_URL, o una solución equivalente que no debilite el test.
  - Heredado de T17-r2: con el grant por columnas, la app pide columnas concretas (`select("user_id, linked_at")`), nunca `select("*")`; desvincular con `delete().eq("user_id", …)` sin returning de todas las columnas (si no, da 42501).
  - Heredado de T17-r1a para T19: normalizar el código (mayúsculas, sin espacios) antes de la RPC; aceptar solo `chat.type === 'private'`; limitar los `/vincular` fallidos por chat; al vincular, avisar en el chat de que la cuenta ha quedado vinculada (contra la ingeniería social). Para T20: no guardar el secreto en snippets del SQL Editor y no vincular nunca la cuenta demo con una cuenta personal de Telegram.
- [x] **T19: Webhook y bot:** `POST /api/telegram/webhook` con la verificación del secreto, y los comandos `/start <código>`, `/vincular <código>`, `/hoy` (lista de hábitos de hoy con botones en línea ✅/⬜ que marcan o desmarcan y editan el mensaje), `/desvincular` y `/ayuda`. Tests unitarios con mocks de la API de Telegram y de las RPC; mensajes en español.
  - **Route** `src/app/api/telegram/webhook/route.ts` (POST):
    - Si la cabecera `X-Telegram-Bot-Api-Secret-Token` no coincide con `TELEGRAM_WEBHOOK_SECRET` (comparación en tiempo constante, por ejemplo `timingSafeEqual` sobre los hashes) → **401** sin procesar nada. Sin secreto configurado → 503.
    - Con el secreto bueno → siempre **200** rápido, también si el update no se entiende o si Telegram falla al enviar (así Telegram no reintenta en bucle).
    - El proxy no la redirige.
  - **Lógica** en una función pura `handleUpdate(update, deps)` en `src/lib/` con las dependencias inyectadas (las RPC de Supabase y la API de Telegram), desarrollada con TDD. La route solo la conecta.
  - **La API de Telegram** se llama con `fetch` a `${TELEGRAM_API_BASE ?? "https://api.telegram.org"}/bot${TELEGRAM_BOT_TOKEN}/<método>`. `TELEGRAM_API_BASE` existe para que los tests apunten a un servidor simulado. El token nunca aparece en un log ni en una respuesta.
  - **Solo chats privados** (`chat.type === "private"`); en otro tipo de chat, el texto «Úsame en un chat privado.» o ignorarlo.
  - **Mensajes en texto plano** (sin `parse_mode`): los nombres de los hábitos los escribe el usuario y no se interpretan como formato.
  - **Comandos (textos exactos):**
    - `/start <código>` y `/vincular <código>`:
      - el código se normaliza (mayúsculas, sin espacios) antes de la RPC;
      - 'linked' → «¡Listo! Tu cuenta de Inercia está vinculada. Si no has sido tú, envía /desvincular.»;
      - 'invalid_code' → «El código no es válido o ha caducado. Genera otro en la app.».
    - `/start` sin código → «Hola, soy el bot de Inercia. Para empezar, vincula tu cuenta desde la app con «Vincular con Telegram».».
    - `/vincular` sin código → «Envía /vincular seguido del código que te da la app.».
    - `/hoy`:
      - sin vínculo → «Primero vincula tu cuenta desde la app con «Vincular con Telegram».»;
      - vinculado y sin hábitos → «Aún no tienes hábitos. Créalos en la app.»;
      - con hábitos → «Tus hábitos de hoy (<fecha larga es-ES del today de la RPC>):» y un teclado en línea con un botón por hábito, «✅ <nombre>» o «⬜ <nombre>», con `callback_data` `c:<habit_id>:<1|0>` (1 = marcar). Cabe en 64 bytes.
    - `/desvincular` → «Tu cuenta se ha desvinculado.» (o «No había ninguna cuenta vinculada.»).
    - `/ayuda` y cualquier otro texto → la lista de comandos.
  - **Botón pulsado** (`callback_query`):
    - `telegram_set_checkin(done)`;
    - después `answerCallbackQuery` («Marcado» o «Desmarcado») y `editMessageText` con el teclado actualizado (vuelve a pedir `telegram_today`);
    - si 'not_linked' o 'not_found', la respuesta del callback lo dice.
    - Un `callback_data` mal formado se ignora sin error.
  - **Sin `service_role`:** las RPC se llaman con la publishable key y `p_secret` = `TELEGRAM_WEBHOOK_SECRET`.
  - **Arbitraje del Orquestador sobre «limitar los /vincular fallidos»:** NO se implementa un contador (haría falta otra migración o estado en memoria, que no sirve en serverless). Riesgo aceptado y documentado: el espacio es de 2^40, el código vale 10 minutos, hay uno por usuario y Telegram ya limita el ritmo de mensajes por bot.
  - `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET` y `TELEGRAM_API_BASE` en `.env.example`, sin valor.

- [x] **T20: Puesta en marcha y documentación:** las variables en Vercel, `setWebhook` con el `secret_token`, el secreto en `private` (SQL), una prueba real con Telegram (el humano vincula su cuenta y marca un día desde el bot) y el README actualizado. Heredado de T25 (arbitraje de F-9): la captura del chat con `/hoy` (sin el nombre ni el usuario de Telegram del humano) en `docs/capturas/` y enlazada en la sección del bot. **Cerrada el 2026-11-28** con la prueba real del humano (vinculó su cuenta y usó el bot; el calendario se ve bien en su móvil, ver T29). Arbitraje del Orquestador: la captura del chat no se añade porque es el chat personal del humano y la prueba real ya queda registrada; las capturas del README son de la web.

## Fase 7: broche final (pedido por el humano el 2026-11-28: «mejorar un poco más y entregamos»)
> El humano pide gestionar **todo el historial**, no solo la última semana (sustituye la decisión de los 7 días del 2026-11-27), una revisión de seguridad final, el README con capturas y una mejora más a elección del Orquestador (la PWA instalable).

- [x] **T21: Historial completo en la BD y en el servidor (sin UI; SQL en dos fases, como en T09 y T17).**
  - Migración nueva: la política `check_ins_insert_own` pasa a `day between date '2000-01-01' and current_date + 1` (el +1 cubre UTC+14; el resto de condiciones, igual). Nada más cambia: las funciones del bot siguen trabajando solo con «hoy».
  - `src/lib/dates.ts` (TDD): la constante `EARLIEST_DAY = "2000-01-01"` (la misma fecha que el SQL) e `isEditableDay(day, today)` → `EARLIEST_DAY <= day <= today`. `lastWeek` no cambia (la tarjeta sigue mostrando 7 días).
  - `setCheckIn` acepta cualquier día editable y revalida `/app` y la página del historial del hábito.
  - Fase A (Testing, antes de aplicar, en PGlite): día de hoy, ayer, hace 1 año, 2000-01-01 → se insertan; 1999-12-31 y mañana+1 → rechazados; un usuario sigue sin poder insertar en el hábito de otro. Fase B (contra el alojado, tras el `db push` con el OK del humano): lo mismo por la API con la publishable key.
- [x] **T22: Página de historial por hábito (UI, la aceptación va primero).**
  - En cada tarjeta, un enlace con el texto visible «Historial» y el nombre accesible «Ver el historial de <nombre>» → `/app/habitos/<id>`.
  - `/app/habitos/<id>?mes=YYYY-MM` (sin `mes` o con un valor no válido o fuera de rango → el mes de hoy del usuario):
    - título de la pestaña «Historial de <nombre>»; enlace «Volver a tus hábitos» → `/app`;
    - h1 con el nombre del hábito y sus estadísticas (las mismas piezas que la tarjeta: racha actual, mejor racha y % de 30 días);
    - h2 con el mes en español («Noviembre de 2026») y los enlaces «Mes anterior» y «Mes siguiente». «Mes siguiente» no aparece en el mes de hoy; «Mes anterior» no aparece en enero de 2000;
    - calendario de lunes a domingo con las cabeceras L M X J V S D. Cada día pasado o de hoy es un botón conmutable (`aria-pressed`) cuyo texto visible es el número y cuyo nombre accesible es «<d> de <mes>» (p. ej. «3 de noviembre»); hoy añade «, hoy». Los días futuros no son botones;
    - los días marcados se pintan con el color del hábito y los consecutivos se unen como en la cadena de la tarjeta (piezas de `habit-look.tsx`);
    - UI optimista con vuelta atrás si falla; el error, genérico y con `role="alert"`; las estadísticas se recalculan al marcar.
  - Un id que no es un uuid, que no existe o que es de otro usuario → 404 en español («No encontramos ese hábito.», con un enlace a «Tus hábitos»), sin filtrar si el hábito existe. La app gana su `not-found` en español.
  - Heredado de T21: la landing (`src/app/page.tsx`) deja de decir «puedes corregir los últimos 7 días» (S-3) y el `it` de `src/lib/dates.test.ts:142` deja de hablar de «7 días editables» (S-1).
  - D-05, D-10 (500 → genérico, doble clic), D-11 (axe y teclado), D-12 (375 px, 44×44) y la caché `private, no-store` también en `/app/habitos/**`.
- [x] **T23: App instalable (PWA) (S, UI mínima).** Origen: sugerencia del Orquestador aprobada por delegación del humano.
  - `src/app/manifest.ts`: name y short_name «Inercia», la descripción de la landing, `lang: "es"`, `start_url: "/app"`, `display: "standalone"`, `background_color` y `theme_color` de la identidad, e iconos PNG de 192 y 512 (y uno 512 `maskable`) generados a partir de `icon.svg`, sin dependencias nuevas. `apple-icon` de 180. `themeColor` en el viewport.
  - Heredado de T22-r1: S-1 `prefetch={false}` en el enlace «Historial» de cada tarjeta (cada prefetch pasa por la consulta del proxy); S-2 la marca «Inercia» también en el 404 general; S-3 si el hábito ya no existe al marcar desde el historial, el aviso ofrece el enlace a «Tus hábitos».
  - Aceptación: `/manifest.webmanifest` responde 200 con esos campos; cada icono responde 200 `image/png` con su tamaño real; el HTML enlaza el manifest; el proxy no los redirige.
- [x] **T24: Revisión de seguridad final.** Heredado de T23-r1 para la ronda de correcciones: S-1 llevar el foco al aviso o a «Tus hábitos» tras «Ese hábito ya no existe.»; S-2 `BRAND_DESCRIPTION` también en la description del layout raíz. Una auditoría independiente (agente security-auditor, solo lectura) de todo el repo: webhook, RPC del bot, Server Actions, RLS, cabeceras, secretos. Los hallazgos que se acepten se corrigen con el ciclo Develop → Testing; los que no, se documentan con su motivo.
- [x] **T25: README final con capturas** (Orquestador): capturas reales de la landing, /app y el historial, la sección del bot (incluida la nota de que la demo es compartida: el último que la vincula se la queda), la PWA, el historial completo en «Decisiones» y las cifras de tests al día.
  - Arbitraje del Orquestador (T25-r1, F-9): la captura del chat con el bot depende del humano y pasa a T20, que sigue abierta hasta su prueba real con su propia cuenta; T25 se cierra sin ella.
  - Verificación obligatoria tras el despliegue (de T22-r1): `BASE_URL=https://inercia-habitos.vercel.app npx playwright test e2e/history.spec.ts -g "Cache-Control|404"` (el 404 reescrito por el proxy y `private, no-store` en Vercel).

## Fase 8: el bot hace todo lo de la web (pedido por el humano el 2026-11-28)
> «Vamos a añadirle funciones al bot para poder hacerlo desde Telegram todo.» Paridad con la web: ver los hábitos con sus estadísticas, marcar cualquier día del historial, crear, renombrar, borrar y cargar los datos de ejemplo.

**Diseño (fijado por el Orquestador):**
- **Mismo modelo de seguridad que T17:** solo RPC `security definer` estrechas para `anon` que exigen `p_secret` y actúan sobre el usuario del vínculo (`chat_id` → `user_id`). Nada de `service_role`. Cada RPC comprueba que el hábito es del usuario vinculado.
- **Las estadísticas se calculan en TypeScript** con las mismas funciones puras que la web (`src/lib/streak.ts`, `src/lib/dates.ts`): la RPC devuelve los días marcados y el «hoy» del vínculo.
- **Conversación con estado** para lo que necesita texto libre (el nombre de un hábito nuevo o renombrado): una fila por chat en `private.telegram_pending` (acción, hábito, nombre, caduca a los 10 minutos). Cualquier comando la cancela; `/cancelar` también.
- **El límite de 50 también por el bot:** el trigger de T24 no cuenta cuando `auth.uid()` es null (como en estas RPC), así que la RPC de crear comprueba el límite ella misma, con el mismo advisory lock por usuario.
- **Las mismas reglas que la web:** nombre de 1 a 60 caracteres sin espacios sobrantes y único por usuario (sin distinguir mayúsculas), colores de la paleta, días desde el 2000-01-01 hasta el «hoy» del vínculo.
- **Texto plano** (sin `parse_mode`) y `callback_data` de 64 bytes como máximo.

- [x] **T26: Migración del bot completo (SQL en dos fases):** `private.telegram_pending` y las RPC para `anon` con `p_secret`:
  - `telegram_habits(p_secret, p_chat_id)` → los hábitos del vínculo (`habit_id`, `name`, `color`, `days date[]` con todos sus días marcados) y `today`;
  - `telegram_set_day(p_secret, p_chat_id, p_habit_id, p_day, p_done)` → 'ok' | 'not_linked' | 'not_found' | 'out_of_range' (idempotente);
  - `telegram_start_create(p_secret, p_chat_id, p_name)` → guarda la acción pendiente → 'ok' | 'not_linked' | 'invalid' | 'duplicate' | 'limit';
  - `telegram_create_habit(p_secret, p_chat_id, p_color)` → crea con el nombre pendiente → 'ok' | 'not_linked' | 'no_pending' | 'invalid' | 'duplicate' | 'limit';
  - `telegram_start_rename(p_secret, p_chat_id, p_habit_id)` → 'ok' | 'not_linked' | 'not_found';
  - `telegram_pending_action(p_secret, p_chat_id)` → la acción pendiente vigente (o ninguna), para encaminar el texto libre;
  - `telegram_rename_habit(p_secret, p_chat_id, p_name)` → 'ok' | 'not_linked' | 'no_pending' | 'not_found' | 'invalid' | 'duplicate';
  - `telegram_cancel(p_secret, p_chat_id)`;
  - `telegram_delete_habit(p_secret, p_chat_id, p_habit_id)` → 'ok' | 'not_linked' | 'not_found';
  - `telegram_load_sample(p_secret, p_chat_id)` → 'ok' | 'not_linked' | 'not_empty'. Reutiliza la lógica de `load_sample_data` sin duplicarla: se extrae a una función privada que reciben las dos.
  - Al desvincular o volver a vincular, se borra la acción pendiente del chat.
  - Fase A en PGlite: aislamiento (nada sobre hábitos de otro usuario ni sin vínculo), secreto obligatorio, límite de 50 también con inserts simultáneos, unicidad y validación del nombre, rango de días, caducidad de lo pendiente, idempotencia y mutaciones. Fase B contra el alojado tras el `db push` con el OK del humano.
- [x] **T27: El bot ve y marca todo (la aceptación va primero, con el simulador):**
  - `/habitos`: un mensaje con cada hábito y sus estadísticas («Racha actual», «Mejor racha», «Últimos 30 días») y un botón por hábito que abre su menú. Sin hábitos: el texto de la web y un botón «Cargar datos de ejemplo».
  - Menú del hábito (edita el mensaje): el nombre, sus estadísticas y los botones «📅 Historial», «✏️ Renombrar», «🗑️ Borrar» y «⬅️ Volver».
  - Historial: calendario mensual en el teclado en línea (fila de navegación «‹» / «Noviembre de 2026» / «›», fila L M X J V S D, un botón por día). Pulsar un día pasado o de hoy lo marca o desmarca y edita el mensaje; los días marcados se distinguen a simple vista; los futuros y los huecos no hacen nada. Navegación entre 2000-01 y el mes de hoy del vínculo.
  - Borrar: confirmación «¿Borrar «<nombre>» y todo su historial?» con «Sí, borrar» y «Cancelar».
  - `/hoy` sigue igual. Lo marcado en el bot se ve en la web al recargar, y al revés.
  - Heredado de T26-r1 (S-1): cualquier error de una RPC (p. ej. un 23503 si el hábito se borra en medio) → el bot responde con un mensaje genérico en español y el webhook sigue devolviendo 200; nunca el error crudo.
- [x] **T28: El bot crea y renombra (la aceptación va primero):**
  - `/nuevo <nombre>` (o `/nuevo` a secas → pide el nombre): valida el nombre como la web y ofrece la paleta (🔴 🟠 🟡 🟢 🔵 🟣); al elegir el color, crea el hábito y lo confirma. Mensajes en español para el duplicado, el límite («Has llegado al máximo de 50 hábitos.») y el nombre no válido.
  - «✏️ Renombrar» → «Escribe el nuevo nombre de «<nombre>».»; el siguiente texto lo renombra (mismas validaciones).
  - `/ejemplo`: carga los datos de ejemplo si la cuenta está vacía.
  - Heredado de T26-r1: S-2 cualquier comando cancela lo pendiente (`telegram_cancel`) antes de ejecutarse, para que un texto posterior no renombre un hábito de una acción anterior; S-3 el bot hace `trim()` del nombre antes de mandarlo (la BD solo quita espacios con `btrim`).
  - `/cancelar` y `/ayuda` (con la lista completa de comandos). El Orquestador actualiza los comandos del bot (`setMyCommands`) con el OK del humano.
- [x] **T29: Puesta en producción y documentación del bot completo:** (prueba real del humano hecha el 2026-11-28: el calendario se ve bien en su móvil) el `db push` (OK del humano), el despliegue, la prueba contra producción, `setMyCommands` y la sección del bot del README; en la prueba real, comprobar que «✅18» y «(27)» caben sin recortarse en las 7 columnas del calendario (de T27-r2; si no, una forma más corta que conserve el número, p. ej. «18✓») (los avisos de `db advisors` pasan de 8 a 18: 15 RPC del bot para anon, 2 para authenticated y leaked password).

## Fase 9: revisión final de la documentación (pedido por el humano el 2026-11-28)
> «Que todo en los archivos esté explicado con todo lujo de detalles» antes de entregar.

- [x] **T30: Revisión final de toda la documentación** (autor: el Orquestador; revisa Testing en el modo 2). README.md, SPEC.md, CLAUDE.md, los dos agentes, tasks/ (plan, todo y la auditoría de T24), el índice de docs/revisiones y .env.example: veraces frente al código, las migraciones y el historial, completos, sin contradicciones ni enlaces rotos, y sin secretos (D-04; tampoco la contraseña de la cuenta privada de evaluación). Sin pasar la suite E2E ni escribir en la demo, porque crearía cuentas justo antes de entregar. `npm run check` sí.

## Fase 10: «Inercia», identidad propia y experiencia espectacular (pedido por el humano el 2026-11-29)
> El humano encontró en Play Store otra app de hábitos con el mismo nombre de trabajo que esta. Para que nadie piense en un plagio, la app se renombra a **Inercia** («Lo difícil es empezar. Después, todo empuja.») con identidad propia, y se remata el estilo con las skills *impeccable* y *emil-design-eng*: animaciones, transiciones, scrollytelling y 3D. Decisiones del humano: el cambio de nombre llega a **todo**, también a los documentos del historial (docs/revisiones, tasks); 3D real con **three.js + React Three Fiber solo en la portada** (carga diferida, imagen de respaldo y respeto a «movimiento reducido»); la app (/app) se queda ligera, con animaciones CSS.

**Concepto:** cada día cumplido añade impulso; la racha es velocidad. Los días seguidos dejan de ser «eslabones de una cadena» y pasan a ser un **tramo de impulso**. El 3D de la portada es una esfera que rueda y acelera sobre una pista hecha de días, y el scroll la empuja mientras cuenta la app.

- [x] **T31: Dirección de identidad (Orquestador con *impeccable*):** (hecha el 2026-11-29: PRODUCT.md en la raíz; el humano eligió en la página de decisión de *impeccable* el mundo **Velódromo** —pista peraltada de lamas de madera, líneas de pista azul, negra y roja, marcador de vueltas—; el contrato de dirección vive en `.impeccable/surfaces/` (local) y se resume en SPEC; DESIGN.md lo escribe el documentador de *impeccable* al terminar T34) PRODUCT.md y DESIGN.md con el nombre, el tono, la paleta, la tipografía, el lenguaje de movimiento (*emil-design-eng*) y el guion del scrollytelling de la portada. Sin código.
- [x] **T32: Renombrado completo a «Inercia»:** textos de la UI, metadatos, PWA (nombre del manifest; el glifo y los iconos nuevos pasan a T33 por arbitraje de T32-r1 F-1, porque el glifo es parte de la identidad), mensajes del bot, E2E (Testing), README, SPEC, guías de los agentes y todos los documentos de tasks/ y docs/revisiones/. Credenciales de la demo y de la cuenta de evaluación sin el nombre viejo.
- [x] **T33: La app con la identidad nueva (la aceptación va primero):** Incluye el **glifo nuevo de Inercia** (heredado de T32-r1 F-1): el mismo dibujo en `BrandGlyph`, `icon.svg` y `app-icon.tsx`, que no sea un eslabón, `aria-hidden`, y `pwa.spec.ts` en verde (tamaños, maskable y área segura). tarjeta, calendario, estadísticas, auth y estados vacíos con la paleta, la tipografía y el movimiento de la dirección Velódromo; microinteracciones (*emil-design-eng*; las transiciones entre vistas se descartan por arbitraje de T33-r1: la especificación no las fija y añadirían riesgo), siempre con `prefers-reduced-motion`.
  - **Especificación del Orquestador** (mundo Velódromo elegido por el humano; superficie Operate: el mundo solo aporta tipografía, paleta, densidad y un gesto propio; la navegación y los controles siguen siendo los estándar de la web):
    - **Tipografía** (con `next/font/google`, autoalojada): títulos, marca y cifras en **Big Shoulders Display** (condensada de rotulación, la de los marcadores de vueltas), con cifras tabulares; lectura y controles en **Archivo** (grotesco de ancho variable). Sustituyen a Bricolage Grotesque e Instrument Sans.
    - **Paleta cerrada, sin degradados** (tokens en `@theme` de `globals.css`):
      - `--color-tiza #F7F3EA`: el fondo de la app.
      - `--color-lama #E6CFA4`, con la veta en `#D9BC8A`: las lamas sin marcar y las superficies de madera.
      - `--color-pista-azul #1D4ED8`: la banda côte d'azur.
      - `--color-tinta #111111`: la línea negra de medida, el texto y las placas del marcador.
      - `--color-esprinter #D62828`: la línea roja de esprínter, reservada **solo para hoy**.
      - Los 6 colores de hábito no cambian (son datos del producto); el `theme_color` de la PWA pasa a `#111111`.
    - **Carcasa:** la cabecera de /app es una placa de marcador en tinta, con la marca en blanco y el email y «Cerrar sesión» legibles. Debajo, como firma, una franja de líneas de pista: azul, negra, azul de stayers y roja, de 2 a 4 px cada una. La selección de texto, el caret, el anillo de foco y la barra de desplazamiento se tiñen con la paleta.
    - **Gesto propio, el «tramo de impulso»:**
      - Los botones de día son lamas rectangulares de esquinas cortas.
      - Un día marcado se rellena con el color del hábito y los días seguidos se funden en un único tramo (la banda continua que ya existe).
      - «Hoy» lleva siempre la línea roja de esprínter debajo, marcado o no.
      - En el historial, los días son lamas y hoy lleva la misma línea.
    - **Cifras:** la racha actual en numerales condensados grandes dentro de la tarjeta, con «Mejor racha» y «Últimos 30 días» como pizarras pequeñas. No es la plantilla de «métrica gigante con etiqueta pequeña»: las tres forman una fila de marcador, alineada y con la misma línea base.
    - **Textos con la voz de impulso** (los E2E de Testing los fijan antes): «Empieza tu cadena» → «Dale el primer empujón»; «Marca hoy para empezar tu cadena» → «Marca hoy y coge impulso». «Marca hoy para llegar a N días» se queda.
    - **Glifo nuevo de Inercia** (de T32-r1 F-1): una esfera sobre tres líneas de pista peraltadas (azul, negra y roja), dibujada en SVG propio. Es el mismo dibujo en `BrandGlyph`, `icon.svg` y `app-icon.tsx` (iconos 192/512/maskable y apple con el fondo en tinta). No puede ser un eslabón ni una cadena.
    - **Movimiento (*emil-design-eng*):**
      - Pulsar: `scale(0.97)` con 160 ms de ease-out en todo lo pulsable.
      - Marcar un día: el relleno entra de izquierda a derecha con `clip-path: inset()` en 200 ms de ease-out. Si une dos tramos, el conector crece desde el lado del día ya marcado con `transform: scaleX` en 180 ms.
      - Marcar hoy: la línea de esprínter se recorre de una vez (`scaleX` de 0 a 1) en 240 ms. Es el golpe de impulso, el único momento con firma.
      - Cambio de racha: la cifra sube con `translateY` y opacidad en 220 ms, con cifras tabulares para que no salte.
      - Borrar un hábito: opacidad y `scale(0.98)` en 160 ms antes de quitarlo; nunca se anima la altura.
      - Sin animación de entrada al cargar /app (se abre muchas veces al día). Solo los datos de ejemplo recién cargados entran con un escalonado de 40 ms (opacidad y `translateY` de 6 px).
      - Todo con transiciones CSS interrumpibles. Los hovers, solo con `(hover: hover)`. Con `prefers-reduced-motion`, nada se desplaza ni escala: como mucho, opacidad.
    - **Sin cambiar comportamiento:** los nombres accesibles, los textos exactos de los E2E vigentes (salvo los dos de la voz) y los criterios D-10, D-11 y D-12 se mantienen. Auth y los dos 404 adoptan la misma tipografía, paleta y carcasa.
- [x] **T34: Portada con scrollytelling y 3D (la aceptación va primero):** three.js + React Three Fiber cargados de forma diferida solo en `/`; imagen estática de respaldo sin WebGL o con movimiento reducido; el contenido y el CTA de la demo accesibles sin JavaScript del 3D; Lighthouse de rendimiento y accesibilidad sin regresiones graves.
  - **Especificación del Orquestador** (superficie Persuade; contrato de dirección en `.impeccable/surfaces/src-app-page-tsx.md`):
    - **Dependencias aprobadas por el humano:** `three` y `@react-three/fiber` (y `@types/three` en desarrollo). Ninguna más: nada de drei ni de librerías de scroll. El scroll se lee con el scroll nativo, IntersectionObserver y, donde baste, CSS scroll-driven animations.
    - **Recorrido de 7 escenas**, cada una una `<section>` con su `h2`, legible y completa sin JavaScript ni 3D:
      1. **Salida:** h1 «Inercia», el lema, «Probar con la cuenta demo» (la placa de salida, el botón principal), «Entrar» y «Crear cuenta».
      2. **Cada día es una lama.**
      3. **La racha es velocidad:** aquí vive la vista previa de la tarjeta (`ProductPreview`, con sus datos de ejemplo rotulados como tales).
      4. **Fallar frena, no borra.**
      5. **También desde Telegram:** un chat del bot en HTML con el calendario de botones, rotulado como ejemplo («Así se ve en Telegram»).
      6. **Hecha por un relevo de agentes:** tres calles, Orquestador, Develop y Testing, con un enlace al repo de GitHub.
      7. **Meta:** «Probar con la cuenta demo» otra vez.

      Textos con la voz de PRODUCT.md, breves; no se inventa ninguna cifra (las de la vista previa son de ejemplo y lo dicen).
    - **3D (la firma):**
      - Una pista de velódromo peraltada, ovalada, hecha de lamas de madera (instancias, una malla por material), con las líneas pintadas: banda azul, negra de medida, roja de esprínter y azul de stayers.
      - Una esfera que rueda por la pista. El scroll de las escenas 1 a 4 la empuja: velocidad y posición dependen del progreso.
      - En la escena 2, las lamas se encienden una a una.
      - En la escena 4, un hueco de lamas apagadas hace que la esfera frene sin pararse.
      - Un marcador en el DOM (no en el canvas), con numerales Big Shoulders, cuenta las vueltas o los días a medida que avanza.
      - Cámara sobre el peralte. Paleta cerrada de T33, sin degradados ni neón.
    - **Carga y respaldo:**
      - El canvas se carga con `next/dynamic` y `ssr: false`, solo en `/`, después del primer pintado. El h1 y el CTA son HTML y son el LCP.
      - Mientras carga, o sin WebGL, o con `prefers-reduced-motion: reduce`, se ve una ilustración estática SVG de la pista (autoría propia, `aria-hidden`), y con movimiento reducido no hay canvas.
      - El canvas es `aria-hidden`.
      - `dpr` limitado a 1,5. El render se pausa cuando el canvas sale de la pantalla (`frameloop` bajo demanda o con un IntersectionObserver).
      - Ni three ni R3F en el JS de `/app`, `/login` ni `/registro`.
    - **Movimiento del DOM:** las escenas no repiten la misma entrada. Hay un único momento con firma, el empuje de la esfera; el resto entra con la curva `--ease-out` y sin desplazamientos grandes. Con movimiento reducido, nada se mueve.
    - **Calidad:** axe sin serious ni critical; teclado completo; 375 px sin scroll horizontal y objetivos de 44×44; sin errores en la consola; la portada sigue siendo útil con el 3D desactivado.
    - **Al terminar (contrato FINISH de *impeccable*), aplazado hasta después de T36 para que la revisión y DESIGN.md recojan la paleta definitiva:** revisión del *impeccable-finish-reviewer* con capturas de escritorio y de móvil, y después DESIGN.md con el *impeccable-documenter*.
- [x] **T36: Paleta armonizada «Azul noche» (pedido por el humano el 2026-11-29: «necesito armonía en los colores y buen contraste»).** El humano eligió la paleta B entre tres propuestas que se le enseñaron aplicadas a la interfaz (`.impeccable/paletas.html`, local). Sustituye los colores de T33 y T34 sin cambiar nada más:
  - **Base:**
    - `tiza #F7F4EE`;
    - `lama #E8DCC6` y `veta #D6C4A4`;
    - `tinta #16202E` (azul noche: texto, cabecera, pizarras y botón principal, con el texto en tiza);
    - `pista-azul #2E5BA8`;
    - `esprinter #C2452E` (solo «hoy»);
    - texto secundario `#4F5866` y, sobre la tinta, `#C9D2DE`.
  - **Franja de pista:** `#2E5BA8`, tinta, azul de stayers `#8FA7CF` y `#C2452E`.
  - **Colores de hábito:** los identificadores de la base de datos no cambian; cambian el tono y el nombre visible. Todos llevan texto blanco con contraste ≥ 4,5:1 y comparten luminosidad: red → «Granate» `#9E3241`, orange → «Teja» `#B0442F`, amber → «Mostaza» `#8C6414`, green → «Pino» `#3E7050`, blue → «Azul» `#2E5BA8`, violet → «Índigo» `#5B4A9A`.
  - **Se aplica en todas partes:** la app, la portada, el velódromo 3D y su ilustración (las lamas encendidas con el azul del hábito de ejemplo y distintas de la banda), los iconos y `theme_color` (= la tinta nueva), la selección, el caret y el foco.
  - **Aceptación:** los E2E de identidad con la paleta nueva; axe sin serious ni critical; ningún texto por debajo de 4,5:1 (3:1 en grande); el rojo de esprínter, solo para hoy.
- [x] **T37: Remate de la revisión final de diseño (FINISH de *impeccable*).**
  - **Origen:** el revisor independiente *impeccable-finish-reviewer* devolvió «fix» con 8 correcciones materiales, después de que Testing rehiciera las 54 capturas desde un build nuevo.
  - **Triaje del Orquestador:**
    1. **Hueco visible en la escena 4.** Las lamas del hueco (`GAP`) desaparecen o se hunden y quedan en tinta translúcida; la esfera frena encima y el marcador se detiene. Igual en el 3D y en la ilustración: el hueco se tiene que señalar sin leer el texto.
    2. **Madera de verdad, sin recursos externos.**
       - Veta y barniz procedurales: textura generada en código para el 3D y un `<pattern>` o filtro SVG para la ilustración.
       - La misma madera, en bandas de lamas, en las superficies grandes de lama: el relevo, el panel de Telegram y la franja de meta.
       - El texto encima sigue en ≥ 4,5:1.
       - No se descargan fotos ni texturas: si se usara un recurso, su procedencia tendría que quedar registrada.
    3. **El marcador dice la verdad.**
       - Cuenta **vueltas** («cada escena es una vuelta»), de 0 a 4, con la etiqueta «vuelta»/«vueltas», en vez de unos días que contradicen a la tarjeta de ejemplo.
       - Con movimiento reducido el valor también se actualiza con el scroll, sin animación.
    4. **El texto y la tarjeta no chocan con el marcador.**
       - La placa va por encima de la capa de contenido.
       - En móvil, la placa es más pequeña y los títulos le dejan sitio; la tarjeta pegajosa de la escena 3 queda por debajo de la placa a cualquier ancho.
       - En pantallas estrechas, la cámara de la escena 4 no mete la pista bajo el párrafo.
    5. **La acción principal como placa de salida:** «Probar con la cuenta demo» como placa en Big Shoulders, más alta, sobre una línea de salida pintada (también a 390 px).
    6. **El rojo de esprínter, solo de hoy:** la calle «Testing» del relevo pasa a stayers. Arbitraje: la franja de pista de la cabecera conserva su línea roja, porque es una marca de pista (la misma familia que la línea pintada de la pista y la franja de meta, que el revisor acepta) y la fija la identidad de T33.
    7. **El color de error en la paleta:** el token `aviso #9E3241` sustituye todos los `red-700`/`red-800` (≥ 4,5:1 sobre blanco y sobre tiza).
    8. **Teja frente al rojo de hoy:** no se toca la paleta que eligió el humano; un filo de tiza de 2 px separa la línea de hoy del relleno.
- [x] **T38: Última ronda de diseño y portada sin la escena de los agentes** (pedido por el humano el 2026-11-30, después de ver la portada en local: «haz una ronda más y ya publicamos»; «quitaría de la landing lo de los agentes, no pinta nada ahí, y el enlace al repo»).
  - **Fuera la escena 6** («Hecha por un relevo de agentes», con el enlace al repo): la portada pasa a 6 escenas. El proceso con agentes se queda en el README y en el repo, que es donde lo leen los evaluadores.
  - **El hueco** (puntuación «a medias» del revisor y regresión R1):
    - Pasa a ser un agujero oscuro de la paleta: tinta `#16202E` al 85-100 %, con el canto de las dos lamas cortadas en veta. Sin el gris `#929598`.
    - No se ve en la primera pantalla: las lamas del hueco siguen en su sitio hasta que el recorrido llega a la escena 4 (≈ 0,6) y entonces caen o desaparecen.
    - En la ilustración estática, la pista intacta.
  - **Madera de las superficies grandes:** lamas de 56 px que se puedan contar, alternando lama `#E8DCC6` y veta `#D6C4A4` como en la pista, con una junta de 1 px y 2-3 trazos de veta suaves por lama. El texto encima, ≥ 4,5:1.
  - **El marcador no tapa nada:**
    - por debajo de `sm`, los títulos y párrafos de las escenas con escenario dejan sitio a la placa (`pr` del ancho de la placa);
    - en `lg`, la columna de la tarjeta de la escena 3 termina al menos 16 px antes de la placa.
  - **Línea de salida de verdad:** a 390 px cruza de lado a lado como una banda; en `lg` se alarga mucho más allá del grupo de botones y queda detrás del tercio inferior de la placa, que se apoya sobre ella.
- [x] **T35: Infraestructura con el nombre nuevo:** repo `19Jvb/inercia` (GitHub redirige el viejo), dominio de Vercel con el nombre nuevo, `site_url` y URLs de Supabase, bot nuevo de Telegram (el humano lo crea con @BotFather), despliegue, E2E contra producción, capturas nuevas y limpieza de la demo (T15a otra vez).

- [x] **T39: El 3D arranca casi al instante al hacer scroll** (pedido por el humano el 2026-11-30: «entro, hago scroll y al principio no anda»).
  - **Causa:** desde T34-r2 el chunk de three/R3F no se pide hasta los 2,5 s (en idle) o el primer scroll. Si se hace scroll antes, la descarga y la evaluación empiezan en ese momento y la esfera tarda en ponerse a rodar.
  - **Cambio:**
    - Separar la descarga de la evaluación. El chunk se descarga en segundo plano en cuanto la página está asentada (prefetch o preload con baja prioridad, o `import()` sin montar, lo que decida Develop), pero three no se evalúa ni monta hasta los 2,5 s en idle o hasta el primer scroll.
    - Al hacer scroll, el montaje no espera a la red.
    - La transición desde la ilustración estática sigue sin salto, porque la escena arranca en la posición del scroll.
  - **Aceptación:**
    - Con la red simulada lenta (p. ej. Fast 3G), al hacer scroll a los 0,5 s el canvas aparece mucho antes que hoy (fija Testing el umbral midiendo la base).
    - Lighthouse móvil sin regresión frente a T38, medido alternando en la misma tanda.
    - Siguen en verde los E2E de carga diferida de T34: sin canvas en el HTML inicial, ilustración mientras carga, sin three en /login, /registro ni /app, y nada con «movimiento reducido» ni sin WebGL.

## Fase 11: series, progresión y hábitos con más detalle (pedido por el humano el 2026-12-12)
> «Algo que me permita apuntar los ejercicios y las repeticiones y peso con el que entrenas en las máquinas.» Después: «gráfica de progresión y récords, más detalle de información de los hábitos y descripciones (…) más profesional, accesible y utilizable, y Lighthouse al 100».
>
> Se pasó por un consejo de 5 asesores con revisión cruzada: ganó **solo gimnasio, mínimo**, frente a unos «registros con medidas» generales (un solo caso real; las series ejercicio × reps × kg no caben en «un valor por día»). Se generaliza solo cuando otro hábito lo pida de verdad. Brief de impeccable (`shape`) aprobado por el humano el 2026-12-12. Decisiones del humano: series **independientes** del día marcado; **web y bot**; progresión y récords por ejercicio; constancia de cualquier hábito; descripción; ficha de cifras; **objetivo semanal**; Lighthouse 100 en las 4 categorías, en móvil, en todas las páginas.

**Diseño (fijado por el Orquestador sobre el brief aprobado):**
- **Series en una tabla aparte `public.workout_sets`, una fila por serie** (SPEC §7). `check_ins` no se toca: marcar sigue siendo un toque y apuntar series es opcional.
  - **Independientes del día marcado:** apuntar no marca el día, desmarcar no borra series. Borrar el hábito borra sus series (`on delete cascade`).
  - **Solo hoy:** se apuntan en el «hoy» del usuario (web: `userToday`; bot: la zona horaria del vínculo); los días pasados se ven, no se editan. La política de insert acepta el mismo rango que `check_ins`.
  - **Sin update**, como `check_ins`: una serie mal apuntada se borra y se vuelve a apuntar.
  - **El ejercicio es texto libre** (1-60, sin espacios sobrantes), agrupado y comparado **sin distinguir mayúsculas** (`lower(exercise)`), mostrado con la grafía más reciente. Autocompletado nativo (`<datalist>`) con los ya usados en ese hábito. Sin catálogo.
  - **kg con hasta 2 decimales** (coma o punto; arbitraje T42: sin paso fijo) y **0 permitido** (peso corporal). Solo kg.
  - **Límite:** 100 series por hábito y día, en la BD con un trigger y el advisory lock por usuario de T24. Las RPC del bot lo comprueban ellas mismas (el trigger no cuenta sin `auth.uid()`, como en T26).
- **Récords por ejercicio** (funciones puras en `src/lib`, con tests): peso máximo (con sus reps), **1RM estimado** con Epley `kg × (1 + reps/30)` (con 1 rep = kg; solo series de 1 a 12 reps), más volumen en una sesión (Σ kg × reps del día) y más repeticiones en una serie. Con 0 kg solo cuentan las repeticiones. Cada récord con su fecha.
- **Progresión por ejercicio:** el peso de la mejor serie de cada sesión (día) en los últimos 12 meses.
- **Objetivo semanal `weekly_target` 1-7, por defecto 7.** Con 7 todo funciona exactamente como hoy (racha en días). Con menos de 7:
  - la semana va de lunes a domingo en el «hoy» del usuario;
  - la **racha cuenta semanas seguidas cumplidas** (≥ objetivo días marcados); la semana en curso suma si ya se cumplió y, si no, no rompe la racha mientras aún pueda cumplirse (la misma idea que «si hoy no está marcado, la racha de ayer sigue viva»); la mejor racha también en semanas;
  - la pizarra «Últimos 30 días» pasa a «Esta semana N/objetivo»;
  - el mismo cálculo en la web y en el bot (las mismas funciones puras).
- **Descripción** opcional de 0 a 280 caracteres, sin espacios sobrantes (vacía = `null`).
- **Ficha de cifras:** «Desde» (la fecha más antigua entre la creación y el primer día marcado: los datos de ejemplo marcan días anteriores a la creación), días cumplidos en total, % desde el inicio y la mejor racha con sus fechas.
- **Constancia** (cualquier hábito): % cumplido de cada uno de los últimos 12 meses y % por día de la semana (L-D) en los últimos 12 meses.
- **Visual (brief aprobado):** mundo Velódromo de DESIGN.md, sin rediseño y **sin dependencias nuevas** (SVG propio). Línea de 2px en el tono del hábito con puntos cuadrados de esquina de lama; el récord con placa de marcador (tinta + cifra tiza); récords en pizarras de tinta; constancia en lamas verticales. **Nunca el rojo de esprínter** fuera de «hoy». Cada gráfica con `role="img"` y un resumen en texto, más «Ver datos» (`<details>` nativo) con la tabla. «Nuevo récord» como `role="status"` con fundido < 200ms, sin ceremonia (The Un Solo Golpe Rule).
- **Orden del historial del hábito:** cabecera (nombre, descripción, editar) → racha u objetivo → calendario → series de hoy (plegadas, «Apuntar series», mientras el hábito no tenga ninguna) → progresión y récords (solo con series) → ficha → constancia. Todo a 390px sin scroll horizontal y con objetivos de 44px.
- **Fuera de alcance:** catálogo de ejercicios, series en días pasados, datos de ejemplo con series, unidades distintas de kg, rediseño de la portada.

- [x] **T40: Migración de la fase 11 (SQL en dos fases):** (aplicada el 2026-12-13 con el OK del humano; APROBADO en la r3, ver docs/revisiones/T40-r3.md)
  - `public.workout_sets` (SPEC §7) con sus checks, índice `(habit_id, lower(exercise), day desc)` (arbitraje r1: sirve al `on delete cascade` y a todas las consultas, que van por un hábito), RLS (select, insert y delete propios; **sin update**) y grants explícitos; el insert exige que el hábito sea del usuario y el día en el rango de `check_ins`. Trigger `private.workout_sets_limit` (100 por hábito y día, advisory lock por usuario).
  - `habits.description text null` (check 1-280 y sin espacios sobrantes) y `habits.weekly_target smallint not null default 7` (check 1-7). El grant de update pasa a `(name, color, description, weekly_target)`. Los hábitos existentes quedan con 7 y sin descripción: nada cambia para ellos.
  - RPC del bot para `anon` con `p_secret`, sobre el usuario del vínculo:
    - `telegram_habits` devuelve también `description` y `weekly_target`;
    - `telegram_set_weekly_target(p_secret, p_chat_id, p_habit_id, p_target)` → 'ok' | 'not_linked' | 'not_found' | 'invalid';
    - descripción por texto libre con `private.telegram_pending` (nueva acción `'describe'`): `telegram_start_describe(p_secret, p_chat_id, p_habit_id)` y `telegram_describe_habit(p_secret, p_chat_id, p_text)` (texto «-» = borrar) → 'ok' | 'not_linked' | 'no_pending' | 'not_found' | 'invalid';
    - series con lo pendiente (nueva acción `'sets'`, que **se renueva** con cada serie para mandar varias líneas seguidas): `telegram_start_sets(p_secret, p_chat_id, p_habit_id)`, `telegram_add_sets(p_secret, p_chat_id, p_exercise, p_sets 1-20, p_reps, p_kg)` → 'ok' | 'not_linked' | 'no_pending' | 'not_found' | 'invalid' | 'limit', `telegram_undo_set(p_secret, p_chat_id, p_set_id)` → borra esa serie solo si es de hoy y del hábito pendiente, **idempotente** (arbitraje r1: un doble toque no borra dos) → 'ok' | 'not_linked' | 'no_pending' | 'not_found', y `telegram_exercise_log(p_secret, p_chat_id, p_exercise)` → todas las series de ese ejercicio en el hábito pendiente, con su `id` (el bot calcula hoy, «la última vez» y los récords con las funciones puras).
  - Al desvincular o volver a vincular se borra lo pendiente (como ya pasa).
  - Fase A en PGlite: aislamiento (nada sobre series ni hábitos de otro usuario, ni sin vínculo), secreto obligatorio, checks (reps, kg, ejercicio, descripción, objetivo), sin update de series, grant de update de hábitos exacto, cascada al borrar el hábito, desmarcar no borra series, límite de 100 también con inserts simultáneos y por el bot, rango de días, caducidad y renovación de lo pendiente. Fase B contra el alojado tras el `db push` con el OK del humano.
- [x] **T41: El hábito en la web: descripción, objetivo semanal, ficha y constancia (la aceptación va primero):** (APROBADO en la r1, ver docs/revisiones/T41-r1.md)
  - Crear y editar con «Descripción (opcional)» (contador de 280) y «Objetivo» («Todos los días» o «N días por semana», 1-6); misma validación en cliente y servidor (zod). En el historial, «Editar» abre la edición de nombre, color, descripción y objetivo.
  - Tarjeta: la descripción en 2 líneas como mucho; con objetivo < 7, «N de M esta semana» y la racha en semanas («3 semanas»). Las lamas de los 7 días y marcar no cambian.
  - Historial: la descripción completa, la pizarra según el objetivo, la ficha de cifras y la constancia (12 meses y L-D), con su resumen en texto y «Ver datos».
  - Funciones puras con tests: racha semanal (con la semana en curso, cambios de año y de horario), constancia, ficha. Las rachas diarias actuales siguen pasando sus tests sin tocarlos.
- [x] **T42: Series, progresión y récords en la web (la aceptación va primero):** (APROBADO en la r1, ver docs/revisiones/T42-r1.md) en el historial del hábito:
  - «Series de hoy»: «Ejercicio» (autocompletado), «Series» (1 por defecto), «Repeticiones», «Kg» y «Apuntar»; lista de hoy agrupada por ejercicio («Press banca · 3 × 8 · 60 kg»), «Borrar serie …» por serie y «Repetir la última»; por ejercicio, «La última vez» con su fecha. Errores en español, también el del límite.
  - «Progresión»: selector de ejercicio y la gráfica de los últimos 12 meses (una sesión sola = un punto sin línea), con resumen y «Ver datos».
  - «Récords»: las 4 pizarras con fecha; al apuntar una serie que bate un récord, «Nuevo récord: …» en `role="status"`.
- [x] **T43: El bot con todo lo nuevo (la aceptación va primero, con el simulador):** (APROBADO en la r3 tras el db push de telegram_pending_habit con el OK del humano, ver docs/revisiones/T43-r3.md)
  - **Arbitraje r1 (BLOQUEO de Develop, fallo del diseño de T40):** el bot no sabía de qué hábito es lo pendiente mientras se escribe texto libre. Opción A: migración nueva con `telegram_pending_habit(p_secret, p_chat_id) returns uuid` (solo lectura, no cambia ninguna RPC), en dos fases; el `db push` espera el OK del humano. «↩️ Deshacer la última» lleva `u:<setId>`; «Nuevo récord» como mucho uno por ejercicio.
  - El menú del hábito muestra la descripción y las estadísticas según el objetivo (las mismas funciones que la web), y añade «🏋️ Series», «📝 Descripción» y «🎯 Objetivo» (botones 1-7).
  - Series: «Escribe cada serie en una línea: ejercicio, series x repeticiones y kg. Ejemplo: press banca 4x8 60». Formatos `press banca 4x8 60`, `press banca 8 60` (una serie), `60kg`/`62,5`, varias líneas por mensaje; una línea que no se entiende → ayuda con el ejemplo, sin apuntar esa línea. Tras apuntar: las series de hoy de ese ejercicio, «La última vez», «Nuevo récord» si lo hay, y «↩️ Deshacer la última» / «✅ Terminar».
  - Cualquier comando y `/cancelar` terminan lo pendiente (como en T28). `/ayuda` lo explica. Errores de RPC → mensaje genérico en español y el webhook sigue devolviendo 200.
  - Heredado de T40 (sugerencias de Testing): el parser valida decimales (máx. 2) y rechaza kg negativos antes de llamar a la RPC (`numeric(6,2)` redondea en silencio); «Deshacer la última» usa el `id` de la última fila del log; si el hábito se borra a mitad de `add_sets` (23503), mensaje genérico sin consecuencias; los specs del bot llaman a `telegram_cancel` en su `afterEach`.
- [x] **T44: Más profesional, accesible y usable:** (APROBADO en la r1, ver docs/revisiones/T44-r1.md) **Alcance decidido (2026-12-13, consejo /llm-council por encargo del humano, que dormía):** crítica dual-agent 25/40 y auditoría 14/20 (snapshot en .impeccable/critique/). DENTRO: P1-a objetivo semanal en Ficha y Constancia con una función compartida de «día esperado» (Ficha «Semanas cumplidas N de M», Constancia contra el objetivo, días de la semana como «dónde entrenas», sin «peor día», estado «Semana cumplida»); P1-b récord recalculado al borrar y aviso suave si el peso supera 1,5× el máximo previo (nunca rechazar); P1-c/d reflow a 320 px y texto al 200 % y la cifra de la racha semanal; P2-e mínimo (atajo «Apuntar series», ejercicio precargado, Récords sigue al ejercicio apuntado); P2-f Constancia desde el inicio y la sección de series plegada como botón discreto al final en hábitos sin series; P2-g etiquetas ≥ 12 px. FUERA: reordenar la página, «¿Marcar hoy también?» y activar series por hábito (decisiones del humano), roving tabindex, deshacer series, ejes de la gráfica, carga de series (T45). heredado de T41-r1 (sugerencias de Testing): S-1 «Desde el inicio» contando solo hasta hoy (un día marcado «mañana» por el margen de UTC+14 lo podría pasar del 100 %); S-3 el comentario de `Chart` («pine track» → `bg-lama`); S-4 cerrar con Escape el desplegable de «Objetivo» no debe cancelar la edición. De T42-r1: S-1 `deleteSet` da éxito aunque no borre nada (una serie que pasó a ser de ayer reaparece sin aviso: debe avisar); S-2 un ejercicio sin sesiones en 365 días no debe enseñar el marco vacío de la gráfica ni «Ver datos». Además: el Orquestador pasa la crítica y la auditoría de impeccable (`critique` + `audit`) por `/app`, el historial, `/login` y `/registro` con lo de T41-T43 ya hecho (WCAG 2.2 AA, teclado, lector de pantalla, uso en el móvil, textos). La lista de arreglos se enseña al humano y, con su OK, va a Develop como criterios (la aceptación primero para lo que cambie la UI).
- [x] **T45: Lighthouse 100 en móvil:** (APROBADO en la r1, ver docs/revisiones/T45-r1.md: rendimiento / 96 · 95, /login y /registro 97 · 96, /app 96 · 96, historial 95 · 95 (94 con 52 semanas de series); accesibilidad, BP y SEO 100 en 63/63. El 100 de rendimiento queda pendiente de la decisión del humano sobre las fuentes web y el eje opsz; opcional: pintar la tabla «Datos de la progresión» solo al abrirla, para el 95 con un año de series) (de T44-r1, S-1: las regiones de «Ver datos» se llaman «Datos por meses» y «Datos por día de la semana»)  (de T42-r1, S-4: `loadSets` carga todo el historial de series en cada visita; medir)  Testing mide la base (Lighthouse móvil simulado, mediana de varias pasadas alternas) en `/`, `/login`, `/registro`, `/app` y el historial, con sesión en las privadas. Objetivo: 100 en rendimiento, accesibilidad, buenas prácticas y SEO en todas. **Riesgo:** la portada rinde hoy 92 (LCP ≈ 3,0s, T39); si el 100 no se alcanza sin quitar el 3D, se para y se pregunta al humano (el 3D no se quita sin su OK).
- [x] **T46: Producción y documentación:** (2026-12-14: publicado eaf4498 con el OK del humano; T46-r2 docs APROBADO; T46-r3 432/432 E2E contra producción y Lighthouse de producción 98-99 de rendimiento y 100 en las otras tres. Limpieza hecha con el OK del humano: 95 cuentas e2e+ y 291 filas caducadas de telegram_pending borradas; demo y evaluación recargadas con los datos de ejemplo del 2026-12-14) (de T43-r3: S-1 afterEach con telegram_cancel en telegram-webhook.spec.ts; S-2 «✅ Terminar» solo debe cancelar lo pendiente de series; S-3 avisar qué líneas se apuntaron si lo pendiente caduca a mitad de un mensaje) (DESIGN.md ya actualizado el 2026-12-14 con impeccable-documenter. Hallazgos para Develop en T46: el rótulo «vuelta/vueltas» de la portada sigue a 11 px en móvil (velodrome-stage.tsx:167) y la flecha «←» de «Volver a tus hábitos» es un carácter, no un icono SVG como el resto) despliegue, E2E contra producción, prueba real del humano (web y bot, en el gimnasio), README con las capturas nuevas, PRODUCT.md (ya no «solo diarios») y DESIGN.md (gráficas y pizarras de récords, con impeccable-documenter), y limpieza de la demo (T15a). Heredado de T40: borrar con el OK del humano las 11 cuentas vacías `e2e+t40b-…` (SQL en T40-r3.md) junto a las demás e2e+, quitar las filas `create` caducadas de `private.telegram_pending` de los chats ficticios de los E2E (SQL en T40-r3.md), y pasar la suite E2E completa contra producción (D-16 quedó N/A en T40 por no usar la demo).

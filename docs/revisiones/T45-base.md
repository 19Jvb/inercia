# T45 · Medición de la base (borrador) · sin veredicto

Tarea: T45: Lighthouse 100 en móvil · Fecha: 2026-12-13 · Mide: testing · Código medido: `ec391e3` (HEAD, árbol limpio)

## Método
- **Build:** `npm run build && npm run start`, un solo servidor en :3000 (HTTP/1.1 y gzip, que es lo que da `next start`).
- **Lighthouse 12.8.2** por la API de Node (`lighthouse(url, { port })`), instalado en una carpeta temporal fuera del repo, como PGlite. Móvil por defecto (simulado: 150 ms de RTT, 1,6 Mbps y CPU ×4), las 4 categorías y Chrome 159 instalado (`--headless=new --enable-unsafe-swiftshader`, las mismas flags que T34 y T39), con **un Chrome nuevo por pasada**.
- **Rondas:** 9, y cada una pasa una vez por las 5 páginas con el orden rotado (pasadas alternas). Son 45 pasadas: 9 por página, 9 en la portada.
- **Páginas privadas:**
  - Cuenta propia `e2e+t45-1797163226116@example.com`, creada con `signUp` y la publishable key.
  - Datos sembrados por la API (RLS): 3 hábitos. «e2e-t45 Gimnasio» tiene descripción, objetivo semanal 3, 26 semanas de días (L-X-V, con huecos) y 12 semanas de series (306: 3 ejercicios × 3 series, con progresión). Los otros dos hábitos tienen 26 semanas de días.
  - Sesión: login por la UI con Playwright y, en cada pasada, cookies `sb-…-auth-token` + `tz` puestas por CDP (`Storage.setCookies`) antes de Lighthouse. Lighthouse no borra cookies (`clearStorageTypes` = file_systems, shader_cache, service_workers, cache_storage). Después de cada pasada se recogen otra vez, por si el proxy renovó el token.
  - Las 18 pasadas privadas acaban en `/app` y `/app/habitos/<id>`, sin redirección a `/login`.
- **Limpieza:** hábitos, días y series borrados al terminar (`habits=0 check_ins=0 workout_sets=0`). La cuenta se queda para T46. Servidores parados, con los puertos 3000, 3001, 3443 y 3444 libres.

## 1. Base: 9 pasadas por página
| Página | Rend. (mediana · mín.) | Accesib. | Buenas prácticas | SEO | FCP | LCP (mediana · máx.) | TBT (mediana · máx.) | CLS | SI |
|---|---|---|---|---|---|---|---|---|---|
| `/` | **94 · 88** | 100 · 100 | 100 · 100 | 100 · 100 | 910 | 2 979 · 2 993 | 121 · 305 | 0 | 910 |
| `/login` | **96 · 95** | 100 · 100 | 100 · 100 | 100 · 100 | 757 | 2 823 · 2 970 | 31 · 61 | 0 | 757 |
| `/registro` | **96 · 94** | 100 · 100 | 100 · 100 | 100 · 100 | 758 | 2 824 · 3 017 | 32 · 63 | 0 | 758 |
| `/app` | **94 · 94** | 100 · 100 | 100 · 100 | 100 · 100 | 756 | 2 978 · 2 999 | 78 · 114 | 0 | 1 075 |
| `/app/habitos/<id>` | **94 · 93** | 100 · 100 | 100 · 100 | 100 · 100 | 905 | 3 127 · 3 161 | 35 · 96 | 0 | 1 312 |

Tiempos en ms. **Accesibilidad, buenas prácticas y SEO dan 100 en las 45 pasadas.** Solo falta rendimiento, y en todas las páginas por lo mismo: el LCP.

### Cuánto necesita el 100
Con las curvas de Lighthouse 12 (`shared/statistics.js`): FCP ≈ 760 ms ya puntúa 1,000. Para que el rendimiento redondee a 100 (≥ 0,995), con TBT ≤ 50 ms y CLS 0, el LCP simulado tiene que quedar en **≤ 1,7-1,8 s**. Un LCP de 2,8 s puntúa 0,83 y uno de 3,0 s, 0,78. Un TBT de 100 ms puntúa 0,982 y resta ≈ 0,5 puntos.

## 2. Por qué el LCP es de 2,8-3,1 s en todas las páginas
**El elemento LCP es siempre texto.** No hay imagen, así que la espera de carga y la carga son 0, y todo el LCP es *render delay*:

| Página | Elemento LCP (9/9 pasadas) | Fases (TTFB · render delay) |
|---|---|---|
| `/` | `<p class="text-halo mt-3 max-w-md text-lg …">` «Crea tus hábitos diarios…» (`src/app/page.tsx:41-44`) | 454 · 2 524 |
| `/login` | botón «Probar con la cuenta demo» | 454 · 2 369 |
| `/registro` | «Crear cuenta» | ≈ 454 · ≈ 2 370 |
| `/app` | `<p class="line-clamp-2 text-sm …">` la descripción del hábito en su tarjeta | 453 · 2 526 |
| historial | `<p class="max-w-prose … whitespace-pre-line">` la descripción | 602 · 2 535 |

**El mecanismo** (`node_modules/@paulirish/trace_engine/models/trace/lantern/metrics/LargestContentfulPaint.js`):
- El LCP simulado de Lantern mete en su grafo **todas las peticiones que empiezan antes del LCP observado**, salvo las imágenes de prioridad baja (`isNotLowPriorityImageNode`, en el grafo optimista y en el pesimista).
- En estas páginas el primer pintado llega después de descargar los scripts: en `/login`, el `load` observado es de 122 ms y el FCP y el LCP, de 131 ms. Así que los chunks de JS, las fuentes y el CSS entran todos en el LCP, aunque el texto se pinte con la fuente de reserva.
- No se arregla moviendo cuándo se pinta: los `<script async>` y los `preload` de fuentes salen en cuanto se lee el `<head>` (16-70 ms), antes de que pueda haber un pintado. **La única palanca son los bytes.**

**Bytes que salen antes del LCP observado** (KB transferidos, mediana de 9):

| Página | Documento | Fuentes | CSS | JS | Otros | **Total** |
|---|---|---|---|---|---|---|
| `/` | 41,1 | 92,0 | 9,6 | 180,2 | 5,7 | **328,7** |
| `/login` | 4,7 | 92,0 | 9,6 | 176,4 | 5,7 | **288,5** |
| `/registro` | 4,7 | 92,0 | 9,6 | 176,4 | 6,6 | **289,4** |
| `/app` | 14,0 | 92,0 | 9,6 | 185,0 | 5,7 | **306,4** |
| historial | 22,1 | 92,0 | 9,6 | 189,5 | 6,6 | **319,8** |

**De dónde salen esos bytes:**
- **Base de Next 16 + React 19, que la app no puede reducir:**
  - `01t2i9pe5vz2-.js` (react-dom, 72 KB gz)
  - `2fuxlcqleg9x-.js` (el router de Next, 47 KB gz)
  - `3mwm…`, `3l5l…`, `turbopack-…`, `1elud…` y `310v…` (≈ 27 KB gz)
  - En total, ≈ 145 KB gz en cada página.
- **zod en el cliente de las páginas públicas: 32 KB gz (110 KB sin comprimir), `3ab3uyocen_sk.js`.**
  - `demo-form.tsx:7`, `(auth)/auth-form.tsx:7` y otros 5 componentes cliente importan de `@/lib/auth` solo la constante `GENERIC_ERROR`. Pero `src/lib/auth.ts:1,7,16` crea esquemas de zod al cargar el módulo (`z.object(…)`, efectos que el bundler no puede eliminar), y por eso zod entero viaja a `/`, `/login` y `/registro`.
  - Lighthouse lo marca en `unused-javascript`: 25 KB sin usar de 32.
  - En `/app` y el historial, zod sí se usa en el cliente (`habit-forms.tsx:242` `NewHabit.safeParse`, `habit-history.tsx:59` y `workout-sets.tsx:101,125`).
- **Fuentes: 92 KB, las dos con `preload`.**
  - Big Shoulders latin, **58 KB, porque lleva el eje `opsz`** (`src/app/layout.tsx:11`, `axes: ["opsz"]`). Sin ese eje ocupa 36 KB.
  - Archivo latin, 35 KB.
- **Documento de la portada: 155 KB sin comprimir y 41 KB gz.**
  - El dibujo del velódromo (`VelodromeArt`) es un `<svg>` de 38 KB, y va dos veces: en el HTML y dentro del payload RSC (`self.__next_f`, 86,5 KB).
  - Esto sube el FCP de la portada a 910 ms, frente a 757 en `/login`, y añade una tarea de parseo del documento de 80-170 ms simulados, que suma TBT.
- **Documento del historial: 141 KB sin comprimir y 21,5 KB gz.**
  - Las 306 series ocupan 37,9 KB sin comprimir y **9,7 KB gz, el 45 % del documento**, con solo 12 semanas de datos.
  - `loadSets` (`src/app/app/habitos/[id]/page.tsx:48-56`) carga todas las series del hábito en cada visita (lo que decía la S-4 de T42), y el tamaño crece en línea con el historial: un año de este ritmo serían ≈ 40 KB gz solo de series.
- **Latencia del servidor en las privadas:**
  - TTFB simulado: 453 ms en `/app` y 602 ms en el historial, frente a 454 ms en las estáticas.
  - El *shell* del historial no sale hasta los ≈ 600 ms observados (las fuentes se piden a los 609 ms), porque antes van en serie el `getUser` del proxy y la comprobación del hábito (`src/proxy.ts:38,54`). Después vienen `getUser` del layout, `loadHabit` y `loadDays`+`loadSets`.
- **Otros 4,8 KB antes del LCP:** `/icon.svg` y `/icons/192.png`, pedidos con prioridad High.

**Qué audits restan** (los mismos en todas las páginas):
- **`largest-contentful-paint`:** 0,74-0,82.
- **`total-blocking-time`:**
  - En la portada: 0,97 de mediana y 8 de 9 pasadas por debajo de 1.
  - En `/app`: 0,99.
- **Diagnósticos sin peso:**
  - `unused-javascript`: 52-74 KB; 230 KB en la portada, de los que 185 son del chunk 3D, pedido después del LCP.
  - `legacy-javascript`: 13-14 KB en el chunk de react-dom/Next (los polyfills de Next; la app no los controla).
  - `render-blocking-resources`: el CSS de 9,8 KB, con un ahorro estimado de 110-150 ms. Al probarlo, ese ahorro no se cumple (ver E6).
  - `bf-cache` en el historial: «2 failure reasons», que vienen de `Cache-Control: private, no-store`, puesto a propósito por T14b.
  - `valid-source-maps` en la portada: el chunk 3D, sin source map.

## 3. La portada y el 3D
- **El 3D no está en el LCP.** El chunk de 928 KB (`347eldoeguikv.js`) se pide después del LCP observado en **9/9** pasadas, de 18 a 40 ms después, igual que en T39. El LCP de la portada (2 979 ms) es el de `/login` (2 823 ms) más ≈ 150 ms del documento de 41 KB gz. El texto del LCP es el párrafo de `page.tsx:41-44`; el `<svg>` en línea no es candidato a LCP.
- **El 3D sí está en el TBT, pero no por su montaje ni por su descarga, sino por la comprobación de WebGL durante la hidratación.**
  - `canMove` (`src/app/velodrome-stage.tsx:29`) llama a `hasWebGL()` (`:15-22`), que crea un contexto WebGL2 en `getSnapshot` de `useSyncExternalStore` (`:71`).
  - En 6/7 pasadas de la base aparece una segunda tarea larga, atribuida al chunk de react-dom, de 100-416 ms simulados (≈ 3 020-3 330 ms), además de la de hidratación (≈ 115 ms).
  - Las variantes de abajo apuntan a esa comprobación:

| Variante (pares alternos con la base, solo `/`) | TBT de la variante | La segunda tarea larga |
|---|---|---|
| E7: montaje a los 5 s en vez de 2,5 s (7 pares) | 33-285 | sigue (205-234 ms) |
| E8: E7 + sin la descarga anticipada (7 pares) | 33-374 | sigue (283-379 ms) |
| **E9: sin la comprobación de WebGL (`canMove` → false, sin 3D)** (7 pares) | **31-69** | **desaparece en 7/7** |

- En la base hay además una carrera: el montaje a los 2 500 ms (`SETTLE_MS`, `:35`) coincide con el final de la traza de Lighthouse (2 535-2 746 ms observados). Cuando entra en la traza, da una tarea de 450-795 ms (TBT de 305 y 803, en las pasadas 6 de la base y 5 de E7).
- **Matiz:** Lighthouse en headless dibuja WebGL con SwiftShader (por CPU), y eso encarece crear el contexto. En un móvil real cuesta menos, pero lo que se mide es esto.
- **¿Hay un camino a 100 sin quitar el 3D?** **No.** El 3D no es lo que lo impide: sin 3D (E9) la portada da 94-95, por su LCP de 2,98 s. El techo lo ponen los bytes comunes a todas las páginas (ver § 4). Lo que sí se puede hacer sin quitar el 3D:
  1. Comprobar WebGL después de que la página se asiente (en el idle de `afterSettling` o justo antes de montar) y no en la hidratación. Con eso la portada pasa de un mínimo de 88 a 94-95 estable (E9).
  2. Sacar el `<svg>` del payload RSC duplicado para bajar el documento de 41 KB gz. Ahorro estimado: ≈ 150 ms de FCP y LCP y la tarea de parseo, pero **sin medir**.
  3. Lo común (zod, fuentes; ver § 4).

  Con todo eso, en condiciones de producción (h2), la portada llega a ≈ 98 (E3 en h2: LCP de 2,29 s; 98, 98 y 98 en las pasadas sin la carrera). **Sin quitar las fuentes de la marca, 100 en la portada no se alcanza.** Quitándolas (E2 en h2), el LCP baja a 1,88 s: 99 como mucho.

## 4. Experimentos: qué se puede ganar
Copias de `HEAD` (`git archive`, fuera del repo, `npm ci` propio y sin tocar el repo) servidas en :3001, en pares alternos frente a la base en :3000.
- **«Local»** es `next start` directo (HTTP/1.1).
- **«h2»** es un proxy HTTP/2 + TLS local (Node `http2`) delante de cada servidor, que reproduce lo que hace Vercel. Lo validé así: la base por h2 da un LCP en `/login` de 2 255 ms, y producción (3 pasadas, `https://inercia-habitos.vercel.app/login`, build anterior) da 2 292-2 417 ms.

| Variante | `/login` LCP · rend. | `/` LCP · rend. |
|---|---|---|
| Base, local | 2 816-3 013 · 95-96 | 2 970-2 980 · 83-95 |
| E1: zod fuera del cliente (`GENERIC_ERROR` en un módulo sin zod), local, 5 pares | 2 669-2 693 · 96-97 | 2 822-2 829 · 90-95 |
| E3: E1 + Big Shoulders sin `opsz` (58 → 36 KB), local, 4 pares | 2 524-2 716 · 96-97 | 2 676-2 681 · 91-96 |
| E2: E1 + **sin fuentes web**, local, 4 pares | 2 221-2 372 · 98-99 | 2 361-2 376 · 87-98 |
| Base, h2 | 2 254-2 258 · 96-99 | 2 480-2 557 · 91-98 |
| E3, h2, 4 pares | **1 956-1 958 · 99 ×4** | 2 291-2 299 · 91-98 |
| E2, h2, 3 pares | 1 614-1 639 · 98-100 | 1 881-1 883 · 92-99 |
| E6: E3 + `experimental.inlineCss`, h2, 4 pares | 2 105-2 114 · 97-98 (FCP 790 → 955: **peor**) | 2 312-2 317 · 88-98 |

Lo que sale de aquí:
- **En local (`next start`, HTTP/1.1) el 100 de rendimiento no se alcanza en ninguna página**, ni sin zod ni sin fuentes (techo de 98-99 en `/login`). El JS base de Next + React (≈ 145 KB gz) ya pone el LCP simulado por encima de 2,2 s.
- **En h2 (producción):**
  - `/login` y `/registro` llegan a 99 sin zod y sin `opsz`.
  - A 100 solo llegan además **sin fuentes web**, y no siempre (98, 99 y 100 en 3 pasadas, con el ruido del TBT).
  - La portada se queda en 98-99 como mucho.
- `inlineCss` empeora: descartado.
- La variabilidad del TBT pasando por el proxy (hasta 190 ms en `/login`) es en parte del propio proxy, que compite por la CPU en la misma máquina. Lo concluyente del h2 es el LCP, que es muy estable (±5 ms).

## 5. SEO en las páginas privadas
- `/app` y el historial dan SEO 100 porque **no** llevan `noindex` y no hay `robots.txt` (404). La auditoría `is-crawlable` pesa ≈ 4 veces más que cada una de las demás de SEO.
- **Contradicción:**
  - Si se añade `<meta name="robots" content="noindex">` a `/app/*`, o un `robots.txt` con `Disallow: /app`, `is-crawlable` falla y el SEO de esas páginas baja de 100.
  - No hace falta para la privacidad: sin sesión, `/app/*` redirige a `/login` (un buscador nunca ve datos), y ya llevan `Cache-Control: private, no-store`.
- **Recomendación:** no exigir `noindex` en las privadas, o, si el humano lo quiere, sacarlas del requisito de SEO 100.
- El `bf-cache` que falla en el historial (por `no-store`) no tiene peso en ninguna categoría y es intencionado.

## 6. Propuesta de criterios para Develop
**Exigible a 100 (ya se cumple; es una guarda contra regresiones):**
- Accesibilidad, buenas prácticas y SEO = **100 en todas las pasadas** (mínimo 100) en las 5 páginas, medido como aquí: 9 rondas alternas, móvil por defecto y sesión real en las privadas.

**Rendimiento: el 100 no es exigible** (§ 4: ni sin fuentes en local). Propongo criterios deterministas que muevan el LCP y el TBT, y umbrales realistas:
1. **zod fuera del cliente en `/`, `/login` y `/registro`.** Ningún chunk que pidan esas páginas contiene `ZodError` (E2E con `page.on("response")` sobre los `.js`, o el JSON de Lighthouse).
   - En `/app` y el historial, zod solo si hace falta. Si Develop lo mantiene en el cliente, que lo justifique.
2. **La comprobación de WebGL sale de la hidratación.**
   - En 9 pasadas de la portada, ninguna tarea larga que no sea la de hidratación o el parseo del documento: TBT ≤ 150 ms en 9/9 y rendimiento mínimo ≥ 92.
   - Sin regresión de T34, T37, T38 ni T39: sus E2E en verde, y el chunk 3D pedido después del LCP en 9/9.
3. **Bytes antes del LCP** (mediana de 9, `network-requests` con `networkRequestTime` ≤ `observedLargestContentfulPaint`):
   - Sin cambiar las fuentes: `/login` y `/registro` ≤ 260 KB, `/` ≤ 300 KB, `/app` ≤ 280 KB y el historial ≤ 290 KB. Son las cifras de hoy menos zod.
   - Si el humano acepta quitar el eje `opsz`: −22 KB más en todas.
4. **El historial no crece con lo antiguo.** Con 52 semanas de series sembradas (≈ 1 400), el documento del historial ≤ 30 KB gz y sin bajar de 94 de rendimiento. Hoy, con 12 semanas, son 21,5 KB gz, y crece en línea.
5. **Umbrales de rendimiento en local** (`next start`, 9 rondas, mediana · mínimo):
   - `/login` y `/registro`: ≥ 97 · ≥ 96
   - `/`: ≥ 95 · ≥ 92
   - `/app` y el historial: ≥ 95 · ≥ 94
6. **En producción (T46, informativo):** 9 pasadas contra `https://inercia-habitos.vercel.app` en `/`, `/login` y `/registro`. Se espera ≥ 98 en `/login` y `/registro` y ≥ 96 en `/`.

**Decisiones del humano** (cambian la marca o el alcance, no son de Develop):
- **(a)** Big Shoulders sin el eje `opsz`: −22 KB y ≈ −300 ms de LCP en local, a cambio de que las cifras grandes pierdan el corte Display.
- **(b)** Quitar las fuentes web o cargarlas después del LCP (con un cambio de fuente visible en la primera visita). Es la única vía para 100 en `/login` en producción, y no siempre.
- **(c)** Aceptar que «Lighthouse 100» se cumpla en accesibilidad, buenas prácticas y SEO, y en rendimiento con los umbrales de arriba.

## Anexo: el bucle de medida (reproducible)
Fuera del repo: `npm i lighthouse@12.8.2` en una carpeta temporal. Por cada página y ronda:
```js
const chrome = await chromeLauncher.launch({ chromeFlags: ["--headless=new", "--enable-unsafe-swiftshader"] });
if (privada) { const b = await puppeteer.connect({ browserURL: `http://127.0.0.1:${chrome.port}` });
  await (await b.target().createCDPSession()).send("Storage.setCookies", { cookies }); }   // sb-…-auth-token + tz
const { lhr } = await lighthouse(url, { port: chrome.port, output: "json",
  onlyCategories: ["performance", "accessibility", "best-practices", "seo"] });
// privada: recoger Storage.getCookies para la siguiente pasada; después, chrome.kill()
```
Comprobación del LCP: `audits["network-requests"].details.items[].networkRequestTime` frente a `audits.metrics.details.items[0].observedLargestContentfulPaint`, como en T39.

# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **El usuario diario:** una persona que quiere consolidar hábitos diarios (leer, caminar, beber agua…), abre la app una o varias veces al día, a menudo desde el móvil, para marcar el día y ver cómo va. Necesita rapidez, claridad y que la app no le culpe cuando falla un día.
- **El evaluador:** el equipo técnico de Speed Paradigm (agencia de apps, webs, software a medida e integraciones), que valora la prueba técnica de una candidatura. Entra por la portada, prueba la cuenta demo o una cuenta privada, mira el bot de Telegram y lee el repo. Busca oficio de nivel agencia.
- Los dos pesan lo mismo: la portada tiene que impresionar al evaluador y la app tiene que servir de verdad al usuario diario.

## Product Purpose

Inercia ayuda a crear hábitos diarios y a mantenerlos, haciendo visible la constancia: racha actual, mejor racha, porcentaje de 30 días, mapa de 12 semanas e historial completo. El éxito es que el usuario marque su día en segundos y que ver crecer la racha le empuje a no romperla. Para la candidatura, el éxito es que el evaluador vea un producto acabado, seguro y hecho con un proceso de agentes verificable.

## Positioning

- **El impulso como idea central:** «Lo difícil es empezar. Después, todo empuja.» Cada día cumplido suma impulso y la racha es velocidad. Fallar un día frena, pero no borra lo andado.
- **Honestidad en los bordes:** el «hoy» de cada usuario se calcula en su zona horaria, las rachas cruzan meses, años y cambios de horario sin errores, y la seguridad vive en la base de datos (RLS), no solo en la app.
- **Todo también desde Telegram:** un bot hace lo mismo que la web (marcar cualquier día, estadísticas, crear, renombrar, borrar), con vinculación segura.
- **Hecha por un equipo de agentes trazable:** Orquestador, Develop y Testing, con un informe de revisión por tarea y ronda en el repo.

## Operating Context

- Web pública en Vercel; instalable como PWA en el móvil.
- Uso diario breve: abrir, marcar hoy, mirar la racha y cerrar. Ocasionalmente, completar días pasados desde el historial.
- Bot de Telegram para marcar sin abrir la web.
- La evaluación ocurre en una sesión: portada → cuenta demo o cuenta privada → app → bot → repo.

## Capabilities and Constraints

- Registro e inicio de sesión con email y contraseña (sin confirmar el email); cuenta demo compartida con botón propio y protegida por un trigger; cuenta privada de evaluación.
- Hábitos diarios (no semanales): crear con nombre (1-60 caracteres, único por usuario) y color de una paleta fija de 6; renombrar; borrar con confirmación; máximo 50 por cuenta.
- Marcar: en la tarjeta, los 7 últimos días; en el historial (calendario mensual), cualquier día desde el 2000-01-01 hasta hoy. Nunca días futuros.
- Estadísticas por hábito: racha actual (si hoy no está marcado, la de ayer sigue viva), mejor racha, % de 30 días y mapa de 12 semanas.
- «Cargar datos de ejemplo» en cuentas vacías (3 hábitos, unos 60 días).
- Stack fijado: Next.js 16 (App Router, Server Actions, Cache Components), React 19, TypeScript, Tailwind CSS 4, Supabase, Vercel. Nuevas dependencias aprobadas para esta fase: three.js y React Three Fiber, solo en la portada y con carga diferida.
- Interfaz en español; código en inglés.
- Calidad exigida: 0 violaciones serious/critical de axe, 375 px sin scroll horizontal, objetivos táctiles de 44×44, `prefers-reduced-motion` respetado, y la suite de 308 E2E en verde.

## Brand Commitments

- **Nombre:** Inercia. El nombre de trabajo anterior coincidía con el de otra app de hábitos publicada en Play Store, así que se sustituyó en todo el proyecto, historial incluido.
- **Lema:** «Lo difícil es empezar. Después, todo empuja.»
- **Voz:** cercana y con chispa. De tú, frases breves, algún guiño a la física del impulso («Hoy suma impulso»). Nunca culpabiliza al usuario por fallar un día.
- **Experiencia pedida por el humano:** portada con scrollytelling y 3D real; animaciones y transiciones con el criterio de Emil Kowalski en la app.

## Evidence on Hand

- La app en producción con datos de ejemplo reales (3 hábitos de muestra), el bot de Telegram en producción y el repo con 47 informes de revisión, 385 tests unitarios y 308 E2E.
- No hay testimonios, clientes, métricas de uso, precios ni prensa: no se inventan.

## Product Principles

1. **Marcar el día cuesta un toque.** Nada se interpone entre abrir la app y marcar hoy.
2. **El impulso se ve.** La constancia tiene que sentirse como movimiento acumulado, no como una lista de casillas.
3. **Nunca castigar.** Un día fallado frena, no humilla; el texto y el diseño animan a retomar.
4. **Espectáculo donde suma.** El 3D y el scrollytelling viven en la portada; la app es rápida y sobria, y su encanto está en los detalles.
5. **Verificable.** Toda afirmación del producto se puede comprobar en el código, los tests o los informes.

## Accessibility & Inclusion

- WCAG 2.2 AA como suelo: axe sin violaciones serious/critical, todo usable con teclado y foco visible, errores anunciados (`role="alert"`).
- `prefers-reduced-motion`: sin movimiento no esencial; el 3D se sustituye por una imagen estática.
- Móvil a 375 px y objetivos táctiles de 44×44.
- El color nunca es la única señal (los días marcados también llevan forma o símbolo).

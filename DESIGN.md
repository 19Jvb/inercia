---
name: Inercia
description: Hábitos diarios como vueltas a un velódromo; cada día cumplido es una lama y la racha, velocidad.
colors:
  tiza: "#f7f4ee"
  lama: "#e8dcc6"
  veta: "#d6c4a4"
  pista-azul: "#2e5ba8"
  stayers: "#8fa7cf"
  tinta: "#16202e"
  esprinter: "#c2452e"
  secundario: "#4f5866"
  sobre-tinta: "#c9d2de"
  aviso: "#9e3241"
  superficie: "#ffffff"
  lama-marcada-3d: "#6a89bd"
  habit-red: "#9e3241"
  habit-orange: "#b0442f"
  habit-amber: "#8c6414"
  habit-green: "#3e7050"
  habit-blue: "#2e5ba8"
  habit-violet: "#5b4a9a"
typography:
  display:
    fontFamily: "Big Shoulders, Arial Narrow, sans-serif-condensed, sans-serif"
    fontSize: "clamp(5.5rem, min(17vw, 24svh), 13rem)"
    fontWeight: 800
    lineHeight: 0.78
  headline:
    fontFamily: "Big Shoulders, Arial Narrow, sans-serif-condensed, sans-serif"
    fontSize: "3rem"
    fontWeight: 700
    lineHeight: 0.9
  title:
    fontFamily: "Big Shoulders, Arial Narrow, sans-serif-condensed, sans-serif"
    fontSize: "1.875rem"
    fontWeight: 700
    lineHeight: 1.2
  figure:
    fontFamily: "Big Shoulders, Arial Narrow, sans-serif-condensed, sans-serif"
    fontSize: "2.25rem"
    fontWeight: 700
    lineHeight: 1
    fontFeature: "tnum"
  body:
    fontFamily: "Archivo, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "Archivo, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 600
    lineHeight: 1.43
  caption:
    fontFamily: "Archivo, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 400
    lineHeight: 1.33
rounded:
  celda: "2px"
  lama: "3px"
  tarjeta: "4px"
  full: "9999px"
spacing:
  hueco-mapa: "3px"
  hueco-lama: "8px"
  sm: "12px"
  md: "16px"
  lg: "24px"
  xl: "32px"
  objetivo-tactil: "44px"
components:
  button-primary:
    backgroundColor: "{colors.tinta}"
    textColor: "{colors.tiza}"
    typography: "{typography.label}"
    rounded: "{rounded.lama}"
    padding: "0 16px"
    height: "44px"
  button-primary-hover:
    backgroundColor: "{colors.pista-azul}"
    textColor: "{colors.tiza}"
  button-secondary:
    backgroundColor: "{colors.superficie}"
    textColor: "{colors.tinta}"
    typography: "{typography.label}"
    rounded: "{rounded.lama}"
    padding: "0 16px"
    height: "44px"
  button-secondary-hover:
    backgroundColor: "{colors.tiza}"
  placa-salida:
    backgroundColor: "{colors.tinta}"
    textColor: "{colors.tiza}"
    rounded: "{rounded.lama}"
    padding: "0 24px"
    height: "64px"
  input:
    backgroundColor: "{colors.superficie}"
    textColor: "{colors.tinta}"
    typography: "{typography.body}"
    rounded: "{rounded.lama}"
    padding: "0 12px"
    height: "44px"
  placa-marcador:
    backgroundColor: "{colors.tinta}"
    textColor: "{colors.tiza}"
    typography: "{typography.figure}"
    padding: "4px 10px 6px"
  dia-lama:
    backgroundColor: "{colors.lama}"
    textColor: "{colors.tinta}"
    rounded: "{rounded.lama}"
    size: "44px"
  dia-lama-hover:
    backgroundColor: "{colors.veta}"
  pizarra:
    backgroundColor: "{colors.tinta}"
    textColor: "{colors.tiza}"
    rounded: "{rounded.lama}"
    padding: "6px 10px"
  barra-constancia:
    backgroundColor: "{colors.lama}"
    rounded: "{rounded.lama}"
    height: "112px"
  tarjeta:
    backgroundColor: "{colors.superficie}"
    textColor: "{colors.tinta}"
    rounded: "{rounded.tarjeta}"
    padding: "16px"
  celda-mapa:
    rounded: "{rounded.celda}"
    size: "12px"
---

# Design System: Inercia

## Overview

**Creative North Star: "El Velódromo"**

Inercia es una pista de madera vista desde el peralte. Cada día cumplido es una lama de pino; la racha es la velocidad que se acumula; fallar abre un hueco en la pista pero no borra lo andado. Todo el sistema sale de los materiales de un velódromo real: lamas de pino barnizado con su veta, las líneas pintadas de la pista (banda azul, línea de medida en tinta, línea de stayers azul claro y línea roja de esprínter) y los marcadores de vueltas, placas oscuras con cifras condensadas claras.

La paleta es cerrada y sin degradados («Azul noche»): un blanco roto de fondo, dos tonos de pino, una tinta azul noche que hace de negro, la banda azul, el azul claro de stayers y el rojo de esprínter, reservado para «hoy». La jerarquía la dan el tamaño y el color de la lama, no el grosor del texto: cifras enormes en Big Shoulders, lectura en Archivo. La portada (Persuade) monta el mundo entero en 3D y lo cuenta con scroll; las pantallas de la app (Operate) heredan la misma gramática a escala de herramienta: placa de cabecera, líneas de pista, días como lamas y estadísticas como pizarras de vueltas; las gráficas del historial son también lamas (barras de pino que se llenan en el tono del hábito) y los récords, pizarras.

El sistema es plano: la profundidad está en la geometría (el peralte, el orden de las lamas), no en sombras. El movimiento es corto y siempre con la misma curva de salida fuerte; hay un solo momento firma, marcar hoy.

**Key Characteristics:**
- Paleta cerrada sin degradados; tinta azul noche como negro.
- Rojo de esprínter solo para «hoy».
- Cifras condensadas claras sobre placas de tinta, como marcadores de vueltas.
- Días como lamas de pino de esquinas cortas (3px), unidas por el tramo de impulso.
- Plano: sin sombras salvo el diálogo modal.
- Una curva de movimiento para todo; sin movimiento con `prefers-reduced-motion`.

## Colors

Madera, tinta azul noche y pintura de pista sobre un blanco roto: una paleta cerrada, sin degradados, donde cada color tiene un oficio fijo.

### Primary
- **Tinta Azul Noche** (`tinta`): el negro del sistema. Texto principal (14,9:1 sobre tiza), placa de cabecera, placa de marcador, botón principal y placa de salida, línea de medida de la pista, la esfera del 3D. También es el color de marca (`theme-color`, manifest, iconos).

### Secondary
- **Banda Côte d'Azur** (`pista-azul`): la banda azul de la pista. Hover del botón principal, borde y texto de «Crear cuenta», anillo de foco (`outline 2px`, offset 2px), cursor de los campos, borde superior de 6px de la escena de Telegram y primera línea bajo la cabecera.
- **Línea de Stayers** (`stayers`): solo como pintura (línea de pista bajo la cabecera, en el dibujo y en el 3D). No llega a 3:1 sobre claro (2,4:1 sobre blanco); nunca para texto ni para un límite que haya que ver.

### Tertiary
- **Rojo de Esprínter** (`esprinter`): la línea roja de la pista. En la interfaz marca **solo hoy** (la línea bajo el día de hoy). Como pintura aparece en las líneas de pista (cabecera, banda de meta de la portada, 3D, el glifo de marca).

### Neutral
- **Tiza** (`tiza`): el suelo de todas las páginas y el texto sobre placas de tinta.
- **Lama** (`lama`) y **Veta** (`veta`): los dos tonos de pino alternos. Lama es el día sin marcar y la selección de texto; veta su hover, la alternancia de las lamas y la barra de scroll. Ambos claros: la tinta sobre ellos mantiene 12:1.
- **Superficie** (`superficie`, blanco): tarjetas de hábito, campos, botones secundarios, burbuja del chat de Telegram.
- **Gris de Tinta** (`secundario`): texto secundario (6,6:1 sobre tiza, 5,3:1 sobre lama).
- **Claro sobre Tinta** (`sobre-tinta`): texto secundario encima de las placas de tinta (10,8:1).
- **Granate de Aviso** (`aviso`): errores (`role="alert"`, borde de campo inválido). Es el mismo tono que el hábito «Granate» y supera 4,5:1 sobre blanco y tiza.
- **Lama Marcada 3D** (`lama-marcada-3d`): solo en la escena 3D, el color al que se encienden las lamas recorridas.

### Tonos de hábito
Seis tonos, uno por hábito, que recorren su pista: muestra, celda hecha del mapa, relleno del día marcado, tramo de impulso, cifra de racha actual, relleno de las barras de «Constancia» y línea y puntos de «Progresión». Todos llevan texto blanco a ≥ 4,5:1 y se leen a ≥ 3:1 sobre blanco, tiza y lama. Un id desconocido cae al gris `secundario`.

| Hábito | Token | Blanco | Tiza | Lama |
|---|---|---|---|---|
| Granate | `habit-red` | 7,0:1 | 6,4:1 | 5,2:1 |
| Teja | `habit-orange` | 5,7:1 | 5,2:1 | 4,2:1 |
| Mostaza | `habit-amber` | 5,3:1 | 4,9:1 | 3,9:1 |
| Pino | `habit-green` | 5,8:1 | 5,3:1 | 4,3:1 |
| Azul | `habit-blue` (= `pista-azul`) | 6,6:1 | 6,0:1 | 4,9:1 |
| Índigo | `habit-violet` | 7,3:1 | 6,6:1 | 5,4:1 |

### Named Rules
**The Solo Hoy Rule.** En la interfaz, el rojo de esprínter marca hoy y nada más: la línea de 3px bajo el día de hoy, marcado o no. Ningún botón, error ni hábito usa ese rojo (el hábito «Teja» y el aviso granate son otros tonos). Como pintura de pista sí aparece, siempre junto a las otras líneas.

**The Paleta Cerrada Rule.** Ningún color fuera de estos tokens y ningún degradado. Las variaciones son opacidades de la tinta (bordes `tinta/40` en campos y en el aviso de peso dudoso, `tinta/25` en las opciones de color, `tinta/15` en tarjetas y cabeceras de tabla, `tinta/10` en las filas de tabla y de series, `tinta/60` en celdas vacías, `tinta/80` en el texto del día, telón del diálogo `tinta/50`).

**The Stayers Es Pintura Rule.** El azul de stayers solo se pinta como línea de pista; nunca lleva texto ni marca un estado.

## Typography

**Display Font:** Big Shoulders (eje `opsz`, autoalojada con next/font; respaldo Arial Narrow, sans-serif-condensed)
**Body Font:** Archivo (respaldo ui-sans-serif, system-ui)

**Character:** Numerales condensados de marcador de vueltas para nombres, títulos y cifras; un grotesco sobrio para leer. Big Shoulders se aplica a todos los `h1`–`h3` por defecto.

### Hierarchy
- **Display** (800, `clamp(5.5rem, min(17vw, 24svh), 13rem)`, 0.78): solo el nombre «Inercia» en la primera vista de la portada, con el glifo a 0.42em.
- **Headline** (700, 3rem → 4.5rem desde `sm`, 0.9, `text-balance`): títulos de escena de la portada.
- **Title** (700, 1.875rem; 2.25rem en el detalle de hábito): títulos de pantalla de la app. Los títulos de sección del historial (el mes, «Ficha», «Constancia», «Series de hoy», «Progresión», «Récords») van a 1.5rem; el nombre de cada ejercicio, a 1.25rem. El lema de portada usa 600 a 1.875rem → 2.25rem.
- **Figure** (700, 2.25rem en la racha / 4.5rem en el marcador de portada, 1, `tabular-nums`): cifras de racha y vueltas. La unidad de la racha («días», «semanas») baja a 1.25rem junto a la cifra. Las pizarras, la «Ficha» y los «Récords» usan 600 a 1.25rem.
- **Body** (400, 1rem; 1.125rem en la portada, `max-w-md`, `text-pretty`): texto de lectura en `secundario`.
- **Label** (600, 0.875rem): botones, «Ver datos», el aviso de «Nuevo récord» y pies de figura; las etiquetas de campo van a 500 y 1rem.
- **Caption** (400, 0.75rem, 1.33): el escalón más pequeño. Rótulos de pizarra y de «Récords» (en `sobre-tinta`), rótulos de la «Ficha» y de la racha actual, letras del mapa y de los días de la semana (600 en el calendario), iniciales bajo las barras de «Constancia», leyenda del mapa (en `secundario`).

### Named Rules
**The Una Lama Una Idea Rule.** La jerarquía se hace con tamaño, color y placa, no apilando pesos: lectura a 400, botones a 600, cifras y títulos a 700–800 en la condensada.

**The Cifras Tabulares Rule.** Toda cifra que cambia (racha, vueltas, series, récords, porcentajes) lleva `tabular-nums` para no bailar al contar.

**The Suelo de 12px Rule.** Ningún texto visible baja de 12px (`text-xs`). Lo que no cabe se parte en otra línea o baja de fila; nunca encoge.

## Layout

Portada: columna con márgenes de 20 / 40 / 64px (`px-5`, `sm:px-10`, `lg:px-16`). Las cuatro primeras escenas pasan por encima del escenario fijo del velódromo (`sticky`, alto `100svh`), con escenas de `min-h-svh` a `170svh` que arrancan al 16svh. El texto que corre bajo el marcador le deja su calle a la derecha (80px; 176px desde `sm`). A partir de `lg`, la placa de salida se ancla sobre la línea de salida del dibujo (al 87svh, 15svh a la derecha del centro).

App: un carril de lectura de 48rem (`max-w-3xl`) con 12 / 16px de margen lateral, 32px entre bloques y 12px entre tarjetas. Las tarjetas llevan 16px de relleno (24px desde `sm`).

Ritmo de la pista: días de 44px, separados 8px (que crecen para llenar el ancho en el móvil, mínimo 3px); el mapa de 12 semanas usa celdas de 12px con huecos de 3px. Todo objetivo táctil mide al menos 44 × 44px.

El historial de un hábito apila, dentro del mismo carril y con 24px entre bloques: cabecera (nombre, descripción, «Editar» y, si hay series, «Apuntar series»), pizarras, calendario, y luego «Series de hoy», «Progresión» y «Récords» (si el hábito tiene series), «Ficha» y «Constancia». Sin series, «Apuntar series» queda plegado al final. Las secciones son tarjetas blancas de 16px de relleno (24px desde `sm`) con 16px entre sus piezas.

Reflujo (320px de ancho o el texto al 200 %): nada empuja la página de lado. Las pizarras bajan de fila; los días de la tarjeta, medidos contra el ancho de la propia tarjeta (por debajo de 19.5rem), se parten en filas con huecos de 8px y sin tramo de impulso, sin bajar de 44px; el mes del historial conserva sus siete lamas y se desplaza dentro de su caja; la cabecera manda la cuenta debajo de la marca; las tablas de «Ver datos» se desplazan en su propia región enfocable. Las rejillas de cifras se rellenan solas (`auto-fill`, columnas de mínimo 9rem en «Ficha» y «Récords», 6rem en los campos de series) y fijan 3 o 4 columnas desde `sm`; las dos gráficas de «Constancia» van una al lado de otra desde `md`.

## Elevation & Depth

Plano. Las superficies no tienen sombra; la profundidad la da la geometría del velódromo (peralte, orden de las lamas, cámara) y el contraste de placas de tinta sobre tiza. Sobre la pista, el texto se separa con un halo de tiza de 2px (`text-halo`) en lugar de una sombra o un fondo.

### Shadow Vocabulary
- **Diálogo modal** (`shadow-xl` de Tailwind, con telón `tinta/50`): solo el diálogo de confirmación de borrado. Es la única sombra del sistema.

### Named Rules
**The Plano Por Defecto Rule.** Nada proyecta sombra salvo el diálogo modal. La esfera 3D lleva su sombra de contacto como objeto físico de la escena, no como elevación de interfaz.

## Shapes

Esquinas cortas, de lama cortada: 3px en botones, campos, días, placas y pizarras; 2px en las celdas del mapa y en los puntos de «Progresión» (cuadrados de 8px); 4px en tarjetas, secciones y diálogo. Las barras de «Constancia» son lamas verticales de 3px. Las placas de marcador de la portada y la de cabecera son rectas. Lo redondo es solo físico: la esfera, la muestra de color del hábito (16px) y el pulso del spinner. Las esquinas que dos días comparten a través del tramo de impulso se cuadran, para que se lean como una sola banda. El chat de Telegram imita al cliente real (burbuja de 10px con la esquina de salida a 3px, teclas de 6px) y no fija forma para el resto del sistema.

## Components

### Buttons
- **Shape:** esquinas de lama (3px), alto mínimo 44px, `font-semibold`, 14px.
- **Primary:** tinta con texto tiza; hover a la banda azul.
- **Secondary:** blanco, borde `tinta/40`, texto tinta; hover a tiza. En la portada, «Entrar» lleva borde tinta y «Crear cuenta» borde y texto `pista-azul`, ambos de 56px de alto.
- **Hover / Focus / Active:** anillo de 2px `pista-azul` con 2px de separación (sobre la placa de tinta, el anillo pasa a `lama`). Al pulsar cede a `scale(0.97)` en 150ms; sin movimiento con reduced motion. Deshabilitado: 60% de opacidad.

### Placa de salida
La acción principal de la portada, «Probar con la cuenta demo»: botón principal en la condensada a 24px, 64px de alto, 24px de relleno, 320px de ancho desde `sm`. Se apoya en la **línea de salida**: una franja de 12px de tinta con filetes blancos de 3px arriba y abajo que corre por detrás del tercio inferior de los botones, de borde a borde en móvil y tablet y muy por fuera del grupo en pantalla ancha. Se repite en la escena final, sin línea.

### Placa de marcador
Placa recta de tinta con la cifra en tiza (Big Shoulders 700, 36px → 72px, tabular) y «vuelta/vueltas» debajo, en el rótulo de 12px (600, con algo de espaciado). En la portada cuenta una vuelta por escena y se queda fija arriba a la derecha mientras el texto pasa por debajo. En la app es la **cabecera**: placa de tinta a todo el ancho con «Inercia» y el glifo en tiza (24px, 700) y la cuenta del usuario en `sobre-tinta`.

### Franja de pista
Cuatro líneas de 3px bajo la placa de cabecera, de arriba abajo: banda azul, tinta, stayers, esprínter. Es la firma de toda página que no es la portada. En la portada la banda de meta repite la idea sobre madera: banda azul, esprínter, tinta y una banda azul de 16px abajo, con el poste de meta blanco y la esfera de tinta.

### Días: lamas y tramo de impulso
- **Día:** lama de pino de 44 × 44px, esquinas de 3px, fondo `lama`, texto `tinta/80`; hover a `veta`.
- **Marcado:** el tono del hábito entra barriendo desde la izquierda (`clip-path`, 200ms) y desborda 1px a cada lado; el texto pasa a blanco.
- **Hoy:** la línea de esprínter, 3px bajo la lama, marcado o no.
- **Tramo de impulso:** el hueco entre dos días marcados se rellena con el tono del hábito a toda la altura y las esquinas compartidas se cuadran, de modo que la racha se lee como una banda. Crece desde el día que ya estaba marcado y vuelve a él (`scale-x`, 180ms).
- **Semana partida:** si la tarjeta no da para siete lamas en fila, se parten en filas con huecos de 8px y el tramo de impulso desaparece; las lamas nunca bajan de 44px.
- **Calendario del mes:** las mismas lamas, de lunes a domingo bajo sus iniciales (12px, 600); los tramos unen solo los días de una misma semana. Los días futuros son lamas vacías de borde discontinuo `tinta/40`. Si el mes no cabe, se desplaza dentro de su caja.
- **Mapa de 12 semanas:** celdas de 12px, esquinas de 2px; hechas en el tono del hábito, vacías con borde `tinta/60`, futuras con borde discontinuo; filas rotuladas L, X, V.

### Pizarras de racha
La racha actual va grande en el tono del hábito (cifra de 36px, 700, con la unidad a 20px); la mejor racha y los últimos 30 días van en pizarras de tinta de 5.5 a 8rem que crecen para repartirse la fila (rótulo de 12px en `sobre-tinta`, cifra de 20px en tiza). Las tres cifras comparten línea base; una pizarra que no cabe baja de fila en vez de montarse sobre la racha.

Con objetivo semanal (menos de 7 días), las rachas cuentan semanas y la tercera pizarra es «Esta semana» N/M, con «Semana cumplida» debajo en 12px `sobre-tinta` cuando se cumple. En la tarjeta quedan solo las dos rachas y, donde iría el aviso diario, «N de M esta semana · Semana cumplida» en 14px `secundario`.

### Historial del hábito
- **Ficha:** rejilla de cifras sin placa: rótulo de 12px `secundario` sobre la cifra en la condensada (600, 20px, tinta). «Desde», «Días cumplidos», «Desde el inicio» (o «Semanas cumplidas», N de M) y «Mejor racha» a todo el ancho.
- **Constancia:** dos gráficas, «Por meses» y «Por día de la semana»: barras verticales de 112px, lamas de pino (`lama`, esquinas de 3px) que se llenan desde abajo en el tono del hábito hasta su porcentaje, con la inicial debajo a 12px. Una barra sin nada que contar no tiene lama: es un hueco. Cada gráfica es una imagen con un resumen en palabras como nombre accesible.
- **Ver datos:** bajo cada gráfica, un desplegable nativo con aspecto de botón secundario (44px, borde `tinta/40`, chevrón de trazo 2px que gira al abrir) que muestra la tabla con todas las cifras (14px, filas separadas con `tinta/10`).
- **Series de hoy:** formulario «Ejercicio» y, en rejilla, «Series», «Repeticiones», «Kg»; botones «Apuntar» (principal) y «Repetir la última» (secundario). Las series del día se agrupan por ejercicio (título a 20px) en líneas con un filete `tinta/10` y el botón de papelera de 44px; debajo, «La última vez…» en 14px `secundario`.
- **Peso dudoso:** el aviso se pinta en tiza con borde `tinta/40` y texto tinta a 500, no en `aviso`: es una pregunta, no un error. «Corregir» (secundario, recibe el foco) y «Apuntar igualmente» (principal).
- **Nuevo récord:** una pizarra de tinta con el texto en tiza (14px, 600), en la línea de estado bajo el formulario.
- **Progresión:** gráfica propia en SVG de 160px sobre una lama de pino: línea de 2px en el tono del hábito entre puntos cuadrados de 8px con esquinas de lama, el tiempo de izquierda a derecha sobre el último año. Su resumen va encima en 14px `secundario`; «Ver datos» debajo.
- **Récords:** pizarras de tinta en rejilla (rótulo y fecha a 12px `sobre-tinta`, cifra a 20px tiza).
- **Apuntar series:** sin series, un desplegable al final de la página con aspecto de botón secundario y chevrón. Con series, la cabecera lleva un enlace «Apuntar series» que baja a la sección.

### Cards / Containers
- **Corner Style:** 4px.
- **Background:** blanco sobre el suelo tiza.
- **Shadow Strategy:** ninguna (ver Elevation & Depth).
- **Border:** 1px `tinta/15`.
- **Internal Padding:** 12–16px en la tarjeta de hábito, 16–24px en las secciones.

### Inputs / Fields
- **Style:** blanco, borde 1px `tinta/40`, esquinas de 3px, 44px de alto, 16px de texto, cursor `pista-azul`.
- **Focus:** el anillo azul común.
- **Error:** borde `aviso` con `aria-invalid`; mensaje en `aviso`, peso 500.

### Superficies de madera
La utilidad `madera`: lamas de 56px alternando `lama` y `veta`, con una costura de 1px y dos vetas suaves por lama, dibujadas en SVG en línea (nada descargado). Solo para las superficies grandes de la portada: el panel del chat de Telegram y la banda de meta. La tinta sobre ella conserva el contraste.

### Velódromo 3D
- **Qué es:** un óvalo de dos rectas y dos curvas peraltadas (12° en recta, 42° en curva), 90 lamas por vuelta alternando `lama` y `veta`, la banda azul, las líneas de tinta, esprínter y stayers, y una esfera de tinta. Fondo `tiza`, luz hemisférica blanco/tiza más un sol. Las lamas recorridas se encienden a `lama-marcada-3d`; en la escena 4 se abre un hueco de seis lamas sobre un foso de tinta.
- **Carga:** three.js y React Three Fiber en un chunk propio (`next/dynamic`, sin SSR), solo en la portada y nunca con reduced motion. El código se descarga cuando la página se ha asentado (cargada, con su mayor contenido pintado y un momento libre de máx. 0,5s); la escena se monta 2,5s después en otro momento libre, o antes, al primer scroll, rueda, toque o tecla. WebGL se comprueba solo al ir a montarla, nunca durante la hidratación. El lienzo entra con un fundido de opacidad de 300ms cuando ha pintado su primer fotograma.
- **Respaldo estático:** `VelodromeArt` dibuja en SVG la misma pista con la misma geometría, cámara y luz que el primer plano del 3D (`preserveAspectRatio="xMidYMax meet"`). Lo pinta el propio escenario, debajo del lienzo; está desde el primer pintado y es lo único que se ve sin JavaScript, sin WebGL o con reduced motion. Todo el contenido y las acciones funcionan sin el 3D.

### Movimiento
- **Curva única:** `cubic-bezier(0.23, 1, 0.32, 1)` (`--ease-out`), salida rápida y aterrizaje suave, para todo.
- **Duraciones:** 150ms (pulsar, hover del día, diálogo, salida de tarjeta), 180ms (tramo de impulso), 200ms (relleno del día, entrada de filas de la demo con 40ms de escalonado), 220ms (cifra de racha), 240ms (línea de esprínter), 300ms (fundido del lienzo 3D).
- **Escenas de portada:** animaciones ligadas al scroll (`animation-timeline: view()`), cada escena con su gesto (lama que se pinta, texto que sube 16px, título que entra inclinado −12° y se endereza, chat que aparece desde su esquina a 0.94, bola que rueda 48px). Nunca con opacidad: el texto siempre a contraste pleno.
- **Momento firma:** marcar hoy. El día se rellena, la línea de esprínter recorre la lama de una vez (240ms) y la racha sube desde abajo.
- **Reduced motion:** sin lienzo 3D (queda el dibujo), sin escenas ligadas al scroll, sin escalas al pulsar, sin línea que corre; la racha y las filas solo aparecen con un fundido. El marcador sigue contando: cambia la cifra, no se mueve nada.

### Named Rules
**The Un Solo Golpe Rule.** El único momento con ceremonia es marcar hoy. Todo lo demás se mueve en 150–220ms o no se mueve.

## Do's and Don'ts

### Do:
- **Do** pinta en rojo de esprínter solo lo que es hoy; en la interfaz no hay otro uso.
- **Do** pon las cifras en Big Shoulders con `tabular-nums` y, si son marcador, sobre una placa de tinta con texto tiza.
- **Do** usa esquinas de 3px en todo lo que es lama (botones, campos, días, pizarras) y cuadra las que se comparten en un tramo de impulso.
- **Do** cierra la cabecera de cada pantalla de la app con la franja de pista de cuatro líneas de 3px.
- **Do** anima solo con `--ease-out` (`cubic-bezier(0.23, 1, 0.32, 1)`) y deja que reduced motion lo pare todo salvo un fundido.
- **Do** mantén cada tono de hábito a ≥ 4,5:1 con texto blanco y ≥ 3:1 sobre blanco, tiza y lama.
- **Do** deja que la portada funcione entera con el dibujo estático: el 3D es un añadido, nunca un requisito.
- **Do** dibuja las gráficas como lamas en el tono del hábito y acompaña cada una de un resumen en palabras y de su tabla en «Ver datos».
- **Do** deja que lo que no cabe baje de fila o se desplace dentro de su caja, nunca la página, y sin encoger nada por debajo de 44px ni de 12px.

### Don't:
- **Don't** uses degradados ni colores fuera de la paleta; las variantes son opacidades de la tinta.
- **Don't** pongas texto en `stayers` ni en `sobre-tinta` sobre fondo claro.
- **Don't** añadas sombras a tarjetas, botones o placas; la única sombra es la del diálogo modal.
- **Don't** hagas entrar el texto con opacidad en las escenas de la portada.
- **Don't** uses la superficie `madera` en la app ni en superficies pequeñas: es para las grandes de la portada.
- **Don't** cargues three.js fuera de la portada ni antes de que la página se asiente.
- **Don't** pongas texto visible por debajo de 12px.

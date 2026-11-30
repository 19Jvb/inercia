import type { Metadata } from "next";
import Link from "next/link";
import { BrandGlyph } from "@/app/brand-glyph";
import { DemoButton } from "@/app/demo-form";
import { ProductPreview } from "@/app/product-preview";
import { TelegramPreview } from "@/app/telegram-preview";
import { buttonBase, focusRing, primaryColors } from "@/app/ui";
import { VelodromeArt } from "@/app/velodrome-art";
import { VelodromeStage } from "@/app/velodrome-stage";

// The description is the root layout's.
export const metadata: Metadata = { title: { absolute: "Inercia · Lo difícil es empezar. Después, todo empuja." } };

const REPO = "https://github.com/19Jvb/eslabon";

// The relay: each agent's lane, painted with one of the track's lines (not the sprinter's red: that one is today's).
const lanes = [
  { name: "Orquestador", text: "Reparte las tareas, arbitra las dudas y hace los commits.", line: "bg-pista-azul" },
  { name: "Develop", text: "Programa cada tarea con los tests primero.", line: "bg-tinta" },
  {
    name: "Testing",
    text: "Fija las directrices, escribe los tests de aceptación y devuelve los fallos hasta que todo pasa.",
    line: "bg-stayers",
  },
];

// «Probar con la cuenta demo» as the starting plate: in the scoreboard's numerals, tall, on the ink.
const demoClass = `${primaryColors} min-h-16 px-6 font-display text-2xl tracking-wide`;
const sceneTitle = "text-5xl leading-[0.9] font-bold text-balance text-tinta sm:text-7xl";
const sceneText = "mt-4 max-w-md text-lg text-pretty text-secundario";
const column = "px-5 sm:px-10 lg:px-16";

// The landing as a ride in seven scenes. The first four scroll over the velodrome (VelodromeStage), which the scroll
// pushes; the other three follow the track out to the bot, the team and the finish.
export default function Home() {
  return (
    <main className="flex flex-1 flex-col">
      <div className="relative">
        <VelodromeStage art={<VelodromeArt />} />

        <section className={`relative flex min-h-svh flex-col pt-24 pb-8 sm:pt-12 sm:pb-12 ${column}`}>
          <h1 className="text-halo flex items-end gap-[0.12em] font-display text-[clamp(5.5rem,min(17vw,24svh),13rem)] leading-[0.78] font-extrabold text-tinta">
            <span className="text-[0.42em]">
              <BrandGlyph />
            </span>
            Inercia
          </h1>
          <p className="text-halo mt-5 max-w-xl font-display text-3xl leading-tight font-semibold text-balance text-tinta sm:text-4xl">
            Lo difícil es empezar. Después, todo empuja.
          </p>
          <p className="text-halo mt-3 max-w-md text-lg text-pretty text-secundario">
            Crea tus hábitos diarios y márcalos cada día que los cumplas. Cada día cumplido suma impulso, y fallar uno
            frena, pero no borra lo andado.
          </p>
          {/* From lg up the starting plate sits on the start line, just under the home straight: the drawing puts that line
              15 % of the screen height right of the middle (velodrome.ts, first camera shot). */}
          <div className="mt-6 flex flex-col gap-3 sm:mt-auto sm:flex-row sm:items-start sm:pt-10 lg:absolute lg:top-[87svh] lg:left-[calc(50%+15svh)] lg:-translate-x-1/2 lg:pt-0">
            <div className="sm:w-80">
              <DemoButton className={demoClass} startLine />
            </div>
            <div className="grid grid-cols-2 gap-3 sm:flex">
              <Link href="/login" className={`${buttonBase} min-h-14 border border-tinta bg-white px-6 text-tinta hover:bg-tiza`}>
                Entrar
              </Link>
              <Link
                href="/registro"
                className={`${buttonBase} min-h-14 border border-pista-azul bg-white px-6 text-pista-azul hover:bg-tiza`}
              >
                Crear cuenta
              </Link>
            </div>
          </div>
        </section>

        <section className={`relative min-h-svh pt-[16svh] ${column}`}>
          <h2 className={`reveal-wipe text-halo ${sceneTitle}`}>Cada día es una lama.</h2>
          <p className={`text-halo ${sceneText}`}>
            Cada vez que cumples un hábito, marcas su día y pones una lama más en la pista. Es un toque, y si se te
            olvidó alguno, lo marcas después desde su historial.
          </p>
        </section>

        <section className={`relative grid min-h-[170svh] content-start gap-10 pt-[16svh] pb-16 lg:min-h-svh lg:grid-cols-[minmax(0,1fr)_auto] ${column}`}>
          <div className="reveal-rise">
            <h2 className={`text-halo ${sceneTitle}`}>La racha es velocidad.</h2>
            <p className={`text-halo ${sceneText}`}>
              Cuantos más días seguidos, más rueda. Cada hábito lleva su racha actual, su mejor racha, el porcentaje de
              los últimos 30 días y un mapa de 12 semanas.
            </p>
            <p className="text-halo mt-6 text-sm font-semibold text-tinta">Una tarjeta con datos de ejemplo, como la verás en la app.</p>
          </div>
          {/* On a phone the card waits high on the screen while the ball gathers speed on the track below it. */}
          <ProductPreview className="reveal-rise sticky top-28 w-full sm:top-44 max-w-md self-start lg:static lg:mt-4 lg:w-auto" />
        </section>

        <section className={`relative min-h-[150svh] pt-[16svh] ${column}`}>
          <h2 className={`reveal-brake text-halo ${sceneTitle}`}>Fallar frena, no borra.</h2>
          <p className={`text-halo ${sceneText}`}>
            Si un día no llegas, queda un hueco en la pista, pero lo andado sigue ahí: tu mejor racha y tus días
            cumplidos no se pierden. Y mientras hoy no acabe, la racha de ayer sigue viva.
          </p>
        </section>
      </div>

      <section className={`relative grid gap-10 border-t-[6px] border-pista-azul py-24 lg:grid-cols-[minmax(0,1fr)_minmax(0,27rem)] ${column}`}>
        <div>
          <h2 className={sceneTitle}>También desde Telegram.</h2>
          <p className={sceneText}>
            Vincula tu cuenta con el bot y marca cualquier día, mira tus estadísticas o crea, renombra y borra hábitos
            sin abrir la web.
          </p>
        </div>
        <figure className="flex flex-col gap-3">
          <figcaption className="text-sm font-semibold text-tinta">Así se ve en Telegram</figcaption>
          <div className="reveal-chat">
            <TelegramPreview />
          </div>
        </figure>
      </section>

      <section className={`relative pt-24 pb-16 ${column}`}>
        <h2 className={sceneTitle}>Hecha por un relevo de agentes.</h2>
        <p className={sceneText}>
          Tres agentes se pasan el testigo en cada tarea, y cada revisión queda escrita en el repo, ronda a ronda.
        </p>
        <ol className="mt-12 madera">
          {lanes.map((lane, i) => (
            <li
              key={lane.name}
              className="relative grid grid-cols-[3rem_minmax(0,1fr)] items-start gap-x-4 border-b border-veta px-4 pt-6 pb-10 last:border-b-0 sm:grid-cols-[4rem_minmax(0,1fr)] sm:px-6"
            >
              <span aria-hidden="true" className="flex h-12 items-center justify-center bg-tinta font-display text-3xl font-bold text-tiza sm:h-14">
                {i + 1}
              </span>
              <div>
                <h3 className="text-3xl font-bold text-tinta sm:text-4xl">{lane.name}</h3>
                <p className="mt-1 max-w-xl text-pretty text-secundario">{lane.text}</p>
              </div>
              <span
                aria-hidden="true"
                style={{ left: `${i * 22}%` }}
                className={`reveal-lane absolute bottom-4 h-1 w-[56%] origin-left ${lane.line}`}
              />
            </li>
          ))}
        </ol>
        <a
          href={REPO}
          className={`mt-10 inline-flex min-h-11 items-center rounded-[3px] font-semibold text-pista-azul underline decoration-2 underline-offset-4 hover:text-tinta ${focusRing}`}
        >
          Ver el repo en GitHub
        </a>
      </section>

      <section className={`relative pb-24 ${column}`}>
        <div aria-hidden="true" className="relative -mx-5 mb-16 h-20 overflow-hidden madera sm:-mx-10 lg:-mx-16">
          <span className="absolute inset-x-0 top-3 h-[3px] bg-pista-azul" />
          <span className="absolute inset-x-0 bottom-11 h-[3px] bg-esprinter" />
          <span className="absolute inset-x-0 bottom-6 h-[3px] bg-tinta" />
          <span className="absolute inset-x-0 bottom-0 h-4 bg-pista-azul" />
          <span className="absolute inset-y-0 left-5 flex w-5 justify-center bg-white sm:left-10 lg:left-16">
            <span className="w-1 bg-tinta" />
          </span>
          <span className="reveal-roll absolute bottom-[26px] left-[4.5rem] size-8 rounded-full bg-tinta sm:left-[6rem] lg:left-[7.5rem]" />
        </div>
        <h2 className={sceneTitle}>Esto no es la meta: es la salida.</h2>
        <p className={sceneText}>
          Prueba la cuenta demo con sus datos de ejemplo, o crea tu cuenta y marca hoy tu primer día.
        </p>
        <p className="mt-3 max-w-md text-pretty text-secundario">
          Nadie más ve tus hábitos: cada cuenta solo puede leer y editar los suyos.
        </p>
        <div className="mt-10 flex flex-col gap-3 sm:flex-row sm:items-start">
          <div className="sm:w-80">
            <DemoButton className={demoClass} />
          </div>
          <Link href="/registro" className={`${buttonBase} min-h-14 border border-pista-azul bg-white px-6 text-pista-azul hover:bg-tiza`}>
            Dale el primer empujón
          </Link>
        </div>
      </section>
    </main>
  );
}

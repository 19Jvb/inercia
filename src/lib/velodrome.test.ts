import { describe, expect, it } from "vitest";
import {
  BALL,
  FOV,
  GAP,
  followFor,
  slatPitch,
  LIGHT,
  PAINT,
  paintedStrips,
  shade,
  surfaceNormal,
  trackFrame,
  REF_ASPECT,
  TRACK,
  bankAt,
  cameraAt,
  frameFor,
  gapEdges,
  gapOpen,
  gapPit,
  isGap,
  lapsAt,
  lowFor,
  project,
  rideAt,
  scrollProgress,
  trackLength,
  trackPoint,
} from "@/lib/velodrome";

const steps = (n: number) => Array.from({ length: n + 1 }, (_, i) => i / n);
const close = (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }) =>
  Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

describe("rideAt", () => {
  it("en la salida la esfera está parada en la línea y no hay ningún día", () => {
    expect(rideAt(0)).toEqual({ distance: 0, days: 0 });
  });

  it("el primer scroll la pone a rodar", () => {
    expect(rideAt(0.02).distance).toBeGreaterThan(0);
  });

  it("al bajar, la distancia y los días nunca bajan", () => {
    let last = rideAt(0);
    for (const p of steps(400)) {
      const now = rideAt(p);
      expect(now.distance).toBeGreaterThanOrEqual(last.distance);
      expect(now.days).toBeGreaterThanOrEqual(last.days);
      last = now;
    }
  });

  it("los días son enteros y nunca más que las lamas recorridas", () => {
    for (const p of steps(100)) {
      const { distance, days } = rideAt(p);
      expect(Number.isInteger(days)).toBe(true);
      expect(days).toBeLessThanOrEqual(Math.floor(distance));
    }
  });

  it("acelera en la racha (escena 3) y frena en el hueco sin pararse (escena 4)", () => {
    const speed = (p: number) => (rideAt(p + 0.01).distance - rideAt(p).distance) / 0.01;
    const lighting = speed(0.3);
    const streak = speed(0.6);
    const braking = speed(0.82);
    expect(streak).toBeGreaterThan(lighting * 1.5);
    expect(braking).toBeLessThan(lighting);
    expect(braking).toBeGreaterThan(0);
  });

  it("en el hueco los días no suben, pero tampoco se borran", () => {
    const start = rideAt(0.75).days;
    const during = rideAt(0.85).days;
    expect(during).toBe(start);
    expect(rideAt(1).days).toBeGreaterThan(during);
    expect(start).toBeGreaterThan(0);
  });

  it("se queda dentro de [0, 1] y cabe en una vuelta", () => {
    expect(rideAt(-1)).toEqual(rideAt(0));
    expect(rideAt(2)).toEqual(rideAt(1));
    expect(rideAt(1).distance).toBeLessThanOrEqual(TRACK.slats);
  });
});

describe("lapsAt", () => {
  it("0 vueltas en la salida y 4 al final del recorrido", () => {
    expect(lapsAt(0)).toBe(0);
    expect(lapsAt(1)).toBe(4);
    expect(lapsAt(2)).toBe(4);
  });

  it("vueltas enteras de 0 a 4 que nunca bajan al bajar", () => {
    let last = 0;
    for (const p of steps(400)) {
      const laps = lapsAt(p);
      expect(Number.isInteger(laps)).toBe(true);
      expect(laps).toBeGreaterThanOrEqual(last);
      expect(laps).toBeLessThanOrEqual(4);
      last = laps;
    }
  });

  it("una vuelta por escena: 1 al dejar la salida, 2 con las lamas pintadas y 3 al llegar al hueco", () => {
    expect(lapsAt(0.3)).toBe(1);
    expect(lapsAt(0.6)).toBe(2);
    expect(lapsAt(0.75)).toBe(3);
  });

  it("en el hueco el marcador se detiene: las mismas vueltas de la frenada a antes del final", () => {
    expect(lapsAt(0.95)).toBe(lapsAt(0.73));
  });
});

describe("isGap", () => {
  it("solo las lamas del hueco", () => {
    expect(isGap(GAP[0] - 1)).toBe(false);
    expect(isGap(GAP[0])).toBe(true);
    expect(isGap(GAP[1] - 1)).toBe(true);
    expect(isGap(GAP[1])).toBe(false);
  });
});

describe("scrollProgress", () => {
  it("0 arriba, 1 al final del recorrido y recortado fuera", () => {
    expect(scrollProgress(0, 3000, 1000)).toBe(0);
    expect(scrollProgress(-1000, 3000, 1000)).toBe(0.5);
    expect(scrollProgress(-2000, 3000, 1000)).toBe(1);
    expect(scrollProgress(500, 3000, 1000)).toBe(0);
    expect(scrollProgress(-9000, 3000, 1000)).toBe(1);
  });

  it("sin recorrido (más bajo que la pantalla) vale 0", () => {
    expect(scrollProgress(0, 800, 1000)).toBe(0);
  });
});

describe("la pista", () => {
  it("es un óvalo cerrado: el final empalma con la salida", () => {
    for (const u of [0, TRACK.width / 2, TRACK.width]) {
      expect(close(trackPoint(0, u), trackPoint(trackLength, u))).toBeLessThan(1e-9);
    }
  });

  it("es continua", () => {
    const n = 2000;
    for (let i = 0; i < n; i++) {
      const a = trackPoint((trackLength * i) / n, TRACK.width);
      const b = trackPoint((trackLength * (i + 1)) / n, TRACK.width);
      expect(close(a, b)).toBeLessThan((trackLength / n) * 2);
    }
  });

  it("el borde interior está en el suelo y el peralte sube más en las curvas que en las rectas", () => {
    expect(trackPoint(0, 0).y).toBe(0);
    expect(bankAt(0)).toBeLessThan(bankAt(TRACK.straight / 2 + (Math.PI * TRACK.radius) / 2));
    const straightTop = trackPoint(0, TRACK.width).y;
    const bendTop = trackPoint(TRACK.straight / 2 + (Math.PI * TRACK.radius) / 2, TRACK.width).y;
    expect(bendTop).toBeGreaterThan(straightTop * 2);
  });

  it("la salida está en la recta de delante, de cara a la cámara", () => {
    expect(trackPoint(0, 0)).toEqual({ x: 0, y: 0, z: TRACK.radius });
  });
});

describe("frameFor", () => {
  it("en pantallas anchas manda el campo vertical y no se desplaza", () => {
    expect(frameFor(REF_ASPECT)).toEqual({ fov: frameFor(2).fov, shift: 0 });
  });

  it("en pantallas estrechas abre el campo para que quepa el ancho y baja la pista", () => {
    const wide = frameFor(REF_ASPECT);
    const phone = frameFor(390 / 844);
    expect(phone.fov).toBeGreaterThan(wide.fov);
    expect(phone.shift).toBeGreaterThan(0);
    expect(phone.shift).toBeLessThan(0.5);
  });
});

describe("cameraAt", () => {
  it("baja hacia la pista en la escena 2", () => {
    expect(cameraAt(0.4).eye.y).toBeLessThan(cameraAt(0).eye.y);
  });

  it("se mueve sin saltos", () => {
    for (const p of steps(200).slice(1)) {
      expect(close(cameraAt(p).eye, cameraAt(p - 1 / 200).eye)).toBeLessThan(0.5);
    }
  });
});

describe("project", () => {
  const camera = { eye: { x: 0, y: 0, z: 10 }, target: { x: 0, y: 0, z: 0 } };

  it("el punto al que mira la cámara cae en el centro", () => {
    expect(project({ x: 0, y: 0, z: 0 }, camera, 50, 2, 100)).toEqual({ x: 100, y: 50 });
  });

  it("arriba es arriba y derecha es derecha", () => {
    const up = project({ x: 0, y: 1, z: 0 }, camera, 50, 2, 100);
    const right = project({ x: 1, y: 0, z: 0 }, camera, 50, 2, 100);
    expect(up.y).toBeLessThan(50);
    expect(right.x).toBeGreaterThan(100);
  });
});

describe("surfaceNormal", () => {
  it("es unitaria y se inclina hacia dentro con el peralte", () => {
    const bend = TRACK.straight / 2 + (Math.PI * TRACK.radius) / 2;
    const n = surfaceNormal(bend);
    expect(Math.hypot(n.x, n.y, n.z)).toBeCloseTo(1, 9);
    expect(n.x).toBeLessThan(0);
    expect(surfaceNormal(0).y).toBeGreaterThan(n.y);
  });
});

describe("shade", () => {
  it("de cara al sol, más claro que de espaldas; y siempre un color #rrggbb", () => {
    const lit = shade(PAINT.lama, LIGHT.sun);
    const away = shade(PAINT.lama, { x: -LIGHT.sun.x, y: -LIGHT.sun.y, z: -LIGHT.sun.z });
    expect(lit).toMatch(/^#[0-9a-f]{6}$/);
    expect(parseInt(lit.slice(1, 3), 16)).toBeGreaterThan(parseInt(away.slice(1, 3), 16));
  });
});

describe("paintedStrips", () => {
  it("las líneas de la pista: la banda azul, la negra, la roja y la azul de stayers, sin otros colores", () => {
    const colors = new Set(paintedStrips().map((s) => s.color));
    expect([...colors].sort()).toEqual([PAINT.azul, PAINT.esprinter, PAINT.tinta, PAINT.stayers].sort());
  });
});

describe("el hueco en la pista", () => {
  const middle = ((GAP[0] + GAP[1]) / 2) * slatPitch;
  const half = ((GAP[1] - GAP[0]) / 2) * slatPitch;
  const lines = paintedStrips().filter((s) => !s.ground && s.color !== PAINT.tinta);

  it("las líneas de las lamas dan la vuelta entera: fuera del hueco, y sobre él en un tramo aparte (el que se va con sus lamas)", () => {
    const outside = lines.filter((s) => !s.gap);
    const over = lines.filter((s) => s.gap);
    expect(outside.length).toBe(2);
    expect(over.map((s) => s.color).sort()).toEqual(outside.map((s) => s.color).sort());
    for (const { a, samples } of outside) {
      for (const t of steps(samples)) expect(close(a(t), trackPoint(middle, TRACK.width / 2))).toBeGreaterThan(half * 0.95);
    }
    for (const { a, b } of over) {
      expect(close(a(0), trackPoint(GAP[0] * slatPitch, 0))).toBeLessThan(TRACK.width);
      expect(close(b(1), trackPoint(GAP[1] * slatPitch, 0))).toBeLessThan(TRACK.width);
      expect(Math.abs(a(0.5).x - trackPoint(middle, 0).x)).toBeLessThan(0.05);
    }
  });

  it("sobre el hueco van aparte solo las tres líneas de las lamas (la negra, la roja y la de stayers): la banda azul del suelo, la barandilla y la línea de salida, no", () => {
    const over = paintedStrips().filter((s) => s.gap);
    expect(over.map((s) => s.color).sort()).toEqual([PAINT.tinta, PAINT.esprinter, PAINT.stayers].sort());
    expect(over.some((s) => s.ground)).toBe(false);
  });

  it("su suelo cubre el hueco de lado a lado, por debajo de las lamas", () => {
    const pit = gapPit();
    expect(close(pit.a(0), trackPoint(GAP[0] * slatPitch, 0))).toBeLessThan(0.1);
    expect(close(pit.b(1), trackPoint(GAP[1] * slatPitch, TRACK.width))).toBeLessThan(0.1);
    expect(pit.a(0.5).y).toBeLessThan(trackPoint(middle, 0).y);
  });
});

describe("gapEdges", () => {
  it("el canto de las dos lamas cortadas, en veta: en cada extremo del hueco, de la superficie al suelo, de lado a lado y hacia dentro", () => {
    const edges = gapEdges();
    expect(edges.map((e) => e.color)).toEqual([PAINT.veta, PAINT.veta]);
    const pit = gapPit();
    const ends = [GAP[0] * slatPitch, GAP[1] * slatPitch];
    edges.forEach((edge, i) => {
      const top = i === 0 ? edge.a : edge.b;
      const bottom = i === 0 ? edge.b : edge.a;
      for (const t of [0, 1]) {
        expect(close(top(t), trackPoint(ends[i], t * TRACK.width))).toBeLessThan(1e-9);
        const floor = (t === 0 ? pit.a : pit.b)(i);
        expect(bottom(t).y).toBeLessThan(top(t).y);
        expect(bottom(t).y).toBeCloseTo(floor.y, 6);
      }
      const inward = Math.abs(bottom(0.5).x - trackPoint(ends[i], 0).x);
      expect(inward).toBeGreaterThan(0.05);
      expect(inward).toBeLessThan(slatPitch / 2);
      expect(Math.sign(bottom(0.5).x - top(0.5).x)).toBe(Math.sign(trackPoint((GAP[0] + GAP[1]) * slatPitch / 2, 0).x - top(0.5).x));
    });
  });
});

describe("gapOpen", () => {
  it("en la salida y en las escenas 2 y 3 las lamas del hueco siguen en su sitio", () => {
    for (const p of steps(100).filter((p) => p <= 0.57)) expect(gapOpen(p), `${p}`).toBe(0);
  });

  it("al llegar a la escena 4 caen, y el hueco queda abierto antes de que la esfera llegue a él y hasta el final", () => {
    const reached = steps(1000).find((p) => rideAt(p).distance >= GAP[0])!;
    expect(gapOpen(reached)).toBe(1);
    for (const p of steps(100).filter((p) => p >= 0.66)) expect(gapOpen(p), `${p}`).toBe(1);
  });

  it("cae sin saltos y nunca vuelve atrás al bajar", () => {
    const values = steps(1000).map(gapOpen);
    for (let i = 1; i < values.length; i++) {
      expect(values[i]).toBeGreaterThanOrEqual(values[i - 1]);
      expect(values[i] - values[i - 1]).toBeLessThan(0.05);
    }
  });

  it("se queda dentro de [0, 1] fuera del recorrido", () => {
    expect(gapOpen(-1)).toBe(0);
    expect(gapOpen(2)).toBe(1);
  });
});

describe("trackFrame", () => {
  it("la dirección de la marcha es la de la pista al avanzar (también en las curvas)", () => {
    for (const at of [0, 6, 10, 20, 30, 40]) {
      const { tx, tz } = trackFrame(at);
      const a = trackPoint(at, 0);
      const b = trackPoint(at + 0.001, 0);
      expect(tx).toBeCloseTo((b.x - a.x) / 0.001, 3);
      expect(tz).toBeCloseTo((b.z - a.z) / 0.001, 3);
    }
  });
});

describe("en pantallas altas, el párrafo de la escena 4 se lee sobre la tiza", () => {
  // Dónde cae un punto en la pantalla (en % del ancho y del alto), con el encuadre que usa la escena 3D.
  const onScreen = (point: { x: number; y: number; z: number }, p: number, aspect: number) => {
    const { fov, shift } = frameFor(aspect);
    const { x, y } = project(point, cameraAt(p, followFor(aspect), lowFor(aspect)), fov, aspect, 100);
    return { x: x / aspect, y: y + shift * 100 };
  };
  const inward = (at: number, u: number) => {
    const p = trackPoint(at, 0);
    const { nx, nz } = trackFrame(at);
    return { x: p.x + nx * u, y: 0, z: p.z + nz * u };
  };
  // La pista: las esquinas de cada lama, la barandilla y el borde de la banda azul.
  const track = Array.from({ length: TRACK.slats * 2 }, (_, i) => (i / 2) * slatPitch).flatMap((at) => [
    trackPoint(at, 0),
    trackPoint(at, TRACK.width),
    { ...trackPoint(at, TRACK.width), y: trackPoint(at, TRACK.width).y + 0.06 },
    inward(at, -0.5),
  ]);
  const gap = trackPoint(((GAP[0] + GAP[1]) / 2) * slatPitch, TRACK.width / 2);

  for (const [w, h] of [
    [390, 844],
    [375, 812],
    [768, 1024],
  ]) {
    // El párrafo sube por la pantalla al bajar: al 75 % de la pantalla con p ≈ 0,78, al 50 % con p ≈ 0,84 y al 25 % con
    // p ≈ 0,9 (en estas pantallas, por debajo de lg). La pista que se ve tiene que quedar por debajo de su borde inferior.
    const below = (p: number) => (p <= 0.8 ? 84 : p <= 0.86 ? 60 : 36);
    it(`a ${w}×${h}, mientras se lee el párrafo la pista que se ve queda por debajo de él, con la esfera y el hueco en pantalla`, () => {
      const aspect = w / h;
      const bad: string[] = [];
      for (const p of steps(100).filter((p) => p >= 0.77)) {
        const high = track.map((point) => onScreen(point, p, aspect)).filter(({ x, y }) => x >= 0 && x <= 100 && y < below(p));
        if (high.length) bad.push(`p=${p}: ${high.length} puntos por encima del ${below(p)} % (el más alto, al ${Math.min(...high.map((q) => q.y)).toFixed(1)} %)`);
        const ground = trackPoint(rideAt(p).distance * slatPitch, BALL.lane);
        const ball = onScreen({ ...ground, y: ground.y + BALL.radius }, p, aspect);
        if (ball.x < 3 || ball.x > 97 || ball.y > 97) bad.push(`p=${p}: la esfera fuera (${ball.x.toFixed(1)}, ${ball.y.toFixed(1)})`);
        const hole = onScreen(gap, p, aspect);
        if (hole.x < 3 || hole.x > 97 || hole.y > 97) bad.push(`p=${p}: el hueco fuera (${hole.x.toFixed(1)}, ${hole.y.toFixed(1)})`);
      }
      expect(bad).toEqual([]);
    });
  }

  it("en pantallas anchas la cámara no cambia (y en la salida, en ninguna)", () => {
    expect(lowFor(1440 / 900)).toBe(0);
    expect(lowFor(390 / 844)).toBe(1);
    expect(cameraAt(0, 1, 1)).toEqual(cameraAt(0));
  });
});

describe("en móvil, la cámara sigue a la esfera", () => {
  // Lo que se ve en estrecho es el marco de REF_ASPECT (ancho REF_ASPECT * 100, alto 100) pegado abajo.
  const ballAt = (p: number) => {
    const at = rideAt(p).distance * slatPitch;
    const ground = trackPoint(at, BALL.lane);
    return { ...ground, y: ground.y + BALL.radius };
  };

  for (const [w, h] of [
    [390, 844],
    [375, 812],
  ]) {
    it(`a ${w}×${h} la esfera está en el encuadre durante todo el recorrido de las escenas 1 a 4`, () => {
      const follow = followFor(w / h);
      for (const p of steps(200)) {
        const { x, y } = project(ballAt(p), cameraAt(p, follow, lowFor(w / h)), FOV, REF_ASPECT, 100);
        expect(x, `p=${p}`).toBeGreaterThan(8);
        expect(x, `p=${p}`).toBeLessThan(REF_ASPECT * 100 - 8);
        expect(y, `p=${p}`).toBeGreaterThan(35);
        expect(y, `p=${p}`).toBeLessThan(97);
      }
    });
  }

  it("solo deja de seguir donde cabe la vuelta entera, y en la salida seguir no cambia nada (el dibujo estático vale para todos)", () => {
    expect(followFor(2.4)).toBe(0);
    expect(followFor(1440 / 900)).toBe(1);
    expect(cameraAt(0.5, 0)).toEqual(cameraAt(0.5));
    expect(cameraAt(0, 1)).toEqual(cameraAt(0));
  });
});

describe("en cualquier pantalla se ve la esfera y, en el frenazo, el hueco", () => {
  // Lo que se ve: en pantallas de REF_ASPECT o más anchas, el alto manda y caben `aspect * 100` de ancho; en las más
  // estrechas, el marco de REF_ASPECT entero, pegado abajo.
  const inFrame = (point: { x: number; y: number; z: number }, p: number, aspect: number, margin: number) => {
    const visible = Math.max(aspect, REF_ASPECT);
    const { x, y } = project(point, cameraAt(p, followFor(aspect), lowFor(aspect)), FOV, visible, 100);
    return x > margin && x < visible * 100 - margin && y > margin && y < 100 - margin;
  };
  const ballAt = (p: number) => {
    const ground = trackPoint(rideAt(p).distance * slatPitch, BALL.lane);
    return { ...ground, y: ground.y + BALL.radius };
  };
  const gap = trackPoint(((GAP[0] + GAP[1]) / 2) * slatPitch, TRACK.width / 2);
  const aspects = Array.from({ length: 40 }, (_, i) => Math.round((0.45 + i * 0.05) * 100) / 100);

  it("la esfera, en todo el recorrido de las escenas 1 a 4, de 0,45 a 2,4 de aspecto", () => {
    const out = aspects.flatMap((aspect) => steps(200).filter((p) => !inFrame(ballAt(p), p, aspect, 3)).map((p) => `${aspect}@${p}`));
    expect(out).toEqual([]);
  });

  it("el hueco, cuando la esfera ya lo ha pasado (del final del frenazo al final del recorrido)", () => {
    const out = aspects.flatMap((aspect) => steps(100).filter((p) => p >= 0.88).filter((p) => !inFrame(gap, p, aspect, 3)).map((p) => `${aspect}@${p}`));
    expect(out).toEqual([]);
  });
});

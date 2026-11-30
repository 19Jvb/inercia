// The landing's velodrome: the oval track, the ride the scroll of the first four scenes pushes, and the camera that
// watches it. Pure numbers, shared by the 3D scene and its static drawing so both frame the same picture.

export type Point = { x: number; y: number; z: number };
export type Camera = { eye: Point; target: Point };

// Two straights joined by two half-circle bends; `radius` is the inner edge's and `slats` the slats in one lap.
export const TRACK = { straight: 9, radius: 4, width: 1.6, slats: 90 };
const HALF = TRACK.straight / 2;
const BEND = Math.PI * TRACK.radius;
export const trackLength = 2 * TRACK.straight + 2 * BEND;
export const slatPitch = trackLength / TRACK.slats;

// The ends of the bends along the inner edge, from the start line (the middle of the front straight) anticlockwise.
const RIGHT_BEND = [HALF, HALF + BEND];
const LEFT_BEND = [3 * HALF + BEND, 3 * HALF + 2 * BEND];

const STRAIGHT_BANK = (12 * Math.PI) / 180;
const BEND_BANK = (42 * Math.PI) / 180;
const BANK_EASE = 3;

const wrap = (s: number) => ((s % trackLength) + trackLength) % trackLength;
const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

// The inner edge at s: where it is and which way is outwards (both on the ground).
function innerEdge(at: number) {
  const s = wrap(at);
  const r = TRACK.radius;
  if (s < RIGHT_BEND[0]) return { x: s, z: r, nx: 0, nz: 1 };
  if (s < RIGHT_BEND[1]) {
    const a = (s - RIGHT_BEND[0]) / r;
    return { x: HALF + r * Math.sin(a), z: r * Math.cos(a), nx: Math.sin(a), nz: Math.cos(a) };
  }
  if (s < LEFT_BEND[0]) return { x: HALF - (s - RIGHT_BEND[1]), z: -r, nx: 0, nz: -1 };
  if (s < LEFT_BEND[1]) {
    const a = (s - LEFT_BEND[0]) / r;
    return { x: -HALF - r * Math.sin(a), z: -r * Math.cos(a), nx: -Math.sin(a), nz: -Math.cos(a) };
  }
  return { x: -HALF + (s - LEFT_BEND[1]), z: r, nx: 0, nz: 1 };
}

// The banking at s, in radians: steep in the bends, shallow on the straights, eased in and out of each bend.
export function bankAt(at: number): number {
  const s = wrap(at);
  const inside = (b: number[]) => s >= b[0] && s <= b[1];
  const gap = (x: number) => Math.min(Math.abs(s - x), trackLength - Math.abs(s - x));
  const depth = inside(RIGHT_BEND)
    ? Math.min(s - RIGHT_BEND[0], RIGHT_BEND[1] - s)
    : inside(LEFT_BEND)
      ? Math.min(s - LEFT_BEND[0], LEFT_BEND[1] - s)
      : -Math.min(...[...RIGHT_BEND, ...LEFT_BEND].map(gap));
  return lerp(STRAIGHT_BANK, BEND_BANK, smoothstep(-BANK_EASE / 2, BANK_EASE / 2, depth));
}

// The direction of travel and the outward normal (on the ground) at s, with the banking there.
export function trackFrame(at: number) {
  const { nx, nz } = innerEdge(at);
  return { tx: nz, tz: -nx, nx, nz, bank: bankAt(at) };
}

// A point of the riding surface: s along the inner edge and u across the track, up the banking (0 = the inner edge).
export function trackPoint(at: number, u: number): Point {
  const { x, z, nx, nz } = innerEdge(at);
  const bank = bankAt(at);
  const out = u * Math.cos(bank);
  return { x: x + nx * out, y: u * Math.sin(bank), z: z + nz * out };
}

// The ride, as (scroll progress, slats ridden): parked on the line, the first scroll sets it rolling, it lights the
// slats one by one round the right bend (scene 2), gathers speed (scene 3), brakes over a gap of missing slats in the
// back straight without stopping and picks up again (scene 4). The gap is where every screen sees it open: the back
// straight faces the camera, tilted towards it by the banking. The days are the lit slats: the gap adds none but takes
// none away.
const RIDE: [number, number][] = [
  [0, 0],
  [0.04, 0.6],
  [0.45, 18],
  [0.72, 42],
  [0.9, 48],
  [1, 52],
];
export const GAP: [number, number] = [42, 48];

export const isGap = (slat: number) => slat >= GAP[0] && slat < GAP[1];

export function rideAt(progress: number): { distance: number; days: number } {
  const p = Math.min(1, Math.max(0, progress));
  const i = Math.max(1, RIDE.findIndex(([at]) => at >= p));
  const [p0, d0] = RIDE[i - 1];
  const [p1, d1] = RIDE[i];
  const distance = lerp(d0, d1, (p - p0) / (p1 - p0));
  const ridden = Math.floor(distance);
  return { distance, days: Math.min(ridden, GAP[0]) + Math.max(0, ridden - GAP[1]) };
}

// The laps the scoreboard counts, one per scene: the start left behind, the slats lit, the streak run up to the gap and,
// once the ball is past the gap at the end of the ride, the fourth. Over the gap the count stops.
const LAPS = [0.2, 0.45, 0.72, 1];
export const lapsAt = (progress: number) => LAPS.filter((at) => progress >= at).length;

// How far the scroll has gone through a block whose top is `top` px from the viewport's (0 at its top, 1 when its
// bottom meets the viewport's bottom).
export function scrollProgress(top: number, height: number, viewport: number): number {
  const range = height - viewport;
  return range > 0 ? Math.min(1, Math.max(0, -top / range)) : 0;
}

// The framing: the vertical field of view rules on screens at least REF_ASPECT wide (wider ones see more of the sides);
// on narrower ones the field opens so that width still fits, and the picture drops to the bottom (`shift`, a fraction
// of the height). The static drawing does the same with preserveAspectRatio="xMidYMax meet" on a REF_ASPECT viewBox,
// drawing past its sides.
export const REF_ASPECT = 0.62;
export const FOV = 24;

export function frameFor(aspect: number): { fov: number; shift: number } {
  if (aspect >= REF_ASPECT) return { fov: FOV, shift: 0 };
  const half = Math.atan((Math.tan((FOV * Math.PI) / 360) * REF_ASPECT) / aspect);
  return { fov: (half * 360) / Math.PI, shift: (1 - aspect / REF_ASPECT) / 2 };
}

// The camera from the banking, keeping the track in the lower half of the screen (the text goes above): over the start
// for the first viewport, down to the track and round the right bend for the slats, along with the ball as it speeds
// down the back straight, and up over the whole lap for the gap.
const SHOTS: [number, Camera][] = [
  [0, { eye: { x: -3, y: 8, z: 24 }, target: { x: -0.9, y: 2, z: 0 } }],
  [0.4, { eye: { x: 2, y: 7.5, z: 21 }, target: { x: 3, y: 1.5, z: 0 } }],
  [0.7, { eye: { x: -4, y: 7, z: 21 }, target: { x: -1.5, y: 2.2, z: -1 } }],
  [1, { eye: { x: 0, y: 13, z: 26 }, target: { x: 0, y: 2.6, z: 0 } }],
];
const mix = (a: Point, b: Point, t: number): Point => ({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), z: lerp(a.z, b.z, t) });

// How much the camera pans along with the ball: fully wherever the lap does not fit across the screen (from phones to
// a 16:10 laptop), easing off on the widest screens, where the whole lap, ball and gap included, is in the picture.
export const followFor = (aspect: number) => Math.min(1, Math.max(0, (2.2 - aspect) / 0.6));

// On tall screens the paragraph of scene 4 takes the middle of the screen: from the end of the streak the camera looks
// up (`low`, from 0 to 1) and leaves only the back straight, with the ball and the gap, along the bottom edge.
const LOOK_UP = 3.6;
export const lowFor = (aspect: number) => Math.min(1, Math.max(0, (1.2 - aspect) / 0.3));

export function cameraAt(progress: number, follow = 0, low = 0): Camera {
  const p = Math.min(1, Math.max(0, progress));
  const i = Math.max(1, SHOTS.findIndex(([at]) => at >= p));
  const [p0, a] = SHOTS[i - 1];
  const [p1, b] = SHOTS[i];
  const t = smoothstep(p0, p1, p);
  const eye = mix(a.eye, b.eye, t);
  const target = mix(a.target, b.target, t);
  // Following keeps the ball as far from the middle of the picture as it is at the start, so at the start it changes
  // nothing; past the gap the camera stays on it and lets the ball roll on.
  const ball = trackPoint(Math.min(rideAt(p).distance, GAP[1]) * slatPitch, BALL.lane).x;
  const pan = follow * (ball - (trackPoint(0, BALL.lane).x - SHOTS[0][1].target.x) - target.x);
  const up = low * LOOK_UP * smoothstep(0.68, 0.78, p);
  return { eye: { ...eye, x: eye.x + pan }, target: { ...target, x: target.x + pan, y: target.y + up } };
}

// Where a point lands in a viewBox `aspect * height` wide and `height` tall, seen by a perspective camera with a
// vertical field of view of `fov` degrees (as three.js draws it).
export function project(point: Point, { eye, target }: Camera, fov: number, aspect: number, height: number) {
  const sub = (a: Point, b: Point) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
  const dot = (a: Point, b: Point) => a.x * b.x + a.y * b.y + a.z * b.z;
  const cross = (a: Point, b: Point) => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
  const unit = (a: Point) => {
    const l = Math.hypot(a.x, a.y, a.z);
    return { x: a.x / l, y: a.y / l, z: a.z / l };
  };
  const forward = unit(sub(target, eye));
  const right = unit(cross(forward, { x: 0, y: 1, z: 0 }));
  const up = cross(right, forward);
  const d = sub(point, eye);
  const depth = dot(d, forward) * Math.tan((fov * Math.PI) / 360);
  const width = aspect * height;
  return { x: ((dot(d, right) / (depth * aspect) + 1) / 2) * width, y: ((1 - dot(d, up) / depth) / 2) * height };
}

// The closed palette of the identity (globals.css), for the drawing, the scene and the brand's icons. The slats are
// pine (lama and veta, one and the other, like planks); a lit slat is a marked day, in the sample habit's blue (the
// band's) lightened with 30 % tiza: in the band's own tone the lit track would merge with it, and any lighter it
// would swallow the stayers' line.
export const PAINT = {
  tiza: "#f7f4ee",
  lama: "#e8dcc6",
  veta: "#d6c4a4",
  azul: "#2e5ba8",
  stayers: "#8fa7cf",
  tinta: "#16202e",
  esprinter: "#c2452e",
  marcada: "#6a89bd",
};
export const slatWood = (slat: number) => (slat % 2 ? PAINT.veta : PAINT.lama);

// The light of the scene: a hemisphere (sky above, the tiza floor bouncing below) and a sun from the front right.
// `shade` lights a flat colour the way three.js lights a Lambert surface, so the drawing matches the first frame.
const SUN = { x: 5, y: 10, z: 7 };
const SUN_LENGTH = Math.hypot(SUN.x, SUN.y, SUN.z);
export const LIGHT = {
  sky: "#ffffff",
  ground: PAINT.tiza,
  hemi: 2.2,
  sun: { x: SUN.x / SUN_LENGTH, y: SUN.y / SUN_LENGTH, z: SUN.z / SUN_LENGTH },
  sunIntensity: 1,
};

const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toSrgb = (c: number) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);
const channels = (hex: string) => [1, 3, 5].map((i) => toLinear(parseInt(hex.slice(i, i + 2), 16) / 255));

export function shade(hex: string, normal: Point): string {
  const up = 0.5 * normal.y + 0.5;
  const sun = Math.max(0, normal.x * LIGHT.sun.x + normal.y * LIGHT.sun.y + normal.z * LIGHT.sun.z) * LIGHT.sunIntensity;
  const sky = channels(LIGHT.sky);
  const ground = channels(LIGHT.ground);
  return `#${channels(hex)
    .map((c, i) => {
      const light = lerp(ground[i], sky[i], up) * LIGHT.hemi + sun;
      const out = Math.round(Math.min(1, toSrgb((c * light) / Math.PI)) * 255);
      return out.toString(16).padStart(2, "0");
    })
    .join("")}`;
}

// The up of the riding surface at s: tilted towards the inside by the banking.
export function surfaceNormal(at: number): Point {
  const { nx, nz, bank } = trackFrame(at);
  return { x: -nx * Math.sin(bank), y: Math.cos(bank), z: -nz * Math.sin(bank) };
}

// The slats (one per day, a hair of a gap between them), the ball and how high the paint sits over the wood.
export const SLAT = { length: 0.88, thickness: 0.07 };
export const BALL = { radius: 0.3, lane: 1.05 };
const PAINT_LIFT = 0.01;

const lifted = (at: number, u: number, lift: number): Point => {
  const p = trackPoint(at, u);
  const n = surfaceNormal(at);
  return { x: p.x + n.x * lift, y: p.y + n.y * lift, z: p.z + n.z * lift };
};

// The flat apron inside the track (u < 0), on the ground.
const apron = (at: number, u: number): Point => {
  const { x, z } = trackPoint(at, 0);
  const { nx, nz } = trackFrame(at);
  return { x: x + nx * u, y: PAINT_LIFT / 2, z: z + nz * u };
};

// `ground`: flat on the floor, under the wood. `gap`: painted on the gap's slats, so it goes when they fall.
export type Strip = { color: string; samples: number; a: (t: number) => Point; b: (t: number) => Point; ground?: true; gap?: true };

// The lines on the slats run round the whole lap in two pieces: from one end of the gap to the other, and over it.
const GAP_FROM = GAP[0] * slatPitch;
const GAP_TO = GAP[1] * slatPitch;
const lap = (u0: number, u1: number, color: string): Strip[] => {
  const strip = (from: number, length: number, samples: number): Strip => ({
    color,
    samples,
    a: (t) => lifted(from + t * length, u0, PAINT_LIFT),
    b: (t) => lifted(from + t * length, u1, PAINT_LIFT),
  });
  return [strip(GAP_TO, trackLength - (GAP_TO - GAP_FROM), 180), { ...strip(GAP_FROM, GAP_TO - GAP_FROM, 12), gap: true }];
};

// The gap opens when the ride reaches scene 4: until then its slats are in place, and then they fall into the pit.
export const gapOpen = (progress: number) => smoothstep(0.58, 0.64, progress);

// The floor of the gap, as deep as a slat: the 3D shows it, in ink, once the gap's slats have fallen.
export const gapPit = (): Strip => ({
  color: PAINT.tinta,
  samples: 12,
  a: (t) => lifted(GAP_FROM + t * (GAP_TO - GAP_FROM), 0, -SLAT.thickness),
  b: (t) => lifted(GAP_FROM + t * (GAP_TO - GAP_FROM), TRACK.width, -SLAT.thickness),
});

// The cut ends of the slats on either side of the gap, in veta: a slope from the surface down to the pit's floor, a
// little way in, so the edge shows from above.
const EDGE = 0.12;
export const gapEdges = (): Strip[] => [
  { color: PAINT.veta, samples: 1, a: (t) => lifted(GAP_FROM, t * TRACK.width, 0), b: (t) => lifted(GAP_FROM + EDGE, t * TRACK.width, -SLAT.thickness) },
  { color: PAINT.veta, samples: 1, a: (t) => lifted(GAP_TO - EDGE, t * TRACK.width, -SLAT.thickness), b: (t) => lifted(GAP_TO, t * TRACK.width, 0) },
];

// What is painted on the track, as strips between two edges (t from 0 to 1 along each): the blue band on the apron,
// the black measuring line, the red sprinter line, the blue stayers' line, the black rail along the top and the black
// start line across the home straight.
export function paintedStrips(): Strip[] {
  const w = TRACK.width;
  return [
    { color: PAINT.azul, samples: 180, a: (t) => apron(t * trackLength, -0.5), b: (t) => apron(t * trackLength, 0), ground: true },
    ...lap(0.05, 0.085, PAINT.tinta),
    ...lap(0.27, 0.305, PAINT.esprinter),
    ...lap(0.86, 0.895, PAINT.stayers),
    {
      color: PAINT.tinta,
      samples: 180,
      a: (t) => trackPoint(t * trackLength, w),
      b: (t) => {
        const p = trackPoint(t * trackLength, w);
        return { x: p.x, y: p.y + 0.06, z: p.z };
      },
    },
    { color: PAINT.tinta, samples: 2, a: (t) => lifted(-0.05, t * w, PAINT_LIFT * 2), b: (t) => lifted(0.05, t * w, PAINT_LIFT * 2) },
  ];
}

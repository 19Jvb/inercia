import {
  BALL,
  FOV,
  PAINT,
  REF_ASPECT,
  SLAT,
  TRACK,
  cameraAt,
  isGap,
  paintedStrips,
  project,
  shade,
  slatPitch,
  slatWood,
  surfaceNormal,
  trackPoint,
  type Point,
} from "@/lib/velodrome";

// The track at the start, drawn with the scene's own geometry, camera and light: the picture the 3D opens on. It is
// what shows while three.js loads, without WebGL, without JavaScript and with reduced motion.
const HEIGHT = 100;
const camera = cameraAt(0);
const at = (p: Point) => project(p, camera, FOV, REF_ASPECT, HEIGHT);
const path = (points: Point[]) => `M${points.map((p) => at(p)).map(({ x, y }) => `${x.toFixed(2)} ${y.toFixed(2)}`).join("L")}Z`;
const far = (p: Point) => -Math.hypot(p.x - camera.eye.x, p.y - camera.eye.y, p.z - camera.eye.z);

// The gap's slats are missing: in their place, the pit in translucent ink.
const slats = Array.from({ length: TRACK.slats }, (_, i) => {
  const from = (i + (1 - SLAT.length) / 2) * slatPitch;
  const to = from + SLAT.length * slatPitch;
  const middle = (from + to) / 2;
  return {
    depth: far(trackPoint(middle, TRACK.width / 2)),
    d: path([trackPoint(from, 0), trackPoint(to, 0), trackPoint(to, TRACK.width), trackPoint(from, TRACK.width)]),
    fill: shade(slatWood(i), surfaceNormal(middle)),
    gap: isGap(i),
  };
}).sort((a, b) => a.depth - b.depth);
const wood = slats.filter((slat) => !slat.gap);
const gap = slats.filter((slat) => slat.gap);

const strips = paintedStrips().map(({ color, samples, a, b, ground }) => {
  const ts = Array.from({ length: samples + 1 }, (_, i) => i / samples);
  return { color, ground, d: path([...ts.map(a), ...ts.reverse().map(b)]) };
});
const strip = ({ color, d }: { color: string; d: string }, i: number) => <path key={i} d={d} fill={color} />;

const ballCentre = (() => {
  const p = trackPoint(0, BALL.lane);
  const n = surfaceNormal(0);
  return { x: p.x + n.x * BALL.radius, y: p.y + n.y * BALL.radius, z: p.z + n.z * BALL.radius };
})();
const ball = at(ballCentre);
const ballRadius = ball.y - at({ ...ballCentre, y: ballCentre.y + BALL.radius }).y;

// The pine's grain: fine wavy streaks along the slats (in the drawing, up and down), a shade of veta towards the ink.
const GRAIN = "#a69b86";

export function VelodromeArt() {
  return (
    <svg
      aria-hidden="true"
      viewBox={`0 0 ${REF_ASPECT * HEIGHT} ${HEIGHT}`}
      preserveAspectRatio="xMidYMax meet"
      className="absolute inset-0 size-full"
    >
      <defs>
        <pattern id="veta-pista" patternUnits="userSpaceOnUse" width="1.2" height="9">
          <g fill="none" stroke={GRAIN} strokeWidth="0.1" strokeOpacity="0.5">
            <path d="M0.3 0C0.5 2.4 0.1 5.6 0.3 9" />
            <path d="M0.85 0C0.7 3 1.05 5.2 0.85 9" />
          </g>
        </pattern>
      </defs>
      {strips.filter((s) => s.ground).map(strip)}
      <g data-hueco fill={PAINT.tinta} fillOpacity="0.45">
        {gap.map((slat, i) => (
          <path key={i} d={slat.d} />
        ))}
      </g>
      {wood.map((slat, i) => (
        <path key={i} d={slat.d} fill={slat.fill} />
      ))}
      <g fill="url(#veta-pista)">
        {wood.map((slat, i) => (
          <path key={i} d={slat.d} />
        ))}
      </g>
      {strips.filter((s) => !s.ground).map(strip)}
      <circle cx={ball.x.toFixed(2)} cy={ball.y.toFixed(2)} r={ballRadius.toFixed(2)} fill={PAINT.tinta} />
    </svg>
  );
}

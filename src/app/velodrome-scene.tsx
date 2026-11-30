"use client";

import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import {
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  type Group,
  type InstancedMesh,
  Matrix4,
  type Mesh,
  Quaternion,
  SRGBColorSpace,
  Vector3,
} from "three";
import {
  BALL,
  FOV,
  LIGHT,
  PAINT,
  SLAT,
  TRACK,
  cameraAt,
  followFor,
  frameFor,
  gapEdges,
  gapOpen,
  gapPit,
  isGap,
  lowFor,
  paintedStrips,
  rideAt,
  slatPitch,
  slatWood,
  surfaceNormal,
  trackFrame,
  trackPoint,
  type Point,
  type Strip,
} from "@/lib/velodrome";

type Props = { progress: () => number; onReady: () => void };

// The velodrome in WebGL: only rendered on demand (a scroll, or the ball still catching up with it) and never while
// the canvas is off screen.
export default function VelodromeScene({ progress, onReady }: Props) {
  return (
    <Canvas
      flat
      dpr={[1, 1.5]}
      frameloop="demand"
      gl={{ alpha: false, antialias: true, powerPreference: "low-power" }}
      camera={{ fov: FOV, near: 2, far: 80 }}
    >
      <color attach="background" args={[PAINT.tiza]} />
      <hemisphereLight args={[LIGHT.sky, LIGHT.ground, LIGHT.hemi]} />
      <directionalLight position={[LIGHT.sun.x, LIGHT.sun.y, LIGHT.sun.z]} intensity={LIGHT.sunIntensity} />
      <Ride progress={progress} onReady={onReady} />
    </Canvas>
  );
}

const vector = ({ x, y, z }: Point) => new Vector3(x, y, z);
const WOOD = Array.from({ length: TRACK.slats }, (_, i) => new Color(slatWood(i)));
const LIT = new Color(PAINT.marcada);
// The varnish: a soft sheen where the sun catches the slats.
const VARNISH = new Color("#4a4236");
// The paint and the ball's shadow lie a hair over the wood: pulled towards the camera in the depth test so they never
// flicker through it.
const OVER_WOOD = { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 };
// How fast the ride catches up with the scroll (per second): the ball keeps a little inertia.
const CATCH_UP = 5;

// Strips (see paintedStrips) as one band of triangles.
function stripGeometry(strips: Strip[]) {
  const positions: number[] = [];
  const indices: number[] = [];
  for (const { samples, a, b } of strips) {
    const base = positions.length / 3;
    for (let i = 0; i <= samples; i++) {
      for (const p of [a(i / samples), b(i / samples)]) positions.push(p.x, p.y, p.z);
      if (i < samples) {
        const k = base + i * 2;
        indices.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  return geometry;
}

// One geometry per paint, the lines over the gap apart (they go with its slats).
function paintGeometries(gap: boolean) {
  const byColor = new Map<string, Strip[]>();
  for (const strip of paintedStrips().filter((s) => !s.gap === !gap)) byColor.set(strip.color, [...(byColor.get(strip.color) ?? []), strip]);
  return [...byColor].map(([color, strips]) => ({ color, geometry: stripGeometry(strips) }));
}

// The pine's grain, drawn in code (no image is downloaded): fine streaks along the slat, on white, so that the slat's
// own colour (lama, veta or lit) shows through. The varnish is the material's sheen.
function grainTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    for (let i = 0; i < 12; i++) {
      const x0 = ((i + 0.5) * canvas.width) / 12;
      ctx.strokeStyle = `rgba(96, 70, 36, ${0.12 + 0.06 * (i % 3)})`;
      ctx.lineWidth = 0.8 + 0.5 * ((i * 5) % 3);
      ctx.beginPath();
      for (let y = 0; y <= canvas.height; y += 8) {
        const x = x0 + 1.6 * Math.sin(y / 37 + i) + 0.7 * Math.sin(y / 11 + i * 2);
        if (y === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

// Each slat as a box laid across the track, along the direction of travel and tilted by the banking, sunk by `drop`
// (in slat thicknesses). A gap's slat that has fallen through the pit is gone.
const MISSING = new Matrix4().makeScale(0, 0, 0);
const FALL = 1.2;
function slatMatrix(i: number, drop = 0) {
  if (drop >= FALL) return MISSING;
  const at = (i + 0.5) * slatPitch;
  const { tx, tz, nx, nz, bank } = trackFrame(at);
  const along = new Vector3(tx, 0, tz);
  const up = vector(surfaceNormal(at));
  const across = new Vector3(nx * Math.cos(bank), Math.sin(bank), nz * Math.cos(bank));
  const centre = vector(trackPoint(at, TRACK.width / 2)).addScaledVector(up, -SLAT.thickness * (0.5 + drop));
  return new Matrix4()
    .makeBasis(along, up, across)
    .scale(new Vector3(SLAT.length * slatPitch, SLAT.thickness, TRACK.width))
    .setPosition(centre);
}
const GAP_SLATS = Array.from({ length: TRACK.slats }, (_, i) => i).filter(isGap);

function Ride({ progress, onReady }: Props) {
  const slats = useRef<InstancedMesh>(null);
  const ball = useRef<Mesh>(null);
  const shadow = useRef<Mesh>(null);
  const gapPaint = useRef<Group>(null);
  const hole = useRef<Group>(null);
  const paints = useMemo(() => paintGeometries(false), []);
  const gapPaints = useMemo(() => paintGeometries(true), []);
  const pit = useMemo(() => stripGeometry([gapPit()]), []);
  const edges = useMemo(() => stripGeometry(gapEdges()), []);
  const grain = useMemo(() => grainTexture(), []);
  const box = useMemo(() => new BoxGeometry(1, 1, 1), []);
  const ride = useRef({ shown: -1, lit: -1, open: 0, rolled: 0, visible: true, ready: false });
  const invalidate = useThree((state) => state.invalidate);
  const canvas = useThree((state) => state.gl.domElement);

  useLayoutEffect(() => {
    const mesh = slats.current;
    if (!mesh) return;
    for (let i = 0; i < TRACK.slats; i++) {
      mesh.setMatrixAt(i, slatMatrix(i));
      mesh.setColorAt(i, WOOD[i]);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }, []);

  // A scroll asks for a frame; off screen, nothing does.
  useEffect(() => {
    const state = ride.current;
    const observer = new IntersectionObserver(([entry]) => {
      state.visible = entry.isIntersecting;
      if (state.visible) invalidate();
    });
    observer.observe(canvas);
    const onScroll = () => {
      if (state.visible) invalidate();
    };
    addEventListener("scroll", onScroll, { passive: true });
    return () => {
      observer.disconnect();
      removeEventListener("scroll", onScroll);
    };
  }, [canvas, invalidate]);

  useFrame(({ camera, size }, delta) => {
    const state = ride.current;
    const target = progress();
    const step = Math.min(delta, 1 / 20);
    const shown = state.shown < 0 ? target : state.shown + (target - state.shown) * (1 - Math.exp(-CATCH_UP * step));
    const settled = Math.abs(target - shown) < 1e-4;
    state.shown = settled ? target : shown;

    const { distance } = rideAt(state.shown);
    const at = distance * slatPitch;
    const mesh = slats.current;
    const lit = Math.floor(distance);
    if (mesh && lit !== state.lit) {
      for (let i = 0; i < TRACK.slats; i++) mesh.setColorAt(i, i < lit && !isGap(i) ? LIT : WOOD[i]);
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      state.lit = lit;
    }
    // The gap: its slats fall into the pit when the ride reaches scene 4, and the lines on them go first.
    const open = gapOpen(state.shown);
    if (mesh && open !== state.open) {
      for (const i of GAP_SLATS) mesh.setMatrixAt(i, slatMatrix(i, open * FALL));
      mesh.instanceMatrix.needsUpdate = true;
      state.open = open;
    }
    if (gapPaint.current) gapPaint.current.visible = open === 0;
    // Until then the pit stays hidden: it would show through the seams between the slats.
    if (hole.current) hole.current.visible = open > 0;

    const up = vector(surfaceNormal(at));
    const { tx, tz } = trackFrame(at);
    const ground = vector(trackPoint(at, BALL.lane));
    if (ball.current) {
      const axis = new Vector3().crossVectors(up, new Vector3(tx, 0, tz)).normalize();
      ball.current.position.copy(ground).addScaledVector(up, BALL.radius);
      ball.current.quaternion.premultiply(new Quaternion().setFromAxisAngle(axis, (at - state.rolled) / BALL.radius));
      state.rolled = at;
    }
    if (shadow.current) {
      shadow.current.position.copy(ground).addScaledVector(up, 0.006);
      shadow.current.quaternion.setFromUnitVectors(new Vector3(0, 0, 1), up);
    }

    const aspect = size.width / size.height;
    const { eye, target: look } = cameraAt(state.shown, followFor(aspect), lowFor(aspect));
    const { fov, shift } = frameFor(aspect);
    if ("fov" in camera) {
      camera.fov = fov;
      camera.setViewOffset(size.width, size.height, 0, -shift * size.height, size.width, size.height);
    }
    camera.position.copy(vector(eye));
    camera.lookAt(vector(look));
    camera.updateProjectionMatrix();

    if (!state.ready) {
      state.ready = true;
      onReady();
    }
    if (!settled && state.visible) invalidate();
  });

  return (
    <>
      <instancedMesh ref={slats} args={[box, undefined, TRACK.slats]} frustumCulled={false}>
        <meshPhongMaterial map={grain} specular={VARNISH} shininess={24} />
      </instancedMesh>
      <group ref={hole} visible={false}>
        <mesh geometry={pit}>
          <meshBasicMaterial color={PAINT.tinta} side={DoubleSide} />
        </mesh>
        <mesh geometry={edges}>
          <meshBasicMaterial color={PAINT.veta} side={DoubleSide} />
        </mesh>
      </group>
      {paints.map(({ color, geometry }) => (
        <mesh key={color} geometry={geometry}>
          <meshBasicMaterial color={color} side={DoubleSide} {...OVER_WOOD} />
        </mesh>
      ))}
      <group ref={gapPaint}>
        {gapPaints.map(({ color, geometry }) => (
          <mesh key={color} geometry={geometry}>
            <meshBasicMaterial color={color} side={DoubleSide} {...OVER_WOOD} />
          </mesh>
        ))}
      </group>
      <mesh ref={shadow}>
        <circleGeometry args={[BALL.radius * 1.1, 32]} />
        <meshBasicMaterial color={PAINT.tinta} transparent opacity={0.18} depthWrite={false} {...OVER_WOOD} />
      </mesh>
      <mesh ref={ball}>
        <sphereGeometry args={[BALL.radius, 32, 16]} />
        <meshPhongMaterial color={PAINT.tinta} shininess={60} />
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[BALL.radius * 1.002, 0.014, 6, 48]} />
          <meshBasicMaterial color={PAINT.tiza} />
        </mesh>
      </mesh>
    </>
  );
}

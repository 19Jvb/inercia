"use client";

import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import {
  BoxGeometry,
  BufferGeometry,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  type InstancedMesh,
  Matrix4,
  type Mesh,
  Quaternion,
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
  isGap,
  paintedStrips,
  rideAt,
  slatPitch,
  slatWood,
  surfaceNormal,
  trackFrame,
  trackPoint,
  type Point,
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
// The paint and the ball's shadow lie a hair over the wood: pulled towards the camera in the depth test so they never
// flicker through it.
const OVER_WOOD = { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 };
// How fast the ride catches up with the scroll (per second): the ball keeps a little inertia.
const CATCH_UP = 5;

// One geometry per paint: each strip of paintedStrips() as a band of triangles.
function paintGeometries() {
  const byColor = new Map<string, { positions: number[]; indices: number[] }>();
  for (const { color, samples, a, b } of paintedStrips()) {
    const geometry = byColor.get(color) ?? { positions: [], indices: [] };
    const base = geometry.positions.length / 3;
    for (let i = 0; i <= samples; i++) {
      for (const p of [a(i / samples), b(i / samples)]) geometry.positions.push(p.x, p.y, p.z);
      if (i < samples) {
        const k = base + i * 2;
        geometry.indices.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
      }
    }
    byColor.set(color, geometry);
  }
  return [...byColor].map(([color, { positions, indices }]) => {
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
    geometry.setIndex(indices);
    return { color, geometry };
  });
}

// Each slat as a box laid across the track, along the direction of travel and tilted by the banking.
function slatMatrices() {
  return Array.from({ length: TRACK.slats }, (_, i) => {
    const at = (i + 0.5) * slatPitch;
    const { tx, tz, nx, nz, bank } = trackFrame(at);
    const along = new Vector3(tx, 0, tz);
    const up = vector(surfaceNormal(at));
    const across = new Vector3(nx * Math.cos(bank), Math.sin(bank), nz * Math.cos(bank));
    const centre = vector(trackPoint(at, TRACK.width / 2)).addScaledVector(up, -SLAT.thickness / 2);
    return new Matrix4()
      .makeBasis(along, up, across)
      .scale(new Vector3(SLAT.length * slatPitch, SLAT.thickness, TRACK.width))
      .setPosition(centre);
  });
}

function Ride({ progress, onReady }: Props) {
  const slats = useRef<InstancedMesh>(null);
  const ball = useRef<Mesh>(null);
  const shadow = useRef<Mesh>(null);
  const paints = useMemo(() => paintGeometries(), []);
  const box = useMemo(() => new BoxGeometry(1, 1, 1), []);
  const ride = useRef({ shown: -1, lit: -1, rolled: 0, visible: true, ready: false });
  const invalidate = useThree((state) => state.invalidate);
  const canvas = useThree((state) => state.gl.domElement);

  useLayoutEffect(() => {
    const mesh = slats.current;
    if (!mesh) return;
    slatMatrices().forEach((matrix, i) => {
      mesh.setMatrixAt(i, matrix);
      mesh.setColorAt(i, WOOD[i]);
    });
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
    const { eye, target: look } = cameraAt(state.shown, followFor(aspect));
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
        <meshLambertMaterial />
      </instancedMesh>
      {paints.map(({ color, geometry }) => (
        <mesh key={color} geometry={geometry}>
          <meshBasicMaterial color={color} side={DoubleSide} {...OVER_WOOD} />
        </mesh>
      ))}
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

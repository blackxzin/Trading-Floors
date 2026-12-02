import { useMemo } from "react";
import { Stars } from "@react-three/drei";
import * as THREE from "three";

// Mood only, nothing copied: twilight sky + distant city, per Boss's art direction (no
// logos/names/layout from any reference). Everything here is procedural geometry/vertex-color —
// no texture or HDRI asset is used (see docs/ASSETS.md). Stars is drei's built-in starfield. Scene
// fog (added in App.tsx's Canvas) fades the ground/skyline into the sky's horizon band instead of
// showing a hard plane edge.
const GLOW = new THREE.Color("#ff9a66");
const MID = new THREE.Color("#3c4a7d");
const TOP = new THREE.Color("#05060d");

function SkyDome() {
  const geometry = useMemo(() => {
    const geo = new THREE.SphereGeometry(85, 32, 20);
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const c = new THREE.Color();
    for (let i = 0; i < pos.count; i += 1) {
      const t = THREE.MathUtils.clamp((pos.getY(i) / 85 + 1) / 2, 0, 1);
      if (t < 0.12) c.copy(GLOW).lerp(MID, t / 0.12);
      else c.copy(MID).lerp(TOP, (t - 0.12) / 0.88);
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }
    geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    return geo;
  }, []);

  return (
    <mesh geometry={geometry}>
      <meshBasicMaterial vertexColors side={THREE.BackSide} fog={false} />
    </mesh>
  );
}

const HILLS = [
  { x: -38, z: -55, w: 40, h: 7 }, { x: 6, z: -60, w: 55, h: 9 }, { x: 46, z: -50, w: 36, h: 6 },
];

function Hills() {
  return (
    <>
      {HILLS.map((hill, i) => (
        <mesh key={i} position={[hill.x, hill.h / 2 - 1.5, hill.z]}>
          <boxGeometry args={[hill.w, hill.h, 10]} />
          <meshBasicMaterial color="#0b0e17" />
        </mesh>
      ))}
    </>
  );
}

type Building = { x: number; z: number; w: number; h: number; d: number; setback: boolean; roofLight: boolean };

// Varied block shapes (not a uniform wall): random width/depth/height per building, occasional
// setback tier, occasional roof light, and gaps where a slot is simply skipped so sky shows
// through the skyline instead of a solid silhouette.
function generateSkyline(): Building[] {
  const out: Building[] = [];
  const rings = [
    { z: -14, spacing: 3.1, count: 16, h: [5, 10] },
    { z: -23, spacing: 3.4, count: 17, h: [7, 15] },
    { z: -34, spacing: 3.8, count: 17, h: [6, 13] },
    { z: -47, spacing: 4.2, count: 16, h: [8, 17] },
  ] as const;
  for (const ring of rings) {
    const span = ring.spacing * (ring.count - 1);
    for (let i = 0; i < ring.count; i += 1) {
      if (Math.random() < 0.22) continue; // gap: let sky show through the skyline
      const x = -span / 2 + i * ring.spacing + (Math.random() - 0.5) * 0.9;
      const h = ring.h[0] + Math.random() * (ring.h[1] - ring.h[0]);
      const w = 1.3 + Math.random() * 1.7;
      const d = 1.0 + Math.random() * 1.5;
      out.push({ x, z: ring.z - Math.random() * 3, w, h, d, setback: Math.random() < 0.3, roofLight: Math.random() < 0.35 });
    }
  }
  return out;
}

const SKYLINE = generateSkyline();

function LitWindows({ w, h }: { w: number; h: number }) {
  const cols = Math.max(2, Math.round(w / 0.5));
  const rows = Math.max(3, Math.round(h / 1.1));
  const windows: [number, number][] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if ((r + c) % 3 === 0) continue; // a few dark windows, not a uniform grid
      windows.push([-(w / 2 - 0.25) + c * (w / cols), -(h / 2 - 0.5) + r * (h / rows)]);
    }
  }
  return (
    <>
      {windows.map(([x, y], i) => (
        <mesh key={i} position={[x, y, w / 2 + 0.01]}>
          <planeGeometry args={[0.16, 0.22]} />
          <meshStandardMaterial color="#ffdf9a" emissive="#ffdf9a" emissiveIntensity={0.8} />
        </mesh>
      ))}
    </>
  );
}

function DistantSkyline() {
  return (
    <>
      {SKYLINE.map((b, i) => (
        <group key={i} position={[b.x, b.h / 2, b.z]}>
          <mesh>
            <boxGeometry args={[b.w, b.h, b.d]} />
            <meshStandardMaterial color="#0c1016" emissive="#1a2436" emissiveIntensity={0.22} />
          </mesh>
          <LitWindows w={b.w} h={b.h} />
          {b.setback && (
            <mesh position={[0, b.h * 0.42, 0]}>
              <boxGeometry args={[b.w * 0.6, b.h * 0.3, b.d * 0.6]} />
              <meshStandardMaterial color="#0c1016" emissive="#1a2436" emissiveIntensity={0.22} />
            </mesh>
          )}
          {b.roofLight && (
            <mesh position={[0, b.h / 2 + (b.setback ? b.h * 0.3 : 0) + 0.08, 0]}>
              <sphereGeometry args={[0.07, 6, 5]} />
              <meshStandardMaterial color="#ff5a4e" emissive="#ff5a4e" emissiveIntensity={1.1} />
            </mesh>
          )}
        </group>
      ))}
    </>
  );
}

// A dense field of warm/white pinpoint city lights at ground level, instanced for perf (thousands
// of individual meshes would tank frame rate; one draw call does not).
function CityLightsField() {
  const { geometry, warm } = useMemo(() => {
    const count = 2600;
    const geo = new THREE.PlaneGeometry(0.1, 0.1);
    const dummy = new THREE.Object3D();
    const colorArray = new Float32Array(count * 3);
    const warmColor = new THREE.Color("#ffd9a0");
    const whiteColor = new THREE.Color("#dff0ff");
    for (let i = 0; i < count; i += 1) {
      const c = Math.random() < 0.7 ? warmColor : whiteColor;
      colorArray[i * 3] = c.r;
      colorArray[i * 3 + 1] = c.g;
      colorArray[i * 3 + 2] = c.b;
    }
    return { geometry: geo, warm: { dummy, colorArray, count } };
  }, []);

  const ref = useMemo(() => {
    const mesh = new THREE.InstancedMesh(
      geometry,
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.85 }),
      warm.count,
    );
    for (let i = 0; i < warm.count; i += 1) {
      const angle = Math.random() * Math.PI * 2;
      const radius = 12 + Math.random() * 70;
      const x = Math.cos(angle) * radius;
      const z = -Math.abs(Math.sin(angle) * radius) - 8;
      const y = 0.05 + Math.random() * 0.1; // flat on the ground, not a mid-air band
      warm.dummy.position.set(x, y, z);
      warm.dummy.scale.setScalar(0.6 + Math.random() * 1.4);
      warm.dummy.updateMatrix();
      mesh.setMatrixAt(i, warm.dummy.matrix);
    }
    mesh.instanceColor = new THREE.InstancedBufferAttribute(warm.colorArray, 3);
    mesh.instanceMatrix.needsUpdate = true;
    return mesh;
  }, [geometry, warm]);

  return <primitive object={ref} rotation={[-Math.PI / 2, 0, 0]} />;
}

// Grounds the distant skyline so it reads as sitting on the city, not floating in the sky; scene
// fog (App.tsx) fades its far/side edges into the horizon instead of showing a hard plane edge.
function DistantGround() {
  return (
    <mesh position={[0, -0.05, -45]} rotation={[-Math.PI / 2, 0, 0]}>
      <planeGeometry args={[220, 70]} />
      <meshBasicMaterial color="#0a0d1a" />
    </mesh>
  );
}

export function NightBackdrop({ groundY = 0 }: { groundY?: number }) {
  return (
    <group>
      <SkyDome />
      <Stars radius={82} depth={30} count={1200} factor={1.6} fade speed={0.2} />
      <group position={[0, groundY, 0]}>
        <Hills />
        <DistantGround />
        <DistantSkyline />
        <CityLightsField />
      </group>
    </group>
  );
}

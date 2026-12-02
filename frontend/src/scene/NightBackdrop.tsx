import { useMemo } from "react";
import { Stars } from "@react-three/drei";
import * as THREE from "three";

// Mood only, nothing copied: twilight sky + distant city, per Boss's art direction (no
// logos/names/layout from any reference). Everything here is procedural geometry/vertex-color —
// no texture or HDRI asset is used (see docs/ASSETS.md). Stars is drei's built-in starfield.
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

function generateSkyline(): { x: number; z: number; w: number; h: number }[] {
  const out: { x: number; z: number; w: number; h: number }[] = [];
  const rings = [
    { z: -14, spacing: 2.6, count: 18, h: [6, 11] },
    { z: -22, spacing: 2.8, count: 20, h: [8, 16] },
    { z: -32, spacing: 3.2, count: 20, h: [7, 14] },
    { z: -44, spacing: 3.6, count: 18, h: [9, 18] },
  ] as const;
  for (const ring of rings) {
    const span = ring.spacing * (ring.count - 1);
    for (let i = 0; i < ring.count; i += 1) {
      const x = -span / 2 + i * ring.spacing + (Math.random() - 0.5) * 0.6;
      const h = ring.h[0] + Math.random() * (ring.h[1] - ring.h[0]);
      const w = 1.6 + Math.random() * 1.4;
      out.push({ x, z: ring.z - Math.random() * 3, w, h });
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
            <boxGeometry args={[b.w, b.h, b.w]} />
            <meshStandardMaterial color="#0c1016" emissive="#1a2436" emissiveIntensity={0.25} />
          </mesh>
          <LitWindows w={b.w} h={b.h} />
        </group>
      ))}
    </>
  );
}

// A dense field of warm/white pinpoint city lights out to the horizon, instanced for perf
// (thousands of individual meshes would tank frame rate; one draw call does not).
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
      const y = Math.random() * 2.5 - 0.6;
      warm.dummy.position.set(x, y, z);
      warm.dummy.scale.setScalar(0.6 + Math.random() * 1.4);
      warm.dummy.updateMatrix();
      mesh.setMatrixAt(i, warm.dummy.matrix);
    }
    mesh.instanceColor = new THREE.InstancedBufferAttribute(warm.colorArray, 3);
    mesh.instanceMatrix.needsUpdate = true;
    return mesh;
  }, [geometry, warm]);

  return <primitive object={ref} />;
}

// Grounds the distant skyline so it reads as sitting on the city, not floating in the sky.
function DistantGround() {
  return (
    <mesh position={[0, -0.6, -45]} rotation={[-Math.PI / 2, 0, 0]}>
      <planeGeometry args={[220, 60]} />
      <meshBasicMaterial color="#06070d" />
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

import { Stars } from "@react-three/drei";
import { FLOOR_HEIGHT } from "./layout";

// Mood only, nothing copied: a night skyline behind an original glass tower cross-section, per
// Boss's art direction (no logos/names/layout from any reference). Stars is drei's built-in
// starfield (not a third-party asset — see docs/ASSETS.md).
const SKYLINE = [
  { x: -14, z: -16, w: 2.2, h: 10 }, { x: -9, z: -18, w: 1.6, h: 14 }, { x: -4, z: -20, w: 2.6, h: 8 },
  { x: 5, z: -19, w: 2, h: 16 }, { x: 10, z: -17, w: 1.8, h: 11 }, { x: 15, z: -15, w: 2.4, h: 13 },
  { x: -17, z: -10, w: 1.8, h: 9 }, { x: 17, z: -9, w: 1.6, h: 7 },
];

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

export function NightBackdrop({ topY }: { topY: number }) {
  return (
    <group>
      <Stars radius={80} depth={40} count={1800} factor={3} fade speed={0.3} />

      {/* grounds the distant skyline so it reads as sitting on the city, not floating in the sky */}
      <mesh position={[0, -0.03, -14]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[70, 36]} />
        <meshStandardMaterial color="#0a0c10" roughness={1} />
      </mesh>

      {SKYLINE.map((b, i) => (
        <group key={i} position={[b.x, b.h / 2, b.z]}>
          <mesh>
            <boxGeometry args={[b.w, b.h, b.w]} />
            <meshStandardMaterial color="#0c1016" emissive="#1a2436" emissiveIntensity={0.25} />
          </mesh>
          <LitWindows w={b.w} h={b.h} />
        </group>
      ))}

      {/* Glass cross-section shell wrapping the tower, with brass/gold trim at each slab edge. */}
      <mesh position={[0, topY / 2, 0]}>
        <boxGeometry args={[11.4, topY + 2, 9.4]} />
        <meshPhysicalMaterial color="#8fb4c8" transparent opacity={0.08} roughness={0.15} metalness={0.1} side={2} />
      </mesh>
      {Array.from({ length: Math.round(topY / FLOOR_HEIGHT) + 1 }, (_, i) => i * FLOOR_HEIGHT - 0.05).map((y) => (
        <group key={y}>
          {[-4, 4].map((z) => (
            <mesh key={`z${z}`} position={[0, y, z]}>
              <boxGeometry args={[10, 0.12, 0.16]} />
              <meshStandardMaterial color="#caa14b" metalness={0.7} roughness={0.3} />
            </mesh>
          ))}
          {[-5, 5].map((x) => (
            <mesh key={`x${x}`} position={[x, y, 0]}>
              <boxGeometry args={[0.16, 0.12, 8]} />
              <meshStandardMaterial color="#caa14b" metalness={0.7} roughness={0.3} />
            </mesh>
          ))}
        </group>
      ))}
    </group>
  );
}

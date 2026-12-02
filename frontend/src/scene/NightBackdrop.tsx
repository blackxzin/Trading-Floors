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

export function NightBackdrop({ topY }: { topY: number }) {
  return (
    <group>
      <Stars radius={80} depth={40} count={1800} factor={3} fade speed={0.3} />
      {SKYLINE.map((b, i) => (
        <mesh key={i} position={[b.x, b.h / 2 - 1, b.z]}>
          <boxGeometry args={[b.w, b.h, b.w]} />
          <meshStandardMaterial color="#0c1016" emissive="#1a2436" emissiveIntensity={0.25} />
        </mesh>
      ))}

      {/* Glass cross-section shell wrapping the tower, with brass/gold trim at each slab edge. */}
      <mesh position={[0, topY / 2, 0]}>
        <boxGeometry args={[11.4, topY + 2, 9.4]} />
        <meshPhysicalMaterial color="#8fb4c8" transparent opacity={0.08} roughness={0.15} metalness={0.1} side={2} />
      </mesh>
      {Array.from({ length: Math.round(topY / FLOOR_HEIGHT) + 2 }, (_, i) => i * FLOOR_HEIGHT - 1).map((y) => (
        <mesh key={y} position={[0, y, 0]}>
          <boxGeometry args={[11.5, 0.1, 9.5]} />
          <meshStandardMaterial color="#caa14b" metalness={0.7} roughness={0.3} />
        </mesh>
      ))}
    </group>
  );
}

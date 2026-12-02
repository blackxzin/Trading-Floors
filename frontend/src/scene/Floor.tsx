import { Text } from "@react-three/drei";
import { Desk } from "./Desk";
import type { FloorDef } from "./floors";

// One office floor: a slab, a row of desks, and placeholder blocks for the elevator, TV lounge and
// mural. Positions are static for now; Phase 1 drives desk occupancy and animation from AGENT_* events.
export function Floor({ floor, y }: { floor: FloorDef; y: number }) {
  const deskSpacing = 2;
  const startX = -((floor.deskCount - 1) * deskSpacing) / 2;

  return (
    <group position={[0, y, 0]}>
      <mesh position={[0, 0, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[10, 8]} />
        <meshStandardMaterial color="#2b2b33" />
      </mesh>

      {Array.from({ length: floor.deskCount }, (_, i) => (
        <Desk key={i} position={[startX + i * deskSpacing, 0, 1]} />
      ))}

      {/* elevator shaft marker */}
      <mesh position={[-4.3, 1, -2.8]}>
        <boxGeometry args={[1, 2, 0.5]} />
        <meshStandardMaterial color="#444" />
      </mesh>

      {/* lounge TV */}
      <mesh position={[3.8, 1.2, -2.8]}>
        <boxGeometry args={[1.2, 0.7, 0.08]} />
        <meshStandardMaterial color="#111" emissive="#223" emissiveIntensity={0.4} />
      </mesh>

      {/* mural */}
      <mesh position={[4.3, 1, 2.8]}>
        <boxGeometry args={[1, 1.4, 0.05]} />
        <meshStandardMaterial color="#8a7b5a" />
      </mesh>

      <Text position={[-4.3, 0.1, 3.5]} rotation={[-Math.PI / 2, 0, 0]} fontSize={0.4} color="#ddd">
        {floor.label}
      </Text>
    </group>
  );
}

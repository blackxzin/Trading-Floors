import { ELEVATOR_LOCAL } from "./layout";

// A glass shaft wrapping the per-floor elevator doors (Floor.tsx), spanning every level, so the
// elevator reads as one glass column with a visible car instead of opaque boxes per floor
// (Boss's art direction). Purely decorative/architectural: agents' actual elevator position per
// floor is still rendered by AgentAvatar via layout.ts's ELEVATOR_LOCAL.
export function ElevatorShaft({ topY }: { topY: number }) {
  const [x, , z] = ELEVATOR_LOCAL;
  return (
    <group position={[x, 0, z]}>
      <mesh position={[0, topY / 2 + 1, 0]}>
        <boxGeometry args={[1.5, topY + 2.2, 0.9]} />
        <meshPhysicalMaterial color="#cfe6ee" transparent opacity={0.14} roughness={0.08} metalness={0.05} />
      </mesh>
      {[0, 0.68].map((d, i) => (
        <mesh key={i} position={[0, 0, 0.44 - d]}>
          <boxGeometry args={[1.56, topY + 2.3, 0.02]} />
          <meshStandardMaterial color="#caa14b" metalness={0.6} roughness={0.35} wireframe />
        </mesh>
      ))}
      {/* visible car, parked mid-shaft */}
      <mesh position={[0, topY / 2, 0]} castShadow>
        <boxGeometry args={[1.1, 1.9, 0.55]} />
        <meshStandardMaterial color="#e7eef2" metalness={0.3} roughness={0.25} transparent opacity={0.65} />
      </mesh>
    </group>
  );
}

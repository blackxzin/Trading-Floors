// Placeholder desk: a box table + a flat "monitor" panel. Real geometry/animation comes in Phase 1
// once the elevator, PC-click panel and Activity-driven character poses are wired to live events.
export function Desk({ position }: { position: [number, number, number] }) {
  return (
    <group position={position}>
      <mesh position={[0, 0.4, 0]}>
        <boxGeometry args={[1.2, 0.05, 0.7]} />
        <meshStandardMaterial color="#5a4632" />
      </mesh>
      <mesh position={[0, 0.65, -0.25]}>
        <boxGeometry args={[0.5, 0.35, 0.03]} />
        <meshStandardMaterial color="#1a1a1f" emissive="#2a5aff" emissiveIntensity={0.15} />
      </mesh>
    </group>
  );
}

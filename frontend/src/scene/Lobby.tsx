// Ground-floor lobby below the trading floors (Boss's art direction): glass entrance, awning,
// reception desk. Purely decorative — no agents/desks live here.
export function Lobby({ y }: { y: number }) {
  return (
    <group position={[0, y, 0]}>
      <mesh position={[0, 1.6, 3.55]} receiveShadow>
        <planeGeometry args={[4.4, 2.6]} />
        <meshPhysicalMaterial color="#bfe0ea" transparent opacity={0.22} roughness={0.08} metalness={0.05} side={2} />
      </mesh>
      <mesh position={[0, 0.02, 4.1]}>
        <boxGeometry args={[5, 0.06, 2.4]} />
        <meshStandardMaterial color="#6b5a46" roughness={0.5} />
      </mesh>
      {/* Canopy/awning over the entrance. */}
      <mesh position={[0, 2.95, 4.3]} rotation={[0.08, 0, 0]}>
        <boxGeometry args={[5.2, 0.08, 1.6]} />
        <meshStandardMaterial color="#17232c" metalness={0.4} roughness={0.5} />
      </mesh>
      {[-2.5, 2.5].map((x) => (
        <mesh key={x} position={[x, 1.5, 4.9]}>
          <cylinderGeometry args={[0.05, 0.05, 3, 6]} />
          <meshStandardMaterial color="#caa14b" metalness={0.7} roughness={0.3} />
        </mesh>
      ))}

      {/* Reception desk, warm interior glow. */}
      <mesh position={[0, 0.5, -1.4]} castShadow>
        <boxGeometry args={[2.4, 1, 0.7]} />
        <meshStandardMaterial color="#2c2530" roughness={0.6} />
      </mesh>
      <mesh position={[0, 0.5, -1.4]}>
        <boxGeometry args={[2.44, 0.06, 0.74]} />
        <meshStandardMaterial color="#caa14b" metalness={0.6} roughness={0.35} />
      </mesh>
      <mesh position={[0, 1.8, -2.8]}>
        <planeGeometry args={[3.6, 1.3]} />
        <meshStandardMaterial color="#17232c" emissive="#223a44" emissiveIntensity={0.5} />
      </mesh>
      <pointLight position={[0, 2.2, -1]} intensity={0.9} distance={6} color="#ffdfa6" />
      <pointLight position={[0, 2.2, 3.2]} intensity={0.7} distance={6} color="#ffe6c2" />
    </group>
  );
}

import { Billboard, Text } from "@react-three/drei";

/** Small exterior doghouse and local mini-PC. Decorative only; no camera or trading link. */
export function DogHouse({ y = 0 }: { y?: number }) {
  return <group position={[4.2, y, 5.7]}>
    <mesh position={[0, .38, 0]} castShadow><boxGeometry args={[1.25, .72, 1]} /><meshStandardMaterial color="#76503a" /></mesh>
    <mesh position={[0, .82, 0]} rotation={[0, 0, Math.PI / 4]} castShadow><boxGeometry args={[.95, .95, 1.08]} /><meshStandardMaterial color="#a95d46" /></mesh>
    <mesh position={[0, .23, -.51]}><boxGeometry args={[.36, .43, .03]} /><meshStandardMaterial color="#211915" /></mesh>
    <group position={[.95, .34, .18]}>
      <mesh><boxGeometry args={[.34, .28, .28]} /><meshStandardMaterial color="#222a30" metalness={.35} /></mesh>
      <mesh position={[0, .02, .15]}><boxGeometry args={[.23, .16, .02]} /><meshBasicMaterial color="#45d6bd" /></mesh>
    </group>
    <Billboard position={[0, 1.35, 0]}><Text fontSize={.13} color="#d3eee6" outlineWidth={.008} outlineColor="#101418">MAX · LOCAL PATROL · NO CAMERA</Text></Billboard>
  </group>;
}

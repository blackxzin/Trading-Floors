import { useMemo } from "react";
import { DogHouse } from "./DogHouse";

// Ground-level street scene around the tower base (Boss's art direction): street with parked
// cars, sidewalk, trees/bushes, a small pool/garden, warm street lights.
const CARS = [
  { x: -6.5, color: "#b23a3a" }, { x: -4, color: "#2e4d7a" }, { x: 4, color: "#d8cf9a" }, { x: 6.5, color: "#394046" },
];

function Car({ x, color }: { x: number; color: string }) {
  return (
    <group position={[x, 0.26, 9]}>
      <mesh castShadow>
        <boxGeometry args={[1.7, 0.42, 0.8]} />
        <meshStandardMaterial color={color} roughness={0.35} metalness={0.3} />
      </mesh>
      <mesh position={[0.1, 0.33, 0]}>
        <boxGeometry args={[0.9, 0.3, 0.72]} />
        <meshStandardMaterial color="#121418" roughness={0.3} metalness={0.2} />
      </mesh>
      {[-0.55, 0.55].flatMap((dx) =>
        [-0.36, 0.36].map((dz) => (
          <mesh key={`${dx}:${dz}`} position={[dx, -0.18, dz]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.16, 0.16, 0.12, 8]} />
            <meshStandardMaterial color="#111" />
          </mesh>
        )),
      )}
    </group>
  );
}

function Tree({ x, z }: { x: number; z: number }) {
  return (
    <group position={[x, 0, z]}>
      <mesh position={[0, 0.5, 0]} castShadow>
        <cylinderGeometry args={[0.08, 0.11, 1, 6]} />
        <meshStandardMaterial color="#4a3625" roughness={0.9} />
      </mesh>
      <mesh position={[0, 1.25, 0]} castShadow>
        <icosahedronGeometry args={[0.55, 0]} />
        <meshStandardMaterial color="#1f3d24" roughness={0.9} />
      </mesh>
    </group>
  );
}

function Bush({ x, z }: { x: number; z: number }) {
  return (
    <mesh position={[x, 0.22, z]} castShadow>
      <sphereGeometry args={[0.26, 6, 5]} />
      <meshStandardMaterial color="#25452a" roughness={0.95} />
    </mesh>
  );
}

function StreetLamp({ x, z }: { x: number; z: number }) {
  return (
    <group position={[x, 0, z]}>
      <mesh position={[0, 1.4, 0]}>
        <cylinderGeometry args={[0.04, 0.05, 2.8, 6]} />
        <meshStandardMaterial color="#2a2d31" metalness={0.5} roughness={0.5} />
      </mesh>
      <mesh position={[0, 2.85, 0]}>
        <sphereGeometry args={[0.14, 8, 6]} />
        <meshStandardMaterial color="#ffe9b8" emissive="#ffe9b8" emissiveIntensity={1.1} />
      </mesh>
      <pointLight position={[0, 2.85, 0]} intensity={0.6} distance={5} color="#ffd8a0" />
      {/* Warm light pool on the ground under the lamp. */}
      <mesh position={[0, 0.01, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[1.1, 16]} />
        <meshBasicMaterial color="#5a4320" transparent opacity={0.35} />
      </mesh>
    </group>
  );
}

export function CityGround({ y = 0 }: { y?: number }) {
  const trees = useMemo(
    () => [
      [-9, 5], [9, 5], [-9, 12], [9, 12], [-10, -2], [10, -2],
      [-11.5, 8.5], [11.5, 8.5], [-11, 1], [11, 1],
    ] as [number, number][],
    [],
  );
  const bushes = useMemo(
    () => [
      [-5.5, 6.5], [5.5, 6.5], [-3, 6.8], [3, 6.8], [-7, 11], [7, 11],
      [-9.5, 3.5], [9.5, 3.5], [-6, 11.5], [6, 11.5],
    ] as [number, number][],
    [],
  );
  const lamps = useMemo(
    () => [
      [-8, 9], [8, 9], [-8, 2], [8, 2],
    ] as [number, number][],
    [],
  );

  return (
    <group position={[0, y, 0]}>
      {/* Base ground fill so the street/sidewalk never reads as a floating slab over a void. */}
      <mesh position={[0, -0.04, 6]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[70, 36]} />
        <meshStandardMaterial color="#14161c" roughness={1} />
      </mesh>
      {/* Sidewalk + street, extended to meet the base fill's edges. */}
      <mesh position={[0, -0.02, 9]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[60, 9]} />
        <meshStandardMaterial color="#1c1d20" roughness={1} />
      </mesh>
      <mesh position={[0, -0.01, 6]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[34, 2.4]} />
        <meshStandardMaterial color="#8d8a84" roughness={0.95} />
      </mesh>

      {/* Small pool/garden near the entrance. */}
      <mesh position={[0, -0.03, 7.2]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[3.2, 1.6]} />
        <meshStandardMaterial color="#1c3a44" emissive="#1c3a44" emissiveIntensity={0.3} roughness={0.2} />
      </mesh>
      <DogHouse y={0} />

      {CARS.map((c) => (
        <Car key={c.x} x={c.x} color={c.color} />
      ))}
      {trees.map(([x, z]) => (
        <Tree key={`t${x}:${z}`} x={x} z={z} />
      ))}
      {bushes.map(([x, z]) => (
        <Bush key={`b${x}:${z}`} x={x} z={z} />
      ))}
      {lamps.map(([x, z]) => (
        <StreetLamp key={`l${x}:${z}`} x={x} z={z} />
      ))}
    </group>
  );
}

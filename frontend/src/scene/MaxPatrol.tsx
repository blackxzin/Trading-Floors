import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";

// Small procedural lobby dog; decoration only, with no effect on agent or order state.
export function MaxPatrol({ y }: { y: number }) {
  const patrol = useRef<THREE.Group>(null);
  const tail = useRef<THREE.Group>(null);

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime() * 0.32;
    if (patrol.current) {
      patrol.current.position.x = Math.sin(t) * 2.1;
      patrol.current.position.z = 4.15 + Math.cos(t * 0.7) * 0.42;
      patrol.current.rotation.y = Math.cos(t) >= 0 ? Math.PI / 2 : -Math.PI / 2;
      patrol.current.position.y = y + 0.08 + Math.abs(Math.sin(t * 7)) * 0.035;
    }
    if (tail.current) tail.current.rotation.x = Math.sin(clock.getElapsedTime() * 8) * 0.32;
  });

  return (
    <group ref={patrol} position={[0, y, 4.15]}>
      {/* Low-poly golden retriever silhouette, collar and wagging tail. */}
      <mesh position={[0, 0.35, 0]} castShadow><capsuleGeometry args={[0.22, 0.43, 4, 7]} /><meshStandardMaterial color="#c99555" roughness={0.9} /></mesh>
      <mesh position={[0, 0.55, -0.31]} castShadow><sphereGeometry args={[0.22, 8, 6]} /><meshStandardMaterial color="#dcae70" roughness={0.9} /></mesh>
      <mesh position={[0, 0.47, -0.48]} castShadow><sphereGeometry args={[0.14, 8, 6]} /><meshStandardMaterial color="#e3c08c" roughness={0.9} /></mesh>
      <mesh position={[0, 0.49, -0.6]}><sphereGeometry args={[0.045, 6, 5]} /><meshStandardMaterial color="#30221b" roughness={0.7} /></mesh>
      {[-0.14, 0.14].map((x) => <mesh key={x} position={[x, 0.16, -0.12]} castShadow><cylinderGeometry args={[0.055, 0.07, 0.25, 6]} /><meshStandardMaterial color="#a97540" roughness={0.9} /></mesh>)}
      {[-0.14, 0.14].map((x) => <mesh key={x} position={[x, 0.16, 0.23]} castShadow><cylinderGeometry args={[0.055, 0.07, 0.25, 6]} /><meshStandardMaterial color="#a97540" roughness={0.9} /></mesh>)}
      <mesh position={[0, 0.42, -0.22]}><torusGeometry args={[0.18, 0.035, 5, 10]} /><meshStandardMaterial color="#d84d4d" metalness={0.25} roughness={0.55} /></mesh>
      <group ref={tail} position={[0, 0.49, 0.36]} rotation={[0, 0, -0.5]}>
        <mesh position={[0, 0.14, 0]} rotation={[0, 0, -0.42]} castShadow><capsuleGeometry args={[0.07, 0.2, 3, 6]} /><meshStandardMaterial color="#c99555" roughness={0.9} /></mesh>
      </group>
    </group>
  );
}

import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Text } from "@react-three/drei";
import type * as THREE from "three";
import { useOfficeStore } from "../store/officeStore";

// Rooftop terrace (Boss's art direction): pool, string lights, potted trees, a white sofa and sun
// loungers, a wall TV, glass railing. layout.ts's agentTargetPosition now sends every agent's
// RESTING/WATCHING_TV here (ROOFTOP_SOFA_LOCAL/ROOFTOP_TV_FRONT_LOCAL), regardless of which floor
// they work on, so this sofa/TV are the only ones in the whole office.
export function Rooftop({ y, onOpenTv }: { y: number; onOpenTv: () => void }) {
  const water = useRef<THREE.Mesh>(null);
  const headline = useOfficeStore((s) => s.news[0]?.headline);

  useFrame((frame) => {
    if (!water.current) return;
    const t = frame.clock.elapsedTime;
    water.current.position.y = Math.sin(t * 0.8) * 0.015;
    const mat = water.current.material as THREE.MeshStandardMaterial;
    mat.emissiveIntensity = 0.18 + Math.sin(t * 1.3) * 0.05;
  });

  const lights = Array.from({ length: 10 }, (_, i) => {
    const a = (i / 9) * Math.PI - Math.PI / 2;
    return [Math.cos(a) * 4.5, 2.4 + Math.sin(i) * 0.05, Math.sin(a) * 3.3 - 0.3] as const;
  });
  const trees: [number, number][] = [[-4.5, -3.3], [4.5, -3.3], [-4.5, 3.3], [4.5, 3.3]];

  return (
    <group position={[0, y, 0]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[10, 8]} />
        <meshStandardMaterial color="#394249" roughness={0.85} />
      </mesh>
      <pointLight position={[0, 2.6, 0]} color="#ffe2b0" intensity={1.1} distance={12} decay={2} />

      {/* pool, gently shimmering */}
      <mesh position={[-0.6, 0.02, 0]}>
        <boxGeometry args={[3.2, 0.3, 2.1]} />
        <meshStandardMaterial color="#1c3b4a" roughness={0.6} />
      </mesh>
      <mesh ref={water} position={[-0.6, 0.18, 0]}>
        <boxGeometry args={[3.0, 0.02, 1.9]} />
        <meshStandardMaterial color="#5fd0e8" emissive="#5fd0e8" emissiveIntensity={0.2} transparent opacity={0.75} />
      </mesh>

      {/* string lights on posts around the terrace */}
      {lights.map((p, i) => (
        <mesh key={i} position={p as unknown as [number, number, number]}>
          <sphereGeometry args={[0.045, 6, 5]} />
          <meshStandardMaterial color="#ffd98a" emissive="#ffd98a" emissiveIntensity={0.9} />
        </mesh>
      ))}

      {/* potted trees */}
      {trees.map(([x, z], i) => (
        <group key={i} position={[x, 0, z]}>
          <mesh position={[0, 0.15, 0]}><cylinderGeometry args={[0.22, 0.26, 0.3, 8]} /><meshStandardMaterial color="#6b5440" /></mesh>
          <mesh position={[0, 0.55, 0]}><cylinderGeometry args={[0.035, 0.05, 0.6, 6]} /><meshStandardMaterial color="#4b3828" /></mesh>
          <mesh position={[0, 0.95, 0]}><dodecahedronGeometry args={[0.32, 0]} /><meshStandardMaterial color="#3f8f52" roughness={0.9} /></mesh>
        </group>
      ))}

      {/* white sofa (ROOFTOP_SOFA_LOCAL in layout.ts) */}
      <group position={[2.35, 0, 2.2]} rotation={[0, Math.PI, 0]}>
        <mesh position={[0, 0.18, 0]}><boxGeometry args={[1.16, 0.38, 0.54]} /><meshStandardMaterial color="#eef0ee" roughness={0.9} /></mesh>
        <mesh position={[0, 0.43, 0.19]}><boxGeometry args={[1.16, 0.52, 0.15]} /><meshStandardMaterial color="#e2e5e2" roughness={0.9} /></mesh>
      </group>

      {/* sun loungers */}
      {[[-2.6, 1.6], [-1.9, 1.6]].map(([x, z], i) => (
        <group key={i} position={[x, 0, z]}>
          <mesh position={[0, 0.12, 0]} rotation={[0.25, 0, 0]}><boxGeometry args={[0.6, 0.06, 1.7]} /><meshStandardMaterial color="#d8d2c4" roughness={0.85} /></mesh>
          <mesh position={[0, 0.22, -0.55]} rotation={[0.9, 0, 0]}><boxGeometry args={[0.55, 0.06, 0.5]} /><meshStandardMaterial color="#d8d2c4" roughness={0.85} /></mesh>
        </group>
      ))}

      {/* big wall TV, showing the latest headline; click opens the TV panel */}
      <group
        position={[3.25, 1.2, -2.85]}
        onClick={(e) => {
          e.stopPropagation();
          onOpenTv();
        }}
      >
        <mesh castShadow><boxGeometry args={[1.5, 0.92, 0.1]} /><meshStandardMaterial color="#14181d" metalness={0.4} roughness={0.3} /></mesh>
        <mesh position={[0, 0, 0.07]}><planeGeometry args={[1.3, 0.72]} /><meshStandardMaterial color="#0e2733" emissive="#1b7594" emissiveIntensity={0.4} /></mesh>
        <Text position={[0, 0.12, 0.075]} fontSize={0.065} maxWidth={1.1} anchorX="center" anchorY="middle" color="#eaf7ff">
          {headline || "Market TV"}
        </Text>
        <Text position={[0, -0.3, 0.06]} fontSize={0.09} anchorX="center" anchorY="middle" color="#e8f5ff">
          ROOFTOP LOUNGE
        </Text>
      </group>

      {/* glass railing around the terrace edge */}
      {[-3.95, 3.95].map((x) => (
        <mesh key={x} position={[x, 0.55, 0]}>
          <boxGeometry args={[0.04, 1.1, 7.8]} />
          <meshPhysicalMaterial color="#bcd6e0" transparent opacity={0.22} roughness={0.1} />
        </mesh>
      ))}
      {[-3.85, 3.85].map((z) => (
        <mesh key={z} position={[0, 0.55, z]}>
          <boxGeometry args={[9.8, 1.1, 0.04]} />
          <meshPhysicalMaterial color="#bcd6e0" transparent opacity={0.22} roughness={0.1} />
        </mesh>
      ))}

      <Text position={[-3.95, 1.4, 3.5]} fontSize={0.25} anchorX="left" anchorY="middle" color="#f5f7fb" outlineColor="#172027" outlineWidth={0.008}>
        ROOFTOP
      </Text>
    </group>
  );
}

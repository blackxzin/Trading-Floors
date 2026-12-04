import { useRef } from "react";
import { Text } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { ELEVATOR_LOCAL } from "../layout";
import { DIRECTOR_LEVELS, DIRECTOR_LEVEL_LABEL, directorLevelY, type DirectorLevel } from "./directorTypes";

const DEFAULT_LIFT_POSITION: [number, number, number] = [ELEVATOR_LOCAL[0], directorLevelY("LOBBY"), ELEVATOR_LOCAL[2]];

export interface DirectorElevatorProps {
  /** World-space bottom of the shaft. */
  position?: [number, number, number];
  currentLevel: DirectorLevel;
  /** Cabin eases toward this level while the avatar travels through the shaft. */
  targetLevel?: DirectorLevel;
  menuOpen?: boolean;
  onToggleMenu?: () => void;
  onSelectLevel?: (level: DirectorLevel) => void;
}

/** Low-poly presentation elevator; floor buttons only change Director avatar location. */
export function DirectorElevator({
  position = DEFAULT_LIFT_POSITION,
  currentLevel,
  targetLevel = currentLevel,
  menuOpen = false,
  onToggleMenu,
  onSelectLevel,
}: DirectorElevatorProps) {
  const cabin = useRef<THREE.Group>(null);
  const shaftHeight = directorLevelY("ROOFTOP") - directorLevelY("LOBBY") + 1.8;
  const currentOffset = directorLevelY(currentLevel) - directorLevelY("LOBBY");
  const targetOffset = directorLevelY(targetLevel) - directorLevelY("LOBBY");

  useFrame((_, delta) => {
    if (cabin.current) cabin.current.position.y = THREE.MathUtils.damp(cabin.current.position.y, targetOffset + 0.95, 2.4, delta);
  });

  return (
    <group position={position}>
      {/* Open glass shaft keeps the cabin legible from the lobby and the four trading levels. */}
      <mesh position={[0, shaftHeight / 2, 0]}>
        <boxGeometry args={[1.9, shaftHeight, 1.7]} />
        <meshStandardMaterial color="#8db5bb" transparent opacity={0.08} roughness={0.18} metalness={0.18} />
      </mesh>
      {[-0.9, 0.9].flatMap((x) => [-0.8, 0.8].map((z) => (
        <mesh key={`${x}:${z}`} position={[x, shaftHeight / 2, z]}><boxGeometry args={[0.08, shaftHeight, 0.08]} /><meshStandardMaterial color="#89714b" metalness={0.58} roughness={0.38} /></mesh>
      )))}
      {DIRECTOR_LEVELS.map((level) => {
        const offset = directorLevelY(level) - directorLevelY("LOBBY");
        return (
          <group key={level} position={[0, offset, 0]}>
            <mesh position={[0, 0.07, 0.84]}><boxGeometry args={[1.62, 0.14, 0.05]} /><meshStandardMaterial color="#26343b" roughness={0.82} /></mesh>
            <Text position={[0, 0.09, 0.88]} fontSize={0.075} anchorX="center" anchorY="middle" color="#e7d5a3">{DIRECTOR_LEVEL_LABEL[level].toUpperCase()}</Text>
          </group>
        );
      })}

      {/* Moving cabin. Its y follows the same target level as the Director avatar. */}
      <group ref={cabin} position={[0, 0.95, 0]}>
        <mesh position={[0, 1.02, 0]} castShadow><boxGeometry args={[1.38, 2.02, 1.22]} /><meshStandardMaterial color="#33434a" roughness={0.68} metalness={0.28} /></mesh>
        <mesh position={[0, 1.02, 0.625]}><boxGeometry args={[1.12, 1.68, 0.025]} /><meshStandardMaterial color="#90b6b8" transparent opacity={0.2} roughness={0.16} /></mesh>
        <mesh position={[-0.34, 1.02, 0.65]}><boxGeometry args={[0.42, 1.64, 0.035]} /><meshStandardMaterial color="#697879" metalness={0.3} roughness={0.42} /></mesh>
        <mesh position={[0.34, 1.02, 0.65]}><boxGeometry args={[0.42, 1.64, 0.035]} /><meshStandardMaterial color="#697879" metalness={0.3} roughness={0.42} /></mesh>
        <mesh position={[0, 1.78, 0.65]}><boxGeometry args={[0.26, 0.045, 0.04]} /><meshStandardMaterial color="#e3c47e" emissive="#d4a850" emissiveIntensity={0.35} /></mesh>
        <Text position={[0, 1.48, 0.67]} fontSize={0.095} anchorX="center" anchorY="middle" color="#e7d5a3">{DIRECTOR_LEVEL_LABEL[targetLevel].toUpperCase()}</Text>
      </group>

      {/* Current-floor call panel. E opens the same floor picker when avatar is nearby. */}
      <group position={[1.1, currentOffset, 0.92]}>
        <mesh onClick={(event) => { event.stopPropagation(); onToggleMenu?.(); }}>
          <boxGeometry args={[0.82, 0.92, 0.14]} />
          <meshStandardMaterial color="#1e2b31" emissive={menuOpen ? "#315b5d" : "#101a1f"} emissiveIntensity={0.35} roughness={0.55} />
        </mesh>
        <Text position={[0, 0.18, 0.085]} fontSize={0.065} anchorX="center" anchorY="middle" color="#c7dfd4" onClick={(event) => { event.stopPropagation(); onToggleMenu?.(); }}>ELEVATOR · E</Text>
        <Text position={[0, -0.13, 0.085]} fontSize={0.06} anchorX="center" anchorY="middle" color="#e5c985" onClick={(event) => { event.stopPropagation(); onToggleMenu?.(); }}>SELECT FLOOR</Text>
        {menuOpen && DIRECTOR_LEVELS.map((level, index) => {
          const x = index % 2 === 0 ? -0.58 : 0.58;
          const y = 0.86 - Math.floor(index / 2) * 0.42;
          return (
            <group key={level} position={[x, y, 0.18]} onClick={(event) => { event.stopPropagation(); onSelectLevel?.(level); }}>
              <mesh><boxGeometry args={[1.06, 0.32, 0.08]} /><meshStandardMaterial color={level === targetLevel ? "#8b6c3e" : "#24363d"} roughness={0.68} /></mesh>
              <Text position={[0, 0, 0.05]} fontSize={0.057} anchorX="center" anchorY="middle" color="#f1e8cd">{`${index + 1} · ${DIRECTOR_LEVEL_LABEL[level]}`}</Text>
            </group>
          );
        })}
      </group>
      <Text position={[0, shaftHeight + 0.3, 0]} fontSize={0.11} anchorX="center" anchorY="middle" color="#e1c782">DIRECTOR LIFT</Text>
    </group>
  );
}

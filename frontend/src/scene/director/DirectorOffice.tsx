import { Text } from "@react-three/drei";
import type { ThreeEvent } from "@react-three/fiber";
import { directorLevelY } from "./directorTypes";

export interface DirectorOfficeProps {
  /** World-space origin for the rooftop office corner. */
  position?: [number, number, number];
  /** Presentation-only click callback for the Director PC; no trading API is called here. */
  onOpenPc?: () => void;
  /** Highlights the chair while the Director sits at the workstation. */
  seated?: boolean;
}

const ROOFTOP_Y = directorLevelY("ROOFTOP");

/** Private rooftop room with one interactive workstation. Parent owns any panel opened by PC. */
export function DirectorOffice({
  position = [2.6, ROOFTOP_Y, 1.75],
  onOpenPc,
  seated = false,
}: DirectorOfficeProps) {
  const openPc = (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation();
    onOpenPc?.();
  };

  return (
    <group position={position}>
      {/* Rug, glass room dividers, and bronze trims mark a private corner without closing it in. */}
      <mesh position={[0, 0.035, 0]} receiveShadow><boxGeometry args={[4.25, 0.07, 3.15]} /><meshStandardMaterial color="#26343d" roughness={0.9} /></mesh>
      <mesh position={[0, 1.48, -1.53]}><boxGeometry args={[4.25, 2.9, 0.09]} /><meshStandardMaterial color="#26323a" roughness={0.88} /></mesh>
      <mesh position={[-2.08, 1.48, 0]}><boxGeometry args={[0.09, 2.9, 3.15]} /><meshStandardMaterial color="#26323a" roughness={0.88} /></mesh>
      <mesh position={[2.08, 1.48, 0]}><boxGeometry args={[0.09, 2.9, 3.15]} /><meshStandardMaterial color="#26323a" roughness={0.88} /></mesh>
      <mesh position={[0, 2.94, 0]}><boxGeometry args={[4.25, 0.08, 3.15]} /><meshStandardMaterial color="#8b6c3e" metalness={0.4} roughness={0.48} /></mesh>
      <mesh position={[0, 1.44, 1.52]}><boxGeometry args={[1.45, 2.75, 0.045]} /><meshStandardMaterial color="#8db8bd" transparent opacity={0.14} roughness={0.18} /></mesh>
      <mesh position={[-1.4, 1.48, 1.55]}><boxGeometry args={[1.3, 2.9, 0.09]} /><meshStandardMaterial color="#26323a" roughness={0.88} /></mesh>
      <mesh position={[1.4, 1.48, 1.55]}><boxGeometry args={[1.3, 2.9, 0.09]} /><meshStandardMaterial color="#26323a" roughness={0.88} /></mesh>
      <mesh position={[0, 2.74, 1.55]}><boxGeometry args={[1.5, 0.24, 0.09]} /><meshStandardMaterial color="#8b6c3e" metalness={0.4} roughness={0.48} /></mesh>
      <Text position={[0, 2.64, -1.465]} fontSize={0.16} anchorX="center" anchorY="middle" color="#f1d899" outlineColor="#131b20" outlineWidth={0.009}>PRIVATE · DIRECTOR</Text>

      {/* Workstation points toward the -Z screen; chair sits on its open side. */}
      <mesh position={[0, 0.77, -0.47]} castShadow receiveShadow><boxGeometry args={[1.9, 0.12, 0.88]} /><meshStandardMaterial color="#654d38" roughness={0.78} /></mesh>
      {[-0.78, 0.78].map((x) => [-0.77, -0.17].map((z) => (
        <mesh key={`${x}:${z}`} position={[x, 0.39, z]}><boxGeometry args={[0.08, 0.72, 0.08]} /><meshStandardMaterial color="#737d7c" metalness={0.48} roughness={0.42} /></mesh>
      )))}
      <mesh position={[0, 1.32, -0.74]}><boxGeometry args={[0.78, 0.5, 0.07]} /><meshStandardMaterial color="#101a20" metalness={0.32} roughness={0.3} /></mesh>
      <mesh
        position={[0, 1.32, -0.697]}
        onClick={openPc}
        onPointerOver={(event) => { event.stopPropagation(); document.body.style.cursor = "pointer"; }}
        onPointerOut={() => { document.body.style.cursor = ""; }}
      >
        <planeGeometry args={[0.68, 0.4]} />
        <meshStandardMaterial color="#102d36" emissive="#146b73" emissiveIntensity={0.75} roughness={0.4} />
      </mesh>
      <Text raycast={() => null} position={[0, 1.37, -0.69]} fontSize={0.072} anchorX="center" anchorY="middle" color="#b8f1dd">DIRECTOR PC</Text>
      <Text raycast={() => null} position={[0, 1.25, -0.69]} fontSize={0.045} anchorX="center" anchorY="middle" color="#d5c996">PRESENTATION ONLY</Text>
      <mesh position={[0, 0.86, -0.24]}><boxGeometry args={[0.5, 0.025, 0.18]} /><meshStandardMaterial color="#30383a" /></mesh>
      <mesh position={[0, 0.89, -0.24]}><boxGeometry args={[0.38, 0.012, 0.08]} /><meshStandardMaterial color="#b1b8ad" metalness={0.32} /></mesh>

      {/* Simple low-poly swivel chair. */}
      <mesh position={[0, 0.43, 0.68]}><cylinderGeometry args={[0.35, 0.35, 0.13, 6]} /><meshStandardMaterial color={seated ? "#c39a55" : "#35434a"} roughness={0.72} /></mesh>
      <mesh position={[0, 0.9, 0.95]} rotation={[-0.08, 0, 0]}><boxGeometry args={[0.62, 0.9, 0.16]} /><meshStandardMaterial color="#374951" roughness={0.74} /></mesh>
      <mesh position={[0, 0.13, 0.68]}><cylinderGeometry args={[0.055, 0.07, 0.45, 6]} /><meshStandardMaterial color="#777f7b" metalness={0.5} /></mesh>
      <mesh position={[0, 0.025, 0.68]}><cylinderGeometry args={[0.29, 0.29, 0.06, 5]} /><meshStandardMaterial color="#555d5b" metalness={0.42} /></mesh>
    </group>
  );
}

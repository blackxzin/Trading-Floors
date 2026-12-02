import { Canvas } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import { Office } from "./scene/Office";

// Phase 0 scaffold: placeholder 4-floor scene, orbit camera only, no backend calls. First-person,
// floor-select and follow-agent cameras, plus the accessible HTML panels, land once
// docs/CONTRATO-EVENTOS.md is approved and Phase 1 wires GET /snapshot + the WS events.
export default function App() {
  return (
    <Canvas camera={{ position: [10, 10, 14], fov: 50 }}>
      <color attach="background" args={["#0d0d12"]} />
      <ambientLight intensity={0.6} />
      <directionalLight position={[8, 12, 6]} intensity={0.8} />
      <Office />
      <OrbitControls />
    </Canvas>
  );
}

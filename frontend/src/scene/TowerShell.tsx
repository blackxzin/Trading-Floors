import { FLOOR_HEIGHT } from "./layout";

// The building's glass cross-section + gold trim/frame (Boss's art direction: slimmer/taller
// tower, visible warm-lit interiors, gold slab edges and a vertical gold frame). Spans from the
// lobby floor (baseY) up through the rooftop floor (topY); the rooftop terrace itself is open-air
// (Rooftop.tsx), so the shell stops there instead of enclosing it in another glass floor — just a
// low glass parapet marks the terrace edge.
const WIDTH = 8.6;
const DEPTH = 7;
const PARAPET_HEIGHT = 1;

export function TowerShell({ baseY, topY }: { baseY: number; topY: number }) {
  const height = topY - baseY;
  const centerY = (baseY + topY) / 2;
  const floors = Math.round(height / FLOOR_HEIGHT);
  const trimYs = Array.from({ length: floors + 1 }, (_, i) => baseY + i * FLOOR_HEIGHT - 0.05);

  return (
    <group>
      {/* Glass shell, slimmer/taller than the original box-office proportions. The tower is glass
          showing the real lit interiors behind it — no painted window quads over the facade. */}
      <mesh position={[0, centerY, 0]}>
        <boxGeometry args={[WIDTH, height, DEPTH]} />
        <meshPhysicalMaterial color="#8fb4c8" transparent opacity={0.07} roughness={0.12} metalness={0.1} side={2} />
      </mesh>

      {/* Gold trim at every slab edge. */}
      {trimYs.map((y) => (
        <group key={y}>
          {[-DEPTH / 2, DEPTH / 2].map((z) => (
            <mesh key={`z${z}`} position={[0, y, z]}>
              <boxGeometry args={[WIDTH + 0.4, 0.12, 0.16]} />
              <meshStandardMaterial color="#caa14b" metalness={0.75} roughness={0.28} />
            </mesh>
          ))}
          {[-WIDTH / 2, WIDTH / 2].map((x) => (
            <mesh key={`x${x}`} position={[x, y, 0]}>
              <boxGeometry args={[0.16, 0.12, DEPTH + 0.4]} />
              <meshStandardMaterial color="#caa14b" metalness={0.75} roughness={0.28} />
            </mesh>
          ))}
        </group>
      ))}

      {/* Vertical gold corner frame, full height. */}
      {[
        [-WIDTH / 2 - 0.1, -DEPTH / 2 - 0.1],
        [WIDTH / 2 + 0.1, -DEPTH / 2 - 0.1],
        [-WIDTH / 2 - 0.1, DEPTH / 2 + 0.1],
        [WIDTH / 2 + 0.1, DEPTH / 2 + 0.1],
      ].map(([x, z], i) => (
        <mesh key={i} position={[x, centerY, z]}>
          <boxGeometry args={[0.2, height, 0.2]} />
          <meshStandardMaterial color="#d9b45f" metalness={0.8} roughness={0.22} />
        </mesh>
      ))}

      {/* Low glass parapet marking the open-air terrace edge (not an enclosing floor). */}
      <group position={[0, topY + PARAPET_HEIGHT / 2, 0]}>
        {[-DEPTH / 2, DEPTH / 2].map((z) => (
          <mesh key={`pz${z}`} position={[0, 0, z]}>
            <boxGeometry args={[WIDTH, PARAPET_HEIGHT, 0.06]} />
            <meshPhysicalMaterial color="#cfe6ee" transparent opacity={0.18} roughness={0.1} metalness={0.05} />
          </mesh>
        ))}
        {[-WIDTH / 2, WIDTH / 2].map((x) => (
          <mesh key={`px${x}`} position={[x, 0, 0]}>
            <boxGeometry args={[0.06, PARAPET_HEIGHT, DEPTH]} />
            <meshPhysicalMaterial color="#cfe6ee" transparent opacity={0.18} roughness={0.1} metalness={0.05} />
          </mesh>
        ))}
      </group>
      <mesh position={[0, topY + 0.02, 0]}>
        <boxGeometry args={[WIDTH + 0.3, 0.08, DEPTH + 0.3]} />
        <meshStandardMaterial color="#caa14b" metalness={0.7} roughness={0.3} />
      </mesh>
    </group>
  );
}

export { WIDTH as TOWER_WIDTH, DEPTH as TOWER_DEPTH };

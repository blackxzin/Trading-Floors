import { FLOOR_HEIGHT } from "./layout";

// The building's glass cross-section + gold trim/frame (Boss's art direction: slimmer/taller
// tower, visible warm-lit interiors, gold slab edges and a vertical gold frame). Spans from the
// lobby floor (baseY) up through the rooftop terrace parapet (topY + FLOOR_HEIGHT).
const WIDTH = 8.6;
const DEPTH = 7;

function FacadeWindows({ floors, baseY }: { floors: number; baseY: number }) {
  const cols = 7;
  const rows = 3;
  const cells: [number, number][] = [];
  for (let f = 0; f < floors; f += 1) {
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        if ((r + c + f) % 5 === 0) continue; // a few dark windows, not a uniform grid
        cells.push([-(WIDTH / 2 - 0.5) + c * ((WIDTH - 1) / (cols - 1)), baseY + f * FLOOR_HEIGHT + 0.4 + r * 1.1]);
      }
    }
  }
  return (
    <>
      {cells.map(([x, y], i) => (
        <group key={i}>
          <mesh position={[x, y, DEPTH / 2 + 0.02]}>
            <planeGeometry args={[0.3, 0.4]} />
            <meshStandardMaterial color="#ffe3ab" emissive="#ffcf85" emissiveIntensity={0.3} transparent opacity={0.75} />
          </mesh>
          <mesh position={[x, y, -DEPTH / 2 - 0.02]} rotation={[0, Math.PI, 0]}>
            <planeGeometry args={[0.3, 0.4]} />
            <meshStandardMaterial color="#ffe3ab" emissive="#ffcf85" emissiveIntensity={0.22} transparent opacity={0.7} />
          </mesh>
        </group>
      ))}
    </>
  );
}

export function TowerShell({ baseY, topY }: { baseY: number; topY: number }) {
  const parapetY = topY + FLOOR_HEIGHT;
  const height = parapetY - baseY;
  const floors = Math.round(height / FLOOR_HEIGHT);
  const trimYs = Array.from({ length: floors + 1 }, (_, i) => baseY + i * FLOOR_HEIGHT - 0.05);

  return (
    <group>
      {/* Glass shell, slimmer/taller than the original box-office proportions. */}
      <mesh position={[0, (baseY + parapetY) / 2, 0]}>
        <boxGeometry args={[WIDTH, height, DEPTH]} />
        <meshPhysicalMaterial color="#8fb4c8" transparent opacity={0.07} roughness={0.12} metalness={0.1} side={2} />
      </mesh>

      <FacadeWindows floors={floors} baseY={baseY} />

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
        <mesh key={i} position={[x, (baseY + parapetY) / 2, z]}>
          <boxGeometry args={[0.2, height, 0.2]} />
          <meshStandardMaterial color="#d9b45f" metalness={0.8} roughness={0.22} />
        </mesh>
      ))}

      {/* Rooftop parapet cap. */}
      <mesh position={[0, parapetY, 0]}>
        <boxGeometry args={[WIDTH + 0.3, 0.14, DEPTH + 0.3]} />
        <meshStandardMaterial color="#caa14b" metalness={0.7} roughness={0.3} />
      </mesh>
    </group>
  );
}

export { WIDTH as TOWER_WIDTH, DEPTH as TOWER_DEPTH };

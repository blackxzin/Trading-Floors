import { FLOORS, FLOOR_HEIGHT } from "./floors";
import { Floor } from "./Floor";

// The four stacked floors. Camera modes (orbit / first-person / floor-select / follow-agent) and
// live occupancy come later; this placeholder only proves the layout renders.
export function Office() {
  return (
    <group>
      {FLOORS.map((floor, i) => (
        <Floor key={floor.id} floor={floor} y={i * FLOOR_HEIGHT} />
      ))}
    </group>
  );
}

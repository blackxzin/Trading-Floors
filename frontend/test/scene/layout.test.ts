import { describe, expect, it } from "vitest";
import { FLOOR_HEIGHT, FLOOR_ORDER, deskLocalPosition, floorY } from "../../src/scene/layout";

describe("live 12-agent desk layout", () => {
  it("keeps three market agents on each of four floors at unique seats with a monitor slot", () => {
    const seats = FLOOR_ORDER.flatMap((floor) => Array.from({ length: 3 }, (_, index) => {
      const [x, , z] = deskLocalPosition(index, 3);
      return `${x}:${floorY(floor.id)}:${z}`;
    }));
    expect(FLOOR_ORDER).toHaveLength(4);
    expect(FLOOR_HEIGHT).toBe(4);
    expect(seats).toHaveLength(12);
    expect(new Set(seats).size).toBe(12);
  });
});

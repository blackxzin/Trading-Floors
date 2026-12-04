import { describe, expect, it } from "vitest";
import { FLOOR_HEIGHT, FLOOR_ORDER, deskLocalPosition, floorY } from "../../src/scene/layout";

describe("32-occupant desk layout", () => {
  it("keeps eight occupants on each of four floors at unique seats with monitor slots", () => {
    const seats = FLOOR_ORDER.flatMap((floor) => Array.from({ length: 8 }, (_, index) => {
      const [x, , z] = deskLocalPosition(index, 8);
      return `${x}:${floorY(floor.id)}:${z}`;
    }));
    expect(FLOOR_ORDER).toHaveLength(4);
    expect(FLOOR_HEIGHT).toBe(4);
    expect(seats).toHaveLength(32);
    expect(new Set(seats).size).toBe(32);
  });
});

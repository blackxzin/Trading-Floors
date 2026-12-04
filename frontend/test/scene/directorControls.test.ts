import { describe, expect, it } from "vitest";
import {
  canSelectDirectorLevel,
  directorInteractionAt,
  directorMovementDirection,
  nextDirectorTransit,
  stepDirectorPosition,
} from "../../src/scene/director/directorControls";
import { DIRECTOR_LEVELS, directorLevelY } from "../../src/scene/director/directorTypes";

const bounds = { minX: -4, maxX: 4, minZ: -3, maxZ: 3 };

describe("Director presentation controls", () => {
  it("maps WASD to normalized movement and clamps avatar to room bounds", () => {
    expect(directorMovementDirection(new Set(["w"]))).toEqual([0, -1]);
    const diagonal = directorMovementDirection(new Set(["w", "d"]));
    expect(diagonal[0]).toBeCloseTo(Math.SQRT1_2);
    expect(diagonal[1]).toBeCloseTo(-Math.SQRT1_2);
    expect(stepDirectorPosition(3.9, 0, [1, 0], 1, bounds)).toEqual([4, 0]);
  });

  it("resolves elevator, workstation sit/stand, and PC interactions by location", () => {
    expect(directorInteractionAt({ x: -4.3, y: -4, z: -2.8 }, "LOBBY", "idle", false)).toBe("toggle-elevator");
    const chair = { x: 2.6, y: directorLevelY("ROOFTOP"), z: 2.43 };
    expect(directorInteractionAt(chair, "ROOFTOP", "idle", false)).toBe("sit");
    expect(directorInteractionAt(chair, "ROOFTOP", "idle", true)).toBe("stand");
    expect(directorInteractionAt({ x: 2.6, y: 16, z: 1.08 }, "ROOFTOP", "idle", false)).toBe("open-director");
    expect(directorInteractionAt(chair, "ROOFTOP", "ride", false)).toBeNull();
  });

  it("allows each of six elevator levels only while idle and advances the three ride legs", () => {
    expect(DIRECTOR_LEVELS).toHaveLength(6);
    for (const requested of DIRECTOR_LEVELS) {
      expect(canSelectDirectorLevel("LOBBY", requested, "idle")).toBe(requested !== "LOBBY");
      expect(canSelectDirectorLevel("LOBBY", requested, "ride")).toBe(false);
    }
    expect(nextDirectorTransit("approach")).toBe("ride");
    expect(nextDirectorTransit("ride")).toBe("exit");
    expect(nextDirectorTransit("exit")).toBe("idle");
  });
});

import { directorLevelY, type DirectorLevel } from "./directorTypes";

export type DirectorTransitPhase = "idle" | "approach" | "ride" | "exit";
export type DirectorInteraction = "toggle-elevator" | "sit" | "stand" | "open-director";
export type DirectorBounds = { minX: number; maxX: number; minZ: number; maxZ: number };

/** Normalized horizontal WASD direction. */
export function directorMovementDirection(keys: ReadonlySet<string>): [number, number] {
  const x = Number(keys.has("d")) - Number(keys.has("a"));
  const z = Number(keys.has("s")) - Number(keys.has("w"));
  const length = Math.hypot(x, z);
  return length ? [x / length, z / length] : [0, 0];
}

/** Apply one presentation-only horizontal movement step and clamp to room bounds. */
export function stepDirectorPosition(
  x: number,
  z: number,
  direction: [number, number],
  delta: number,
  bounds: DirectorBounds,
): [number, number] {
  return [
    Math.max(bounds.minX, Math.min(bounds.maxX, x + direction[0] * 3.1 * delta)),
    Math.max(bounds.minZ, Math.min(bounds.maxZ, z + direction[1] * 3.1 * delta)),
  ];
}

/** Resolve E interaction from actual avatar position and current interaction state. */
export function directorInteractionAt(
  position: { x: number; y: number; z: number },
  level: DirectorLevel,
  transit: DirectorTransitPhase,
  seated: boolean,
): DirectorInteraction | null {
  if (transit !== "idle") return null;
  if (Math.hypot(position.x + 4.3, position.z + 2.8) < 1.8) return "toggle-elevator";
  if (level !== "ROOFTOP" || Math.abs(position.y - directorLevelY("ROOFTOP")) >= 1.25) return null;
  if (Math.hypot(position.x - 2.6, position.z - 2.43) < 1.1) return seated ? "stand" : "sit";
  if (Math.hypot(position.x - 2.6, position.z - 1.08) < 1.55) return "open-director";
  return null;
}

export function canSelectDirectorLevel(current: DirectorLevel, requested: DirectorLevel, transit: DirectorTransitPhase): boolean {
  return current !== requested && transit === "idle";
}

/** Advance one verified elevator leg after avatar reaches its current target. */
export function nextDirectorTransit(phase: DirectorTransitPhase): DirectorTransitPhase {
  if (phase === "approach") return "ride";
  if (phase === "ride") return "exit";
  return "idle";
}

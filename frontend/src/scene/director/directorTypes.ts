import { FLOOR_HEIGHT, ROOFTOP_Y } from "../layout";

/** Presentation-only levels reachable by the Director elevator. */
export const DIRECTOR_LEVELS = ["LOBBY", "LAB", "SIM_DESK", "EXNESS_DEMO", "SENIOR", "ROOFTOP"] as const;
export type DirectorLevel = (typeof DIRECTOR_LEVELS)[number];

export const DIRECTOR_LEVEL_LABEL: Record<DirectorLevel, string> = {
  LOBBY: "Lobby",
  LAB: "Lab",
  SIM_DESK: "Simulation",
  EXNESS_DEMO: "Demo floor",
  SENIOR: "Senior floor",
  ROOFTOP: "Rooftop",
};

/** World-space floor Y used by the existing four-floor tower plus lobby and roof. */
export function directorLevelY(level: DirectorLevel): number {
  switch (level) {
    case "LOBBY": return -FLOOR_HEIGHT;
    case "LAB": return 0;
    case "SIM_DESK": return FLOOR_HEIGHT;
    case "EXNESS_DEMO": return FLOOR_HEIGHT * 2;
    case "SENIOR": return FLOOR_HEIGHT * 3;
    case "ROOFTOP": return ROOFTOP_Y;
  }
}

import type { Agent, Call, Desk, Floor as FloorId } from "../api/types";

export const FLOOR_ORDER: { id: FloorId; label: string }[] = [
  { id: "LAB", label: "Laboratório" },
  { id: "SIM_DESK", label: "Mesa simulada" },
  { id: "EXNESS_DEMO", label: "Mesa Exness Demo" },
  { id: "SENIOR", label: "Mesa sênior" },
];

export const FLOOR_HEIGHT = 4;
export const ROOFTOP_Y = FLOOR_HEIGHT * FLOOR_ORDER.length;
const DESK_SPACING = 2;
export const ELEVATOR_LOCAL: [number, number, number] = [-4.3, 0, -2.8];
export const TV_LOCAL: [number, number, number] = [3.8, 0, -2.8];
export const BOARD_LOCAL: [number, number, number] = [4.3, 0, -3.6];
export const SOFA_LOCAL: [number, number, number] = [2.6, 0, -2.2];
// Facing the rooftop TV (ROOFTOP_TV_FRONT_LOCAL/the wall TV in Rooftop.tsx are both at x=3.25,
// more negative z = closer to the screen): the sofa sits further from the TV than the standing
// spot, both looking the same way (AgentAvatar's heading always faces -Z).
export const ROOFTOP_SOFA_LOCAL: [number, number, number] = [3.25, 0, -0.9];
export const ROOFTOP_TV_FRONT_LOCAL: [number, number, number] = [3.25, 0, -1.95];
export const ROOFTOP_LOUNGE_PHONE_LOCAL: [number, number, number] = [-3.3, 0, 2.6];
const LOUNGE_CHAT_SPOTS: [number, number, number][] = [
  [1.75, ROOFTOP_Y, -0.25], [2.7, ROOFTOP_Y, -0.25], [3.65, ROOFTOP_Y, -0.25], [4.6, ROOFTOP_Y, -0.25],
  [1.75, ROOFTOP_Y, 0.8], [2.7, ROOFTOP_Y, 0.8], [3.65, ROOFTOP_Y, 0.8], [4.6, ROOFTOP_Y, 0.8],
  [1.75, ROOFTOP_Y, 1.85], [2.7, ROOFTOP_Y, 1.85], [3.65, ROOFTOP_Y, 1.85], [4.6, ROOFTOP_Y, 1.85],
];
const BOARD_FRONT_LOCAL: [number, number, number] = [3.6, 0, -2.55];

export function floorY(floor: FloorId): number {
  return (FLOOR_ORDER.findIndex((f) => f.id === floor) || 0) * FLOOR_HEIGHT;
}

export function deskLocalPosition(deskIndex: number, totalOnFloor: number): [number, number, number] {
  if (totalOnFloor > 6) {
    // Dense floor plan for a 12-agent Exness demo cohort: four columns × three rows.
    const columns = 4;
    const rowCount = Math.ceil(totalOnFloor / columns);
    const column = deskIndex % columns;
    const row = Math.floor(deskIndex / columns);
    // 8 desk roster: two rows with enough clearance for each forward-facing chair.
    const rowSpacing = 2.4;
    return [-3.3 + column * 2.2, 0, ((rowCount - 1) * rowSpacing) / 2 - row * rowSpacing];
  }
  const startX = -((Math.max(totalOnFloor, 1) - 1) * DESK_SPACING) / 2;
  return [startX + deskIndex * DESK_SPACING, 0, 1];
}

export function groupDesksByFloor(desks: Desk[]): Record<FloorId, Desk[]> {
  const out: Record<string, Desk[]> = {};
  for (const d of desks) (out[d.floor] ||= []).push(d);
  for (const list of Object.values(out)) list.sort((a, b) => a.index - b.index);
  return out as Record<FloorId, Desk[]>;
}

export function loungeCallPosition(call: Call, agentId: string): [number, number, number] | null {
  if (call.fromPhone !== "LOUNGE" || call.fromAgentId !== agentId) return null;
  return [ROOFTOP_LOUNGE_PHONE_LOCAL[0], ROOFTOP_Y, ROOFTOP_LOUNGE_PHONE_LOCAL[2]];
}

export function loungeChatPosition(agentId: string, talkingAgentIds: string[]): [number, number, number] | null {
  const index = talkingAgentIds.indexOf(agentId);
  return index < 0 ? null : LOUNGE_CHAT_SPOTS[index % LOUNGE_CHAT_SPOTS.length];
}

// Where an agent's avatar should be right now: its own desk, or the elevator shaft on its
// (already updated, per AGENT_PROMOTED/DEMOTED) floor while in transit. The avatar's rendered
// position lerps toward this every frame, so floor/desk changes play out as smooth movement
// instead of a teleport.
export function agentTargetPosition(agent: Agent, desksByFloor: Record<FloorId, Desk[]>): [number, number, number] {
  const y = floorY(agent.floor);
  switch (agent.activity) {
    case "IN_ELEVATOR":
      return [ELEVATOR_LOCAL[0], y, ELEVATOR_LOCAL[2]];
    case "RESTING":
      return [ROOFTOP_SOFA_LOCAL[0], ROOFTOP_Y, ROOFTOP_SOFA_LOCAL[2]];
    case "WATCHING_TV":
      return [ROOFTOP_TV_FRONT_LOCAL[0], ROOFTOP_Y, ROOFTOP_TV_FRONT_LOCAL[2]];
    case "AT_BOARD":
      return [BOARD_FRONT_LOCAL[0], y, BOARD_FRONT_LOCAL[2]];
    default: {
      // WORKING, TALKING, WALKING (no destination of its own in the contract): the desk is the
      // only position every agent always has, so it is the fallback target.
      const floorDesks = desksByFloor[agent.floor] || [];
      const deskIdx = floorDesks.findIndex((d) => d.deskId === agent.deskId);
      const [x, , z] = deskLocalPosition(Math.max(deskIdx, 0), floorDesks.length);
      return [x, y, z + (agent.activity === "WORKING" ? 0.82 : 0)];
    }
  }
}

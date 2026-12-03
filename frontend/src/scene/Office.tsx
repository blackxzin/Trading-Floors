import { useMemo, useState } from "react";
import { useOfficeStore } from "../store/officeStore";
import { FLOOR_ORDER, FLOOR_HEIGHT, ROOFTOP_Y, groupDesksByFloor } from "./layout";
import { Floor } from "./Floor";
import { AgentAvatar } from "./AgentAvatar";
import { NightBackdrop } from "./NightBackdrop";
import { TowerShell } from "./TowerShell";
import { Lobby } from "./Lobby";
import { CityGround } from "./CityGround";
import { Rooftop } from "./Rooftop";
import { ElevatorShaft } from "./ElevatorShaft";
import { Dashboard } from "./Dashboard";
import { FloorRail } from "./FloorRail";
import { CallOverlay } from "./CallOverlay";
import { MaxPatrol } from "./MaxPatrol";
import type { TvSourceId } from "../config/tv";

// Visual-only ground floor below the trading floors (no agents/desks): Boss's art direction adds
// a lobby/reception below floor 0 while the agent-occupied floors (layout.ts's FLOOR_ORDER) stay
// unchanged, so this is purely an extra slab in the exterior shell, not a new FloorId.
const LOBBY_Y = -FLOOR_HEIGHT;

export function Office({
  onOpenPc,
  onOpenTv,
  tvSource,
  tvAutoplayMuted,
  onOpenBoard,
  onOpenCall,
  floorIndex,
  onSelectFloor,
}: {
  onOpenPc: (agentId: string) => void;
  onOpenTv: () => void;
  tvSource: TvSourceId | null;
  tvAutoplayMuted: boolean;
  onOpenBoard: () => void;
  onOpenCall?: (callId?: string) => void;
  floorIndex: number;
  onSelectFloor: (index: number) => void;
}) {
  const desks = useOfficeStore((s) => s.desks);
  const agents = useOfficeStore((s) => s.agents);
  const calls = useOfficeStore((s) => s.calls);
  const [petInteractionAgentId, setPetInteractionAgentId] = useState<string | null>(null);

  const desksByFloor = useMemo(() => groupDesksByFloor(desks), [desks]);
  const agentList = useMemo(() => Object.values(agents), [agents]);
  const agentsByDesk = useMemo(() => {
    const out: Record<string, (typeof agentList)[number]> = {};
    for (const a of agentList) out[a.deskId] = a;
    return out;
  }, [agentList]);
  const agentsByFloor = useMemo(() => {
    const out: Record<string, typeof agentList> = {};
    for (const a of agentList) (out[a.floor] ||= []).push(a);
    return out;
  }, [agentList]);

  return (
    <group>
      <NightBackdrop groundY={LOBBY_Y} />
      <TowerShell baseY={LOBBY_Y} topY={ROOFTOP_Y} />
      <CityGround y={LOBBY_Y} />
      <Lobby y={LOBBY_Y} />
      <MaxPatrol
        y={LOBBY_Y}
        agents={agentList}
        desksByFloor={desksByFloor}
        onInteractionChange={setPetInteractionAgentId}
      />
      <ElevatorShaft topY={ROOFTOP_Y} />
      <FloorRail floorIndex={floorIndex} onSelectFloor={onSelectFloor} agentsByFloor={agentsByFloor} />
      {FLOOR_ORDER.map((floor, i) => (
        <group key={floor.id}>
          <Floor
            label={floor.label}
            y={i * FLOOR_HEIGHT}
            desks={desksByFloor[floor.id] || []}
            agentsByDesk={agentsByDesk}
            onOpenPc={onOpenPc}
            onOpenTv={onOpenTv}
            onOpenBoard={onOpenBoard}
            onOpenCall={(agentId) => {
              const active = Object.values(calls).find(
                (call) => call.endedAt == null && (call.fromAgentId === agentId || call.toAgentIds.includes(agentId)),
              );
              onOpenCall?.(active?.callId);
            }}
            onSelectFloor={() => onSelectFloor(i + 1)}
          />
          <Dashboard y={i * FLOOR_HEIGHT} agents={agentsByFloor[floor.id] || []} />
        </group>
      ))}
      <Rooftop y={ROOFTOP_Y} onOpenTv={onOpenTv} tvSource={tvSource} tvAutoplayMuted={tvAutoplayMuted} onOpenCall={onOpenCall} />
      {agentList.map((agent) => (
        <AgentAvatar
          key={agent.agentId}
          agent={agent}
          desksByFloor={desksByFloor}
          onClick={onOpenPc}
          petting={petInteractionAgentId === agent.agentId}
        />
      ))}
      <CallOverlay agents={agentList} desksByFloor={desksByFloor} onOpenCall={onOpenCall} />
    </group>
  );
}

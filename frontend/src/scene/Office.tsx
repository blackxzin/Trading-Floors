import { useCallback, useMemo, useState, type MutableRefObject } from "react";
import * as THREE from "three";
import { useOfficeStore } from "../store/officeStore";
import { FLOOR_ORDER, FLOOR_HEIGHT, ROOFTOP_Y, ELEVATOR_LOCAL, groupDesksByFloor } from "./layout";
import { Floor } from "./Floor";
import { AgentAvatar } from "./AgentAvatar";
import { NightBackdrop } from "./NightBackdrop";
import { TowerShell } from "./TowerShell";
import { Lobby } from "./Lobby";
import { CityGround } from "./CityGround";
import { Rooftop } from "./Rooftop";
import { Dashboard } from "./Dashboard";
import { FloorRail } from "./FloorRail";
import { CallOverlay } from "./CallOverlay";
import { MaxPatrol } from "./MaxPatrol";
import type { TvSourceId } from "../config/tv";
import { DirectorAvatar } from "./director/DirectorAvatar";
import { DirectorElevator } from "./director/DirectorElevator";
import { directorLevelY, type DirectorLevel } from "./director/directorTypes";
import { DirectorSuite } from "./director/DirectorSuite";
import { canSelectDirectorLevel, directorInteractionAt, nextDirectorTransit, type DirectorTransitPhase } from "./director/directorControls";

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
  directorPositionRef,
  directorControlsEnabled,
  maxPatrolEnabled,
  onOpenDirector,
}: {
  onOpenPc: (agentId: string) => void;
  onOpenTv: () => void;
  tvSource: TvSourceId | null;
  tvAutoplayMuted: boolean;
  onOpenBoard: () => void;
  onOpenCall?: (callId?: string) => void;
  floorIndex: number;
  onSelectFloor: (index: number) => void;
  directorPositionRef: MutableRefObject<THREE.Group | null>;
  directorControlsEnabled: boolean;
  maxPatrolEnabled: boolean;
  onOpenDirector: () => void;
}) {
  const desks = useOfficeStore((s) => s.desks);
  const agents = useOfficeStore((s) => s.agents);
  const calls = useOfficeStore((s) => s.calls);
  const [petInteractionAgentId, setPetInteractionAgentId] = useState<string | null>(null);
  const [directorLevel, setDirectorLevel] = useState<DirectorLevel>("LOBBY");
  const [directorDestination, setDirectorDestination] = useState<DirectorLevel | null>(null);
  const [directorTransit, setDirectorTransit] = useState<DirectorTransitPhase>("idle");
  const [directorElevatorOpen, setDirectorElevatorOpen] = useState(false);
  const [directorSeated, setDirectorSeated] = useState(false);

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

  const directorTransitTarget = useMemo<[number, number, number] | null>(() => {
    if (directorTransit === "idle" || !directorDestination) return null;
    const liftX = ELEVATOR_LOCAL[0];
    const liftZ = ELEVATOR_LOCAL[2];
    if (directorTransit === "approach") return [liftX, directorLevelY(directorLevel), liftZ];
    if (directorTransit === "ride") return [liftX, directorLevelY(directorDestination), liftZ];
    return [liftX + 1.25, directorLevelY(directorDestination), liftZ + 0.7];
  }, [directorDestination, directorLevel, directorTransit]);

  const chooseDirectorLevel = useCallback((level: DirectorLevel) => {
    setDirectorElevatorOpen(false);
    setDirectorSeated(false);
    if (!canSelectDirectorLevel(directorLevel, level, directorTransit)) return;
    setDirectorDestination(level);
    setDirectorTransit("approach");
  }, [directorLevel, directorTransit]);

  const advanceDirectorTransit = useCallback(() => {
    const next = nextDirectorTransit(directorTransit);
    if (next !== "idle") setDirectorTransit(next);
    else if (directorTransit === "exit" && directorDestination) {
      setDirectorLevel(directorDestination);
      setDirectorDestination(null);
      setDirectorTransit("idle");
    }
  }, [directorDestination, directorTransit]);

  const interactAsDirector = useCallback(() => {
    const position = directorPositionRef.current?.position;
    if (!position) return;
    const action = directorInteractionAt(position, directorLevel, directorTransit, directorSeated);
    if (action === "toggle-elevator") setDirectorElevatorOpen((open) => !open);
    else if (action === "sit") {
      position.set(2.6, directorLevelY("ROOFTOP"), 2.43);
      setDirectorSeated(true);
    } else if (action === "stand") setDirectorSeated(false);
    else if (action === "open-director") {
      onOpenDirector();
    }
  }, [directorLevel, directorPositionRef, directorSeated, directorTransit, onOpenDirector]);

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
        enabled={maxPatrolEnabled}
        onInteractionChange={setPetInteractionAgentId}
      />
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
      <DirectorElevator
        position={[ELEVATOR_LOCAL[0], directorLevelY("LOBBY"), ELEVATOR_LOCAL[2]]}
        currentLevel={directorLevel}
        targetLevel={directorDestination || directorLevel}
        menuOpen={directorElevatorOpen}
        onToggleMenu={() => setDirectorElevatorOpen((open) => !open)}
        onSelectLevel={chooseDirectorLevel}
      />
      <DirectorSuite y={ROOFTOP_Y} onOpenDirector={onOpenDirector} seated={directorSeated} />
      <DirectorAvatar
        enabled={directorControlsEnabled && directorTransit === "idle"}
        level={directorDestination || directorLevel}
        seated={directorSeated}
        onSeatedChange={setDirectorSeated}
        onInteractKey={interactAsDirector}
        positionRef={directorPositionRef}
        transitTarget={directorTransitTarget}
        onTransitComplete={advanceDirectorTransit}
      />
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

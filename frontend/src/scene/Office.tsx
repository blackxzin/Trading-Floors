import { useMemo } from "react";
import { useOfficeStore } from "../store/officeStore";
import { FLOOR_ORDER, FLOOR_HEIGHT, ROOFTOP_Y, groupDesksByFloor } from "./layout";
import { Floor } from "./Floor";
import { AgentAvatar } from "./AgentAvatar";
import { NightBackdrop } from "./NightBackdrop";
import { Rooftop } from "./Rooftop";
import { ElevatorShaft } from "./ElevatorShaft";
import { Dashboard } from "./Dashboard";

export function Office({
  onOpenPc,
  onOpenTv,
  onOpenBoard,
}: {
  onOpenPc: (agentId: string) => void;
  onOpenTv: () => void;
  onOpenBoard: () => void;
}) {
  const desks = useOfficeStore((s) => s.desks);
  const agents = useOfficeStore((s) => s.agents);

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
      <NightBackdrop topY={ROOFTOP_Y} />
      <ElevatorShaft topY={ROOFTOP_Y} />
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
          />
          <Dashboard y={i * FLOOR_HEIGHT} agents={agentsByFloor[floor.id] || []} />
        </group>
      ))}
      <Rooftop y={ROOFTOP_Y} onOpenTv={onOpenTv} />
      {agentList.map((agent) => (
        <AgentAvatar key={agent.agentId} agent={agent} desksByFloor={desksByFloor} onClick={onOpenPc} />
      ))}
    </group>
  );
}

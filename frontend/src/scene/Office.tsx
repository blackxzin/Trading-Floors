import { useMemo } from "react";
import { useOfficeStore } from "../store/officeStore";
import { FLOOR_ORDER, FLOOR_HEIGHT, groupDesksByFloor } from "./layout";
import { Floor } from "./Floor";
import { AgentAvatar } from "./AgentAvatar";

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

  return (
    <group>
      {FLOOR_ORDER.map((floor, i) => (
        <Floor
          key={floor.id}
          label={floor.label}
          y={i * FLOOR_HEIGHT}
          desks={desksByFloor[floor.id] || []}
          agentsByDesk={agentsByDesk}
          onOpenPc={onOpenPc}
          onOpenTv={onOpenTv}
          onOpenBoard={onOpenBoard}
        />
      ))}
      {agentList.map((agent) => (
        <AgentAvatar key={agent.agentId} agent={agent} desksByFloor={desksByFloor} onClick={onOpenPc} />
      ))}
    </group>
  );
}

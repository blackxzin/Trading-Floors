import { Text } from "@react-three/drei";
import { Desk } from "./Desk";
import { deskLocalPosition, ELEVATOR_LOCAL, TV_LOCAL, BOARD_LOCAL, SOFA_LOCAL } from "./layout";
import type { Agent, Desk as DeskT } from "../api/types";

// One office floor: a slab, the floor's real desks (from GET /snapshot), and clickable blocks for
// the elevator, TV lounge, sofa and mural. Agent avatars are rendered at the Office level (they
// lerp across floors during a promotion), not here.
export function Floor({
  label,
  y,
  desks,
  agentsByDesk,
  onOpenPc,
  onOpenTv,
  onOpenBoard,
}: {
  label: string;
  y: number;
  desks: DeskT[];
  agentsByDesk: Record<string, Agent>;
  onOpenPc: (agentId: string) => void;
  onOpenTv: () => void;
  onOpenBoard: () => void;
}) {
  return (
    <group position={[0, y, 0]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[10, 8]} />
        <meshStandardMaterial color="#2b2b33" />
      </mesh>

      {desks.map((desk, i) => (
        <Desk
          key={desk.deskId}
          position={deskLocalPosition(i, desks.length)}
          agent={agentsByDesk[desk.deskId]}
          onClick={() => agentsByDesk[desk.deskId] && onOpenPc(agentsByDesk[desk.deskId].agentId)}
        />
      ))}

      <mesh position={ELEVATOR_LOCAL}>
        <boxGeometry args={[1, 2, 0.5]} />
        <meshStandardMaterial color="#444" />
      </mesh>

      <mesh position={SOFA_LOCAL} rotation={[0, Math.PI, 0]}>
        <boxGeometry args={[1.1, 0.5, 0.5]} />
        <meshStandardMaterial color="#6a4a4a" />
      </mesh>

      <mesh
        position={TV_LOCAL}
        onClick={(e) => {
          e.stopPropagation();
          onOpenTv();
        }}
      >
        <boxGeometry args={[1.2, 0.7, 0.08]} />
        <meshStandardMaterial color="#111" emissive="#223" emissiveIntensity={0.4} />
      </mesh>

      <mesh
        position={BOARD_LOCAL}
        onClick={(e) => {
          e.stopPropagation();
          onOpenBoard();
        }}
      >
        <boxGeometry args={[1, 1.4, 0.05]} />
        <meshStandardMaterial color="#8a7b5a" />
      </mesh>

      <Text position={[-4.3, 0.1, 3.5]} rotation={[-Math.PI / 2, 0, 0]} fontSize={0.4} color="#ddd">
        {label}
      </Text>
    </group>
  );
}

import { Text } from "@react-three/drei";
import type { Agent } from "../api/types";

const STATE_LABEL: Record<Agent["state"], string> = {
  NORMAL: "normal",
  CAUTIOUS: "cautious",
  REVIEW: "review",
  PAUSED: "paused",
  CONFIDENT: "confident",
};

// The monitor always shows asset/P&L/state at a glance (PROMPT.md); clicking it opens the full
// PC panel (chart, orders, execution cost, budget, goals, last-decision reason).
export function Desk({
  position,
  agent,
  onClick,
}: {
  position: [number, number, number];
  agent?: Agent;
  onClick?: () => void;
}) {
  const pnl = agent ? Number(agent.sessionPnl) : 0;
  const pnlColor = pnl > 0 ? "#43a047" : pnl < 0 ? "#e53935" : "#ccc";

  return (
    <group position={position}>
      <mesh position={[0, 0.4, 0]}>
        <boxGeometry args={[1.2, 0.05, 0.7]} />
        <meshStandardMaterial color="#5a4632" />
      </mesh>
      <mesh
        position={[0, 0.65, -0.25]}
        onClick={(e) => {
          if (!agent) return;
          e.stopPropagation();
          onClick?.();
        }}
      >
        <boxGeometry args={[0.5, 0.35, 0.03]} />
        <meshStandardMaterial color="#1a1a1f" emissive="#2a5aff" emissiveIntensity={0.15} />
      </mesh>
      {agent && (
        <Text position={[0, 0.65, -0.22]} fontSize={0.05} anchorX="center" anchorY="middle" color={pnlColor} maxWidth={0.45}>
          {`${agent.symbol || agent.specialty}\n${agent.sessionPnl}\n${STATE_LABEL[agent.state]}`}
        </Text>
      )}
    </group>
  );
}

import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { Agent } from "../api/types";
import { agentTargetPosition } from "./layout";
import type { Desk, Floor as FloorId } from "../api/types";

const STATE_COLOR: Record<Agent["state"], string> = {
  NORMAL: "#9aa0a6",
  CAUTIOUS: "#ffcc00",
  REVIEW: "#ff9800",
  PAUSED: "#e53935",
  CONFIDENT: "#43a047",
};

const MOVE_SPEED = 2.5; // units/second the avatar lerps toward its target; see layout.ts's comment

export function AgentAvatar({
  agent,
  desksByFloor,
  onClick,
}: {
  agent: Agent;
  desksByFloor: Record<FloorId, Desk[]>;
  onClick: (agentId: string) => void;
}) {
  const group = useRef<THREE.Group>(null);
  const initialized = useRef(false);

  useFrame((_, delta) => {
    if (!group.current) return;
    const [tx, tyFloor, tz] = agentTargetPosition(agent, desksByFloor);
    const resting = agent.activity === "RESTING";
    const ty = tyFloor + (resting ? 0.25 : 0.9);
    if (!initialized.current) {
      group.current.position.set(tx, ty, tz);
      initialized.current = true;
      return;
    }
    const step = Math.min(1, MOVE_SPEED * delta);
    group.current.position.lerp(new THREE.Vector3(tx, ty, tz), step);

    const bob = agent.activity === "TALKING" ? Math.sin(performance.now() / 180) * 0.05 : 0;
    group.current.rotation.z = resting ? Math.PI / 2 : 0;
    group.current.position.y += bob;
  });

  return (
    <group
      ref={group}
      onClick={(e) => {
        e.stopPropagation();
        onClick(agent.agentId);
      }}
    >
      <mesh castShadow>
        <capsuleGeometry args={[0.22, 0.5, 4, 8]} />
        <meshStandardMaterial color={STATE_COLOR[agent.state]} />
      </mesh>
    </group>
  );
}

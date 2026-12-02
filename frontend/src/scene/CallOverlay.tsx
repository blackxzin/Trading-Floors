import { useMemo, useRef } from "react";
import type { ReactNode } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { Agent, Desk, Floor as FloorId } from "../api/types";
import { useOfficeStore } from "../store/officeStore";
import { agentTargetPosition } from "./layout";

// Boss's rooftop/phone task: a dashed line + pulsing icon linking an active call's caller and
// callee(s) across floors. Driven only by store.calls (CALL_STARTED/CALL_ENDED) — no client-
// invented call state. Uses each participant's logical target position (agentTargetPosition)
// rather than their live lerped position, which is accurate enough since a call's participants
// are stationary at a desk/lounge phone, not walking.
function CallLink({ a, b }: { a: () => THREE.Vector3 | null; b: () => THREE.Vector3 | null }) {
  const line = useMemo(() => {
    const geometry = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
    const material = new THREE.LineDashedMaterial({ color: "#8fe3ff", dashSize: 0.18, gapSize: 0.12, transparent: true, opacity: 0.85 });
    return new THREE.Line(geometry, material);
  }, []);

  useFrame(() => {
    const pa = a();
    const pb = b();
    if (!pa || !pb) return;
    const positions = line.geometry.attributes.position as THREE.BufferAttribute;
    positions.setXYZ(0, pa.x, pa.y, pa.z);
    positions.setXYZ(1, pb.x, pb.y, pb.z);
    positions.needsUpdate = true;
    line.computeLineDistances();
  });

  return <primitive object={line} />;
}

function CallIcon({ getPosition }: { getPosition: () => THREE.Vector3 | null }) {
  const ref = useRef<THREE.Group>(null);

  useFrame((frame) => {
    const p = getPosition();
    if (!p || !ref.current) return;
    ref.current.position.set(p.x, p.y + 1.35, p.z);
    ref.current.scale.setScalar(0.85 + Math.sin(frame.clock.elapsedTime * 6) * 0.15);
  });

  return (
    <group ref={ref}>
      <mesh>
        <sphereGeometry args={[0.08, 8, 6]} />
        <meshStandardMaterial color="#8fe3ff" emissive="#8fe3ff" emissiveIntensity={1} />
      </mesh>
      <mesh rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.14, 0.012, 6, 16]} />
        <meshStandardMaterial color="#8fe3ff" emissive="#8fe3ff" emissiveIntensity={0.6} transparent opacity={0.6} />
      </mesh>
    </group>
  );
}

export function CallOverlay({ agents, desksByFloor }: { agents: Agent[]; desksByFloor: Record<FloorId, Desk[]> }) {
  const calls = useOfficeStore((s) => s.calls);
  const byId = useMemo(() => {
    const out: Record<string, Agent> = {};
    for (const a of agents) out[a.agentId] = a;
    return out;
  }, [agents]);

  const positionOf = (agentId: string) => () => {
    const agent = byId[agentId];
    if (!agent) return null;
    const [x, yFloor, z] = agentTargetPosition(agent, desksByFloor);
    return new THREE.Vector3(x, yFloor + 0.9, z);
  };

  const activeCalls = Object.values(calls).filter((c) => c.endedAt == null);

  const items: ReactNode[] = [];
  for (const call of activeCalls) {
    if (byId[call.fromAgentId]) {
      items.push(<CallIcon key={`icon:${call.callId}:${call.fromAgentId}`} getPosition={positionOf(call.fromAgentId)} />);
    }
    for (const toId of call.toAgentIds) {
      if (!byId[toId]) continue;
      items.push(<CallIcon key={`icon:${call.callId}:${toId}`} getPosition={positionOf(toId)} />);
      if (byId[call.fromAgentId]) {
        items.push(<CallLink key={`link:${call.callId}:${toId}`} a={positionOf(call.fromAgentId)} b={positionOf(toId)} />);
      }
    }
  }

  return <>{items}</>;
}

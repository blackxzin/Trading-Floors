import { useMemo } from "react";
import type { ReactNode } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { Agent, Call, Desk, Floor as FloorId } from "../api/types";
import { useOfficeStore } from "../store/officeStore";
import { agentTargetPosition, loungeCallPosition } from "./layout";

// Dashed line links active calls and recent backend newsroom relays; click opens call details.
// Driven only by store.calls
// (CALL_STARTED/CALL_ENDED) — no client-invented call state. Uses each participant's logical
// target position (agentTargetPosition) rather than their live lerped position, which is accurate
// enough since a call's participants are stationary at a desk/lounge phone, not walking.
function CallLink({
  a,
  b,
  onOpen,
}: {
  a: () => THREE.Vector3 | null;
  b: () => THREE.Vector3 | null;
  onOpen?: () => void;
}) {
  const midRef = useMemo(() => new THREE.Object3D(), []);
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
    midRef.position.lerpVectors(pa, pb, 0.5);
  });

  return (
    <>
      <primitive object={line} />
      {/* A thin dashed line is an unreliable raycast target; a small invisible sphere at its
          midpoint is the actual click target for opening the call panel. */}
      <primitive object={midRef}>
        <mesh
          onClick={(e) => {
            e.stopPropagation();
            onOpen?.();
          }}
        >
          <sphereGeometry args={[0.22, 8, 6]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
      </primitive>
    </>
  );
}

export function CallOverlay({
  agents,
  desksByFloor,
  onOpenCall,
}: {
  agents: Agent[];
  desksByFloor: Record<FloorId, Desk[]>;
  onOpenCall?: (callId?: string) => void;
}) {
  const calls = useOfficeStore((s) => s.calls);
  const simTime = useOfficeStore((s) => s.replay?.simTime);
  const byId = useMemo(() => {
    const out: Record<string, Agent> = {};
    for (const a of agents) out[a.agentId] = a;
    return out;
  }, [agents]);

  const positionOf = (agentId: string, call: Call) => () => {
    const agent = byId[agentId];
    if (!agent) return null;
    const [x, yFloor, z] = loungeCallPosition(call, agentId) ?? agentTargetPosition(agent, desksByFloor);
    return new THREE.Vector3(x, yFloor + 0.9, z);
  };

  const now = Date.parse(simTime || "");
  const activeCalls = Object.values(calls).filter((call) => {
    if (call.endedAt == null) return true;
    if (call.topic.kind !== "NEWS" || call.fromPhone !== "LOUNGE" || !Number.isFinite(now)) return false;
    const ended = Date.parse(call.endedAt);
    const ageMs = now - ended;
    return Number.isFinite(ended) && ageMs >= 0 && ageMs <= 90_000;
  });

  const items: ReactNode[] = [];
  for (const call of activeCalls) {
    if (!byId[call.fromAgentId]) continue;
    for (const toId of call.toAgentIds) {
      if (!byId[toId]) continue;
      items.push(
        <CallLink
          key={`link:${call.callId}:${toId}`}
          a={positionOf(call.fromAgentId, call)}
          b={positionOf(toId, call)}
          onOpen={() => onOpenCall?.(call.callId)}
        />,
      );
    }
  }

  return <>{items}</>;
}

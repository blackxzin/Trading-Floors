import { useMemo, useRef } from "react";
import { Billboard, Text } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { Agent, Desk, Floor as FloorId } from "../api/types";
import { agentTargetPosition, ELEVATOR_LOCAL, FLOOR_ORDER } from "./layout";

const VISIT_SECONDS = 2.8;
const WALK_SPEED = 1.8;

// Max loops through staffed floors by elevator, stops beside each bot, and pauses for a visible
// sniff/petting interaction. This is presentation-only; it never changes backend activity/orders.
export function MaxPatrol({
  y,
  agents,
  desksByFloor,
  enabled = true,
  onInteractionChange,
}: {
  y: number;
  agents: Agent[];
  desksByFloor: Record<FloorId, Desk[]>;
  enabled?: boolean;
  onInteractionChange: (agentId: string | null) => void;
}) {
  const patrol = useRef<THREE.Group>(null);
  const body = useRef<THREE.Group>(null);
  const head = useRef<THREE.Group>(null);
  const tail = useRef<THREE.Group>(null);
  const legs = useRef<Array<THREE.Group | null>>([]);
  const direction = useRef(new THREE.Vector3());
  const route = useRef<THREE.Vector3[]>([]);
  const nextAgentId = useRef<string | null>(null);
  const interactingAgentId = useRef<string | null>(null);
  const interactionEndsAt = useRef(0);
  const stopIndex = useRef(0);
  const fallbackStarted = useRef(false);
  const orderedAgents = useMemo(() => [...agents].sort((a, b) => {
    const floorDelta = FLOOR_ORDER.findIndex((floor) => floor.id === a.floor)
      - FLOOR_ORDER.findIndex((floor) => floor.id === b.floor);
    return floorDelta || a.agentId.localeCompare(b.agentId);
  }), [agents]);

  useFrame(({ clock }, delta) => {
    const dog = patrol.current;
    if (!dog || !enabled) return;
    const t = clock.getElapsedTime();
    // Keep elapsed-time catch-up after a throttled background tab; don't discard missed patrol time.
    const frameDelta = Math.min(Math.max(delta, 0), 2);

    if (interactingAgentId.current && t >= interactionEndsAt.current) {
      interactingAgentId.current = null;
      nextAgentId.current = null;
      onInteractionChange(null);
    }

    if (!route.current.length && !interactingAgentId.current) {
      if (orderedAgents.length) {
        const agent = orderedAgents[stopIndex.current % orderedAgents.length];
        stopIndex.current += 1;
        const [agentX, targetY, agentZ] = agentTargetPosition(agent, desksByFloor);
        const destination = new THREE.Vector3(agentX + 0.78, targetY, agentZ + 0.18);
        route.current = [
          new THREE.Vector3(ELEVATOR_LOCAL[0], dog.position.y, ELEVATOR_LOCAL[2]),
          new THREE.Vector3(ELEVATOR_LOCAL[0], targetY, ELEVATOR_LOCAL[2]),
          destination,
        ].filter((point) => point.distanceTo(dog.position) > 0.12);
        nextAgentId.current = agent.agentId;
        fallbackStarted.current = false;
      } else {
        // Keep a small lobby loop while the backend roster is still loading.
        route.current = [];
        fallbackStarted.current = true;
      }
    }

    let travelBudget = WALK_SPEED * frameDelta;
    while (route.current.length && travelBudget > 0) {
      const waypoint = route.current[0];
      const dx = waypoint.x - dog.position.x;
      const dz = waypoint.z - dog.position.z;
      if (Math.hypot(dx, dz) > 0.015) {
        const heading = Math.atan2(-dx, -dz); // dog's nose points along local -Z
        dog.rotation.y = THREE.MathUtils.damp(dog.rotation.y, heading, 8, frameDelta);
      }
      direction.current.copy(waypoint).sub(dog.position);
      const distance = direction.current.length();
      if (distance <= travelBudget + 0.06) {
        travelBudget = Math.max(0, travelBudget - distance);
        dog.position.copy(waypoint);
        route.current.shift();
      } else {
        dog.position.addScaledVector(direction.current, travelBudget / distance);
        travelBudget = 0;
      }
    }
    if (!route.current.length && nextAgentId.current && !interactingAgentId.current) {
      interactingAgentId.current = nextAgentId.current;
      interactionEndsAt.current = t + VISIT_SECONDS;
      onInteractionChange(nextAgentId.current);
    } else if (!route.current.length && fallbackStarted.current) {
      const phase = t * 0.34;
      const nextX = Math.sin(phase) * 2.1;
      const nextZ = 4.15 + Math.cos(phase * 0.7) * 0.42;
      const dx = nextX - dog.position.x;
      const dz = nextZ - dog.position.z;
      if (Math.hypot(dx, dz) > 0.01) {
        dog.rotation.y = THREE.MathUtils.damp(dog.rotation.y, Math.atan2(-dx, -dz), 6, frameDelta);
      }
      dog.position.x = THREE.MathUtils.damp(dog.position.x, nextX, 1.8, frameDelta);
      dog.position.z = THREE.MathUtils.damp(dog.position.z, nextZ, 1.8, frameDelta);
      dog.position.y = y;
    }

    const walking = route.current.length > 0 || fallbackStarted.current;
    if (body.current) body.current.position.y = Math.abs(Math.sin(t * (walking ? 8 : 3))) * (walking ? 0.035 : 0.012);
    if (head.current) head.current.rotation.x = interactingAgentId.current ? 0.22 + Math.sin(t * 4) * 0.06 : 0;
    if (tail.current) {
      tail.current.rotation.y = Math.sin(t * (interactingAgentId.current ? 14 : walking ? 9 : 3))
        * (interactingAgentId.current ? 0.62 : 0.28);
    }
    legs.current.forEach((leg, index) => {
      if (leg) leg.rotation.x = walking ? Math.sin(t * 9 + (index % 2) * Math.PI) * 0.38 : 0;
    });

    const interactionAgent = interactingAgentId.current
      ? orderedAgents.find((agent) => agent.agentId === interactingAgentId.current)
      : undefined;
    if (interactionAgent) {
      const [agentX, , agentZ] = agentTargetPosition(interactionAgent, desksByFloor);
      dog.rotation.y = THREE.MathUtils.damp(dog.rotation.y, Math.atan2(-(agentX - dog.position.x), -(agentZ - dog.position.z)), 7, frameDelta);
    }
  });

  return (
    <group ref={patrol} position={[0, y, 4.15]}>
      <group ref={body}>
        {/* Low-poly dog body runs horizontally, nose faces local -Z, tail trails behind. */}
        <mesh position={[0, 0.35, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
          <capsuleGeometry args={[0.22, 0.43, 4, 7]} />
          <meshStandardMaterial color="#c99555" roughness={0.9} />
        </mesh>
        <group ref={head} position={[0, 0.47, -0.3]}>
          <mesh castShadow><sphereGeometry args={[0.2, 8, 6]} /><meshStandardMaterial color="#dcae70" roughness={0.9} /></mesh>
          <mesh position={[0, -0.08, -0.17]}><sphereGeometry args={[0.13, 8, 6]} /><meshStandardMaterial color="#e3c08c" roughness={0.9} /></mesh>
          <mesh position={[0, -0.06, -0.285]}><sphereGeometry args={[0.045, 6, 5]} /><meshStandardMaterial color="#30221b" roughness={0.7} /></mesh>
          {[-0.09, 0.09].map((x) => <mesh key={x} position={[x, 0.11, -0.03]}><sphereGeometry args={[0.035, 6, 5]} /><meshStandardMaterial color="#2a211b" /></mesh>)}
        </group>
        {[[-0.14, -0.12], [0.14, -0.12], [-0.14, 0.24], [0.14, 0.24]].map(([x, z], index) => (
          <group key={`${x}:${z}`} ref={(leg) => { legs.current[index] = leg; }} position={[x, 0.25, z]}>
            <mesh position={[0, -0.09, 0]} castShadow>
              <cylinderGeometry args={[0.055, 0.07, 0.23, 6]} />
              <meshStandardMaterial color="#a97540" roughness={0.9} />
            </mesh>
          </group>
        ))}
        <mesh position={[0, 0.41, -0.18]}><torusGeometry args={[0.16, 0.035, 5, 10]} /><meshStandardMaterial color="#d84d4d" metalness={0.25} roughness={0.55} /></mesh>
        <group ref={tail} position={[0, 0.42, 0.34]} rotation={[0, 0, -0.5]}>
          <mesh position={[0, 0.14, 0]} rotation={[0, 0, -0.42]} castShadow><capsuleGeometry args={[0.07, 0.2, 3, 6]} /><meshStandardMaterial color="#c99555" roughness={0.9} /></mesh>
        </group>
      </group>
      {interactingAgentId.current && (
        <Billboard position={[0, 0.95, 0]}>
          <Text fontSize={0.12} color="#ffd166" outlineColor="#30221b" outlineWidth={0.012}>woof!</Text>
        </Billboard>
      )}
    </group>
  );
}

import { useRef } from "react";
import { Billboard, Text } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { Agent, Call, Desk, Floor as FloorId } from "../api/types";
import { useOfficeStore } from "../store/officeStore";
import { agentTargetPosition, ELEVATOR_LOCAL, floorY, loungeCallPosition, loungeChatPosition } from "./layout";

const STATE_STYLE: Record<Agent["state"], { color: string; mark: string }> = {
  NORMAL: { color: "#60c9a8", mark: "N" },
  CAUTIOUS: { color: "#f3bd4f", mark: "!" },
  REVIEW: { color: "#f08a54", mark: "R" },
  PAUSED: { color: "#ee6576", mark: "||" },
  CONFIDENT: { color: "#79a9ff", mark: "+" },
};

const MARKET_STYLE: Record<Agent["specialty"], { colors: string[]; detail: string; mark: string }> = {
  CRYPTO: { colors: ["#087e91", "#126b86", "#136f77"], detail: "#3ee2e2", mark: "C" },
  GOLD: { colors: ["#9a6c19", "#856322", "#a0721a"], detail: "#ffd166", mark: "Au" },
  SILVER: { colors: ["#647487", "#566977", "#777f8a"], detail: "#d9e1ec", mark: "Ag" },
  FOREX: { colors: ["#28734d", "#326c46", "#28765c"], detail: "#7fe0a0", mark: "FX" },
  STOCKS: { colors: ["#654b92", "#624d81", "#72568d"], detail: "#c2a8ff", mark: "S" },
  INDICES: { colors: ["#394e9a", "#465c9c", "#51418d"], detail: "#91a6ff", mark: "I" },
};

const PANTS = ["#263244", "#34313c", "#273a36", "#3b3546"];
const MOVE_SPEED = 2.5;

function hash(value: string): number {
  let out = 2166136261;
  for (let i = 0; i < value.length; i += 1) out = Math.imul(out ^ value.charCodeAt(i), 16777619);
  return out >>> 0;
}

function isRookie(agent: Agent): boolean {
  return agent.agentId.toLowerCase().includes("rookie") || agent.personality.toLowerCase().includes("novato");
}

function LowPolyAgent({ agent, rookie, onCall, petting }: { agent: Agent; rookie: boolean; onCall: boolean; petting: boolean }) {
  const leftArm = useRef<THREE.Group>(null);
  const rightArm = useRef<THREE.Group>(null);
  const leftLeg = useRef<THREE.Group>(null);
  const rightLeg = useRef<THREE.Group>(null);
  const body = useRef<THREE.Group>(null);
  const callBadge = useRef<THREE.Group>(null);
  const seed = hash(agent.agentId);
  const market = MARKET_STYLE[agent.specialty];
  const state = STATE_STYLE[agent.state];
  const jacket = rookie ? "#7656a9" : market.colors[seed % market.colors.length];
  const detail = rookie ? "#e5c7ff" : market.detail;
  const pants = PANTS[(seed >>> 14) % PANTS.length];
  const hairColor = ["#342a27", "#a65f38", "#d3b06a", "#566773", "#7f4560"][(seed >>> 9) % 5];
  const hairStyle = (seed >>> 12) % 3;
  const glasses = /metód|analít|sistem|disciplin|cétic|quant|research/i.test(agent.personality);
  const faceAccent = /curios|rápid|bold|aggress/i.test(agent.personality) ? "#ffd166" : detail;
  const headScale = 0.92 + ((seed >>> 19) % 4) * 0.045;
  const antennaTilt = ((seed >>> 23) % 5 - 2) * 0.12;

  useFrame((frame) => {
    const t = frame.clock.elapsedTime;
    const walking = agent.activity === "WALKING" || agent.activity === "IN_ELEVATOR";
    const sitting = agent.activity === "RESTING" || agent.activity === "WORKING" || agent.activity === "WATCHING_TV";
    const working = agent.activity === "WORKING";
    const talking = agent.activity === "TALKING";
    const stride = walking ? Math.sin(t * 9 + (seed % 13)) * 0.55 : 0;
    if (callBadge.current) {
      const pulse = 1 + Math.sin(t * 5 + (seed % 7)) * 0.09;
      callBadge.current.scale.setScalar(pulse);
      callBadge.current.rotation.z = Math.sin(t * 2.5 + (seed % 5)) * 0.06;
    }

    if (leftLeg.current) leftLeg.current.rotation.x = sitting ? 1.05 : stride;
    if (rightLeg.current) rightLeg.current.rotation.x = sitting ? 1.05 : -stride;
    const paused = agent.state === "PAUSED";
    const cautious = agent.state === "CAUTIOUS";
    if (leftArm.current) {
      leftArm.current.rotation.x = paused ? -0.25 : cautious ? 0.25 : working ? 0.9 : talking ? Math.sin(t * 5) * 0.65 : walking ? -stride * 0.8 : 0.05;
      leftArm.current.rotation.z = paused ? -0.5 : cautious ? -0.18 : 0;
    }
    if (rightArm.current) {
      // Handset-to-ear takes over the right arm regardless of state/activity: a call is a
      // separate dimension from the backend's AgentState/Activity (store.calls), not a pose the
      // existing state/activity switch already covers.
      if (onCall) {
        // With the avatar facing -Z, positive X rotation lifts the arm toward the face;
        // negative X swings it behind the head.
        rightArm.current.rotation.x = 2.35;
        rightArm.current.rotation.z = 0.3;
      } else if (petting) {
        // The dog stands at the agent's right side; reach down and lean toward it.
        rightArm.current.rotation.x = 0.32;
        rightArm.current.rotation.z = 0.82;
      } else {
        rightArm.current.rotation.x = paused ? -0.25 : cautious ? 0.25 : working ? 0.9 : talking ? -Math.sin(t * 5) * 0.65 : walking ? stride * 0.8 : 0.05;
        rightArm.current.rotation.z = paused ? 0.5 : cautious ? 0.18 : 0;
      }
    }
    if (body.current) {
      body.current.rotation.x = petting ? -0.16 : agent.state === "REVIEW" ? -0.16 : working ? -0.12 : talking ? Math.sin(t * 3) * 0.045 : 0;
      body.current.rotation.z = petting ? -0.1 : cautious ? 0.06 : agent.state === "CONFIDENT" ? -0.04 : paused ? 0.12 : 0;
    }
  });

  return (
    <group ref={body} scale={rookie ? 0.96 : 1}>
      {/* Low-poly tailored torso; backend identity still drives palette and market badge. */}
      <mesh position={[0, 0.02, 0]} castShadow>
        <cylinderGeometry args={[0.27, 0.34, 0.48, 6, 1]} />
        <meshStandardMaterial color={jacket} roughness={0.86} />
      </mesh>
      <mesh position={[0, 0.18, -0.04]} rotation={[0.16, 0, 0]}>
        <coneGeometry args={[0.12, 0.18, 3]} />
        <meshStandardMaterial color={detail} roughness={0.8} />
      </mesh>
      <mesh position={[0, 0.03, -0.238]}>
        <boxGeometry args={[0.29, 0.18, 0.035]} />
        <meshStandardMaterial color="#182a32" metalness={0.18} roughness={0.4} />
      </mesh>
      <mesh position={[0, 0.03, -0.26]}>
        <boxGeometry args={[0.22, 0.035, 0.018]} />
        <meshStandardMaterial color={detail} emissive={detail} emissiveIntensity={0.48} />
      </mesh>

      {/* Low-poly head and market-lit face; head silhouette varies by agent identity. */}
      <mesh position={[0, 0.49, 0]} scale={[headScale, headScale, headScale]} castShadow>
        {seed % 2 === 0 ? <icosahedronGeometry args={[0.285, 1]} /> : <dodecahedronGeometry args={[0.285, 0]} />}
        <meshStandardMaterial color={rookie ? "#c5b5d9" : "#bcc8cf"} roughness={0.56} metalness={0.16} />
      </mesh>
      {/* Lightweight faceted hair choices make roster members recognizable without textures. */}
      {hairStyle === 0 ? (
        <mesh position={[0, 0.68, 0.025]} scale={[0.95, 0.42, 0.9]} castShadow>
          <dodecahedronGeometry args={[0.21, 0]} /><meshStandardMaterial color={hairColor} roughness={0.92} />
        </mesh>
      ) : hairStyle === 1 ? (
        <mesh position={[0.035, 0.68, 0.02]} rotation={[0, 0, -0.12]} scale={[0.96, 0.38, 0.9]} castShadow>
          <icosahedronGeometry args={[0.21, 0]} /><meshStandardMaterial color={hairColor} roughness={0.92} />
        </mesh>
      ) : (
        <mesh position={[0, 0.66, 0.015]} rotation={[0, 0, 0.08]} castShadow>
          <coneGeometry args={[0.25, 0.16, 5]} /><meshStandardMaterial color={hairColor} roughness={0.92} />
        </mesh>
      )}
      <mesh position={[0, 0.49, -0.255]} scale={[1.35, 0.68, 0.32]}>
        <sphereGeometry args={[0.17, 7, 5]} />
        <meshStandardMaterial color="#12212a" metalness={0.45} roughness={0.25} />
      </mesh>
      <mesh position={[-0.065, 0.505, -0.302]}>
        <sphereGeometry args={[0.031, 6, 5]} />
        <meshStandardMaterial color={detail} emissive={detail} emissiveIntensity={0.8} />
      </mesh>
      <mesh position={[0.065, 0.505, -0.302]}>
        <sphereGeometry args={[0.031, 6, 5]} />
        <meshStandardMaterial color={detail} emissive={detail} emissiveIntensity={0.8} />
      </mesh>
      <mesh position={[0, 0.445, -0.305]}>
        <boxGeometry args={[0.07, 0.016, 0.012]} />
        <meshStandardMaterial color={faceAccent} emissive={faceAccent} emissiveIntensity={0.45} />
      </mesh>
      {glasses && [-0.065, 0.065].map((x) => (
        <mesh key={x} position={[x, 0.505, -0.318]}>
          <torusGeometry args={[0.044, 0.008, 4, 8]} /><meshStandardMaterial color="#d9e1df" metalness={0.55} roughness={0.3} />
        </mesh>
      ))}
      {glasses && <mesh position={[0, 0.505, -0.318]}><boxGeometry args={[0.035, 0.008, 0.008]} /><meshStandardMaterial color="#d9e1df" metalness={0.55} /></mesh>}
      {[-0.27, 0.27].map((x) => (
        <mesh key={x} position={[x, 0.48, 0]}>
          <sphereGeometry args={[0.075, 6, 5]} />
          <meshStandardMaterial color={detail} metalness={0.45} roughness={0.35} />
        </mesh>
      ))}
      {seed % 3 !== 0 && <group position={[0.02, 0.73, 0]} rotation={[0, 0, antennaTilt]}>
        <mesh position={[0, 0.075, 0]}>
          <cylinderGeometry args={[0.018, 0.024, 0.15, 5]} />
          <meshStandardMaterial color="#778995" metalness={0.55} />
        </mesh>
        <mesh position={[0, 0.16, 0]}>
          <icosahedronGeometry args={[0.045, 0]} />
          <meshStandardMaterial color={faceAccent} emissive={faceAccent} emissiveIntensity={0.55} />
        </mesh>
      </group>}
      {onCall && (
        <Billboard position={[0.39, 1.02, -0.02]}>
          <group ref={callBadge}>
            {/* Speech badge with a pulsing ring: visible from the front and overhead without
                depending on a font glyph. It is driven only by an active backend call. */}
            <mesh position={[0, 0, -0.025]}>
              <sphereGeometry args={[0.115, 10, 8]} />
              <meshBasicMaterial color="#082c3a" />
            </mesh>
            <mesh position={[0, 0, 0.14]}>
              <torusGeometry args={[0.105, 0.016, 5, 12]} />
              <meshBasicMaterial color="#8fe3ff" />
            </mesh>
            <mesh position={[-0.045, 0.005, 0.125]}>
              <sphereGeometry args={[0.012, 6, 5]} />
              <meshBasicMaterial color="#d7f8ff" />
            </mesh>
            <mesh position={[0, 0.005, 0.125]}>
              <sphereGeometry args={[0.012, 6, 5]} />
              <meshBasicMaterial color="#d7f8ff" />
            </mesh>
            <mesh position={[0.045, 0.005, 0.125]}>
              <sphereGeometry args={[0.012, 6, 5]} />
              <meshBasicMaterial color="#d7f8ff" />
            </mesh>
            <mesh position={[-0.045, -0.075, 0.14]} rotation={[0, 0, 0.55]}>
              <coneGeometry args={[0.032, 0.07, 3]} />
              <meshBasicMaterial color="#8fe3ff" />
            </mesh>
          </group>
        </Billboard>
      )}
      {agent.specialty === "CRYPTO" && <mesh position={[0, 0.79, 0]} rotation={[0, 0, Math.PI / 2]}><torusGeometry args={[0.075, 0.018, 4, 6]} /><meshStandardMaterial color={detail} metalness={0.6} roughness={0.25} /></mesh>}
      {agent.specialty === "GOLD" && <mesh position={[0, 0.15, -0.28]}><octahedronGeometry args={[0.09, 0]} /><meshStandardMaterial color={detail} metalness={0.72} roughness={0.3} /></mesh>}
      {agent.specialty === "FOREX" && <mesh position={[0.2, 0.05, -0.16]} rotation={[0, 0, -0.25]}><torusGeometry args={[0.09, 0.027, 4, 7]} /><meshStandardMaterial color={detail} metalness={0.42} roughness={0.4} /></mesh>}
      {(agent.specialty === "INDICES" || agent.specialty === "STOCKS" || rookie) && (
        <mesh position={[0, 0.64, 0]}>
          <coneGeometry args={[0.16, 0.13, 5]} />
          <meshStandardMaterial color={rookie ? "#e5c7ff" : detail} roughness={0.76} />
        </mesh>
      )}
      {agent.specialty === "SILVER" && (
        <mesh position={[0, 0.47, -0.22]} rotation={[0, 0, Math.PI / 2]}>
          <torusGeometry args={[0.09, 0.018, 4, 7]} />
          <meshStandardMaterial color={detail} metalness={0.72} roughness={0.24} />
        </mesh>
      )}

      {/* Articulated arms and legs. Pose tracks work, talk, walk/elevator and sofa activities. */}
      <group ref={leftArm} position={[-0.25, 0.2, 0]}>
        <mesh position={[0, -0.18, 0]} rotation={[0, 0, -0.13]} castShadow>
          <capsuleGeometry args={[0.072, 0.24, 3, 5]} />
          <meshStandardMaterial color={jacket} />
        </mesh>
        <mesh position={[0, -0.38, 0]}>
          <sphereGeometry args={[0.065, 5, 4]} />
          <meshStandardMaterial color="#8798a1" metalness={0.3} roughness={0.46} />
        </mesh>
      </group>
      <group ref={rightArm} position={[0.25, 0.2, 0]}>
        <mesh position={[0, -0.18, 0]} rotation={[0, 0, 0.13]} castShadow>
          <capsuleGeometry args={[0.072, 0.24, 3, 5]} />
          <meshStandardMaterial color={jacket} />
        </mesh>
        <mesh position={[0, -0.38, 0]}>
          <sphereGeometry args={[0.065, 5, 4]} />
          <meshStandardMaterial color="#8798a1" metalness={0.3} roughness={0.46} />
        </mesh>
      </group>
      {onCall && (
        <group position={[0.2, 0.5, -0.34]} rotation={[0.08, 0, 0.28]}>
          {/* Small receiver sits between the raised hand and the robot's face. */}
          <mesh>
            <torusGeometry args={[0.055, 0.014, 5, 10, Math.PI]} />
            <meshStandardMaterial color="#243b49" metalness={0.48} roughness={0.35} />
          </mesh>
          <mesh position={[-0.052, 0, 0]} rotation={[0, 0, -0.25]}>
            <capsuleGeometry args={[0.018, 0.035, 3, 5]} />
            <meshStandardMaterial color="#8fe3ff" metalness={0.38} roughness={0.3} />
          </mesh>
          <mesh position={[0.052, 0, 0]} rotation={[0, 0, 0.25]}>
            <capsuleGeometry args={[0.018, 0.035, 3, 5]} />
            <meshStandardMaterial color="#8fe3ff" metalness={0.38} roughness={0.3} />
          </mesh>
        </group>
      )}
      <mesh position={[0, -0.31, 0]}>
        <boxGeometry args={[0.34, 0.13, 0.24]} />
        <meshStandardMaterial color={pants} />
      </mesh>
      <group ref={leftLeg} position={[-0.105, -0.33, 0]}>
        <mesh position={[0, -0.2, 0]} castShadow>
          <capsuleGeometry args={[0.09, 0.24, 3, 5]} />
          <meshStandardMaterial color={pants} />
        </mesh>
        <mesh position={[0, -0.38, -0.04]}>
          <boxGeometry args={[0.13, 0.09, 0.22]} />
          <meshStandardMaterial color="#22252a" />
        </mesh>
      </group>
      <group ref={rightLeg} position={[0.105, -0.33, 0]}>
        <mesh position={[0, -0.2, 0]} castShadow>
          <capsuleGeometry args={[0.09, 0.24, 3, 5]} />
          <meshStandardMaterial color={pants} />
        </mesh>
        <mesh position={[0, -0.38, -0.04]}>
          <boxGeometry args={[0.13, 0.09, 0.22]} />
          <meshStandardMaterial color="#22252a" />
        </mesh>
      </group>

      {/* Shoulder state light plus readable state mark; rookies carry a violet newcomer badge. */}
      <mesh position={[0.16, 0.13, -0.17]}>
        <sphereGeometry args={[0.075, 6, 5]} />
        <meshStandardMaterial color={state.color} emissive={state.color} emissiveIntensity={0.42} />
      </mesh>
      <mesh position={[-0.15, 0.12, -0.18]}>
        <boxGeometry args={[0.17, 0.13, 0.035]} />
        <meshStandardMaterial color={rookie ? "#7656a9" : "#1c242b"} emissive={rookie ? "#7656a9" : "#000000"} emissiveIntensity={0.2} />
      </mesh>
      <Text position={[-0.15, 0.12, -0.205]} fontSize={0.075} anchorX="center" anchorY="middle" color="#f4f1e9">
        {rookie ? "NEW" : market.mark}
      </Text>
      <Text position={[0, 1.14, 0]} fontSize={0.092} maxWidth={1.7} anchorX="center" anchorY="middle" color={state.color} outlineColor="#10151b" outlineWidth={0.009}>
        {`${agent.name} · ${agent.sessionPnl}`}
      </Text>
      <Text position={[0, 0.88, 0]} fontSize={0.1} anchorX="center" anchorY="middle" color={state.color} outlineColor="#10151b" outlineWidth={0.008}>
        {state.mark}
      </Text>
    </group>
  );
}

export function AgentAvatar({
  agent,
  desksByFloor,
  onClick,
  petting,
}: {
  agent: Agent;
  desksByFloor: Record<FloorId, Desk[]>;
  onClick: (agentId: string) => void;
  petting: boolean;
}) {
  const group = useRef<THREE.Group>(null);
  const initialized = useRef(false);
  const target = useRef(new THREE.Vector3());
  const lastFloor = useRef<FloorId | null>(null);
  const route = useRef<THREE.Vector3[]>([]);
  const rookie = isRookie(agent);
  const allAgents = useOfficeStore((s) => s.agents);
  const talkingAgentIds = Object.values(allAgents)
    .filter((candidate) => candidate.activity === "TALKING")
    .map((candidate) => candidate.agentId);
  const activeCall = useOfficeStore((s) => Object.values(s.calls).find(
    (call) => call.endedAt == null && (call.fromAgentId === agent.agentId || call.toAgentIds.includes(agent.agentId)),
  ));
  const simTime = useOfficeStore((s) => s.replay?.simTime);
  const recentRelayCall = useOfficeStore((s) => Object.values(s.calls)
    .filter((call) => call.endedAt != null && call.fromPhone === "LOUNGE" && call.topic.kind === "NEWS"
      && (call.fromAgentId === agent.agentId || call.toAgentIds.includes(agent.agentId)))
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt))[0]);
  const relayAge = simTime && recentRelayCall ? Date.parse(simTime) - Date.parse(recentRelayCall.startedAt) : Number.POSITIVE_INFINITY;
  // Immediate CALL_STARTED/CALL_ENDED relay pairs still get a brief visible handset/patrol walk,
  // based on that durable backend NEWS call. This does not create or extend a call record.
  const visibleRelayCall: Call | undefined = recentRelayCall && relayAge >= 0 && relayAge <= 10_000 ? recentRelayCall : undefined;
  const poseCall = activeCall ?? visibleRelayCall;
  const onCall = Boolean(poseCall);

  useFrame((_frame, delta) => {
    if (!group.current) return;
    // Keep promotion and rookie routes visible after a slow frame; large deltas must not turn
    // several seconds of travel into one jump when WebGL is briefly busy.
    const frameDelta = Math.min(delta, 1 / 30);
    const talkTarget = agent.activity === "TALKING" && !poseCall
      ? loungeChatPosition(agent.agentId, talkingAgentIds)
      : null;
    const [tx, tyFloor, tz] = poseCall
      ? loungeCallPosition(poseCall, agent.agentId) ?? agentTargetPosition(agent, desksByFloor)
      : talkTarget ?? agentTargetPosition(agent, desksByFloor);
    const resting = agent.activity === "RESTING";
    const working = agent.activity === "WORKING";
    const watchingTv = agent.activity === "WATCHING_TV";
    const ty = tyFloor + (resting || watchingTv ? 0.25 : working ? 0.54 : 0.9);
    if (!initialized.current) {
      // New rookies walk from the elevator to their assigned desk on first arrival.
      if (rookie) group.current.position.set(ELEVATOR_LOCAL[0], floorY(agent.floor) + 0.9, ELEVATOR_LOCAL[2]);
      else group.current.position.set(tx, ty, tz);
      initialized.current = true;
      lastFloor.current = agent.floor;
    }

    // The backend emits IN_ELEVATOR, AGENT_PROMOTED and WORKING in one synchronous step, so the
    // client never sees an intermediate "in the shaft" frame on its own. Queue a route through
    // the elevator's x/z so a floor change rides the shaft instead of cutting diagonally through
    // the floors between the old and new desk.
    if (lastFloor.current !== null && lastFloor.current !== agent.floor) {
      route.current = [
        new THREE.Vector3(ELEVATOR_LOCAL[0], floorY(lastFloor.current) + 0.9, ELEVATOR_LOCAL[2]),
        new THREE.Vector3(ELEVATOR_LOCAL[0], floorY(agent.floor) + 0.9, ELEVATOR_LOCAL[2]),
      ];
      lastFloor.current = agent.floor;
    }

    const waypoint = route.current[0];
    if (waypoint) {
      group.current.position.lerp(waypoint, Math.min(1, MOVE_SPEED * frameDelta));
      if (group.current.position.distanceTo(waypoint) < 0.08) route.current.shift();
    } else {
      target.current.set(tx, ty, tz);
      group.current.position.lerp(target.current, Math.min(1, MOVE_SPEED * frameDelta));
    }
    const heading = 0; // Robot front faces -Z: both the rear-wall board and desk monitors sit there.
    group.current.rotation.y = THREE.MathUtils.damp(group.current.rotation.y, heading, 6, frameDelta);
    if (resting) group.current.rotation.z = THREE.MathUtils.damp(group.current.rotation.z, 0.08, 6, frameDelta);
    else group.current.rotation.z = THREE.MathUtils.damp(group.current.rotation.z, 0, 6, frameDelta);
  });

  return (
    <group
      ref={group}
      onClick={(event) => {
        event.stopPropagation();
        onClick(agent.agentId);
      }}
    >
      <LowPolyAgent agent={agent} rookie={rookie} onCall={onCall} petting={petting} />
    </group>
  );
}

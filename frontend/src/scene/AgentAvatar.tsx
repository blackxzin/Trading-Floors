import { useRef } from "react";
import { Text } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { Agent, Desk, Floor as FloorId } from "../api/types";
import { agentTargetPosition, ELEVATOR_LOCAL, floorY } from "./layout";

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

const SKIN = ["#f0c7a2", "#c98962", "#875b48", "#e2ae83"];
const HAIR = ["#302728", "#76513c", "#1e252b", "#c5a15b", "#ab5346"];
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

function LowPolyAgent({ agent, rookie }: { agent: Agent; rookie: boolean }) {
  const leftArm = useRef<THREE.Group>(null);
  const rightArm = useRef<THREE.Group>(null);
  const leftLeg = useRef<THREE.Group>(null);
  const rightLeg = useRef<THREE.Group>(null);
  const body = useRef<THREE.Group>(null);
  const seed = hash(agent.agentId);
  const market = MARKET_STYLE[agent.specialty];
  const state = STATE_STYLE[agent.state];
  const jacket = rookie ? "#7656a9" : market.colors[seed % market.colors.length];
  const detail = rookie ? "#e5c7ff" : market.detail;
  const skin = SKIN[(seed >>> 4) % SKIN.length];
  const hair = HAIR[(seed >>> 9) % HAIR.length];
  const pants = PANTS[(seed >>> 14) % PANTS.length];
  const hairStyle = (seed >>> 19) % 3;

  useFrame((frame) => {
    const t = frame.clock.elapsedTime;
    const walking = agent.activity === "WALKING" || agent.activity === "IN_ELEVATOR";
    const sitting = agent.activity === "RESTING";
    const working = agent.activity === "WORKING";
    const talking = agent.activity === "TALKING";
    const stride = walking ? Math.sin(t * 9 + (seed % 13)) * 0.55 : 0;

    if (leftLeg.current) leftLeg.current.rotation.x = sitting ? 1.05 : stride;
    if (rightLeg.current) rightLeg.current.rotation.x = sitting ? 1.05 : -stride;
    if (leftArm.current) leftArm.current.rotation.x = working ? 0.9 : talking ? Math.sin(t * 5) * 0.65 : walking ? -stride * 0.8 : 0.05;
    if (rightArm.current) rightArm.current.rotation.x = working ? 0.9 : talking ? -Math.sin(t * 5) * 0.65 : walking ? stride * 0.8 : 0.05;
    if (body.current) {
      body.current.rotation.x = working ? -0.12 : talking ? Math.sin(t * 3) * 0.045 : 0;
      body.current.rotation.z = agent.state === "CAUTIOUS" ? 0.06 : agent.state === "CONFIDENT" ? -0.04 : 0;
    }
  });

  return (
    <group ref={body} scale={rookie ? 0.96 : 1}>
      {/* Faceted jacket and shirt: original primitives, tinted by market and stable agent identity. */}
      <mesh position={[0, 0.02, 0]} castShadow>
        <cylinderGeometry args={[0.18, 0.27, 0.54, 6, 1]} />
        <meshStandardMaterial color={jacket} roughness={0.86} />
      </mesh>
      <mesh position={[0, 0.05, -0.145]}>
        <coneGeometry args={[0.065, 0.34, 4]} />
        <meshStandardMaterial color={detail} roughness={0.7} />
      </mesh>

      {/* Head, hair silhouette, eyes and specialty accessory. */}
      <mesh position={[0, 0.48, 0]} castShadow>
        <dodecahedronGeometry args={[0.22, 0]} />
        <meshStandardMaterial color={skin} roughness={0.9} />
      </mesh>
      <mesh position={[0, 0.61, 0.015]} scale={hairStyle === 1 ? [1, 0.54, 1] : hairStyle === 2 ? [0.9, 0.65, 1] : [1.06, 0.43, 1.04]}>
        <dodecahedronGeometry args={[0.205, 0]} />
        <meshStandardMaterial color={hair} roughness={1} />
      </mesh>
      <mesh position={[-0.07, 0.49, -0.187]}>
        <sphereGeometry args={[0.025, 5, 4]} />
        <meshStandardMaterial color="#18212a" />
      </mesh>
      <mesh position={[0.07, 0.49, -0.187]}>
        <sphereGeometry args={[0.025, 5, 4]} />
        <meshStandardMaterial color="#18212a" />
      </mesh>
      {agent.specialty === "CRYPTO" && (
        <mesh position={[0, 0.5, -0.2]} scale={[1.45, 0.42, 0.35]}>
          <boxGeometry args={[0.2, 0.11, 0.08]} />
          <meshStandardMaterial color={detail} metalness={0.55} roughness={0.28} />
        </mesh>
      )}
      {agent.specialty === "GOLD" && (
        <mesh position={[0, 0.69, 0]} rotation={[0, 0, Math.PI / 2]}>
          <torusGeometry args={[0.17, 0.025, 4, 7, Math.PI]} />
          <meshStandardMaterial color={detail} metalness={0.7} roughness={0.3} />
        </mesh>
      )}
      {agent.specialty === "FOREX" && (
        <mesh position={[0, 0.78, 0]} rotation={[0, 0, Math.PI / 2]}>
          <coneGeometry args={[0.07, 0.22, 4]} />
          <meshStandardMaterial color={detail} roughness={0.72} />
        </mesh>
      )}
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
          <meshStandardMaterial color={skin} />
        </mesh>
      </group>
      <group ref={rightArm} position={[0.25, 0.2, 0]}>
        <mesh position={[0, -0.18, 0]} rotation={[0, 0, 0.13]} castShadow>
          <capsuleGeometry args={[0.072, 0.24, 3, 5]} />
          <meshStandardMaterial color={jacket} />
        </mesh>
        <mesh position={[0, -0.38, 0]}>
          <sphereGeometry args={[0.065, 5, 4]} />
          <meshStandardMaterial color={skin} />
        </mesh>
      </group>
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
      <Text position={[0, 0.91, 0]} fontSize={0.1} anchorX="center" anchorY="middle" color={state.color} outlineColor="#10151b" outlineWidth={0.008}>
        {state.mark}
      </Text>
    </group>
  );
}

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
  const target = useRef(new THREE.Vector3());
  const rookie = isRookie(agent);

  useFrame((_frame, delta) => {
    if (!group.current) return;
    const [tx, tyFloor, tz] = agentTargetPosition(agent, desksByFloor);
    const resting = agent.activity === "RESTING";
    const ty = tyFloor + (resting ? 0.25 : 0.9);
    if (!initialized.current) {
      // New rookies walk from the elevator to their assigned desk on first arrival.
      if (rookie) group.current.position.set(ELEVATOR_LOCAL[0], floorY(agent.floor) + 0.9, ELEVATOR_LOCAL[2]);
      else group.current.position.set(tx, ty, tz);
      initialized.current = true;
    }
    target.current.set(tx, ty, tz);
    group.current.position.lerp(target.current, Math.min(1, MOVE_SPEED * delta));
    const heading = agent.activity === "AT_BOARD" ? Math.PI : 0;
    group.current.rotation.y = THREE.MathUtils.damp(group.current.rotation.y, heading, 6, delta);
    if (resting) group.current.rotation.z = THREE.MathUtils.damp(group.current.rotation.z, 0.08, 6, delta);
    else group.current.rotation.z = THREE.MathUtils.damp(group.current.rotation.z, 0, 6, delta);
  });

  return (
    <group
      ref={group}
      onClick={(event) => {
        event.stopPropagation();
        onClick(agent.agentId);
      }}
    >
      <LowPolyAgent agent={agent} rookie={rookie} />
    </group>
  );
}

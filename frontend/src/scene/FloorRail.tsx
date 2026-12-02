import { useState } from "react";
import { Line, Text } from "@react-three/drei";
import type { Agent } from "../api/types";

const LEVELS = [
  { label: "Térreo", y: -4.05 },
  { label: "Laboratório", y: -0.05 },
  { label: "Mesa simulada", y: 3.95 },
  { label: "Mesa Exness Demo", y: 7.95 },
  { label: "Mesa sênior", y: 11.95 },
  { label: "Terraço", y: 15.95 },
];

function levelStatus(agents: Agent[]): string {
  if (agents.length === 0) return "sem agentes";
  const working = agents.filter((agent) => agent.activity === "WORKING").length;
  const paused = agents.filter((agent) => agent.state === "PAUSED").length;
  if (paused) return `${agents.length} agentes · ${paused} pausado${paused === 1 ? "" : "s"}`;
  if (working === agents.length) return `${agents.length} agentes · trabalhando`;
  return `${agents.length} agentes · ${working} trabalhando`;
}

export function FloorRail({
  floorIndex,
  onSelectFloor,
  agentsByFloor,
}: {
  floorIndex: number;
  onSelectFloor: (index: number) => void;
  agentsByFloor: Record<string, Agent[]>;
}) {
  const [hovered, setHovered] = useState<number | null>(null);
  const active = hovered ?? floorIndex;
  const activeY = active >= 0 ? LEVELS[active]?.y : undefined;

  return (
    <group>
      {activeY !== undefined && (
        <mesh position={[0, activeY + 1.95, 3.56]}>
          <boxGeometry args={[8.35, 3.45, 0.035]} />
          <meshStandardMaterial color="#53e5f0" emissive="#22cfe0" emissiveIntensity={0.7} transparent opacity={0.15} depthWrite={false} />
        </mesh>
      )}
      {LEVELS.map((level, index) => {
        const agents = index === 0 ? [] : index === 5
          ? Object.values(agentsByFloor).flat().filter((agent) => agent.activity === "RESTING" || agent.activity === "WATCHING_TV")
          : agentsByFloor[["", "LAB", "SIM_DESK", "EXNESS_DEMO", "SENIOR"][index]] || [];
        const selected = active === index;
        return (
          <group
            key={level.label}
            onClick={(event) => { event.stopPropagation(); onSelectFloor(index); }}
            onPointerOver={(event) => { event.stopPropagation(); setHovered(index); }}
            onPointerOut={() => setHovered(null)}
          >
            <Line points={[[4.55, level.y, 2.55], [5.45, level.y, 2.55], [5.82, level.y + 0.38, 2.55]]} color={selected ? "#62e8f1" : "#e0bd68"} lineWidth={selected ? 2.5 : 1.7} />
            <mesh position={[8.1, level.y + 0.38, 2.55]}>
              <planeGeometry args={[4.35, 0.86]} />
              <meshBasicMaterial color={selected ? "#174c55" : "#171e27"} transparent opacity={selected ? 0.94 : 0.88} side={2} />
            </mesh>
            <mesh position={[6.14, level.y + 0.38, 2.59]}>
              <planeGeometry args={[0.48, 0.58]} />
              <meshBasicMaterial color={selected ? "#65dce5" : "#d2ad59"} />
            </mesh>
            <Text position={[6.14, level.y + 0.38, 2.62]} fontSize={0.17} anchorX="center" anchorY="middle" color="#17212a" outlineColor="#e8c870" outlineWidth={0.003}>
              {String(index + 1).padStart(2, "0")}
            </Text>
            <Text position={[6.52, level.y + 0.37, 2.58]} fontSize={0.31} anchorX="left" anchorY="middle" color={selected ? "#8df7ff" : "#f2d38a"} outlineColor="#10151b" outlineWidth={0.016}>
              {level.label.toUpperCase()}
            </Text>
            <mesh position={[8.1, level.y + 0.38, 2.6]}>
              <planeGeometry args={[4.5, 0.92]} />
              <meshBasicMaterial transparent opacity={0} depthWrite={false} />
            </mesh>
            {selected && (
              <Text position={[6.52, level.y - 0.17, 2.58]} fontSize={0.16} anchorX="left" anchorY="top" color="#d6f9fc" outlineColor="#10151b" outlineWidth={0.01}>
                {levelStatus(agents)}
              </Text>
            )}
          </group>
        );
      })}
    </group>
  );
}

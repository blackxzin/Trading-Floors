import { Text } from "@react-three/drei";
import { Desk } from "./Desk";
import { deskLocalPosition, ELEVATOR_LOCAL, BOARD_LOCAL } from "./layout";
import type { Agent, Desk as DeskT } from "../api/types";
import { useOfficeStore } from "../store/officeStore";
import { useEffect, useMemo, useState } from "react";
import { quoteAgeSeconds, quoteDisplayState } from "../api/quoteStatus";

const LEVEL_STYLE: Record<string, { floor: string; trim: string; glow: string }> = {
  Laboratório: { floor: "#89765e", trim: "#b79054", glow: "#ffd28a" },
  "Mesa simulada": { floor: "#8c795f", trim: "#b79054", glow: "#e7bd73" },
  "Mesa Exness Demo": { floor: "#87735c", trim: "#b79054", glow: "#ffd28a" },
  "Mesa sênior": { floor: "#89735d", trim: "#b79054", glow: "#f1bf86" },
};

const WALL_SYMBOLS = [
  { key: "BTCUSD", label: "BTCUSDm" }, { key: "XAUUSD", label: "XAUUSDm" },
  { key: "EURUSD", label: "EURUSDm" }, { key: "US500", label: "US500m" },
];

// One office floor: a slab, the floor's real desks (from GET /snapshot), and clickable blocks for
// the elevator, TV lounge, sofa and mural. Agent avatars are rendered at the Office level (they
// lerp across floors during a promotion), not here.
export function Floor({
  label,
  y,
  desks,
  agentsByDesk,
  onOpenPc,
  onOpenBoard,
  onOpenCall,
  onSelectFloor,
}: {
  label: string;
  y: number;
  desks: DeskT[];
  agentsByDesk: Record<string, Agent>;
  onOpenPc: (agentId: string) => void;
  onOpenTv: () => void;
  onOpenBoard: () => void;
  onOpenCall: (agentId: string) => void;
  onSelectFloor: () => void;
}) {
  const style = LEVEL_STYLE[label] || LEVEL_STYLE.Laboratório;
  const marketPrices = useOfficeStore((s) => s.marketPrices);
  const mode = useOfficeStore((s) => s.mode);
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const timer = window.setInterval(() => setNow(Date.now()), 5_000); return () => window.clearInterval(timer); }, []);
  const hypothesisById = useOfficeStore((s) => s.hypotheses);
  const hypotheses = useMemo(
    () => Object.values(hypothesisById).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    [hypothesisById],
  );
  const agents = useOfficeStore((s) => s.agents);
  const latestHypothesis = hypotheses[0];
  return (
    <group position={[0, y, 0]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[10, 8]} />
        <meshStandardMaterial color={style.floor} roughness={0.9} />
      </mesh>
      <pointLight position={[0, 2.8, 0]} color={style.glow} intensity={1.45} distance={14} decay={1.7} />
      <mesh position={[0, 3.72, 0]}>
        <boxGeometry args={[7.8, 0.045, 0.16]} />
        <meshStandardMaterial color="#ffe0a2" emissive="#ffbf69" emissiveIntensity={0.6} />
      </mesh>
      {[-3.7, 3.7].map((x) => (
        <mesh key={x} position={[x, 3.72, 0]}>
          <boxGeometry args={[0.12, 0.045, 5.4]} />
          <meshStandardMaterial color="#ffe0a2" emissive="#ffbf69" emissiveIntensity={0.48} />
        </mesh>
      ))}

      {[-4.72, 4.72].flatMap((x) => [-3.72, 3.72].map((z) => (
        <group key={`${x}:${z}`} position={[x, 1.35, z]}>
          <mesh castShadow><boxGeometry args={[0.2, 2.7, 0.2]} /><meshStandardMaterial color={style.trim} roughness={0.8} /></mesh>
          <mesh position={[0, 1.37, 0]}><boxGeometry args={[0.38, 0.08, 0.38]} /><meshStandardMaterial color={style.glow} emissive={style.glow} emissiveIntensity={0.16} /></mesh>
        </group>
      )))}
      <mesh position={[0, 0.08, 3.86]}><boxGeometry args={[9.4, 0.16, 0.12]} /><meshStandardMaterial color={style.trim} /></mesh>
      <mesh position={[0, 0.72, 3.72]}>
        <boxGeometry args={[9.2, 1.22, 0.045]} />
        <meshPhysicalMaterial color="#a9d9e7" transparent opacity={0.17} roughness={0.18} metalness={0.12} depthWrite={false} />
      </mesh>
      <mesh position={[0, 1.36, 3.72]}><boxGeometry args={[9.35, 0.055, 0.08]} /><meshStandardMaterial color={style.trim} metalness={0.58} roughness={0.35} /></mesh>
      {[-3.15, 0, 3.15].map((x) => (
        <mesh key={x} position={[x, 1.36, 3.72]}>
          <boxGeometry args={[0.045, 1.28, 0.055]} />
          <meshStandardMaterial color={style.trim} metalness={0.6} roughness={0.34} />
        </mesh>
      ))}
      {[-3.2, 0, 3.2].map((x) => (
        <mesh key={x} position={[x, 1.35, -3.8]}>
          <boxGeometry args={[3.12, 2.65, 0.16]} />
          <meshStandardMaterial color={x === 0 ? "#76543a" : "#856044"} roughness={0.82} />
        </mesh>
      ))}
      <mesh position={[-3.45, 2.48, -3.68]}>
        <boxGeometry args={[2.15, 0.42, 0.08]} />
        <meshStandardMaterial color="#654b30" metalness={0.25} roughness={0.65} />
      </mesh>
      <mesh position={[-3.45, 2.48, -3.625]}>
        <boxGeometry args={[2.05, 0.035, 0.02]} />
        <meshStandardMaterial color="#d0a951" metalness={0.75} roughness={0.3} />
      </mesh>
      <Text position={[-3.45, 2.48, -3.61]} fontSize={0.14} anchorX="center" anchorY="middle" color="#f2d99c" outlineColor="#33251a" outlineWidth={0.006}>
        {label.toUpperCase()}
      </Text>

      {[-1, 1].map((side) => (
        <group key={side} position={[side * 4.05, 0, -1.85]}>
          <mesh position={[0, 0.16, 0]} castShadow>
            <cylinderGeometry args={[0.22, 0.28, 0.32, 7]} />
            <meshStandardMaterial color="#76543b" roughness={0.85} />
          </mesh>
          <mesh position={[0, 0.57, 0]} castShadow>
            <icosahedronGeometry args={[0.38, 1]} />
            <meshStandardMaterial color="#31583d" roughness={0.9} />
          </mesh>
          <mesh position={[-0.16, 0.5, 0.04]}>
            <icosahedronGeometry args={[0.22, 0]} />
            <meshStandardMaterial color="#3b7048" roughness={0.9} />
          </mesh>
        </group>
      ))}
      <mesh position={[0, 0.08, -3.86]}><boxGeometry args={[9.4, 0.16, 0.12]} /><meshStandardMaterial color={style.trim} /></mesh>

      {desks.map((desk, i) => (
        <Desk
          key={desk.deskId}
          position={deskLocalPosition(i, desks.length)}
          agent={agentsByDesk[desk.deskId]}
          onOpenCall={() => {
            const agent = agentsByDesk[desk.deskId];
            if (agent) onOpenCall(agent.agentId);
          }}
          onClick={() => agentsByDesk[desk.deskId] && onOpenPc(agentsByDesk[desk.deskId].agentId)}
        />
      ))}

      <group position={ELEVATOR_LOCAL} rotation={[0, Math.PI, 0]} onClick={(event) => { event.stopPropagation(); onSelectFloor(); }}>
        <mesh position={[0, 1.05, 0]} castShadow><boxGeometry args={[1.22, 2.12, 0.62]} /><meshStandardMaterial color="#52606a" metalness={0.38} roughness={0.42} /></mesh>
        <mesh position={[-0.255, 1.02, -0.325]}><boxGeometry args={[0.49, 1.82, 0.035]} /><meshStandardMaterial color="#9caab2" metalness={0.62} roughness={0.34} /></mesh>
        <mesh position={[0.255, 1.02, -0.325]}><boxGeometry args={[0.49, 1.82, 0.035]} /><meshStandardMaterial color="#788994" metalness={0.62} roughness={0.34} /></mesh>
        <mesh position={[0, 2.06, -0.34]}><boxGeometry args={[1.18, 0.07, 0.055]} /><meshStandardMaterial color={style.glow} emissive={style.glow} emissiveIntensity={0.65} /></mesh>
        <mesh position={[0.72, 0.98, -0.08]}><boxGeometry args={[0.16, 0.48, 0.18]} /><meshStandardMaterial color="#27333a" /></mesh>
        <Text position={[0.72, 1.12, -0.18]} fontSize={0.09} anchorX="center" anchorY="middle" color={style.glow}>
          {label === "Laboratório" ? "L" : label === "Mesa simulada" ? "S" : label === "Mesa Exness Demo" ? "D" : "★"}
        </Text>
      </group>

      <group
        position={[3.18, BOARD_LOCAL[1] + 1.18, BOARD_LOCAL[2]]}
        onClick={(e) => {
          e.stopPropagation();
          onOpenBoard();
        }}
      >
        <mesh position={[0, 0, 0]} castShadow><boxGeometry args={[3.02, 1.62, 0.12]} /><meshStandardMaterial color="#463e35" roughness={0.92} /></mesh>
        <Text raycast={() => null} position={[0, 0.68, 0.105]} fontSize={0.085} anchorX="center" anchorY="middle" color="#f3d48c">MARKET + AGENT NOTES</Text>
        {WALL_SYMBOLS.map(({ key, label: fallbackLabel }, i) => {
          const quote = marketPrices[key];
          const column = i % 2;
          const row = Math.floor(i / 2);
          const x = column === 0 ? -0.72 : 0.72;
          const yCard = row === 0 ? 0.25 : -0.18;
          const freshness = quoteDisplayState(quote, mode, now);
          const color = freshness === "LIVE" || freshness === "REPLAY" ? "#b7eccf" : "#ffd195";
          const time = quote?.time ? new Date(quote.time).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "time unavailable";
          const ageSeconds = quoteAgeSeconds(quote, mode, now);
          const age = ageSeconds == null ? "age n/a" : `${ageSeconds}s old`;
          const price = quote?.price ?? "price unavailable";
          const change = quote?.change == null ? "Δ n/a" : `Δ ${quote.change}`;
          return (
            <group key={key} position={[x, yCard, 0.075]}>
              <mesh><boxGeometry args={[1.34, 0.46, 0.035]} /><meshStandardMaterial color="#243039" roughness={0.88} /></mesh>
              <Text raycast={() => null} position={[0, 0.15, 0.03]} fontSize={0.068} anchorX="center" anchorY="middle" color="#e5c982">{quote?.displaySymbol ?? fallbackLabel}</Text>
              <Text raycast={() => null} position={[0, 0.035, 0.03]} fontSize={0.077} maxWidth={1.27} anchorX="center" anchorY="middle" color={color}>{price} · {change}</Text>
              <Text raycast={() => null} position={[0, -0.085, 0.03]} fontSize={0.043} maxWidth={1.28} anchorX="center" anchorY="middle" color={color}>{quote ? `${freshness} · ${quote.source}` : "backend quote unavailable"}</Text>
              <Text raycast={() => null} position={[0, -0.17, 0.03]} fontSize={0.039} maxWidth={1.28} anchorX="center" anchorY="middle" color={color}>{quote ? `${time} · ${age}` : "no quote time"}</Text>
            </group>
          );
        })}
        <Text raycast={() => null} position={[0, -0.62, 0.105]} fontSize={0.055} maxWidth={2.8} anchorX="center" anchorY="middle" color="#e8e0cf">
          {latestHypothesis ? `NOTE · ${agents[latestHypothesis.authorAgentId]?.name ?? latestHypothesis.authorAgentId} · ${latestHypothesis.title}` : "NO AGENT NOTES YET · click wall for research"}
        </Text>
      </group>

    </group>
  );
}

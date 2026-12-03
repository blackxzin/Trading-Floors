import { Text } from "@react-three/drei";
import type { Agent } from "../api/types";
import { useOfficeStore } from "../store/officeStore";
import { useEffect, useState } from "react";
import { quoteAgeSeconds, quoteDisplayState } from "../api/quoteStatus";

function DeskMarketValue({ agent }: { agent: Agent }) {
  const quote = useOfficeStore((s) => agent.symbol ? s.marketPrices[agent.symbol] : undefined);
  const mode = useOfficeStore((s) => s.mode);
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const timer = window.setInterval(() => setNow(Date.now()), 5_000); return () => window.clearInterval(timer); }, []);
  const status = quoteDisplayState(quote, mode, now);
  const price = quote?.price ?? "—";
  const change = quote?.change ? ` · Δ ${quote.change}` : "";
  const time = quote?.time ? new Date(quote.time).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }) : "time unavailable";
  const ageSeconds = quoteAgeSeconds(quote, mode, now);
  const age = ageSeconds == null ? "age n/a" : `${ageSeconds}s old`;
  const label = quote
    ? `${quote.displaySymbol ?? quote.symbol} ${price}${change}\n${quote.feed} · ${status} · ${time} · ${age} · ${quote.source}`
    : `${agent.symbol ?? agent.specialty}\nprice unavailable from backend`;
  const color = status === "LIVE" || status === "REPLAY" ? "#a6f0cf" : "#ffc88a";
  return <Text raycast={() => null} position={[0.45, 0.65, -0.195]} fontSize={0.04} maxWidth={0.64} anchorX="center" anchorY="middle" textAlign="center" color={color} outlineColor="#07100e" outlineWidth={0.004}>{label}</Text>;
}

const STATE_LABEL: Record<Agent["state"], string> = {
  NORMAL: "normal",
  CAUTIOUS: "cautious",
  REVIEW: "review",
  PAUSED: "paused",
  CONFIDENT: "confident",
};

const MARKET_LABEL: Record<Agent["specialty"], string> = {
  CRYPTO: "CRIPTO", GOLD: "OURO", SILVER: "PRATA", FOREX: "FOREX", STOCKS: "AÇÕES", INDICES: "ÍNDICES",
};

// The monitor always shows asset/P&L/state at a glance (PROMPT.md); clicking it opens the full
// PC panel (chart, orders, execution cost, budget, goals, last-decision reason).
export function Desk({
  position,
  agent,
  onClick,
  onOpenCall,
}: {
  position: [number, number, number];
  agent?: Agent;
  onClick?: () => void;
  onOpenCall?: () => void;
}) {
  const pnl = agent ? Number(agent.sessionPnl) : 0;
  const pnlColor = pnl > 0 ? "#43a047" : pnl < 0 ? "#e53935" : "#ccc";
  const pnlText = agent ? (pnl > 0 ? `+${agent.sessionPnl}` : agent.sessionPnl) : "0.00";

  return (
    <group position={position}>
      {/* Compact original workstation: timber top, metal legs, keyboard, chair and monitor. */}
      <mesh position={[0, 0.4, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.55, 0.08, 0.74]} />
        <meshStandardMaterial color="#604e3e" roughness={0.82} />
      </mesh>
      <mesh position={[0, 0.09, 0.98]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[1.05, 0.56]} />
        <meshStandardMaterial color={agent ? "#17252a" : "#24272b"} roughness={0.95} />
      </mesh>
      {agent && (
        <Text position={[0, 0.105, 0.98]} rotation={[-Math.PI / 2, 0, 0]} fontSize={0.13} anchorX="center" anchorY="middle" color="#fff0bd" outlineColor="#17252a" outlineWidth={0.006}>
          {MARKET_LABEL[agent.specialty]}
        </Text>
      )}
      {[-0.65, 0.65].flatMap((x) => [-0.27, 0.27].map((z) => (
        <mesh key={`${x}:${z}`} position={[x, 0.2, z]}>
          <boxGeometry args={[0.055, 0.4, 0.055]} />
          <meshStandardMaterial color="#667078" metalness={0.55} roughness={0.42} />
        </mesh>
      )))}
      <group position={[0, 0, 0.82]}>
        <mesh position={[0, 0.2, 0]} castShadow><boxGeometry args={[0.52, 0.05, 0.48]} /><meshStandardMaterial color="#343b43" /></mesh>
        <mesh position={[0, 0.48, 0.18]}><boxGeometry args={[0.46, 0.5, 0.07]} /><meshStandardMaterial color="#313940" /></mesh>
        <mesh position={[0, 0.35, 0.18]}><boxGeometry args={[0.34, 0.06, 0.08]} /><meshStandardMaterial color="#697984" /></mesh>
        <mesh position={[0, 0.05, 0]}><cylinderGeometry args={[0.045, 0.055, 0.24, 6]} /><meshStandardMaterial color="#58616a" metalness={0.5} /></mesh>
      </group>
      <mesh
        position={[0.45, 0.65, -0.25]}
        onClick={(e) => {
          if (!agent) return;
          e.stopPropagation();
          onClick?.();
        }}
      >
        <boxGeometry args={[0.74, 0.46, 0.04]} />
        <meshStandardMaterial color="#17232c" emissive={agent ? (pnl >= 0 ? "#1e8767" : "#993f4c") : "#2a5aff"} emissiveIntensity={agent ? 0.38 : 0.2} />
      </mesh>
      <mesh position={[0.45, 0.47, -0.19]}><cylinderGeometry args={[0.035, 0.035, 0.32, 6]} /><meshStandardMaterial color="#667078" metalness={0.55} /></mesh>
      <mesh position={[0.45, 0.65, -0.224]}>
        <planeGeometry args={[0.68, 0.38]} />
        <meshStandardMaterial color="#101d24" emissive={agent ? (pnl >= 0 ? "#12583f" : "#651e29") : "#183b66"} emissiveIntensity={0.9} roughness={0.38} />
      </mesh>
      {agent && <DeskMarketValue agent={agent} />}
      {/* Desk phone (Boss's rooftop/phone task): a call rooted here is answered in place, no walk
          needed. Click opens that agent's active call, if any (wired by Floor.tsx/the caller). */}
      <group
        position={[-0.55, 0.42, 0.25]}
        onClick={(e) => {
          if (!agent) return;
          e.stopPropagation();
          onOpenCall?.();
        }}
      >
        <mesh castShadow><boxGeometry args={[0.12, 0.03, 0.09]} /><meshStandardMaterial color="#20262c" metalness={0.3} roughness={0.5} /></mesh>
        <mesh position={[0, 0.03, 0]} rotation={[0, 0, Math.PI / 2]}><capsuleGeometry args={[0.012, 0.09, 3, 5]} /><meshStandardMaterial color="#2a3238" metalness={0.3} roughness={0.45} /></mesh>
      </group>

      <group position={[0, 0.45, 0.03]} rotation={[-Math.PI / 2, 0, 0]}>
        <mesh><boxGeometry args={[0.42, 0.12, 0.025]} /><meshStandardMaterial color="#252a30" /></mesh>
        {[-0.14, -0.07, 0, 0.07, 0.14].map((x) => <mesh key={x} position={[x, 0, -0.016]}><boxGeometry args={[0.035, 0.075, 0.006]} /><meshStandardMaterial color="#9daab4" /></mesh>)}
      </group>
      {agent && (
        <>
          <Text position={[0.45, 0.78, -0.205]} fontSize={0.062} anchorX="center" anchorY="middle" color="#e6f4f6" outlineColor="#101d24" outlineWidth={0.004} maxWidth={0.65}>
            {agent.symbol || MARKET_LABEL[agent.specialty]}
          </Text>
          <Text position={[0.45, 0.64, -0.203]} fontSize={0.15} anchorX="center" anchorY="middle" color={pnlColor} maxWidth={0.68} outlineColor="#111820" outlineWidth={0.005}>
            {pnlText}
          </Text>
          <Text position={[0.45, 0.51, -0.202]} fontSize={0.045} anchorX="center" anchorY="middle" color="#f0d08a" outlineColor="#101d24" outlineWidth={0.003} maxWidth={0.6}>
            {`${STATE_LABEL[agent.state]} · virtual`}
          </Text>
        </>
      )}
      {agent && (
        <group position={[0, 0.42, 0.38]}>
          <mesh><boxGeometry args={[0.86, 0.13, 0.035]} /><meshStandardMaterial color="#916b34" metalness={0.55} roughness={0.4} /></mesh>
          <Text position={[0, 0, 0.022]} fontSize={0.045} anchorX="center" anchorY="middle" color="#fff0cf" maxWidth={0.8}>
            {`${agent.name} – ${MARKET_LABEL[agent.specialty]}`}
          </Text>
        </group>
      )}
    </group>
  );
}

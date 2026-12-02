import { Text } from "@react-three/drei";
import { useOfficeStore } from "../store/officeStore";
import type { Agent } from "../api/types";

// Wall dashboard ("Central de operações", Boss's art direction): session P&L for this floor's
// agents, the demo account's equity, and its open-position count. All straight from the backend
// (snapshot + PORTFOLIO_CHANGED via the store) — never computed from anything the 3D scene itself
// tracks, per the "3D monitors only display backend data" rule.
export function Dashboard({ y, agents }: { y: number; agents: Agent[] }) {
  const account = useOfficeStore((s) => s.account);
  const portfolios = useOfficeStore((s) => s.portfolios);

  const floorPnl = agents.reduce((sum, a) => sum + Number(a.sessionPnl || 0), 0);
  const openPositions = Object.values(portfolios).reduce((n, p) => n + p.positions.length, 0);
  const pnlColor = floorPnl > 0 ? "#6be6a3" : floorPnl < 0 ? "#ff8a8a" : "#dfe3e8";

  return (
    <group position={[0, y + 1.35, -3.96]}>
      <mesh castShadow>
        <boxGeometry args={[2.6, 1.1, 0.06]} />
        <meshStandardMaterial color="#1c2127" metalness={0.3} roughness={0.5} />
      </mesh>
      <Text position={[0, 0.37, 0.035]} fontSize={0.1} anchorX="center" anchorY="middle" color="#caa14b">
        CENTRAL DE OPERAÇÕES
      </Text>
      <Text position={[0, 0.1, 0.035]} fontSize={0.09} anchorX="center" anchorY="middle" color={pnlColor}>
        {`floor session P&L: ${floorPnl >= 0 ? "+" : ""}${floorPnl.toFixed(2)}`}
      </Text>
      <Text position={[0, -0.13, 0.035]} fontSize={0.085} anchorX="center" anchorY="middle" color="#dfe3e8">
        {account ? `demo equity: ${account.equity}` : "demo equity: —"}
      </Text>
      <Text position={[0, -0.34, 0.035]} fontSize={0.085} anchorX="center" anchorY="middle" color="#dfe3e8">
        {`open positions: ${openPositions}`}
      </Text>
    </group>
  );
}

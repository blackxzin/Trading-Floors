import { useEffect, useState } from "react";
import { Canvas } from "@react-three/fiber";
import { Office } from "./scene/Office";
import { SceneErrorBoundary } from "./scene/SceneErrorBoundary";
import { CameraRig, type CameraMode } from "./camera/CameraRig";
import { CameraDock } from "./camera/CameraDock";
import { ReplayControls } from "./panels/ReplayControls";
import { PcPanel } from "./panels/PcPanel";
import { TvPanel } from "./panels/TvPanel";
import { BoardPanel } from "./panels/BoardPanel";
import { AgentListPanel } from "./panels/AgentListPanel";
import { useOfficeStore } from "./store/officeStore";

// "call" is wired here (state + the onOpenCall trigger from the rooftop lounge phone) but has no
// render case yet — Deve front end 2 owns CallPanel/CallsPanel (Boss's rooftop-phone task) and
// adds the `panel?.kind === "call"` render line alongside it.
type Panel =
  | { kind: "pc"; agentId: string }
  | { kind: "tv" }
  | { kind: "board" }
  | { kind: "agents" }
  | { kind: "call"; callId?: string }
  | null;

// Wires the 3D office to GET /snapshot + the WS events (store/officeStore.ts) and renders the
// accessible HTML panels and replay controls alongside the Canvas, so they work even while the
// 3D scene is still loading.
export default function App() {
  const start = useOfficeStore((s) => s.start);
  const connected = useOfficeStore((s) => s.connected);
  const loadError = useOfficeStore((s) => s.loadError);
  const globalPause = useOfficeStore((s) => s.globalPause);

  const [mode, setMode] = useState<CameraMode>("orbit");
  const [floorIndex, setFloorIndex] = useState(-1);
  const [followAgentId, setFollowAgentId] = useState<string | null>(null);
  const [panel, setPanel] = useState<Panel>(null);

  useEffect(() => start(), [start]);

  return (
    <>
      <SceneErrorBoundary>
        <Canvas camera={{ position: [13, 9, 22], fov: 45 }}>
          <color attach="background" args={["#05060d"]} />
          {/* Fades the distant skyline/ground into the sky's horizon band instead of a hard edge. */}
          <fogExp2 attach="fog" args={["#2b3660", 0.018]} />
          <hemisphereLight args={["#fff0d2", "#473624", 0.7]} />
          <ambientLight intensity={0.5} />
          <directionalLight position={[4, 18, 8]} intensity={0.9} />
          <Office
            onOpenPc={(agentId) => setPanel({ kind: "pc", agentId })}
            onOpenTv={() => setPanel({ kind: "tv" })}
            onOpenBoard={() => setPanel({ kind: "board" })}
            onOpenCall={(callId) => setPanel({ kind: "call", callId })}
            floorIndex={floorIndex}
            onSelectFloor={(index) => { setFloorIndex(index); setMode("orbit"); }}
          />
          <CameraRig mode={mode} floorIndex={floorIndex} followAgentId={followAgentId} />
        </Canvas>
      </SceneErrorBoundary>

      <div className="hud">
        <div className="hud-status" role="status">
          {loadError ? `offline: ${loadError} (retrying)` : connected ? "connected" : "connecting…"}
          {globalPause?.paused && <span className="hud-pause"> · trading paused{globalPause.reason ? `: ${globalPause.reason}` : ""}</span>}
        </div>
        <ReplayControls />
        <CameraDock
          mode={mode}
          setMode={setMode}
          followAgentId={followAgentId}
          setFollowAgentId={setFollowAgentId}
        />
        <div className="hud-buttons">
          <button type="button" onClick={() => setPanel({ kind: "agents" })}>
            agents
          </button>
          <button type="button" onClick={() => setPanel({ kind: "tv" })}>
            TV
          </button>
          <button type="button" onClick={() => setPanel({ kind: "board" })}>
            board
          </button>
        </div>
      </div>

      {panel?.kind === "pc" && <PcPanel agentId={panel.agentId} onClose={() => setPanel(null)} />}
      {panel?.kind === "tv" && <TvPanel onClose={() => setPanel(null)} />}
      {panel?.kind === "board" && <BoardPanel onClose={() => setPanel(null)} />}
      {panel?.kind === "agents" && (
        <AgentListPanel onOpenPc={(agentId) => setPanel({ kind: "pc", agentId })} onClose={() => setPanel(null)} />
      )}
    </>
  );
}

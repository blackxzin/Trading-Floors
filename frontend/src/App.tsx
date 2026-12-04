import { useEffect, useRef, useState } from "react";
import { Canvas } from "@react-three/fiber";
import * as THREE from "three";
import { Office } from "./scene/Office";
import { SceneErrorBoundary } from "./scene/SceneErrorBoundary";
import { CameraRig, type CameraMode } from "./camera/CameraRig";
import { CameraDock } from "./camera/CameraDock";
import { ReplayControls } from "./panels/ReplayControls";
import { PcPanel } from "./panels/PcPanel";
import { TvPanel } from "./panels/TvPanel";
import { BoardPanel } from "./panels/BoardPanel";
import { AgentListPanel } from "./panels/AgentListPanel";
import { CallPanel } from "./panels/CallPanel";
import { CallsPanel } from "./panels/CallsPanel";
import { WalletPanel } from "./panels/WalletPanel";
import { ChatPanel } from "./panels/ChatPanel";
import { ResearchPanel } from "./panels/ResearchPanel";
import { DirectorPanel } from "./panels/DirectorPanel";
import { ReportPanel } from "./panels/ReportPanel";
import { LiveStatusBar } from "./hud/LiveStatusBar";
import { CommandDeck } from "./hud/CommandDeck";
import { FloatingTvPlayer } from "./panels/FloatingTvPlayer";
import { useOfficeStore } from "./store/officeStore";
import { getTvSources, type TvSourceId } from "./config/tv";

// Accessible HTML dialogs stay outside the 3D canvas, including call history/details.
type Panel =
  | { kind: "pc"; agentId: string }
  | { kind: "director" }
  | { kind: "tv" }
  | { kind: "board" }
  | { kind: "agents" }
  | { kind: "call"; callId?: string }
  | { kind: "calls" }
  | { kind: "wallet" }
  | { kind: "chat" }
  | { kind: "research"; noteRef: string; title: string }
  | { kind: "report" }
  | null;

// Wires the 3D office to GET /snapshot + the WS events (store/officeStore.ts) and renders the
// accessible HTML panels and replay controls alongside the Canvas, so they work even while the
// 3D scene is still loading.
export default function App() {
  const start = useOfficeStore((s) => s.start);
  const connected = useOfficeStore((s) => s.connected);
  const loadError = useOfficeStore((s) => s.loadError);
  const globalPause = useOfficeStore((s) => s.globalPause);
  const liveMode = useOfficeStore((s) => s.mode);

  const [mode, setMode] = useState<CameraMode>("orbit");
  const directorPosition = useRef<THREE.Group | null>(null);
  const [floorIndex, setFloorIndex] = useState(-1);
  const [followAgentId, setFollowAgentId] = useState<string | null>(null);
  const [panel, setPanel] = useState<Panel>(null);
  const [pinnedTv, setPinnedTv] = useState<TvSourceId | null>(null);
  const [tvSource, setTvSource] = useState<TvSourceId | null>(() => getTvSources().news ? "news" : null);
  const [tvAutoplayMuted, setTvAutoplayMuted] = useState(true);
  const [maxPatrolEnabled, setMaxPatrolEnabled] = useState(true);
  const [reportReady, setReportReady] = useState(false);

  useEffect(() => start(), [start]);
  useEffect(() => {
    let wasHidden = document.visibilityState === "hidden";
    const onVisibility = () => {
      if (document.visibilityState === "hidden") wasHidden = true;
      else if (wasHidden) { wasHidden = false; setReportReady(true); }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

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
            tvSource={tvSource}
            tvAutoplayMuted={tvAutoplayMuted}
            onOpenBoard={() => setPanel({ kind: "board" })}
            onOpenCall={(callId) => setPanel({ kind: "call", callId })}
            floorIndex={floorIndex}
            onSelectFloor={(index) => { setFloorIndex(index); setMode("orbit"); }}
            directorPositionRef={directorPosition}
            directorControlsEnabled={panel === null && mode === "director"}
            maxPatrolEnabled={maxPatrolEnabled}
            onOpenDirector={() => setPanel({ kind: "director" })}
          />
          <CameraRig mode={mode} floorIndex={floorIndex} followAgentId={followAgentId} directorPositionRef={directorPosition} onExitFirstPerson={() => setMode("orbit")} />
        </Canvas>
      </SceneErrorBoundary>

      <div className="hud">
        <div className="hud-status" role="status">
          {loadError ? `offline: ${loadError} (retrying)` : connected ? "connected" : "connecting…"}
          {globalPause?.paused && <span className="hud-pause"> · trading paused{globalPause.reason ? `: ${globalPause.reason}` : ""}</span>}
        </div>
        <LiveStatusBar />
        {/* Section 10: POST /replay/* answers 400 in live mode; the backend isn't replaying anything. */}
        {liveMode !== "LIVE" && <ReplayControls />}
        <CameraDock
          mode={mode}
          setMode={setMode}
          followAgentId={followAgentId}
          setFollowAgentId={setFollowAgentId}
        />
        <div className="hud-buttons">
          <button type="button" onClick={() => setPanel({ kind: "director" })}>
            director office
          </button>
          <button type="button" onClick={() => setPanel({ kind: "agents" })}>
            agents
          </button>
          <button type="button" onClick={() => setPanel({ kind: "tv" })}>
            TV
          </button>
          <button type="button" onClick={() => setPanel({ kind: "board" })}>
            board
          </button>
          <button type="button" onClick={() => setPanel({ kind: "calls" })}>
            calls
          </button>
          <button type="button" onClick={() => setPanel({ kind: "wallet" })}>
            wallet
          </button>
          <button type="button" onClick={() => setPanel({ kind: "chat" })}>
            chat
          </button>
          <button type="button" onClick={() => setPanel({ kind: "report" })}>report</button>
          <button type="button" aria-pressed={maxPatrolEnabled} onClick={() => setMaxPatrolEnabled((enabled) => !enabled)}>Max patrol: {maxPatrolEnabled ? "on" : "off"}</button>
          {reportReady && <button type="button" className="report-ready" onClick={() => { setPanel({ kind: "report" }); setReportReady(false); }}>Report ready · review</button>}
        </div>
      </div>
      <CommandDeck />

      {panel?.kind === "pc" && <PcPanel agentId={panel.agentId} onOpenNote={(noteRef, title) => setPanel({ kind: "research", noteRef, title })} onClose={() => setPanel(null)} />}
      {panel?.kind === "director" && <DirectorPanel onOpenPc={(agentId) => setPanel({ kind: "pc", agentId })} onOpenNote={(noteRef, title) => setPanel({ kind: "research", noteRef, title })} onClose={() => setPanel(null)} />}
      {panel?.kind === "tv" && <TvPanel selectedSource={tvSource} onSourceChange={setTvSource} autoplayMuted={tvAutoplayMuted} onAutoplayMutedChange={setTvAutoplayMuted} onPinFloating={setPinnedTv} onClose={() => setPanel(null)} />}
      {pinnedTv && <FloatingTvPlayer source={pinnedTv} onClose={() => setPinnedTv(null)} />}
      {panel?.kind === "board" && <BoardPanel onClose={() => setPanel(null)} />}
      {panel?.kind === "agents" && (
        <AgentListPanel onOpenPc={(agentId) => setPanel({ kind: "pc", agentId })} onClose={() => setPanel(null)} />
      )}
      {panel?.kind === "calls" && (
        <CallsPanel onOpenCall={(callId) => setPanel({ kind: "call", callId })} onClose={() => setPanel(null)} />
      )}
      {panel?.kind === "call" && panel.callId && (
        <CallPanel callId={panel.callId} onOpenCall={(callId) => setPanel({ kind: "call", callId })} onClose={() => setPanel(null)} />
      )}
      {panel?.kind === "call" && !panel.callId && (
        <CallsPanel onOpenCall={(callId) => setPanel({ kind: "call", callId })} onClose={() => setPanel(null)} />
      )}
      {panel?.kind === "wallet" && (
        <WalletPanel onOpenPc={(agentId) => setPanel({ kind: "pc", agentId })} onClose={() => setPanel(null)} />
      )}
      {panel?.kind === "chat" && (
        <ChatPanel
          onOpenNote={(noteRef) => setPanel({ kind: "research", noteRef, title: "Evidence note" })}
          onOpenCall={(callId) => setPanel({ kind: "call", callId })}
          onOpenBoard={() => setPanel({ kind: "board" })}
          onClose={() => setPanel(null)}
        />
      )}
      {panel?.kind === "research" && <ResearchPanel noteRef={panel.noteRef} title={panel.title} onClose={() => setPanel(null)} />}
      {panel?.kind === "report" && <ReportPanel onClose={() => setPanel(null)} />}
    </>
  );
}

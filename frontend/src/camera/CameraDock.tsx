import { useOfficeStore } from "../store/officeStore";
import type { CameraMode } from "./CameraRig";

// Plain HTML controls for the four camera requirements (orbit/first-person/floor-select/follow),
// usable while the 3D scene is still loading.
export function CameraDock({
  mode,
  setMode,
  followAgentId,
  setFollowAgentId,
}: {
  mode: CameraMode;
  setMode: (m: CameraMode) => void;
  followAgentId: string | null;
  setFollowAgentId: (id: string | null) => void;
}) {
  const agents = useOfficeStore((s) => s.agents);
  return (
    <>
      <div className="camera-dock glass" role="group" aria-label="camera controls">
        <button type="button" aria-pressed={mode === "orbit"} onClick={() => setMode("orbit")}>
          orbit
        </button>
        <button type="button" aria-pressed={mode === "firstPerson"} onClick={() => setMode("firstPerson")}>
          first-person
        </button>
        <button type="button" aria-pressed={mode === "director"} onClick={() => { setFollowAgentId(null); setMode("director"); }}>
          Director
        </button>
        <label>
          follow
          <select aria-label="follow agent"
          value={followAgentId ?? ""}
          onChange={(e) => {
            const id = e.target.value || null;
            setFollowAgentId(id);
            setMode(id ? "follow" : "orbit");
          }}
        >
          <option value="">— none —</option>
          {Object.values(agents).map((a) => (
            <option key={a.agentId} value={a.agentId}>
              {a.name}
            </option>
          ))}
          </select>
        </label>
      </div>
    </>
  );
}

import { useOfficeStore } from "../store/officeStore";
import { FLOOR_ORDER } from "../scene/layout";
import type { CameraMode } from "./CameraRig";

// Plain HTML controls for the four camera requirements (orbit/first-person/floor-select/follow),
// usable while the 3D scene is still loading.
export function CameraDock({
  mode,
  setMode,
  floorIndex,
  setFloorIndex,
  followAgentId,
  setFollowAgentId,
}: {
  mode: CameraMode;
  setMode: (m: CameraMode) => void;
  floorIndex: number;
  setFloorIndex: (i: number) => void;
  followAgentId: string | null;
  setFollowAgentId: (id: string | null) => void;
}) {
  const agents = useOfficeStore((s) => s.agents);

  return (
    <div className="camera-dock glass" role="group" aria-label="camera controls">
      <button type="button" aria-pressed={mode === "orbit"} onClick={() => setMode("orbit")}>
        orbit
      </button>
      <button type="button" aria-pressed={mode === "firstPerson"} onClick={() => setMode("firstPerson")}>
        first-person
      </button>
      <label>
        follow
        <select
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
      {mode === "orbit" && (
        <label>
          floor
          <select value={floorIndex} onChange={(e) => setFloorIndex(Number(e.target.value))}>
            {FLOOR_ORDER.map((f, i) => (
              <option key={f.id} value={i}>
                {f.label}
              </option>
            ))}
          </select>
        </label>
      )}
    </div>
  );
}

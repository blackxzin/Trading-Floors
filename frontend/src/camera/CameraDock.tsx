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
  const views = [
    { id: -1, label: "ALL FLOORS" },
    ...FLOOR_ORDER.map((floor, index) => ({ id: index, label: floor.label.toUpperCase() })),
    { id: FLOOR_ORDER.length, label: "ROOFTOP LOUNGE" },
  ];

  return (
    <>
      <div className="camera-dock glass" role="group" aria-label="camera controls">
        <button type="button" aria-pressed={mode === "orbit"} onClick={() => setMode("orbit")}>
          orbit
        </button>
        <button type="button" aria-pressed={mode === "firstPerson"} onClick={() => setMode("firstPerson")}>
          first-person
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
      <nav className="floor-list glass" aria-label="floor views">
        {views.map((view) => (
          <button
            key={view.id}
            type="button"
            aria-pressed={floorIndex === view.id}
            onClick={() => {
              setFloorIndex(view.id);
              setMode("orbit");
            }}
          >
            {view.label}
          </button>
        ))}
      </nav>
    </>
  );
}

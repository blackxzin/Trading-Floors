import { useOfficeStore } from "../store/officeStore";
import { Panel } from "./Panel";

// QA gap: when the 3D scene is loading or fails (SceneErrorBoundary), there was no way to reach a
// PC panel at all, since monitors/avatars only exist in the 3D scene. This gives every agent an
// HTML opener, independent of whether WebGL works.
export function AgentListPanel({ onOpenPc, onClose }: { onOpenPc: (agentId: string) => void; onClose: () => void }) {
  const agents = useOfficeStore((s) => s.agents);
  const items = Object.values(agents).sort((a, b) => a.name.localeCompare(b.name));

  return (
    <Panel label="agents" onClose={onClose}>
      <b className="panel-title">Agents</b>
      <ul className="panel-list">
        {items.map((a) => (
          <li key={a.agentId} className="agent-list-item">
            <span>
              {a.name} · {a.floor.toLowerCase()} · {a.specialty.toLowerCase()} · {a.state.toLowerCase()}
            </span>
            <button type="button" onClick={() => onOpenPc(a.agentId)}>
              open PC
            </button>
          </li>
        ))}
        {items.length === 0 && <li>no agents yet</li>}
      </ul>
    </Panel>
  );
}

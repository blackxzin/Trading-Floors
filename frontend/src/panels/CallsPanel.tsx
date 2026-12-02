import { useOfficeStore } from "../store/officeStore";
import { Panel } from "./Panel";

// Recent calls use backend text as text. Call ids are only passed to the caller callback;
// they are never interpreted as markup, selectors, class names, or URLs here.
export function CallsPanel({ onOpenCall, onClose }: { onOpenCall: (callId: string) => void; onClose: () => void }) {
  const calls = useOfficeStore((s) => s.calls);
  const agents = useOfficeStore((s) => s.agents);
  const items = Object.values(calls).sort((a, b) => String(b.startedAt || "").localeCompare(String(a.startedAt || "")));
  const nameFor = (value: unknown) => {
    if (typeof value !== "string" || value.length === 0) return "Unknown agent";
    return agents[value]?.name || value;
  };

  return (
    <Panel label="call history" onClose={onClose}>
      <b className="panel-title">Calls</b>
      <ul className="panel-list">
        {items.map((call) => (
          <li key={call.callId}>
            <button type="button" onClick={() => onOpenCall(call.callId)}>
              {nameFor(call.fromAgentId)} → {(Array.isArray(call.toAgentIds) ? call.toAgentIds : []).filter((id) => typeof id === "string").map(nameFor).join(", ") || "unknown participant"}
            </button>
            <small> · {call.endedAt ? "completed" : "in progress"}</small>
          </li>
        ))}
        {items.length === 0 && <li>no calls yet</li>}
      </ul>
    </Panel>
  );
}

import { useOfficeStore } from "../store/officeStore";
import { Panel } from "./Panel";
import { EvidenceRef } from "./EvidenceRef";

export function ChatPanel({
  onOpenNote,
  onOpenCall,
  onOpenBoard,
  onClose,
}: {
  onOpenNote: (noteRef: string) => void;
  onOpenCall: (callId: string) => void;
  onOpenBoard: () => void;
  onClose: () => void;
}) {
  const messages = useOfficeStore((s) => s.messages);
  const agents = useOfficeStore((s) => s.agents);
  const mode = useOfficeStore((s) => s.mode);
  const items = messages.slice().sort((a, b) => String(a.time).localeCompare(String(b.time)));

  return (
    <Panel label="agent chat" onClose={onClose}>
      <b className="panel-title">Agent chat</b>
      <p><small>Read-only {mode === "LIVE" ? "live session" : "replay"} messages · evidence links open known records</small></p>
      <ol className="panel-list chat-list" aria-label="agent messages">
        {items.map((message, index) => {
          const author = typeof message.fromAgentId === "string"
            ? agents[message.fromAgentId]?.name || message.fromAgentId
            : "Unknown agent";
          const recipient = typeof message.toAgentId === "string"
            ? agents[message.toAgentId]?.name || message.toAgentId
            : null;
          const text = typeof message.text === "string" ? message.text.slice(0, 10_000) : "";
          const refs = Array.isArray(message.refs) ? message.refs : [];
          const date = typeof message.time === "string" && !Number.isNaN(Date.parse(message.time))
            ? new Date(message.time).toLocaleString()
            : String(message.time ?? "unknown time");
          return (
            <li key={typeof message.messageId === "string" ? message.messageId : `message-${index}`} className="chat-message">
              <header><b>{author}</b>{recipient && <span> → {recipient}</span>} <time>{date}</time></header>
              <p className="chat-message-text"><bdi>{text}</bdi></p>
              {refs.length > 0 && (
                <div>
                  <small>Evidence</small>
                  <ul className="chat-evidence">
                    {refs.slice(0, 20).map((ref, refIndex) => (
                      <li key={`${index}-${refIndex}`}>
                        <EvidenceRef value={ref} onOpenNote={onOpenNote} onOpenCall={onOpenCall} onOpenBoard={onOpenBoard} />
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </li>
          );
        })}
        {items.length === 0 && <li>No messages yet.</li>}
      </ol>
    </Panel>
  );
}

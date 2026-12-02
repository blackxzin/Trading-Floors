import { useOfficeStore } from "../store/officeStore";
import type { Hypothesis } from "../api/types";

const STATUS_LABEL: Record<Hypothesis["status"], string> = {
  PROPOSED: "proposal",
  TESTING: "in testing",
  VALIDATED: "validated in test",
  DISCARDED: "discarded",
};

// Mural cards: author, hypothesis, status, evidence and a link to the vault note (PROMPT.md).
// noteRef is a vault-relative path, not a URL, so it's shown as plain text (opening it in Obsidian
// is a local, out-of-browser action) rather than as a clickable anchor.
export function BoardPanel({ onClose }: { onClose: () => void }) {
  const hypotheses = useOfficeStore((s) => s.hypotheses);
  const agents = useOfficeStore((s) => s.agents);
  const items = Object.values(hypotheses).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  return (
    <div className="panel glass" role="dialog" aria-label="hypothesis board">
      <button type="button" className="panel-close" aria-label="close" onClick={onClose}>
        ✕
      </button>
      <b className="panel-title">Board</b>
      <ul className="panel-list">
        {items.map((h) => (
          <li key={h.hypothesisId}>
            <b>{h.title}</b>
            <br />
            <small>
              {agents[h.authorAgentId]?.name || h.authorAgentId} · {h.market.toLowerCase()} · {STATUS_LABEL[h.status]} ·
              evidence: {h.evidence.length} · note: {h.noteRef}
            </small>
          </li>
        ))}
        {items.length === 0 && <li>no hypotheses yet</li>}
      </ul>
    </div>
  );
}

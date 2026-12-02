import { useState } from "react";
import { useOfficeStore } from "../store/officeStore";
import { api, ApiError } from "../api/client";
import type { Hypothesis } from "../api/types";
import { Panel } from "./Panel";

const STATUS_LABEL: Record<Hypothesis["status"], string> = {
  PROPOSED: "proposal",
  TESTING: "in testing",
  VALIDATED: "validated in test",
  DISCARDED: "discarded",
};

// Mural cards: author, hypothesis, status, evidence and a link to the exact vault note
// (PROMPT.md: "abrir a nota correspondente no Obsidian"). noteRef itself is a vault-relative path,
// not a URL, so it's still shown as text; "open in Obsidian" asks the backend (GET /notes, which
// enforces noteRef can't leave vault/) for the real obsidian://open?path=... URI before navigating,
// rather than the front guessing a filesystem path itself.
export function BoardPanel({ onClose }: { onClose: () => void }) {
  const hypotheses = useOfficeStore((s) => s.hypotheses);
  const agents = useOfficeStore((s) => s.agents);
  const items = Object.values(hypotheses).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const [error, setError] = useState<string | null>(null);

  async function openInObsidian(noteRef: string) {
    try {
      setError(null);
      const note = await api.note(noteRef);
      window.location.assign(note.obsidianUri);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "could not open that note");
    }
  }

  return (
    <Panel label="hypothesis board" onClose={onClose}>
      <b className="panel-title">Board</b>
      {error && (
        <p className="panel-error" role="alert">
          {error}
        </p>
      )}
      <ul className="panel-list">
        {items.map((h) => (
          <li key={h.hypothesisId}>
            <b>{h.title}</b>
            <br />
            <small>
              {agents[h.authorAgentId]?.name || h.authorAgentId} · {h.market.toLowerCase()} · {STATUS_LABEL[h.status]} ·
              evidence: {h.evidence.length}
            </small>
            <br />
            <button type="button" className="panel-link-button" onClick={() => openInObsidian(h.noteRef)}>
              open note in Obsidian
            </button>
          </li>
        ))}
        {items.length === 0 && <li>no hypotheses yet</li>}
      </ul>
    </Panel>
  );
}

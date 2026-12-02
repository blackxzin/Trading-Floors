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

// Mural cards: author, hypothesis, status, evidence, the vault note's path as text, and a link to
// open the exact note in Obsidian (PROMPT.md's acceptance criteria). "open in Obsidian" asks the
// backend (GET /notes, which enforces noteRef can't leave vault/) for the real obsidianUri and
// navigates there, never building that path itself; the returned URI is still re-checked
// (obsidian: protocol, "open" host) before navigating, in case a future backend bug or a
// compromised dependency ever returned something else.
// obsidian: is a custom protocol: a browser that has no local handler for it (QA found this is the
// case in the OpenBot browser, even with Obsidian installed and the OS handler registered) doesn't
// fire any error or event — `window.location.assign` just does nothing visible. There's no reliable
// way to detect that failure, so the note's path/markdown is always shown right after the fetch,
// not only when something throws, so there's always a way to inspect the exact note.
function isObsidianOpenUri(uri: string): boolean {
  try {
    const u = new URL(uri);
    return u.protocol === "obsidian:" && u.host === "open";
  } catch {
    return false;
  }
}

export function BoardPanel({ onClose }: { onClose: () => void }) {
  const hypotheses = useOfficeStore((s) => s.hypotheses);
  const agents = useOfficeStore((s) => s.agents);
  const items = Object.values(hypotheses).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ noteRef: string; markdown: string } | null>(null);

  async function openInObsidian(noteRef: string) {
    try {
      setError(null);
      const note = await api.note(noteRef);
      setPreview({ noteRef: note.noteRef, markdown: note.markdown });
      if (!isObsidianOpenUri(note.obsidianUri)) {
        setError("that note's link looks wrong, not opening it");
        return;
      }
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
      {preview && (
        <section className="panel-note-preview">
          <small>{preview.noteRef}</small>
          <pre>{preview.markdown}</pre>
        </section>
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

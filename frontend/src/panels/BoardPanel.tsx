import { useState, type FormEvent } from "react";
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
  const notes = useOfficeStore((s) => s.notes);
  const agents = useOfficeStore((s) => s.agents);
  const news = useOfficeStore((s) => s.news);
  const items = Object.values(hypotheses).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ noteRef: string; markdown: string } | null>(null);
  const [authorAgentId, setAuthorAgentId] = useState("");
  const [title, setTitle] = useState("");
  const [idea, setIdea] = useState("");
  const [why, setWhy] = useState("");
  const [evidenceId, setEvidenceId] = useState("");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  async function recordHypothesis(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!authorAgentId || !title.trim() || !idea.trim() || !why.trim()) return;
    setSaving(true);
    setError(null);
    setSaved(false);
    try {
      await api.createHypothesis(authorAgentId, {
        title: title.trim(), idea: idea.trim(), why: why.trim(),
        ...(evidenceId ? { evidence: [{ kind: "NEWS", id: evidenceId }] } : {}),
      });
      setTitle(""); setIdea(""); setWhy(""); setEvidenceId(""); setSaved(true);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "could not record research note");
    } finally { setSaving(false); }
  }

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
      <b className="panel-title">Agent research board</b>
      <p className="panel-tv-source">Backend-authored hypotheses update from WebSocket. Notes open by the backend-validated vault reference.</p>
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
      <form className="research-note-form" onSubmit={recordHypothesis} aria-label="record agent research note">
        <b>Record agent hypothesis</b>
        <label>Author
          <select value={authorAgentId} onChange={(e) => setAuthorAgentId(e.target.value)} required>
            <option value="">Choose agent</option>
            {Object.values(agents).sort((a, b) => a.name.localeCompare(b.name)).map((agent) => <option key={agent.agentId} value={agent.agentId}>{agent.name} · {agent.symbol || agent.specialty}</option>)}
          </select>
        </label>
        <label>Title<input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} required /></label>
        <label>Hypothesis<textarea value={idea} onChange={(e) => setIdea(e.target.value)} maxLength={2000} required /></label>
        <label>Reason<textarea value={why} onChange={(e) => setWhy(e.target.value)} maxLength={1000} required /></label>
        <label>News evidence (optional)
          <select value={evidenceId} onChange={(e) => setEvidenceId(e.target.value)}>
            <option value="">No news link</option>
            {news.map((item) => <option key={item.newsId} value={item.newsId}>{item.source}: {item.headline}</option>)}
          </select>
        </label>
        <button type="submit" disabled={saving || !Object.keys(agents).length}>{saving ? "saving…" : "record research note"}</button>
        {saved && <small role="status">Saved by backend; waiting for note and hypothesis events.</small>}
      </form>
      <ul className="panel-list">
        {items.map((h) => (
          <li key={h.hypothesisId}>
            <b>{h.title}</b>
            <br />
            <small>
              {agents[h.authorAgentId]?.name || h.authorAgentId} · {h.market.toLowerCase()} · {STATUS_LABEL[h.status]} ·
              evidence: {h.evidence.length} · {notes[h.noteRef]?.source ?? "hypothesis"} · updated {new Date(notes[h.noteRef]?.knownAt ?? h.updatedAt).toLocaleString()}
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

import { useEffect, useState } from "react";
import { api, ApiError } from "../api/client";
import { Panel } from "./Panel";

function isObsidianOpenUri(uri: string): boolean {
  try {
    const parsed = new URL(uri);
    return parsed.protocol === "obsidian:" && parsed.host === "open";
  } catch {
    return false;
  }
}

export function ResearchPanel({ noteRef, title = "Vault note", onClose }: { noteRef: string; title?: string; onClose: () => void }) {
  const [note, setNote] = useState<{ noteRef: string; markdown: string; obsidianUri: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setNote(null);
    setError(null);
    api.note(noteRef).then((result) => {
      if (!cancelled) setNote({ noteRef: result.noteRef, markdown: result.markdown, obsidianUri: result.obsidianUri });
    }).catch((e) => {
      if (!cancelled) setError(e instanceof ApiError ? e.message : "could not load research note");
    });
    return () => { cancelled = true; };
  }, [noteRef, retry]);

  function openInObsidian() {
    if (!note || !isObsidianOpenUri(note.obsidianUri)) {
      setError("note link is invalid; preview remains available");
      return;
    }
    window.location.assign(note.obsidianUri);
  }

  return (
    <Panel label={title.toLowerCase()} busy={!note && !error} onClose={onClose}>
      <b className="panel-title">{title}</b>
      {error && <p role="alert" className="panel-error">{error}</p>}
      {!note && !error && <p>Loading note…</p>}
      {error && !note && <button type="button" className="panel-link-button" onClick={() => setRetry((n) => n + 1)}>retry</button>}
      {note && (
        <section className="panel-note-preview">
          <small>{note.noteRef}</small>
          <pre>{note.markdown.slice(0, 30_000)}</pre>
          <button type="button" className="panel-link-button" onClick={openInObsidian}>open in Obsidian</button>
        </section>
      )}
    </Panel>
  );
}

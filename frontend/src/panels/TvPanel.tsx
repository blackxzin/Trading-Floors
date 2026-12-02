import { useEffect, useState } from "react";
import { api, ApiError } from "../api/client";
import type { News } from "../api/types";
import { SafeLink } from "./SafeLink";

const FEED_LABEL: Record<News["feed"], string> = { LIVE: "live", DELAYED: "delayed", REPLAY: "replay" };

// TV in the lounge: sources, times and headline history (PROMPT.md). GET /news for the full
// history beyond the snapshot's last-50; url rendered through SafeLink (http/https only).
export function TvPanel({ onClose }: { onClose: () => void }) {
  const [items, setItems] = useState<News[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .news()
      .then((r) => setItems(r.items))
      .catch((e) => setError(e instanceof ApiError ? e.message : "could not load news"));
  }, []);

  return (
    <div className="panel glass" role="dialog" aria-label="TV: news history" aria-busy={!items && !error}>
      <button type="button" className="panel-close" aria-label="close" onClick={onClose}>
        ✕
      </button>
      <b className="panel-title">Headlines</b>
      {error && <p className="panel-error">{error}</p>}
      {!items && !error && <p>loading…</p>}
      <ul className="panel-list">
        {items?.map((n) => (
          <li key={n.newsId}>
            <SafeLink href={n.url}>{n.headline}</SafeLink>
            <small>
              {" "}
              — {n.source} · {new Date(n.publishedAt).toLocaleString()} · {FEED_LABEL[n.feed]}
            </small>
          </li>
        ))}
        {items?.length === 0 && <li>no headlines yet</li>}
      </ul>
    </div>
  );
}

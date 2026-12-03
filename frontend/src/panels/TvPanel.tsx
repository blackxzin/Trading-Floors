import { useEffect, useState } from "react";
import { api, ApiError } from "../api/client";
import type { News } from "../api/types";
import { SafeLink } from "./SafeLink";
import { Panel } from "./Panel";
import { buildEmbedSrc, getTvSources, TV_SOURCE_LABEL, type TvSourceId } from "../config/tv";

const FEED_LABEL: Record<News["feed"], string> = { LIVE: "live", DELAYED: "delayed", REPLAY: "replay" };

// TV in the lounge: headline history (PROMPT.md) plus an optional live video stream (Boss,
// cosmetic/LOW priority) — a 24h news channel or a lofi alternative, picked at runtime from
// env-configured, allowlisted YouTube embeds (src validated in config/tv.ts; never hardcoded here).
export function TvPanel({
  onPinFloating,
  onClose,
}: {
  onPinFloating: (source: TvSourceId) => void;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<"headlines" | "live">("headlines");
  const [items, setItems] = useState<News[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [source, setSource] = useState<TvSourceId | null>(null);
  const [autoplayMuted, setAutoplayMuted] = useState(false);

  useEffect(() => {
    api
      .news()
      .then((r) => setItems(r.items))
      .catch((e) => setError(e instanceof ApiError ? e.message : "could not load news"));
  }, []);

  const sources = getTvSources();
  const activeUrl = source ? sources[source] : null;

  return (
    <Panel label="TV" busy={!items && !error} onClose={onClose}>
      <b className="panel-title">TV</b>
      <div className="panel-tabs" role="tablist">
        <button type="button" role="tab" aria-selected={tab === "headlines"} onClick={() => setTab("headlines")}>
          headlines
        </button>
        <button type="button" role="tab" aria-selected={tab === "live"} onClick={() => setTab("live")}>
          live stream
        </button>
      </div>

      {tab === "headlines" && (
        <>
          {error && (
            <p className="panel-error" role="alert">
              {error}
            </p>
          )}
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
        </>
      )}

      {tab === "live" && (
        <section>
          <div className="tv-source-picker">
            {(Object.keys(TV_SOURCE_LABEL) as TvSourceId[]).map((id) => (
              <button
                key={id}
                type="button"
                aria-pressed={source === id}
                disabled={!sources[id]}
                onClick={() => setSource(id)}
              >
                {TV_SOURCE_LABEL[id]}
                {!sources[id] && " (not configured)"}
              </button>
            ))}
          </div>
          {!activeUrl && source && <p className="panel-error">this source is not configured (see .env.example)</p>}
          {activeUrl && (
            <>
              <label className="tv-autoplay-toggle">
                <input type="checkbox" checked={autoplayMuted} onChange={(e) => setAutoplayMuted(e.target.checked)} />
                autoplay (muted)
              </label>
              <iframe
                key={source}
                className="tv-embed"
                src={buildEmbedSrc(activeUrl, autoplayMuted)}
                title={`TV: ${source}`}
                allow="autoplay; encrypted-media; picture-in-picture"
                referrerPolicy="strict-origin-when-cross-origin"
              />
              <button type="button" onClick={() => source && onPinFloating(source)}>
                pin floating player
              </button>
            </>
          )}
        </section>
      )}
    </Panel>
  );
}

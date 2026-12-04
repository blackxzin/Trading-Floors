import { useEffect, useMemo, useState } from "react";
import { api, ApiError } from "../api/client";
import type { News } from "../api/types";
import { useOfficeStore } from "../store/officeStore";
import { SafeLink } from "./SafeLink";
import { Panel } from "./Panel";
import { buildEmbedSrc, getTvSources, TV_SOURCE_LABEL, type TvSourceId } from "../config/tv";

function ageLabel(value: string): string {
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp)) return "age unavailable";
  const minutes = Math.max(0, Math.floor((Date.now() - timestamp) / 60_000));
  return minutes < 1 ? "publication/update less than 1 min ago" : `publication/update ${minutes} min ago`;
}

function feedFreshness(item: News): string {
  if (item.feed === "REPLAY") return "REPLAY";
  if (item.feed === "DELAYED") return "DELAYED";
  if (!item.fetchedAt) return "UNVERIFIED freshness";
  const fetched = Date.parse(item.fetchedAt);
  if (!Number.isFinite(fetched)) return "UNVERIFIED freshness";
  return Date.now() - fetched > 300_000 ? "STALE" : "LIVE · fresh";
}

// TV in the lounge: headline history (PROMPT.md) plus an optional live video stream (Boss,
// cosmetic/LOW priority) — a 24h news channel or a lofi alternative, picked at runtime from
// env-configured, allowlisted YouTube embeds (src validated in config/tv.ts; never hardcoded here).
export function TvPanel({
  onPinFloating,
  onClose,
  selectedSource,
  onSourceChange,
  autoplayMuted: controlledAutoplayMuted,
  onAutoplayMutedChange,
}: {
  onPinFloating: (source: TvSourceId) => void;
  onClose: () => void;
  selectedSource?: TvSourceId | null;
  onSourceChange?: (source: TvSourceId | null) => void;
  autoplayMuted?: boolean;
  onAutoplayMutedChange?: (muted: boolean) => void;
}) {
  const [tab, setTab] = useState<"headlines" | "live">("headlines");
  const [localSource, setLocalSource] = useState<TvSourceId | null>(null);
  const [localAutoplayMuted, setLocalAutoplayMuted] = useState(false);
  const streamItems = useOfficeStore((s) => s.news);
  const newsFeed = useOfficeStore((s) => s.newsFeed);
  const [fetchedItems, setFetchedItems] = useState<News[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const source = selectedSource === undefined ? localSource : selectedSource;
  const setSource = onSourceChange ?? setLocalSource;
  const autoplayMuted = controlledAutoplayMuted ?? localAutoplayMuted;
  const setAutoplayMuted = onAutoplayMutedChange ?? setLocalAutoplayMuted;

  useEffect(() => {
    api
      .news()
      .then((r) => setFetchedItems(r.items))
      .catch((e) => setError(e instanceof ApiError ? e.message : "could not load news"));
  }, []);

  const items = useMemo(() => {
    const merged = new Map<string, News>();
    for (const news of fetchedItems ?? []) merged.set(news.newsId, news);
    for (const news of streamItems) merged.set(news.newsId, news);
    return [...merged.values()].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
  }, [fetchedItems, streamItems]);

  const sources = getTvSources();
  const activeUrl = source ? sources[source] : null;
  const feedSources = newsFeed?.sources ?? [];

  return (
    <Panel label="TV" busy={!fetchedItems && items.length === 0 && !error} onClose={onClose}>
      <b className="panel-title">TV</b>
      <div className="panel-tv-source">Headlines come from backend REST + WebSocket. Backend fetch time is used when available; otherwise publication/update age is shown.</div>
      <div className="news-feed-health" role="status" aria-label="backend news feed status">
        Feed: {newsFeed?.status ?? "status unavailable"}
        {newsFeed && <> · checked {newsFeed.checkedAt ? new Date(newsFeed.checkedAt).toLocaleString() : "time unavailable"} · {newsFeed.pollIntervalSeconds ? `polls every ${newsFeed.pollIntervalSeconds}s` : "poll interval unavailable"} · {feedSources.length ? feedSources.map((item) => `${item.source}: ${item.status}`).join("; ") : "source details unavailable"}</>}
      </div>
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
          {!fetchedItems && items.length === 0 && !error && <p>loading…</p>}
          <ul className="panel-list">
            {items.map((n) => (
              <li key={n.newsId}>
                <SafeLink href={n.url}>{n.headline}</SafeLink>
                <small className="news-meta">{n.source} · published {new Date(n.publishedAt).toLocaleString()} · {n.fetchedAt ? `fetched ${new Date(n.fetchedAt).toLocaleString()} · ${ageLabel(n.fetchedAt)}` : `feed arrival unavailable · ${ageLabel(n.updatedAt || n.publishedAt)}`} · {feedFreshness(n)}</small>
              </li>
            ))}
            {items.length === 0 && <li>no backend headlines available</li>}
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
          {!activeUrl && <p className="panel-error">No live video source configured. Add an allowlisted YouTube embed URL in local environment settings; headline feed above remains backend-driven.</p>}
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

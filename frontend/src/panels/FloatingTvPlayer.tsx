import { buildEmbedSrc, getTvSources, TV_SOURCE_LABEL, type TvSourceId } from "../config/tv";

// A small persistent player (Boss's "pin" option) that stays mounted outside the TvPanel's
// dialog lifecycle, so it keeps playing after the panel closes.
export function FloatingTvPlayer({ source, onClose }: { source: TvSourceId; onClose: () => void }) {
  const url = getTvSources()[source];
  if (!url) return null;

  return (
    <div className="tv-floating glass" role="complementary" aria-label={`floating TV: ${TV_SOURCE_LABEL[source]}`}>
      <button type="button" className="panel-close" aria-label="unpin" onClick={onClose}>
        ✕
      </button>
      <iframe
        className="tv-embed-floating"
        src={buildEmbedSrc(url, false)}
        title={`floating TV: ${source}`}
        allow="autoplay; encrypted-media; picture-in-picture"
        referrerPolicy="strict-origin-when-cross-origin"
      />
    </div>
  );
}

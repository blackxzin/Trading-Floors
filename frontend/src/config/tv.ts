// The 3D TV uses a DOM iframe overlay because cross-origin video cannot be a WebGL texture.
// No channel is hardcoded; an operator can configure an allowlisted embed URL. The backend news
// feed remains separate and labels its own source/freshness.
const ALLOWED_HOSTS = new Set(["www.youtube-nocookie.com", "youtube-nocookie.com", "www.youtube.com", "youtube.com"]);
// FRANCE 24's official 24/7 stream. Use a concrete live-stream video rather than
// /embed/live_stream?channel=..., which can resolve to an empty player when no active stream is indexed.
const DEFAULT_NEWS_STREAM = "https://www.youtube-nocookie.com/embed/HvZt-nh9sGg";

export type TvSourceId = "news" | "lofi";

export function isAllowedEmbedUrl(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && ALLOWED_HOSTS.has(u.hostname) && u.pathname.startsWith("/embed/");
  } catch {
    return false;
  }
}

function readSource(envVar: string | undefined): string | null {
  if (!envVar) return null;
  return isAllowedEmbedUrl(envVar) ? envVar : null;
}

export function getTvSources(): Record<TvSourceId, string | null> {
  const news = readSource(import.meta.env.VITE_TV_NEWS_URL as string | undefined);
  return {
    news: news ?? DEFAULT_NEWS_STREAM,
    lofi: readSource(import.meta.env.VITE_TV_LOFI_URL as string | undefined),
  };
}

export const TV_SOURCE_LABEL: Record<TvSourceId, string> = {
  news: "24h news",
  lofi: "lofi",
};

// mute=1 is required by browsers for autoplay to be allowed at all; the "off by default" part is
// that autoplay itself stays 0 unless the viewer opts in.
export function buildEmbedSrc(baseUrl: string, autoplayMuted: boolean): string {
  const u = new URL(baseUrl);
  u.searchParams.set("autoplay", autoplayMuted ? "1" : "0");
  u.searchParams.set("mute", autoplayMuted ? "1" : "0");
  return u.toString();
}
